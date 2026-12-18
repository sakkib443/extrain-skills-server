/* eslint-disable @typescript-eslint/no-explicit-any */
// The People part of the admin: everyone with an account, in four groups, and what an admin may do with them
import { Request, RequestHandler, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import config from '../../config';
import { forgetAccount } from '../../middlewares/auth';
import { normalizeBdPhone, phoneVariants, realEmail, standInEmail } from '../../utils/phone';
import { Enrollment } from '../enrollment/enrollment.model';
import { Installment } from '../installment/installment.model';
import { Mentor } from '../mentor/mentor.model';
import { User } from './user.model';
import { generateUserId } from './user.service';

const ADMINS = ['superAdmin', 'admin', 'trainingManager'];
// A course counts as bought once the enrollment was accepted, also after it ended
const BOUGHT = ['active', 'completed', 'expired'];

class Refused extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
const handle = (work: (req: Request, requester: any) => Promise<unknown>): RequestHandler => async (req: Request, res: Response) => {
  try {
    res.status(200).json({ success: true, data: await work(req, (req as any).user) });
  } catch (error: any) {
    if (error instanceof z.ZodError) return void res.status(400).json({ success: false, message: error.errors[0].message });
    if (error?.code === 11000) return void res.status(400).json({ success: false, message: 'Another account already uses this email' });
    res.status(error instanceof Refused ? error.status : 500).json({ success: false, message: error.message });
  }
};

const FIELDS = 'id firstName lastName email phoneNumber image role status authProvider createdAt';
const shown = (u: any) => ({ ...u, email: realEmail(u.email) });

// Admins and mentors by their role; of everyone else, who bought a course is a student and the rest are users
const groupOf = (role: string, bought: boolean) => (ADMINS.includes(role) ? 'admin' : role === 'mentor' ? 'mentor' : bought ? 'student' : 'user');

const list = handle(async (req, requester) => {
  const group = String(req.query.group || '');
  // A training manager looks after the mentors only
  if (requester.role === 'trainingManager' && group !== 'mentor') throw new Refused('Only an admin can see this', 403);
  const [users, enrollments, profiles] = await Promise.all([
    User.find({ isDeleted: false }).select(FIELDS).sort({ createdAt: -1 }).lean(),
    Enrollment.find({ isDeleted: false, status: { $in: BOUGHT } }).select('studentId courseId batchId status').populate('courseId', 'title').populate('batchId', 'id').lean(),
    Mentor.find().select('id userId name email phone designation image').sort({ _id: 1 }).lean(),
  ]);
  const courses = new Map<string, any[]>();
  for (const e of enrollments as any[]) {
    const key = String(e.studentId);
    courses.set(key, [...(courses.get(key) || []), { title: e.courseId?.title || 'Removed course', batch: e.batchId?.id, status: e.status }]);
  }
  const people = users.map((u: any) => ({ ...shown(u), courses: courses.get(String(u._id)) || [], group: groupOf(u.role, courses.has(String(u._id))) }));
  const byId = new Map(people.map((p) => [String(p._id), p]));
  // Mentors: every profile of the website with its login, if it has one, then mentor logins without a profile
  const linked = new Set(profiles.map((p: any) => String(p.userId || '')));
  const mentors = [
    ...profiles.map((profile: any) => ({ profile, account: byId.get(String(profile.userId)) || null })),
    ...people.filter((p) => p.group === 'mentor' && !linked.has(String(p._id))).map((account) => ({ profile: null, account })),
  ];
  if (group === 'mentor') return mentors;
  return people.filter((p) => !group || p.group === group);
});

const one = handle(async (req) => {
  const user = isValidObjectId(req.params.id) && (await User.findOne({ _id: req.params.id, isDeleted: false }).select(FIELDS).lean());
  if (!user) throw new Refused('This person was not found', 404);
  const [enrollments, installments, profile] = await Promise.all([
    Enrollment.find({ studentId: user._id, isDeleted: false }).populate('courseId', 'title image type').populate('batchId', 'id name').sort({ createdAt: -1 }).lean(),
    Installment.find({ studentId: user._id, isDeleted: false }).sort({ dueDate: 1 }).lean(),
    Mentor.findOne({ userId: user._id }).select('id name').lean(),
  ]);
  const bought = enrollments.some((e: any) => BOUGHT.includes(e.status));
  return { ...shown(user), group: groupOf(user.role, bought), enrollments, installments, profile };
});

const text = (name: string, max: number) => z.string({ required_error: `${name} is required`, invalid_type_error: `${name} is not valid` }).trim().max(max, `${name} is too long`);
const password = z.string({ required_error: 'A password is required' }).min(6, 'The password needs at least 6 characters').max(50, 'The password is too long');
const details = z.object({
  firstName: text('Name', 60).min(1, 'Name is required'),
  lastName: text('Last name', 60).default(''),
  email: z.union([z.literal(''), text('Email', 120).toLowerCase().email('This email is not valid')]).default(''),
  phoneNumber: text('Phone', 30).default(''),
  role: z.enum(['superAdmin', 'admin', 'trainingManager', 'mentor', 'student', 'parent'], { errorMap: () => ({ message: 'Choose a role' }) }),
  status: z.enum(['active', 'blocked', 'pending'], { errorMap: () => ({ message: 'Choose a status' }) }).default('active'),
});

// Only a super admin may touch or make a super admin
const guard = (requester: any, ...roles: string[]) => {
  if (requester.role !== 'superAdmin' && roles.includes('superAdmin')) throw new Refused('Only a super admin can do this with a super admin', 403);
};

// The email and phone people log in with: at least one, and nobody else's
const contact = async (body: { email: string; phoneNumber: string }, self?: unknown) => {
  const phone = normalizeBdPhone(body.phoneNumber);
  if (body.phoneNumber && !phone) throw new Refused('This is not a Bangladeshi mobile number');
  if (!body.email && !phone) throw new Refused('Give an email or a phone number, they log in with it');
  const others = { isDeleted: false, ...(self ? { _id: { $ne: self } } : {}) };
  if (phone && (await User.exists({ ...others, phoneNumber: { $in: phoneVariants(phone) } }))) throw new Refused('Another account already uses this phone number');
  const email = body.email || standInEmail(phone);
  if (await User.exists({ ...others, email })) throw new Refused('Another account already uses this email');
  // A deleted account gives its address back, so the person can be added again
  const old = await User.findOne({ email, isDeleted: true }).select('_id').lean();
  if (old && String(old._id) !== String(self)) await User.updateOne({ _id: old._id }, { email: `deleted-${old._id}-${email}` });
  return { email, phoneNumber: phone };
};

const create = handle(async (req, requester) => {
  const body = details.extend({ password, mentorId: z.string().optional() }).parse(req.body);
  guard(requester, body.role);
  // From a mentor's profile: their login, tied to that profile
  const profile = body.mentorId ? isValidObjectId(body.mentorId) && (await Mentor.findById(body.mentorId)) : null;
  if (body.mentorId && !profile) throw new Refused('This mentor profile was not found', 404);
  const user = await User.create({
    id: await generateUserId(),
    firstName: body.firstName, lastName: body.lastName, ...(await contact(body)),
    role: profile ? 'mentor' : body.role, status: body.status, password: body.password, image: profile ? profile.image || '' : '', authProvider: 'local',
  });
  if (profile) await Mentor.updateOne({ _id: profile._id }, { userId: user._id });
  return { _id: user._id };
});

const find = async (id: string) => {
  const user = isValidObjectId(id) && (await User.findOne({ _id: id, isDeleted: false }));
  if (!user) throw new Refused('This person was not found', 404);
  return user;
};
const isSelf = (requester: any, user: any) => String(requester._id) === String(user._id);

const update = handle(async (req, requester) => {
  const body = details.parse(req.body);
  const user = await find(req.params.id);
  guard(requester, user.role, body.role);
  if (isSelf(requester, user) && (body.role !== user.role || body.status !== 'active')) throw new Refused('You cannot change your own role or block yourself');
  const { email, phoneNumber } = await contact(body, user._id);
  user.set({ firstName: body.firstName, lastName: body.lastName, email, phoneNumber, role: body.role, status: body.status });
  await user.save();
  forgetAccount(String(user._id));
  return { _id: user._id };
});

const setPassword = handle(async (req, requester) => {
  const body = z.object({ password }).parse(req.body);
  const user = await find(req.params.id);
  guard(requester, user.role);
  // Saved as a hash by the model. Other devices that are still logged in are signed out.
  user.set({ password: body.password, isPasswordChanged: false, ...(isSelf(requester, user) ? {} : { loginsFrom: new Date() }) });
  await user.save();
  forgetAccount(String(user._id));
  return { _id: user._id };
});

const remove = handle(async (req, requester) => {
  const user = await find(req.params.id);
  guard(requester, user.role);
  if (isSelf(requester, user)) throw new Refused('You cannot delete your own account');
  await User.updateOne({ _id: user._id }, { isDeleted: true });
  // A mentor's profile stays on the website; it is only left without a login
  await Mentor.updateMany({ userId: user._id }, { $unset: { userId: 1 } });
  forgetAccount(String(user._id));
  return { _id: user._id };
});

// A super admin opens the panel of a mentor (`id`) or of a student, to see and test everything there. The login is
// short (see authMiddleware). Without an id: the running student with the most courses in a batch.
const viewAs = handle(async (req, requester) => {
  if (requester.role !== 'superAdmin' || requester.viewBy) throw new Refused('Only a super admin can do this', 403);
  let id = req.body.id;
  if (!id) {
    const open = await User.find({ role: 'student', status: 'active', isDeleted: false }).distinct('_id');
    const [most] = await Enrollment.aggregate([
      { $match: { isDeleted: false, status: 'active', studentId: { $in: open } } },
      { $group: { _id: '$studentId', batches: { $sum: { $cond: [{ $ifNull: ['$batchId', false] }, 1, 0] } }, courses: { $sum: 1 } } },
      { $sort: { batches: -1, courses: -1, _id: 1 } },
      { $limit: 1 },
    ]);
    if (!most) throw new Refused('No student has a course yet', 404);
    id = String(most._id);
  }
  const user = await find(String(id));
  if (!['mentor', 'student'].includes(user.role)) throw new Refused('Only a mentor or student panel can be opened', 403);
  if (user.status !== 'active') throw new Refused('This account is not active');
  const token = jwt.sign({ _id: String(user._id), role: user.role, email: user.email, viewBy: String(requester._id) }, config.jwt.access_secret, { expiresIn: '2h' });
  return { token, user: { id: user.id, firstName: user.firstName, lastName: user.lastName, role: user.role, status: user.status, image: user.image } };
});

export const People = { list, one, create, update, setPassword, remove, viewAs };
