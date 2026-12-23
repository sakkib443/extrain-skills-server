import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import config from '../../config';
import { authMiddleware, authorize, optionalAuth } from '../../middlewares/auth';
import { mayWatch } from '../lesson/access';

// Everything uploaded on the website is kept on our own hosting, in the database (GridFS): the live server runs in a
// container whose own disk is emptied on every deploy. A file comes up in small parts, so a long video on a slow line
// never runs into a time limit: PUT /:id/:part for each part, then POST /:id/finish joins them.
const PART_MB = 8;
const KINDS = {
  image: { types: /^(png|jpe?g|webp|gif)$/, maxMb: 10, path: '/uploads/', wrong: 'Choose a JPG, PNG, WEBP or GIF picture.' },
  video: { types: /^(mp4|webm|mov)$/, maxMb: 1024, path: '/uploads/', wrong: 'Choose an MP4, WEBM or MOV video.' },
  file: {
    types: /^(pdf|pptx?|docx?|xlsx?|csv|txt|zip|rar|png|jpe?g|webp|gif)$/, maxMb: 50, path: '/api/classes/files/',
    wrong: 'This file type is not allowed. Use PDF, Word, PowerPoint, Excel, ZIP or a picture.',
  },
};
const MIME: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
};
// What a picture really starts with, whatever its name says
const isPicture = (b: Buffer) =>
  b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
  b.toString('latin1', 0, 4) === 'GIF8' || (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP');

const bucket = (name: string) => new mongoose.mongo.GridFSBucket(mongoose.connection.db as never, { bucketName: name });
const files = () => bucket('classFiles');
const parts = () => bucket('uploadParts');

const ID = /^[a-f0-9]{32}$/;
const prefixOf = (req: Request) => `${(req as unknown as { user: { _id: string } }).user._id}/${req.params.id}/`;
const refuse = (res: Response, message: string) => res.status(400).json({ success: false, message });
const deleteParts = async (filter: object) => {
  for (const part of await parts().find(filter as never).toArray()) await parts().delete(part._id);
};

const savePart = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const number = Number(req.params.part);
    if (!ID.test(req.params.id) || !Number.isInteger(number) || number < 0 || number >= (KINDS.video.maxMb / PART_MB)) return refuse(res, 'The upload is not valid');
    if (!Buffer.isBuffer(req.body) || !req.body.length) return refuse(res, 'No file uploaded');
    const name = prefixOf(req) + number;
    await deleteParts({ filename: name }); // sent again after a lost connection
    await new Promise((resolve, reject) => {
      parts().openUploadStream(name).on('error', reject).on('finish', resolve).end(req.body);
    });
    return res.status(200).json({ success: true });
  } catch (error) {
    return next(error);
  }
};

const finishSchema = z.object({ kind: z.enum(['image', 'video', 'file']), name: z.string().trim().min(1).max(300), parts: z.number().int().min(1).max(KINDS.video.maxMb / PART_MB) });

const finish = async (req: Request, res: Response, next: NextFunction) => {
  const body = finishSchema.safeParse(req.body);
  if (!ID.test(req.params.id) || !body.success) return refuse(res, 'The upload is not valid');
  const { kind, name, parts: count } = body.data;
  const prefix = prefixOf(req);
  const mine = { filename: { $in: Array.from({ length: count }, (_, i) => prefix + i) } };
  try {
    const rule = KINDS[kind];
    const ext = (name.split('.').pop() || '').toLowerCase();
    const list = await parts().find(mine).toArray();
    const size = list.reduce((sum, part) => sum + part.length, 0);
    const problem = list.length !== count ? 'The upload was cut off. Try again.' : !rule.types.test(ext) ? rule.wrong : size > rule.maxMb * 1024 * 1024 ? `The file is too big. The limit is ${rule.maxMb} MB.` : '';
    if (problem) {
      await deleteParts(mine);
      return refuse(res, problem);
    }
    const key = `${crypto.randomBytes(16).toString('hex')}.${ext}`; // the address cannot be guessed
    const out = files().openUploadStream(key, { metadata: { name } });
    const done = new Promise((resolve, reject) => out.on('error', reject).on('finish', resolve));
    done.catch(() => {}); // reported below
    try {
      let first = true;
      for (let i = 0; i < count; i++) {
        for await (const piece of parts().openDownloadStreamByName(prefix + i)) {
          if (first && kind === 'image' && !isPicture(piece as Buffer)) throw Object.assign(new Error(rule.wrong), { mine: true });
          first = false;
          if (!out.write(piece)) await Promise.race([new Promise((resolve) => out.once('drain', resolve)), done]);
        }
      }
      out.end();
      await done;
    } catch (error) {
      await out.abort().catch(() => {});
      if ((error as { mine?: boolean }).mine) {
        await deleteParts(mine);
        return refuse(res, rule.wrong);
      }
      throw error;
    }
    await deleteParts(mine);
    // Parts of uploads that were given up
    await deleteParts({ uploadDate: { $lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } });
    return res.status(200).json({ success: true, data: { url: rule.path + key, name, type: ext, size } });
  } catch (error) {
    return next(error);
  }
};

// A video plays only with a pass from /api/uploads/watch, made for one person and one video and good for a few hours.
// It is never offered as a download, never kept by the browser, and comes in small pieces, so its address alone is useless.
const VIDEO = /\.(mp4|webm|mov)$/;
const PASS_HOURS = 4;
const PIECE = 4 * 1024 * 1024;
const signPass = (key: string, until: number, who: string) =>
  crypto.createHmac('sha256', `${config.jwt.access_secret}:video`).update(`${key}.${until}.${who}`).digest('base64url').slice(0, 32);
const passOk = (key: string, pass: unknown) => {
  const [until, who, sign] = String(pass || '').split('.');
  if (!until || !who || !sign || Number(until) < Date.now() / 1000) return false;
  const good = Buffer.from(signPass(key, Number(until), who));
  const given = Buffer.from(sign);
  return good.length === given.length && crypto.timingSafeEqual(good, given);
};

const watch = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const url = String(req.query.url || '');
    const key = /^\/uploads\/([a-f0-9]{32}\.(?:mp4|webm|mov))$/.exec(url)?.[1];
    if (!key) return refuse(res, 'This is not one of our videos');
    const user = (req as unknown as { user?: { _id: string; role: string } }).user;
    if (!(await mayWatch(user, url))) return res.status(403).json({ success: false, message: 'This video is for the students of its course' });
    const until = Math.floor(Date.now() / 1000) + PASS_HOURS * 3600;
    const who = user ? String(user._id) : 'guest';
    return res.status(200).json({ success: true, data: { url: `${url}?t=${until}.${who}.${signPass(key, until, who)}`, until } });
  } catch (error) {
    return next(error);
  }
};

// `?download` saves the file instead of showing it. Answers ranges, so a video can be moved forward and back.
const send = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const key = String(req.params.key);
    const [file] = await files().find({ filename: key }).limit(1).toArray();
    if (!file) return res.status(404).json({ success: false, message: 'File not found' });
    const type = MIME[key.split('.').pop() || ''];
    const video = VIDEO.test(key);
    if (video && !passOk(key, req.query.t)) return res.status(403).json({ success: false, message: 'Open this video from its class page' });
    const name = encodeURIComponent(String(file.metadata?.name || key)).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);
    res.set({
      'Content-Type': type || 'application/octet-stream',
      'Content-Disposition': `${type && (video || !('download' in req.query)) ? 'inline' : 'attachment'}; filename*=UTF-8''${name}`,
      // A file never changes: another upload gets another address
      'Cache-Control': video ? 'private, no-store' : `${req.baseUrl === '/uploads' ? 'public' : 'private'}, max-age=31536000, immutable`,
      'Accept-Ranges': 'bytes',
      // The website (another address) shows these inside its own pages
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    res.removeHeader('X-Frame-Options');
    res.removeHeader('Content-Security-Policy');

    let [start, end] = [0, file.length - 1];
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range && (range[1] || range[2])) {
      if (range[1]) [start, end] = [Number(range[1]), range[2] ? Math.min(Number(range[2]), end) : end];
      else start = Math.max(0, file.length - Number(range[2]));
      if (start > end) return res.status(416).set('Content-Range', `bytes */${file.length}`).end();
    }
    // A video always comes in pieces of a few megabytes; the player asks for the next one as it plays
    if (video) end = Math.min(end, start + PIECE - 1);
    if (video || (range && (range[1] || range[2]))) res.status(206).set('Content-Range', `bytes ${start}-${end}/${file.length}`);
    res.set('Content-Length', String(end - start + 1));
    if (req.method === 'HEAD') return res.end();
    const stream = files().openDownloadStream(file._id, { start, end: end + 1 });
    res.on('close', () => stream.destroy()); // the visitor left or moved the video
    return stream.on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    return next(error);
  }
};

// Deletes uploaded files by their addresses; links to other sites are left alone
export const dropFiles = async (urls: string[]) => {
  const keys = urls.map((url) => /^\/(?:uploads|api\/classes\/files)\/([a-f0-9]{32}\.[a-z0-9]+)$/.exec(url)?.[1]).filter(Boolean);
  for (const file of await files().find({ filename: { $in: keys as string[] } }).toArray()) await files().delete(file._id);
};
export const sendFile = send;

const staff = [authMiddleware, authorize('admin', 'trainingManager', 'mentor')];
export const UploadRoutes = express.Router();
UploadRoutes.put('/:id/:part', ...staff, express.raw({ type: () => true, limit: `${PART_MB}mb` }), savePart);
UploadRoutes.post('/:id/finish', ...staff, finish);
UploadRoutes.get('/watch', optionalAuth, watch);

export const FileRoutes = express.Router();
FileRoutes.get('/:key', send);
