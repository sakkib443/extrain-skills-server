import { Schema, model } from 'mongoose';
import { ICourse } from './course.interface';

const courseSchema = new Schema<ICourse>({
  id: { type: Number, required: true, unique: true },
  title: { type: String, required: true },
  slug: { type: String, required: true },

  category: { type: Schema.Types.ObjectId, ref: 'Category', required: true },

  type: { type: String, required: true },
  // Full course or short course. Courses saved before this field existed count as full courses.
  courseKind: { type: String, enum: ['full', 'short'], default: 'full' },
  totalDurationMinutes: { type: Number, default: 0 },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'published' },
  image: { type: String, required: true },
  fee: { type: String, required: true },
  offerPrice: { type: String, required: false },
  previewVideo: { type: String },
  tagline: { type: String },
  roadmap: [{ title: String, text: String }],
  rating: { type: Number, required: true },
  totalRating: { type: Number, required: true },
  totalStudentsEnroll: { type: Number, required: true },

  mentor: { type: Schema.Types.ObjectId, ref: 'Mentor', required: true },

  technology: { type: String, default: '' },
  courseStart: { type: String, default: 'Start anytime' },
  durationMonth: { type: Number, default: 0 },
  lectures: { type: Number, default: 0 },
  totalExam: { type: Number, required: true },
  totalProject: { type: Number, required: true },
  details: { type: String, required: true },
  courseOverview: { type: String, required: true },
  curriculum: [{ type: String, required: true }],
  courseIncludes: [
    {
      icon: { type: String, required: true },
      text: { type: String, required: true },
    },
  ],
  softwareYoullLearn: [{ type: String, required: true }],
  jobPositions: [{ type: String, required: true }],
}, { timestamps: true });

export const Course = model<ICourse>('Course', courseSchema);
