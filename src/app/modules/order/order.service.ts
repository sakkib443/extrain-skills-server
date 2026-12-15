import { OrderLead } from './order.model';
import { Course } from '../courses/course.model';
import { Contact } from '../contact/contact.model';
import { User } from '../user/user.model';
import { generateUserId } from '../user/user.service';
import { normalizeBdPhone, phoneVariants } from '../../utils/phone';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type OrderForm = { key?: string; name?: string; phone?: string; email?: string; location?: string; courseId?: string };

const findCourse = async (courseId?: string) => {
  if (!courseId) return null;
  const query = /^\d+$/.test(courseId) ? { id: Number(courseId) } : { _id: courseId };
  return Course.findOne(query).select('id title fee offerPrice').lean().catch(() => null);
};

// Saves what has been typed so far, once there is a phone number or an email to reach the person by
const capture = async (form: OrderForm) => {
  const phone = normalizeBdPhone(form.phone);
  const email = EMAIL.test(form.email || '') ? form.email!.trim() : '';
  if (!phone && !email) return null;

  const course = await findCourse(form.courseId);
  const update: Record<string, unknown> = {
    name: form.name || '',
    location: form.location || '',
    courseId: course ? String(course.id) : '',
    courseTitle: course?.title || '',
  };
  if (phone) update.phone = phone;
  if (email) update.email = email;

  return OrderLead.findOneAndUpdate(
    { key: form.key, status: 'incomplete' },
    { $set: update, $setOnInsert: { key: form.key, status: 'incomplete' } },
    { upsert: true, new: true }
  );
};

// The phone number is the login id and the first password; an existing account is never changed
const ensureStudentAccount = async (name: string, phone: string, email: string) => {
  const existing = await User.findOne({
    isDeleted: false,
    $or: [{ phoneNumber: { $in: phoneVariants(phone) } }, { email }],
  }).select('phoneNumber email');
  if (existing) return { account: 'exists' as const };

  const [firstName, ...rest] = name.split(/\s+/);
  await User.create({
    id: await generateUserId(),
    email,
    firstName,
    lastName: rest.join(' '),
    phoneNumber: phone,
    password: phone,
    role: 'student',
    isPasswordChanged: false,
  });
  return { account: 'created' as const };
};

const place = async (form: Required<OrderForm>) => {
  const phone = normalizeBdPhone(form.phone);
  if (!phone) throw Object.assign(new Error('Please give a correct 11-digit phone number.'), { status: 400 });
  const course = await findCourse(form.courseId);
  if (!course) throw Object.assign(new Error('Course not found'), { status: 404 });
  const email = form.email.trim();

  // Shown to the admin under Messages, as before
  await Contact.create({
    name: form.name,
    email,
    subject: `Course order: ${course.title}`,
    message: `Phone: ${phone}\nLocation: ${form.location}\nCourse: ${course.title}\nPrice: ${course.offerPrice?.trim() || course.fee}`,
  });

  // The form is no longer incomplete: close it, and any other open one with the same number
  await OrderLead.updateMany(
    { status: 'incomplete', $or: [...(form.key ? [{ key: form.key }] : []), { phone }] },
    { $set: { status: 'completed', completedAt: new Date(), name: form.name, phone, email, location: form.location } }
  );

  const { account } = await ensureStudentAccount(form.name, phone, email);
  return { account, loginId: phone };
};

const list = (status: string) =>
  OrderLead.find(status === 'all' ? {} : { status: status === 'completed' ? 'completed' : 'incomplete' })
    .sort({ updatedAt: -1 })
    .limit(500)
    .lean();

const remove = (id: string) => OrderLead.findByIdAndDelete(id);

export const OrderService = { capture, place, list, remove };
