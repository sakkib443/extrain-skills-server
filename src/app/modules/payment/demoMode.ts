import { NextFunction, Request, Response } from 'express';
import config from '../../config';

// Demo payments activate a course without any money, so they only exist on a development machine
// (NODE_ENV=development) and only while the gateway has no real keys.
const isDevelopment = process.env.NODE_ENV === 'development';

const noKey = (key?: string) => !key || key === 'demo';

export const isBkashDemo = isDevelopment && noKey(config.bkash.app_key);
export const isSslDemo = isDevelopment && noKey(config.sslcommerz.store_id);

// Without keys and outside development the gateway is simply unavailable
export const assertGatewayReady = (name: string, key: string | undefined, isDemo: boolean) => {
  if (!isDemo && noKey(key)) throw new Error(`${name} payment is not available right now`);
};

export const demoOnly = (isDemo: boolean) => (_req: Request, res: Response, next: NextFunction) => {
  if (!isDemo) return res.status(404).json({ success: false, message: 'Not found' });
  next();
};
