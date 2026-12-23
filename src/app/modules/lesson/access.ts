/* eslint-disable @typescript-eslint/no-explicit-any */
import { Enrollment } from '../enrollment/enrollment.model';
import { ClassSchedule } from '../classSchedule/classSchedule.model';
import { Lesson } from './lesson.model';

// Who may open a course's lessons and its videos: staff, and students whose enrollment is open
type Viewer = { _id: string; role: string } | undefined;
const STAFF = ['superAdmin', 'admin', 'trainingManager', 'mentor'];
const OPEN = { status: { $in: ['active', 'completed'] }, isDeleted: false };

export const isStaff = (user: Viewer) => !!user && STAFF.includes(user.role);

export const canSeeCourse = async (user: Viewer, courseId: unknown) =>
  !!user && (isStaff(user) || Boolean(await Enrollment.exists({ studentId: user._id, courseId, ...OPEN })));

// Without the right to the course a lesson shows its title and length only, not its video, text or files
export const lessonsFor = async (user: Viewer, lessons: any[]) => {
  const open = new Map<string, boolean>();
  for (const id of new Set(lessons.map((lesson) => String(lesson.courseId)))) open.set(id, await canSeeCourse(user, id));
  return lessons.map((lesson) => {
    if (lesson.isFree || open.get(String(lesson.courseId))) return lesson;
    const shown = typeof lesson.toObject === 'function' ? lesson.toObject() : { ...lesson };
    delete shown.videoUrl;
    delete shown.textContent;
    delete shown.materials;
    return shown;
  });
};

// An uploaded video plays for whoever may see the lesson or the class recording it belongs to
export const mayWatch = async (user: Viewer, url: string) => {
  if (isStaff(user)) return true;
  const lessons = await Lesson.find({ videoUrl: url, isDeleted: false }).select('courseId isFree').lean();
  if (lessons.some((lesson) => lesson.isFree)) return true;
  if (!user) return false;
  for (const lesson of lessons) if (await canSeeCourse(user, lesson.courseId)) return true;
  const classes = await ClassSchedule.find({ $or: [{ 'recordings.url': url }, { recordingUrl: url }] }).select('batchId').lean();
  return classes.length > 0 && Boolean(await Enrollment.exists({ studentId: user._id, batchId: { $in: classes.map((c) => c.batchId) }, ...OPEN }));
};
