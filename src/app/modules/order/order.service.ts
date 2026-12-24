/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import { IOrderAttempt, OrderLead } from './order.model';
import { Course } from '../courses/course.model';
import { Contact } from '../contact/contact.model';
import { User } from '../user/user.model';
import { generateUserId } from '../user/user.service';
import { normalizeBdPhone, phoneVariants, realEmail } from '../../utils/phone';
import { Enrollment } from '../enrollment/enrollment.model';
import { EnrollmentService } from '../enrollment/enrollment.service';
import { SslcommerzService } from '../payment/sslcommerz.service';
import { coursePriceOf } from '../payment/coursePrice';
import { AuthService } from '../auth/auth.service';
import { countCoupon, priceWithCoupon } from '../coupon/coupon';

// How an order comes about:
//  - Typing the form saves it under Incomplete Orders (a "form" attempt).
//  - Paying online only opens the SSLCommerz page (a "payment" attempt). Nothing is an order yet:
//    no order record, no message, no notification. Cancelled, failed or left, it stays incomplete.
//  - Only when SSLCommerz confirms the money does the account, the confirmed order and the admin's
//    message appear, and the buyer of a new account is logged in with a one-time code.
//  - Send Money: the order is placed at once and waits under Orders for the admin to check the money.

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SESSION_GAP = 30 * 60 * 1000; // coming back after half an hour is a new go at the checkout
const LOGIN_CODE_LIFE = 30 * 60 * 1000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

type OrderForm = { key?: string; name?: string; phone?: string; email?: string; location?: string; courseId?: string; coupon?: string };
type PayForm = Required<OrderForm> & { amount: number; returnPath?: string };

const fail = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Object.assign(new Error(message), { status, ...extra });

const findCourse = async (courseId?: string) => {
  if (!courseId) return null;
  const query = /^\d+$/.test(courseId) ? { id: Number(courseId) } : { _id: courseId };
  return Course.findOne(query).select('_id id title fee offerPrice').lean().catch(() => null);
};
type CourseDoc = NonNullable<Awaited<ReturnType<typeof findCourse>>>;

// The last moment anything happened in an attempt
const touchOf = (a: IOrderAttempt) => Math.max(+new Date(a.at), a.seenAt ? +new Date(a.seenAt) : 0, a.endedAt ? +new Date(a.endedAt) : 0);

// ─── Typing the form ────────────────────────────────────────
// Saved once there is a phone number or an email to reach the person by
const capture = async (form: OrderForm) => {
  const phone = normalizeBdPhone(form.phone);
  const email = EMAIL.test(form.email || '') ? form.email!.trim() : '';
  if (!phone && !email) return null;

  const course = await findCourse(form.courseId);
  const now = new Date();
  const fields: Record<string, unknown> = {
    name: form.name || '',
    location: form.location || '',
    courseId: course ? String(course.id) : '',
    courseTitle: course?.title || '',
  };
  if (phone) fields.phone = phone;
  if (email) fields.email = email;

  const lead = await OrderLead.findOne({ key: form.key, status: 'incomplete' });
  if (!lead) {
    return OrderLead.create({ key: form.key, ...fields, status: 'incomplete', attempts: [{ kind: 'form', at: now, seenAt: now, source: 'landing' }] });
  }
  lead.set(fields);
  const last = lead.attempts[lead.attempts.length - 1];
  if (last && +now - touchOf(last) < SESSION_GAP) {
    last.seenAt = now; // still the same sitting, even right after a payment page
  } else {
    lead.attempts.push({ kind: 'form', at: now, seenAt: now, source: 'landing' });
  }
  lead.markModified('attempts');
  await lead.save();
  return lead;
};

// ─── Accounts ───────────────────────────────────────────────
const findAccount = (phone: string, email: string) =>
  User.findOne({
    isDeleted: false,
    $or: [...(phone ? [{ phoneNumber: { $in: phoneVariants(phone) } }] : []), ...(email ? [{ email }] : [])],
  });

// The phone number is the login id and the first password; an existing account is never changed
const ensureStudentAccount = async (name: string, phone: string, email: string) => {
  const existing = await findAccount(phone, email);
  if (existing) return { account: 'exists' as const, userId: String(existing._id), user: existing };

  const [firstName, ...rest] = (name || 'Student').trim().split(/\s+/);
  const user = await User.create({
    id: await generateUserId(),
    email,
    firstName,
    lastName: rest.join(' '),
    phoneNumber: phone,
    password: phone,
    role: 'student',
    isPasswordChanged: false,
  });
  return { account: 'created' as const, userId: String(user._id), user };
};

const isEnrolled = async (userId: unknown, courseId: unknown) =>
  Boolean(await Enrollment.exists({ studentId: userId, courseId, status: 'active', isDeleted: false }));

// A new order record; a deleted order for the same student and course is brought back instead,
// because one student has one order per course
const openOrder = async (payload: Parameters<typeof EnrollmentService.createEnrollment>[0]) => {
  try {
    return await EnrollmentService.createEnrollment(payload);
  } catch (error: any) {
    if (error?.code !== 11000) throw error;
    const old: any = await Enrollment.findOne({ studentId: payload.studentId, courseId: payload.courseId });
    if (!old) throw error;
    old.isDeleted = false;
    old.status = 'pending';
    old.batchId = undefined;
    old.completionPercent = 0;
    old.payment = { ...payload.payment, status: 'pending' };
    await old.save();
    return old;
  }
};

// The person's other open checkouts for the same course are finished too: they ordered it
const closeOthers = (lead: any, now: Date) =>
  lead.phone || lead.email
    ? OrderLead.updateMany(
        {
          _id: { $ne: lead._id },
          status: 'incomplete',
          courseId: lead.courseId,
          $or: [...(lead.phone ? [{ phone: lead.phone }] : []), ...(lead.email ? [{ email: lead.email }] : [])],
        },
        { $set: { status: 'completed', completedAt: now } }
      )
    : null;

const checkForm = async (form: Required<OrderForm>) => {
  if (!normalizeBdPhone(form.phone)) throw fail(400, 'Please give a correct 11-digit phone number.');
  const course = await findCourse(form.courseId);
  if (!course) throw fail(404, 'Course not found');
  return course;
};

// ─── Send Money: the order is placed now ───────────────────
const place = async (form: Required<OrderForm>) => {
  const course = await checkForm(form);
  const phone = normalizeBdPhone(form.phone);
  const email = form.email.trim();
  const { amount, coupon, discount } = await priceWithCoupon(course, form.coupon);

  const known = await findAccount(phone, email);
  if (known && (await isEnrolled(known._id, course._id))) throw fail(409, 'You are already enrolled in this course', { code: 'enrolled' });

  const { account, userId, user } = await ensureStudentAccount(form.name, phone, email);

  // Waits under Orders as "To verify" until the admin finds the money
  await openOrder({
    studentId: userId,
    courseId: String(course._id),
    payment: { amount, method: 'manual', gatewayData: { location: form.location.trim(), ...(coupon && { coupon }) } },
  });

  await Contact.create({
    name: form.name,
    email,
    subject: `Course order: ${course.title}`,
    message: `Phone: ${phone}\nLocation: ${form.location}\nCourse: ${course.title}\nPrice: ৳${amount}${coupon ? ` (coupon ${coupon}, ৳${discount} off)` : ''}\nPayment: Send Money (manual), to be checked`,
  });
  await countCoupon(coupon);

  // The checkout is finished
  const now = new Date();
  let lead = form.key ? await OrderLead.findOne({ key: form.key, status: 'incomplete' }) : null;
  if (!lead) lead = new OrderLead({ key: form.key || `phone:${phone}`, attempts: [] });
  lead.set({ name: form.name, phone, email, location: form.location, courseId: String(course.id), courseTitle: course.title, status: 'completed', completedAt: now });
  const last = lead.attempts[lead.attempts.length - 1];
  if (last && last.kind === 'form' && !last.outcome && +now - touchOf(last) < SESSION_GAP) {
    Object.assign(last, { outcome: 'ordered', endedAt: now });
  } else {
    lead.attempts.push({ kind: 'form', at: now, endedAt: now, outcome: 'ordered', source: 'landing' });
  }
  lead.markModified('attempts');
  await lead.save();
  await closeOthers(lead, now);

  // A brand-new account is theirs alone, so they are logged in straight away
  return { account, loginId: phone, ...(account === 'created' && { session: AuthService.sessionFor(user as any) }) };
};

// ─── Paying online: only the payment page opens ────────────
const startPayment = async (opts: {
  key: string;
  form: { name: string; phone: string; email: string; location: string };
  course: CourseDoc;
  amount: number;
  coupon?: string;
  returnPath: string;
  source: 'landing' | 'course-page' | 'checkout';
  userId?: string;
}) => {
  const { form, course, amount } = opts;
  const phone = normalizeBdPhone(form.phone);
  const tranId = `EXS-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;

  // If the payment page does not open, the try is still kept, with SSLCommerz's reason,
  // so it shows in Incomplete Orders; the buyer gets the same clean message
  let session: any;
  let refusal: any;
  try {
    session = await SslcommerzService.initSession({
      amount,
      courseId: String(course._id),
      courseName: course.title,
      studentId: opts.userId || '',
      studentName: form.name.trim() || 'Student',
      studentEmail: form.email.trim(),
      studentPhone: phone,
      invoiceNumber: tranId,
    });
  } catch (e) {
    refusal = e;
  }

  const now = new Date();
  let lead = await OrderLead.findOne({ key: opts.key, status: 'incomplete' });
  if (!lead) lead = new OrderLead({ key: opts.key, status: 'incomplete', attempts: [] });
  lead.set({
    name: form.name.trim(),
    ...(phone && { phone }),
    ...(form.email && { email: form.email.trim() }),
    ...(form.location && { location: form.location.trim() }),
    courseId: String(course.id),
    courseTitle: course.title,
  });
  const attempt: IOrderAttempt = {
    kind: 'payment',
    at: now,
    seenAt: now,
    source: opts.source,
    tranId,
    amount,
    courseRef: String(course._id),
    courseTitle: course.title,
    returnPath: opts.returnPath,
    ...(opts.coupon && { coupon: opts.coupon }),
    ...(opts.userId && { userId: opts.userId }),
    ...(refusal && {
      outcome: 'failed' as const,
      endedAt: now,
      reason: `Payment page did not open. ${refusal.gatewayReason || refusal.message || ''}`.trim(),
    }),
  };
  // The form they just filled in and this payment page are one go, not two
  const last = lead.attempts[lead.attempts.length - 1];
  if (last && last.kind === 'form' && !last.outcome && +now - touchOf(last) < SESSION_GAP) {
    lead.attempts[lead.attempts.length - 1] = { ...attempt, at: last.at };
  } else {
    lead.attempts.push(attempt);
  }
  lead.markModified('attempts');
  await lead.save().catch((e) => {
    if (!refusal) throw e; // the buyer's error below matters more than a failed note
  });

  if (refusal) throw refusal;
  return { url: session.GatewayPageURL as string, tranId };
};

// The landing page's order button with online payment
const payOnline = async (form: PayForm) => {
  const course = await checkForm(form);

  // The price comes from the database, worked out exactly like the price on the page. If it changed
  // while the page was open, the buyer is told the new price instead of being charged a different one.
  // A coupon, typed in or put on by itself, comes off that price here too
  const { amount, coupon } = await priceWithCoupon(course, form.coupon);
  if (!amount) throw fail(400, 'This course has no price to pay');
  if (form.amount !== amount) throw fail(409, 'The price of this course has changed', { code: 'price', data: { amount } });

  const phone = normalizeBdPhone(form.phone);
  const known = await findAccount(phone, form.email.trim());
  if (known && (await isEnrolled(known._id, course._id))) throw fail(409, 'You are already enrolled in this course', { code: 'enrolled' });

  const { url } = await startPayment({
    key: form.key || `phone:${phone}`,
    form,
    course,
    amount,
    coupon,
    returnPath: form.returnPath || '',
    source: 'landing',
  });
  return { url, account: known ? 'exists' : 'new', loginId: phone };
};

// The course page's "pay with SSLCommerz", for a student who is logged in
const payFromAccount = async (userId: string, courseId: string, returnPath?: string) => {
  const user: any = await User.findById(userId);
  if (!user || user.isDeleted) throw fail(404, 'Account not found');
  const course = await findCourse(courseId);
  if (!course) throw fail(404, 'Course not found');
  const amount = coursePriceOf(course);
  if (!amount) throw fail(400, 'This course has no price to pay');
  if (await isEnrolled(user._id, course._id)) throw fail(409, 'You are already enrolled in this course', { code: 'enrolled' });

  const back = typeof returnPath === 'string' && /^\/[a-zA-Z0-9\-/]*$/.test(returnPath) ? returnPath : '';
  const { url, tranId } = await startPayment({
    key: `account:${user._id}`,
    form: { name: `${user.firstName || ''} ${user.lastName || ''}`.trim(), phone: user.phoneNumber || '', email: realEmail(user.email), location: '' },
    course,
    amount,
    returnPath: back,
    source: 'course-page',
    userId: String(user._id),
  });
  return { GatewayPageURL: url, tran_id: tranId };
};

// ─── SSLCommerz said the money is in ───────────────────────
// Returns the paid order; null when it cannot be opened; undefined when the payment is not a
// checkout attempt (an order from before, settled the old way).
// The IPN and the buyer's return can arrive together: the first one claims the attempt and opens
// the course, the other waits for it.
const settle = async (tranId: string, valId: string, paidAmount?: number, details?: Record<string, unknown>) => {
  if (!tranId) return undefined;
  const lead: any = await OrderLead.findOne({ 'attempts.tranId': tranId });
  if (!lead) return undefined;
  const attempt: IOrderAttempt = lead.attempts.find((a: IOrderAttempt) => a.tranId === tranId);
  const paidOrder = () => Enrollment.findOne({ 'payment.gatewayData.tranId': tranId, 'payment.status': 'paid' });

  if (attempt.outcome === 'paid') {
    return (await paidOrder()) || (attempt.enrollmentId ? Enrollment.findById(attempt.enrollmentId) : null);
  }
  if (paidAmount !== undefined && !(paidAmount >= (attempt.amount || 0))) {
    await noteAttempt(tranId, 'failed', `Paid ৳${paidAmount}, less than the price ৳${attempt.amount}`);
    return null;
  }

  const claimed = await OrderLead.findOneAndUpdate(
    { _id: lead._id, attempts: { $elemMatch: { tranId, claimed: { $ne: true }, outcome: { $ne: 'paid' } } } },
    { $set: { 'attempts.$.claimed': true } }
  );
  if (!claimed) {
    for (let i = 0; i < 25; i++) {
      await sleep(400);
      const order = await paidOrder();
      if (order) return order;
    }
    return null;
  }

  try {
    const phone = normalizeBdPhone(lead.phone);
    const owner = attempt.userId
      ? { account: 'exists' as const, userId: attempt.userId }
      : await ensureStudentAccount(lead.name, phone, lead.email);

    let order: any;
    let paidTwice = false;
    try {
      await openOrder({
        studentId: owner.userId,
        courseId: attempt.courseRef!,
        payment: {
          amount: attempt.amount || 0,
          method: 'sslcommerz',
          transactionId: tranId,
          gatewayData: { tranId, returnPath: attempt.returnPath || '', location: lead.location || '' },
        },
      });
      order = await EnrollmentService.verifyPayment(tranId, valId, paidAmount, details);
    } catch (error: any) {
      if (!/Already enrolled/i.test(error?.message || '')) throw error;
      // Paid for a course they already have (two tabs, two payments): the money needs a refund
      paidTwice = true;
      order = await Enrollment.findOne({ studentId: owner.userId, courseId: attempt.courseRef, isDeleted: false });
    }

    const now = new Date();
    await OrderLead.updateOne(
      { _id: lead._id, 'attempts.tranId': tranId },
      {
        $set: {
          'attempts.$.outcome': 'paid',
          'attempts.$.endedAt': now,
          'attempts.$.userId': owner.userId,
          'attempts.$.enrollmentId': order ? String(order._id) : '',
          'attempts.$.accountCreated': owner.account === 'created',
          ...(paidTwice && { 'attempts.$.reason': 'Already in this course: paid twice, refund needed' }),
          status: 'completed',
          completedAt: now,
        },
      }
    );
    await closeOthers(lead, now);
    await countCoupon(attempt.coupon);

    await Contact.create({
      name: lead.name || 'Student',
      email: lead.email || 'no-email@extrainskills.com',
      subject: paidTwice ? `Paid twice, refund needed: ${attempt.courseTitle}` : `Course order: ${attempt.courseTitle}`,
      message: `Phone: ${phone || '—'}\nLocation: ${lead.location || '—'}\nCourse: ${attempt.courseTitle}\nPaid: ৳${paidAmount ?? attempt.amount} online (SSLCommerz)${attempt.coupon ? `\nCoupon: ${attempt.coupon}` : ''}\nSSLCommerz order ID: ${tranId}\nValidation ID: ${valId}${paidTwice ? '\nThis student already had the course. Refund this payment.' : ''}`,
    });

    return order;
  } catch (error) {
    // Let the next report (an IPN retry, or the buyer reloading) try again
    await OrderLead.updateOne({ _id: lead._id, 'attempts.tranId': tranId }, { $set: { 'attempts.$.claimed': false } });
    throw error;
  }
};

// The payment page ended without money: cancelled, failed, or less than the price
const noteAttempt = async (tranId: string, type: 'cancelled' | 'failed', reason?: unknown) => {
  if (!tranId) return false;
  const result = await OrderLead.updateOne(
    { attempts: { $elemMatch: { tranId, outcome: { $ne: 'paid' } } } },
    {
      $set: {
        'attempts.$.outcome': type,
        'attempts.$.endedAt': new Date(),
        ...(reason ? { 'attempts.$.reason': String(reason).slice(0, 200) } : {}),
      },
    }
  );
  return result.matchedCount > 0;
};

// Where to send the buyer back to, and the price, for a payment attempt
const attemptOf = async (tranId: string) => {
  if (!tranId) return null;
  const lead: any = await OrderLead.findOne({ 'attempts.tranId': tranId }).lean();
  return lead?.attempts.find((a: IOrderAttempt) => a.tranId === tranId) || null;
};

// ─── Logging the buyer in after the payment ────────────────
// Only an account this order opened: logging into an existing account still needs its password,
// or anyone could pay with someone else's number and walk into their account.
const issueLoginCode = async (tranId: string) => {
  const attempt: any = await attemptOf(tranId);
  if (!attempt || attempt.outcome !== 'paid' || !attempt.accountCreated || attempt.loginUsed || !attempt.userId) return '';
  const code = crypto.randomBytes(24).toString('base64url');
  await OrderLead.updateOne(
    { 'attempts.tranId': tranId },
    { $set: { 'attempts.$.loginCodeHash': sha256(code), 'attempts.$.loginCodeExpires': new Date(Date.now() + LOGIN_CODE_LIFE) } }
  );
  return code;
};

const claimSession = async (ref: string, code: string) => {
  const expired = () => fail(410, 'This sign-in link has expired. Log in with your phone number.');
  const attempt: any = await attemptOf(ref);
  if (!attempt || attempt.loginUsed || !attempt.loginCodeHash || new Date(attempt.loginCodeExpires) < new Date()) throw expired();
  const hash = sha256(String(code));
  if (!crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(attempt.loginCodeHash))) throw expired();

  // One use only
  const used = await OrderLead.updateOne(
    { attempts: { $elemMatch: { tranId: ref, loginUsed: { $ne: true }, loginCodeHash: hash } } },
    { $set: { 'attempts.$.loginUsed': true }, $unset: { 'attempts.$.loginCodeHash': 1 } }
  );
  if (!used.modifiedCount) throw expired();

  const user: any = await User.findById(attempt.userId);
  if (!user || user.isDeleted || user.status !== 'active') throw expired();
  return AuthService.sessionFor(user);
};

// What the page after the payment shows: no names or numbers, only the order itself
const receipt = async (ref: string) => {
  const attempt: any = await attemptOf(ref);
  if (attempt) {
    const order: any = attempt.enrollmentId ? await Enrollment.findById(attempt.enrollmentId).select('payment').lean() : null;
    return {
      status: attempt.outcome || 'pending',
      courseTitle: attempt.courseTitle,
      amount: attempt.amount,
      paidAt: attempt.outcome === 'paid' ? attempt.endedAt : null,
      cardType: order?.payment?.gatewayData?.cardType || '',
      account: attempt.accountCreated ? 'created' : 'exists',
    };
  }
  // An order from before checkout attempts existed
  const order: any = await Enrollment.findOne({ 'payment.gatewayData.tranId': ref }).select('payment courseId').populate('courseId', 'title').lean();
  if (!order) throw fail(404, 'Payment not found');
  return {
    status: order.payment.status === 'paid' ? 'paid' : order.payment.status === 'failed' ? 'failed' : 'pending',
    courseTitle: order.courseId?.title || '',
    amount: order.payment.amount,
    paidAt: order.payment.paidAt || null,
    cardType: order.payment.gatewayData?.cardType || '',
    account: 'exists',
  };
};

// ─── A logged-in student opens the checkout page ───────────
// The visit is kept under Incomplete Orders until the order is placed or paid. Same key as the
// course page's online payment, so both tries sit on one entry.
const checkoutStart = async (userId: string, courseId: string) => {
  const user: any = await User.findById(userId);
  const course = await findCourse(courseId);
  if (!user || user.isDeleted || !course) return null;
  if (await isEnrolled(user._id, course._id)) return null;
  const now = new Date();
  const key = `account:${user._id}`;
  const lead: any = (await OrderLead.findOne({ key, status: 'incomplete' })) || new OrderLead({ key, status: 'incomplete', attempts: [] });
  lead.set({
    name: `${user.firstName || ''} ${user.lastName || ''}`.trim(),
    ...(normalizeBdPhone(user.phoneNumber) && { phone: normalizeBdPhone(user.phoneNumber) }),
    ...(realEmail(user.email) && { email: realEmail(user.email) }),
    courseId: String(course.id),
    courseTitle: course.title,
  });
  const last = lead.attempts[lead.attempts.length - 1];
  if (last && +now - touchOf(last) < SESSION_GAP && !last.outcome) {
    last.seenAt = now;
  } else {
    lead.attempts.push({ kind: 'form', at: now, seenAt: now, source: 'checkout', courseTitle: course.title, userId: String(user._id) });
  }
  lead.markModified('attempts');
  await lead.save();
  return null;
};

// The student's order for this course is in (paid, or Send Money waiting to be checked)
const markOrdered = async (userId: string, courseId: string, outcome: 'paid' | 'ordered') => {
  const course = await findCourse(courseId);
  if (!course) return;
  const now = new Date();
  const leads: any[] = await OrderLead.find({ key: `account:${userId}`, status: 'incomplete', courseId: String(course.id) });
  for (const lead of leads) {
    const last = lead.attempts[lead.attempts.length - 1];
    if (last && !last.outcome) {
      last.outcome = outcome;
      last.endedAt = now;
      lead.markModified('attempts');
    }
    lead.status = 'completed';
    lead.completedAt = now;
    await lead.save();
  }
};

// ─── Admin: Incomplete Orders ──────────────────────────────
const HIDDEN = '-attempts.claimed -attempts.loginCodeHash -attempts.loginCodeExpires -attempts.loginUsed -attempts.userId';

const list = async () => {
  const leads = await OrderLead.find({}).select(HIDDEN).sort({ updatedAt: -1 }).limit(3000).lean();

  // Online orders from before this change got an order record before payment. The ones never paid
  // were only tries, so they are shown here too (and left out of Orders).
  const unpaid: any[] = await Enrollment.find({ 'payment.method': { $in: ['sslcommerz', 'bkash'] }, 'payment.status': { $ne: 'paid' }, status: 'pending', isDeleted: false })
    .populate('studentId', 'firstName lastName email phoneNumber')
    .populate('courseId', 'id title')
    .lean();
  const older = unpaid.map((e) => {
    const g = e.payment?.gatewayData || {};
    const s = e.studentId || {};
    const base = { kind: 'payment', tranId: g.tranId, amount: e.payment?.amount, courseTitle: e.courseId?.title || '' };
    const events: any[] = g.events || [];
    return {
      _id: `order-${e._id}`,
      orderId: String(e._id),
      name: [s.firstName, s.lastName].filter(Boolean).join(' '),
      phone: normalizeBdPhone(s.phoneNumber) || s.phoneNumber || '',
      email: s.email || '',
      location: g.location || '',
      courseId: e.courseId?.id !== undefined ? String(e.courseId.id) : '',
      courseTitle: e.courseId?.title || '',
      status: 'incomplete',
      createdAt: e.createdAt,
      updatedAt: e.updatedAt,
      attempts: events.length
        ? events.map((ev) => ({ ...base, at: ev.at, endedAt: ev.at, outcome: ev.type, reason: ev.reason }))
        : [{ ...base, at: e.createdAt }],
    };
  });
  return [...leads, ...older];
};

const remove = async (id: string) => {
  if (id.startsWith('order-')) return Enrollment.findByIdAndDelete(id.slice(6));
  return OrderLead.findByIdAndDelete(id);
};

export const OrderService = {
  capture, place, payOnline, payFromAccount, checkoutStart, markOrdered, settle, noteAttempt, attemptOf, issueLoginCode, claimSession, receipt, list, remove,
};
