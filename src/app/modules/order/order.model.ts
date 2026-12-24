import { Schema, model } from 'mongoose';

// One go at the checkout: the form being filled in, or a visit to the payment page.
// outcome: empty while it is still open or was simply left; otherwise how it ended.
export interface IOrderAttempt {
  kind: 'form' | 'payment';
  at: Date;
  seenAt?: Date;
  endedAt?: Date;
  outcome?: 'cancelled' | 'failed' | 'paid' | 'ordered';
  reason?: string;
  source?: 'landing' | 'course-page' | 'checkout';
  // A payment try
  tranId?: string;
  amount?: number;
  courseRef?: string; // the course's _id
  courseTitle?: string;
  returnPath?: string;
  coupon?: string; // the coupon code used, if any
  // Filled in once the money is in
  userId?: string;
  enrollmentId?: string;
  accountCreated?: boolean;
  claimed?: boolean; // one of the IPN or the buyer's return is opening the course
  loginCodeHash?: string;
  loginCodeExpires?: Date;
  loginUsed?: boolean;
}

// A checkout somebody started. It stays "incomplete" until the order is placed or paid; every
// unfinished go at it stays in attempts, so the admin sees how many times a person came close.
export interface IOrderLead {
  key: string;
  name?: string;
  phone?: string;
  email?: string;
  location?: string;
  courseId?: string;
  courseTitle?: string;
  status: 'incomplete' | 'completed';
  completedAt?: Date;
  attempts: IOrderAttempt[];
}

const attemptSchema = new Schema<IOrderAttempt>(
  {
    kind: { type: String, enum: ['form', 'payment'], required: true },
    at: { type: Date, required: true },
    seenAt: { type: Date },
    endedAt: { type: Date },
    outcome: { type: String, enum: ['cancelled', 'failed', 'paid', 'ordered'] },
    reason: { type: String },
    source: { type: String, enum: ['landing', 'course-page', 'checkout'] },
    tranId: { type: String },
    amount: { type: Number },
    courseRef: { type: String },
    courseTitle: { type: String },
    returnPath: { type: String },
    coupon: { type: String },
    userId: { type: String },
    enrollmentId: { type: String },
    accountCreated: { type: Boolean },
    claimed: { type: Boolean },
    loginCodeHash: { type: String },
    loginCodeExpires: { type: Date },
    loginUsed: { type: Boolean },
  },
  { _id: false }
);

const orderLeadSchema = new Schema<IOrderLead>(
  {
    key: { type: String, required: true, index: true },
    name: { type: String, default: '' },
    phone: { type: String, default: '', index: true },
    email: { type: String, default: '' },
    location: { type: String, default: '' },
    courseId: { type: String, default: '' },
    courseTitle: { type: String, default: '' },
    status: { type: String, enum: ['incomplete', 'completed'], default: 'incomplete', index: true },
    completedAt: { type: Date },
    attempts: { type: [attemptSchema], default: [] },
  },
  { timestamps: true }
);

orderLeadSchema.index({ 'attempts.tranId': 1 });

export const OrderLead = model<IOrderLead>('OrderLead', orderLeadSchema);
