import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max).optional().default('');

// Sent while the form is being typed: anything may still be missing
export const captureValidationSchema = z.object({
  body: z.object({
    key: z.string().trim().min(8).max(64),
    name: text(100),
    phone: text(30),
    email: text(120),
    location: text(200),
    courseId: text(40),
  }),
});

// Sent with the order button: everything is needed
const orderBody = z.object({
  key: text(64),
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(11).max(30),
  email: z.string().trim().email().max(120),
  location: z.string().trim().min(1).max(200),
  courseId: z.string().trim().min(1).max(40),
  coupon: text(40),
});

export const placeValidationSchema = z.object({ body: orderBody });

// Paying online: also the price the page showed, and the page to come back to afterwards
export const payValidationSchema = z.object({
  body: orderBody.extend({
    amount: z.number().int().positive(),
    returnPath: z.string().trim().max(120).regex(/^\/[a-zA-Z0-9\-/]*$/).optional(),
  }),
});
