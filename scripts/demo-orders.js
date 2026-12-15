/**
 * Nine demo orders spread over the last three days, so the admin dashboard has something to show.
 * Each demo order is a student account plus an enrollment: 7 paid, 2 waiting for a Send Money check.
 * Plus four people under Incomplete Orders: an online payment that never went through is not an order,
 * it stays there with every try (Arif tried twice; Sabbir cancelled once and then paid).
 *
 * Run:    node scripts/demo-orders.js            (adds them; running it again replaces them)
 * Remove: node scripts/demo-orders.js --remove
 *
 * It runs only against a database on this computer (localhost / 127.0.0.1) and refuses any other,
 * so demo students can never reach the live database.
 */
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

const DB = process.env.DATABASE_URL || '';
const host = (DB.match(/^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/:,?]+)/) || [])[1];
if (!['localhost', '127.0.0.1'].includes(host)) {
  console.error(`Refusing to run: DATABASE_URL points at "${host || 'nothing'}", not a database on this computer.`);
  process.exit(1);
}

const ID_PREFIX = 'DEMO-';
const SLUGS = {
  anim: 'quick-earning-with-ai-3d-video-animation',
  video: 'video-editing-with-ai',
  web: 'full-stack-web-development-with-ai',
  design: 'graphics-and-ui-ux-design-with-ai',
  motion: 'motion-graphics-with-ai',
};

// day: 0 = today, 1 = yesterday, 2 = the day before. If today's times have not come yet (say it is
// early morning), the whole set moves one day back so no order is in the future.
// wallet: what SSLCommerz reports as card_type for an online payment
const ORDERS = [
  { day: 2, at: '10:20', name: 'Rakib Hasan', place: 'Mirpur, Dhaka', course: 'anim', method: 'sslcommerz', wallet: 'BKASH-BKash', result: 'paid' },
  { day: 2, at: '15:45', name: 'Nusrat Jahan', place: 'Chattogram', course: 'video', method: 'bkash', result: 'paid' },
  { day: 2, at: '21:10', name: 'Tanvir Ahmed', place: 'Rajshahi', course: 'anim', method: 'sslcommerz', wallet: 'NAGAD-Nagad', result: 'paid' },
  { day: 1, at: '09:05', name: 'Sadia Islam', place: 'Uttara, Dhaka', course: 'design', method: 'manual', result: 'paid' },
  { day: 1, at: '11:30', name: 'Mehedi Hasan', place: 'Khulna', course: 'anim', method: 'sslcommerz', wallet: 'VISA-Dutch Bangla', result: 'paid' },
  { day: 1, at: '14:15', name: 'Farhana Akter', place: 'Sylhet', course: 'web', method: 'manual', result: 'pending' },
  { day: 1, at: '22:55', name: 'Jannatul Ferdous', place: 'Gazipur', course: 'motion', method: 'sslcommerz', wallet: 'MASTER-City Bank', result: 'paid' },
  { day: 0, at: '10:10', name: 'Sabbir Rahman', place: 'Badda, Dhaka', course: 'anim', method: 'sslcommerz', wallet: 'BKASH-BKash', result: 'paid' },
  { day: 0, at: '16:35', name: 'Mim Akter', place: 'Narayanganj', course: 'video', method: 'manual', result: 'pending' },
];

const phoneOf = (name) => `017000001${String(ORDERS.findIndex((o) => o.name === name) + 1).padStart(2, '0')}`;

// Checkouts that were started and not finished. kind form = typed the order form; payment = opened
// the SSLCommerz page. after = minutes until it ended.
const LEADS = [
  {
    name: 'Arif Hossain', place: 'Cumilla', course: 'anim', phone: '01700000121', email: 'arif.demo21@example.com',
    tries: [
      { day: 1, at: '19:40', kind: 'payment', outcome: 'cancelled', after: 3 },
      { day: 1, at: '19:52', kind: 'payment', outcome: 'failed', after: 4, reason: 'Insufficient balance' },
    ],
  },
  { name: 'Rina Begum', place: 'Bogura', course: 'video', phone: '01700000122', email: '', tries: [{ day: 1, at: '13:05', kind: 'form' }] },
  {
    name: 'Kamrul Islam', place: 'Barishal', course: 'web', phone: '01700000123', email: 'kamrul.demo23@example.com',
    tries: [{ day: 0, at: '09:20', kind: 'form' }, { day: 0, at: '12:40', kind: 'payment' }],
  },
  {
    name: 'Sabbir Rahman', place: 'Badda, Dhaka', course: 'anim', phone: phoneOf('Sabbir Rahman'), email: 'sabbir.demo08@example.com', done: true,
    tries: [
      { day: 0, at: '09:58', kind: 'payment', outcome: 'cancelled', after: 2 },
      { day: 0, at: '10:08', kind: 'payment', outcome: 'paid', after: 2 },
    ],
  },
];

const priceOf = (course) => Number(String((course.offerPrice || '').trim() || course.fee).replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/\D/g, ''));
const code = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

const dateOf = (day, at) => {
  const now = new Date();
  const [h, m] = at.split(':').map(Number);
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, h, m);
};
const shift = [...ORDERS, ...LEADS.flatMap((l) => l.tries)].some((o) => dateOf(o.day, o.at) > new Date()) ? 1 : 0;
const timeOf = ({ day, at }) => dateOf(day + shift, at);

const removeDemo = async (db) => {
  const users = await db.collection('users').find({ id: { $regex: `^${ID_PREFIX}` } }, { projection: { _id: 1 } }).toArray();
  const ids = users.map((u) => u._id);
  const e = await db.collection('enrollments').deleteMany({ studentId: { $in: ids } });
  const u = await db.collection('users').deleteMany({ _id: { $in: ids } });
  const l = await db.collection('orderleads').deleteMany({ key: { $regex: '^demo-lead-' } });
  return { users: u.deletedCount, enrollments: e.deletedCount, leads: l.deletedCount };
};

(async () => {
  await mongoose.connect(DB);
  const db = mongoose.connection.db;
  const removed = await removeDemo(db);
  if (process.argv.includes('--remove')) {
    console.log(`Removed ${removed.enrollments} demo orders, ${removed.users} demo students and ${removed.leads} incomplete checkouts.`);
    return mongoose.disconnect();
  }

  const courses = {};
  for (const [key, slug] of Object.entries(SLUGS)) {
    courses[key] = await db.collection('courses').findOne({ slug });
    if (!courses[key]) throw new Error(`Course "${slug}" is not in this database.`);
  }

  let revenue = 0;
  for (const [i, order] of ORDERS.entries()) {
    const n = String(i + 1).padStart(2, '0');
    const when = timeOf(order);
    const [firstName, ...rest] = order.name.split(' ');
    const phone = `017000001${n}`;
    const { insertedId: studentId } = await db.collection('users').insertOne({
      id: `${ID_PREFIX}${n}`,
      email: `${firstName.toLowerCase()}.demo${n}@example.com`,
      firstName,
      lastName: rest.join(' '),
      phoneNumber: phone,
      password: await bcrypt.hash(phone, 10),
      isPasswordChanged: false,
      role: 'student',
      status: 'active',
      isDeleted: false,
      image: '',
      googleId: '',
      authProvider: 'local',
      createdAt: when,
      updatedAt: when,
      __v: 0,
    });

    const course = courses[order.course];
    const amount = priceOf(course);
    const paid = order.result === 'paid';
    if (paid) revenue += amount;
    const online = order.method === 'sslcommerz';
    const tranId = online ? `EXS-${when.getTime()}-${code(6).toLowerCase()}` : code(10);
    const paidAt = paid ? new Date(when.getTime() + (order.method === 'manual' ? 40 : 2) * 60000) : undefined;
    const valId = `${code(6)}${when.getTime().toString().slice(-8)}`;
    // What the real flow keeps: the buyer's place, and for an online payment what SSLCommerz reported
    const gateway = {
      demo: true,
      location: order.place,
      ...(online && { tranId, returnPath: '/earn-with-ai-video-editing' }),
      ...(online && paid && {
        valId,
        bankTranId: `${when.getTime().toString().slice(-6)}${code(6)}`,
        cardType: order.wallet,
        cardBrand: order.wallet.startsWith('VISA') ? 'VISA' : order.wallet.startsWith('MASTER') ? 'MASTERCARD' : 'MOBILEBANKING',
        cardIssuer: order.wallet.split('-')[1],
        tranDate: paidAt.toISOString(),
        currency: 'BDT',
        storeAmount: Math.round(amount * 0.975 * 100) / 100,
      }),
      ...(online && order.result === 'failed' && {
        events: [
          { type: 'cancelled', at: new Date(when.getTime() + 3 * 60000) },
          { type: 'failed', at: new Date(when.getTime() + 9 * 60000), reason: 'Insufficient balance' },
        ],
      }),
    };
    await db.collection('enrollments').insertOne({
      studentId,
      courseId: course._id,
      status: paid ? 'active' : 'pending', // a failed payment leaves the order waiting, as in the real flow
      enrolledAt: when,
      payment: {
        amount,
        method: order.method,
        // A verified online payment carries the gateway's val_id, as in the real flow
        transactionId: online && paid ? valId : tranId,
        status: order.result,
        ...(paidAt && { paidAt }),
        gatewayData: gateway,
      },
      completionPercent: 0,
      studentStatus: 'active',
      isDeleted: false,
      createdAt: when,
      updatedAt: paidAt || when,
      __v: 0,
    });
    console.log(`${when.toLocaleString('en-GB')}  ${order.name.padEnd(17)} ${course.title.slice(0, 32).padEnd(32)} ৳${String(amount).padStart(6)}  ${order.method.padEnd(10)} ${order.result}`);
  }
  console.log(`\nAdded ${ORDERS.length} demo orders (paid total ৳${revenue.toLocaleString('en')}).`);

  for (const [i, lead] of LEADS.entries()) {
    const course = courses[lead.course];
    const attempts = lead.tries.map((t) => {
      const at = timeOf(t);
      const ended = t.after ? new Date(at.getTime() + t.after * 60000) : undefined;
      return {
        kind: t.kind,
        at,
        seenAt: ended || new Date(at.getTime() + 2 * 60000),
        ...(ended && t.outcome && { endedAt: ended, outcome: t.outcome }),
        ...(t.reason && { reason: t.reason }),
        source: 'landing',
        ...(t.kind === 'payment' && {
          tranId: `EXS-${at.getTime()}-${code(8).toLowerCase()}`,
          amount: priceOf(course),
          courseRef: String(course._id),
          courseTitle: course.title,
          returnPath: '/earn-with-ai-video-editing',
        }),
        ...(t.outcome === 'paid' && { claimed: true, accountCreated: false }),
      };
    });
    const first = attempts[0].at;
    const last = attempts[attempts.length - 1];
    await db.collection('orderleads').insertOne({
      key: `demo-lead-${i + 1}`,
      name: lead.name,
      phone: lead.phone,
      email: lead.email,
      location: lead.place,
      courseId: String(course.id),
      courseTitle: course.title,
      status: lead.done ? 'completed' : 'incomplete',
      ...(lead.done && { completedAt: last.endedAt }),
      attempts,
      createdAt: first,
      updatedAt: last.endedAt || last.seenAt,
      __v: 0,
    });
    const open = attempts.filter((a) => !['paid', 'ordered'].includes(a.outcome)).length;
    console.log(`Incomplete: ${lead.name.padEnd(15)} ${course.title.slice(0, 32).padEnd(32)} ${open} unfinished ${open > 1 ? 'tries' : 'try'}${lead.done ? ', then paid' : ''}`);
  }
  await mongoose.disconnect();
})().catch(async (e) => {
  console.error(e.message);
  await mongoose.disconnect();
  process.exit(1);
});
