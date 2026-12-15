import { Schema, model } from 'mongoose';

// A checkout form somebody started. It stays "incomplete" until the order is placed.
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
}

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
  },
  { timestamps: true }
);

export const OrderLead = model<IOrderLead>('OrderLead', orderLeadSchema);
