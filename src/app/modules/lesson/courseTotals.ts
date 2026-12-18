import { Course } from '../courses/course.model';
import { Lesson } from './lesson.model';

// A recorded course shows its real number of lessons and total watch time, so keep them in step with its lessons.
// Live and offline courses keep the numbers their admin typed.
export const syncCourseTotals = async (courseId: unknown) => {
  try {
    const course = await Course.findById(courseId).select('type');
    if (!course || String(course.type).toLowerCase() !== 'recorded') return;
    const lessons = await Lesson.find({ courseId, isDeleted: false, isPublished: true }).select('videoDuration');
    const seconds = lessons.reduce((sum, l) => sum + (Number(l.videoDuration) || 0), 0);
    await Course.updateOne({ _id: course._id }, { $set: { lectures: lessons.length, totalDurationMinutes: Math.round(seconds / 60) } });
  } catch {
    // the lesson itself is saved; the totals catch up on the next change
  }
};
