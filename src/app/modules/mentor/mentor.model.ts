import { Schema, model } from 'mongoose';

const mentorSchema = new Schema({
  id: { type: String, required: true, unique: true },
  userId: { type: Schema.Types.ObjectId, ref: 'User' },
  name: { type: String, required: true },
  email: { type: String },
  phone: { type: String },
  // Only the name, the title and the photo are needed; the website leaves out what is empty
  designation: { type: String, required: true },
  subject: { type: String, default: '' },
  specialized_area: { type: [String], default: [] },
  education_qualification: { type: [String], default: [] },
  work_experience: { type: [String], default: [] },
  training_experience: { years: { type: String, default: '' }, students: { type: String, default: '' } },
  image: { type: String, required: true },
  banner: { type: String }, // cover photo on the details page
  linkedin: { type: String },
  facebook: { type: String },
  youtube: { type: String },
  details: { type: String, default: '' },
  lifeJourney: { type: String, default: '' },
}, { timestamps: true });

export const Mentor = model('Mentor', mentorSchema);
