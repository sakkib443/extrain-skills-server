import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { Batch } from '../batch/batch.model';
import { ownBatch as only } from '../mentor/mentor.access';
import { dropFiles, sendFile } from '../upload/upload';
import { ClassSchedule } from './classSchedule.model';

// "Batch Materials": inside a batch every class is a folder with its name, topics, text, class link,
// recordings and files. A folder is one ClassSchedule record titled "Class 3: Name".

// ── Folders ──────────────────────────────────────────────
const link = z.string().trim().max(2000).regex(/^https?:\/\/\S+$/i, 'Paste the full link (https://…)');
const folderSchema = z.object({
  number: z.number({ required_error: 'Class number is needed' }).int().min(1).max(999),
  name: z.string().trim().max(200).default(''),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date of the class'),
  topic: z.string().trim().max(3000).default(''),
  notes: z.string().trim().max(50000).default(''),
  meetingLink: link.or(z.literal('')).default(''),
  venue: z.string().trim().max(300).default(''),
  recordings: z.array(z.object({ title: z.string().trim().min(1).max(200), url: link.or(z.string().regex(/^\/uploads\/[a-f0-9]{32}\.[a-z0-9]+$/)), addedAt: z.coerce.date().optional() })).max(50).default([]),
  materials: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    fileUrl: link.or(z.string().regex(/^\/api\/classes\/files\/[a-f0-9]{32}\.[a-z0-9]+$/)),
    fileType: z.string().trim().min(1).max(20),
  })).max(100).default([]),
});

const numberOf = (title = '') => Number((title.match(/^Class\s*0*(\d+)/i) || [])[1]) || 0;
const platformOf = (url: string) =>
  !url ? undefined : /zoom\.us/i.test(url) ? 'zoom' : /meet\.google/i.test(url) ? 'meet' : /teams\.(microsoft|live)/i.test(url) ? 'teams' : 'other';

const read = (body: unknown) => {
  const parsed = folderSchema.safeParse(body);
  if (!parsed.success) throw new Error(parsed.error.errors[0].message);
  const { number, name, ...fields } = parsed.data;
  return { number, fields: { ...fields, title: name ? `Class ${number}: ${name}` : `Class ${number}`, meetingPlatform: platformOf(fields.meetingLink), recordingUrl: fields.recordings[0]?.url || '' } };
};
const mustBeFree = async (batchId: Types.ObjectId, number: number, except?: Types.ObjectId) => {
  const others = await ClassSchedule.find({ batchId, isDeleted: false, _id: { $ne: except } }).select('title').lean();
  if (others.some((o) => numberOf(o.title) === number)) throw new Error(`Class ${number} already has a folder in this batch`);
};
const answer = (work: (req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    res.status(200).json({ success: true, data: await work(req) });
  } catch (error) {
    res.status(400).json({ success: false, message: (error as Error).message });
  }
};

const createFolder = answer(async (req) => {
  const batch = await Batch.findOne({ _id: req.params.batchId, isDeleted: false }).populate<{ courseId: { _id: Types.ObjectId; type?: string } }>('courseId', 'type');
  if (!batch) throw new Error('Batch not found');
  const { number, fields } = read(req.body);
  await mustBeFree(batch._id as Types.ObjectId, number);
  return ClassSchedule.create({
    ...fields, batchId: batch._id, courseId: batch.courseId?._id, mentorId: batch.mentorId || undefined,
    type: batch.courseId?.type === 'Offline' ? 'offline' : 'live',
  });
});

const updateFolder = answer(async (req) => {
  const folder = await ClassSchedule.findOne({ _id: req.params.id, isDeleted: false });
  if (!folder) throw new Error('Class folder not found');
  const { number, fields } = read(req.body);
  await mustBeFree(folder.batchId, number, folder._id as Types.ObjectId);
  const before = [...folder.materials.map((m) => m.fileUrl), ...(folder.recordings || []).map((r) => r.url)];
  folder.set(fields);
  await folder.save();
  const kept = new Set([...fields.materials.map((m) => m.fileUrl), ...fields.recordings.map((r) => r.url)]);
  await dropFiles(before.filter((url) => !kept.has(url)));
  return folder;
});

// How many folders, files and recordings each batch has
const countFolders = answer(async () =>
  ClassSchedule.aggregate([
    { $match: { isDeleted: false } },
    { $group: { _id: '$batchId', folders: { $sum: 1 }, files: { $sum: { $size: { $ifNull: ['$materials', []] } } }, recordings: { $sum: { $size: { $ifNull: ['$recordings', []] } } } } },
  ]));

// A mentor works only in the batches they teach; the office works in all of them
const ownBatch = only(async (req) => [
  req.params.batchId || (req.params.id ? (await ClassSchedule.findById(req.params.id).select('batchId'))?.batchId : req.body.batchId),
]);

export const ClassFolder = { sendFile, createFolder, updateFolder, countFolders, ownBatch };
