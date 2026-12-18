import { z } from 'zod';

const line = (max = 300) => z.string().trim().max(max);
const lines = z.array(line().min(1)).max(50).default([]);
const link = z.union([z.literal(''), z.string().trim().regex(/^https?:\/\/\S+$/, 'Use a full link (https://…)')]).default('');
const picture = z.string().trim().regex(/^(https?:\/\/|\/)\S+$/, 'Use a full link or a path starting with /');

// What the mentor form may save; the login behind a profile is changed on its own
export const mentorFields = z.object({
  name: line(120).min(1, 'Name is required'),
  designation: line(160).min(1, 'Designation is required'),
  image: picture,
  banner: z.union([z.literal(''), picture]).default(''),
  subject: line(160).default(''),
  email: z.union([z.literal(''), z.string().trim().email('This email is not valid')]).default(''),
  phone: line(30).default(''),
  linkedin: link,
  facebook: link,
  youtube: link,
  specialized_area: lines,
  education_qualification: lines,
  work_experience: lines,
  training_experience: z.object({ years: line(20).default(''), students: line(20).default('') }).default({}),
  details: z.string().trim().max(10000).default(''),
  lifeJourney: z.string().trim().max(10000).default(''),
});
