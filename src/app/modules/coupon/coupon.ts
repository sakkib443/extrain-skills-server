/* eslint-disable @typescript-eslint/no-explicit-any */
import express, { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { Schema, Types, model } from 'mongoose';
import { z } from 'zod';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { Course } from '../courses/course.model';
import { coursePriceOf } from '../payment/coursePrice';

// A coupon takes a set amount of taka off a course's price. It can be typed in the order form, or put on
// by itself ("auto") for everyone who opens the order form. Made and switched off by the office.
export interface ICoupon {
  code: string;
  amount: number; // taka off
  courseIds: Types.ObjectId[]; // none: every course
  autoApply: boolean;
  isActive: boolean;
  expiresAt?: Date;
  maxUses?: number;
  used: number;
  note?: string;
}

const couponSchema = new Schema<ICoupon>(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    amount: { type: Number, required: true, min: 1 },
    courseIds: { type: [Schema.Types.ObjectId], ref: 'Course', default: [] },
    autoApply: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date },
    maxUses: { type: Number, min: 1 },
    used: { type: Number, default: 0 },
    note: { type: String, trim: true },
  },
  { timestamps: true }
);

export const Coupon = model<ICoupon>('Coupon', couponSchema);

const fail = (status: number, message: string) => Object.assign(new Error(message), { status, code: 'coupon' });
const cleanCode = (code: unknown) => String(code || '').trim().toUpperCase().slice(0, 40);

// Can this coupon be used for this course now?
const usable = (coupon: any, courseId: unknown) =>
  coupon.isActive &&
  (!coupon.expiresAt || +new Date(coupon.expiresAt) > Date.now()) &&
  (!coupon.maxUses || coupon.used < coupon.maxUses) &&
  (!coupon.courseIds?.length || coupon.courseIds.some((id: unknown) => String(id) === String(courseId)));

// The coupon put on by itself for a course, if there is one (the biggest, when there are several)
const autoFor = async (courseId: unknown) => {
  const list = await Coupon.find({ autoApply: true, isActive: true }).sort({ amount: -1 }).lean();
  return list.find((c) => usable(c, courseId)) || null;
};

// What the buyer pays for a course: its price, less the coupon typed in or the one put on by itself.
// A typed code that does not work is an error, so the buyer is never charged a price they did not see.
// Always at least 1 taka: a payment page cannot open for nothing.
export const priceWithCoupon = async (course: { _id: unknown; fee?: string; offerPrice?: string }, typed?: unknown) => {
  const price = coursePriceOf(course);
  const code = cleanCode(typed);
  let coupon: any = null;
  if (code) {
    coupon = await Coupon.findOne({ code }).lean();
    if (!coupon || !usable(coupon, course._id)) throw fail(400, 'This coupon code does not work');
  } else {
    coupon = await autoFor(course._id);
  }
  if (!price || !coupon) return { price, discount: 0, amount: price, coupon: '' };
  const discount = Math.min(coupon.amount, price - 1);
  return { price, discount, amount: price - discount, coupon: coupon.code as string };
};

// An order went through with this coupon
export const countCoupon = async (code?: string) => {
  if (code) await Coupon.updateOne({ code }, { $inc: { used: 1 } }).catch(() => {});
};

const findCourse = (courseId: string) =>
  Course.findOne(/^\d+$/.test(courseId) ? { id: Number(courseId) } : { _id: courseId }).select('fee offerPrice').lean().catch(() => null);

const send = (res: Response, run: () => Promise<unknown>) =>
  run()
    .then((data) => res.status(200).json({ success: true, data }))
    .catch((error: any) => res.status(error.status || 400).json({ success: false, message: error.message, code: error.code }));

const couponBody = z.object({
  code: z.string().trim().min(2).max(40).regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, - and _ only'),
  amount: z.number().int().min(1).max(1000000),
  courseIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)).max(100).default([]),
  autoApply: z.boolean().default(false),
  isActive: z.boolean().default(true),
  expiresAt: z.string().datetime({ offset: true }).or(z.literal('')).nullable().optional(),
  maxUses: z.number().int().min(1).nullable().optional(),
  note: z.string().trim().max(200).optional(),
});
const toFields = (body: z.infer<typeof couponBody>) => ({
  ...body,
  code: body.code.toUpperCase(),
  expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
  maxUses: body.maxUses || null,
});
const parse = (body: unknown, partial = false) => {
  const result = (partial ? couponBody.partial() : couponBody).safeParse(body);
  if (!result.success) throw Object.assign(new Error(result.error.errors[0]?.message || 'Check the coupon'), { status: 400 });
  return result.data as z.infer<typeof couponBody>;
};
const taken = (error: any) => {
  if (error?.code === 11000) throw Object.assign(new Error('A coupon with this code already exists'), { status: 409 });
  throw error;
};

export const CouponRoutes = express.Router();
const limit = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many tries. Please try again later.' } });

// Public: the order form. With a code, checks it; without one, gives the coupon put on by itself, if any.
CouponRoutes.post('/check', limit, (req: Request, res: Response) =>
  send(res, async () => {
    const course = await findCourse(String(req.body?.courseId || ''));
    if (!course) throw fail(404, 'Course not found');
    return priceWithCoupon(course, req.body?.code);
  })
);

// The office: make, change, switch off and delete coupons
const office = [authMiddleware, authorize('admin', 'trainingManager')];
CouponRoutes.get('/', ...office, (_req: Request, res: Response) =>
  send(res, () => Coupon.find().sort({ createdAt: -1 }).populate('courseIds', 'title').lean())
);
CouponRoutes.post('/', ...office, (req: Request, res: Response) =>
  send(res, () => Coupon.create(toFields(parse(req.body))).catch(taken))
);
CouponRoutes.patch('/:id', ...office, (req: Request, res: Response) =>
  send(res, async () => {
    const body = parse(req.body, true);
    const fields: Record<string, unknown> = { ...body };
    if (body.code) fields.code = body.code.toUpperCase();
    if ('expiresAt' in body) fields.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if ('maxUses' in body) fields.maxUses = body.maxUses || null;
    const coupon = await Coupon.findByIdAndUpdate(req.params.id, fields, { new: true, runValidators: true }).catch(taken);
    if (!coupon) throw Object.assign(new Error('Coupon not found'), { status: 404 });
    return coupon;
  })
);
CouponRoutes.delete('/:id', ...office, (req: Request, res: Response) =>
  send(res, async () => {
    await Coupon.findByIdAndDelete(req.params.id);
    return null;
  })
);
