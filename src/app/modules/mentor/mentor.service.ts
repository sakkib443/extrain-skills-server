import { TMentor } from './mentor.interface';
import { Mentor } from './mentor.model';
import { User } from '../user/user.model';
import { forgetAccount } from '../../middlewares/auth';

// The next free MNT-001, MNT-002…
const nextId = async () => {
  const ids = await Mentor.find().select('id').lean();
  const last = Math.max(0, ...ids.map((m) => Number((m.id.match(/^MNT-0*(\d+)$/i) || [])[1]) || 0));
  return `MNT-${String(last + 1).padStart(3, '0')}`;
};

// CREATE — only the profile on the website. Their login is made on the Mentors page, with its own password.
const createMentorServices = async (payload: Partial<TMentor>) => Mentor.create({ ...payload, id: payload.id || (await nextId()) });

// READ ALL
const getAllMentorsServices = async () => {
  return await Mentor.find().populate('userId', 'email role status').sort({ _id: 1 });
};

// READ SINGLE
const getSingleMentorServices = async (id: string): Promise<TMentor | null> => {
  const mongoose = await import('mongoose');
  if (mongoose.default.Types.ObjectId.isValid(id) && id.length === 24) {
    const result = await Mentor.findById(id).populate('userId', 'email role status');
    if (result) return result as unknown as TMentor;
  }
  return await Mentor.findOne({ id }).populate('userId', 'email role status');
};

// UPDATE
const updateMentorServices = async (
  id: string,
  payload: Partial<TMentor>
): Promise<TMentor | null> => {
  const mongoose = await import('mongoose');
  if (mongoose.default.Types.ObjectId.isValid(id) && id.length === 24) {
    const result = await Mentor.findByIdAndUpdate(id, payload, { new: true });
    if (result) return result as unknown as TMentor;
  }
  return await Mentor.findOneAndUpdate({ id }, payload, { new: true });
};

// DELETE — Also deactivates the linked User account
const deleteMentorServices = async (id: string): Promise<TMentor | null> => {
  const mongoose = await import('mongoose');
  let mentor: any = null;
  if (mongoose.default.Types.ObjectId.isValid(id) && id.length === 24) {
    mentor = await Mentor.findByIdAndDelete(id);
  }
  if (!mentor) {
    mentor = await Mentor.findOneAndDelete({ id });
  }
  // Close their login too, unless it is (also) an admin's
  if (mentor?.userId) {
    await User.updateOne({ _id: mentor.userId, role: 'mentor' }, { status: 'blocked', isDeleted: true });
    forgetAccount(String(mentor.userId));
  }
  return mentor;
};

export const MentorService = {
  createMentorServices,
  getAllMentorsServices,
  getSingleMentorServices,
  updateMentorServices,
  deleteMentorServices,
};