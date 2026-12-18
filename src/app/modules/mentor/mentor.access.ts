import { Request, Response, NextFunction } from 'express';
import { isValidObjectId, Types } from 'mongoose';
import { Batch } from '../batch/batch.model';
import { Course } from '../courses/course.model';
import { CourseModule } from '../courseModule/courseModule.model';
import { Lesson } from '../lesson/lesson.model';
import { Mentor } from './mentor.model';

// What a mentor may open: the courses they are the mentor of with every batch of those courses,
// and any other batch that was given to them.
const coursesOf = async (mentorId: unknown) => (await Course.find({ mentor: mentorId }).select('_id').lean()).map((c) => c._id);

// The search filter for a mentor's batches; null for a login without a mentor profile
export const batchesOfMentor = async (userId: string) => {
  const mentor = await Mentor.findOne({ userId }).select('_id').lean();
  return mentor && { isDeleted: false, $or: [{ mentorId: mentor._id }, { courseId: { $in: await coursesOf(mentor._id) } }] };
};

export const teachesBatch = async (userId: string, batchId: unknown) => {
  if (!isValidObjectId(batchId)) return false;
  const mine = await batchesOfMentor(userId);
  return Boolean(mine && (await Batch.exists({ ...mine, _id: batchId })));
};

const teachesCourse = async (userId: string, courseId: unknown) => {
  if (!isValidObjectId(courseId)) return false;
  const mentor = await Mentor.findOne({ userId }).select('_id').lean();
  return Boolean(mentor && ((await Course.exists({ _id: courseId, mentor: mentor._id })) || (await Batch.exists({ courseId, mentorId: mentor._id, isDeleted: false }))));
};

type Requester = { _id: string; role: string };
// Lets the office through, and a mentor only when every one of the ids the request is about is theirs
const only = (message: string, idsOf: (req: Request) => unknown[] | Promise<unknown[]>, teaches: typeof teachesBatch) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const user = (req as unknown as { user: Requester }).user;
    if (user.role !== 'mentor') return next();
    try {
      const ids = await idsOf(req);
      const mine = await Promise.all(ids.map((id) => teaches(user._id, id)));
      if (ids.length && mine.every(Boolean)) return next();
    } catch { /* an id that is not one: refused below */ }
    return res.status(403).json({ success: false, message });
  };

// `idsOf` says which batches a request touches
export const ownBatch = (idsOf: (req: Request) => unknown[] | Promise<unknown[]> = (req) => [req.params.batchId]) => only('This is not your batch', idsOf, teachesBatch);
const ownCourse = (idsOf: (req: Request) => unknown[] | Promise<unknown[]>) => only('This is not your course', idsOf, teachesCourse);

const ref = (id: string) => (Types.ObjectId.isValid(id) ? id : null);
export const OwnCourse = {
  byParam: ownCourse((req) => [req.params.courseId]),
  // New lessons and modules name their course; a lesson's module must be of the same teacher too
  byBody: ownCourse(async (req) => [req.body.courseId, ...(req.body.moduleId ? [(await CourseModule.findById(ref(req.body.moduleId)).select('courseId').lean())?.courseId] : [])]),
  // An edit may not move it into someone else's course either
  byModule: ownCourse(async (req) => [(await CourseModule.findById(ref(req.params.id)).select('courseId').lean())?.courseId, ...(req.body?.courseId ? [req.body.courseId] : [])]),
  byLesson: ownCourse(async (req) => [(await Lesson.findById(ref(req.params.id)).select('courseId').lean())?.courseId, ...(req.body?.courseId ? [req.body.courseId] : [])]),
};
