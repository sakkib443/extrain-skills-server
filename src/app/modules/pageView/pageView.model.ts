import { Schema, model } from 'mongoose';

// One visit to a page by one device. Opening the page again within 30 minutes is the same visit
// (`hits` goes up); after that it is a new visit. No name, phone or IP is kept: a device is only a
// random id that its browser made up.
export interface IPageVisit {
  page: string;
  visitorId: string;
  device: 'mobile' | 'tablet' | 'desktop';
  os: 'android' | 'ios' | 'windows' | 'mac' | 'linux' | 'other';
  source: string;
  at: Date;
  lastAt: Date;
  hits: number;
}

const pageVisitSchema = new Schema<IPageVisit>(
  {
    page: { type: String, required: true },
    visitorId: { type: String, required: true },
    device: { type: String, enum: ['mobile', 'tablet', 'desktop'], default: 'desktop' },
    os: { type: String, enum: ['android', 'ios', 'windows', 'mac', 'linux', 'other'], default: 'other' },
    source: { type: String, default: 'direct' },
    at: { type: Date, required: true },
    lastAt: { type: Date, required: true },
    hits: { type: Number, default: 1 },
  },
  { versionKey: false },
);

pageVisitSchema.index({ page: 1, at: -1 });
pageVisitSchema.index({ page: 1, visitorId: 1, lastAt: -1 });

export const PageVisit = model<IPageVisit>('PageVisit', pageVisitSchema);
