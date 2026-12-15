import { NextFunction, Request, Response } from 'express';
import config from '../../config';

// Demo payments activate a course without any money, so they only exist on a development machine
// (NODE_ENV=development) and only while the gateway has no real keys.
const isDevelopment = process.env.NODE_ENV === 'development';

const noKey = (key?: string) => !key?.trim() || key.trim().toLowerCase() === 'demo';

// SSLCommerz cannot make a single real call without both the store id and its password
export const sslConfigured = !noKey(config.sslcommerz.store_id) && !noKey(config.sslcommerz.store_pass);

export const isBkashDemo = isDevelopment && noKey(config.bkash.app_key);
export const isSslDemo = isDevelopment && !sslConfigured;

// Only one of the two SSLCommerz keys set: say so when the server starts, not to a buyer at checkout
if (!sslConfigured && !(noKey(config.sslcommerz.store_id) && noKey(config.sslcommerz.store_pass))) {
  console.warn('[payment] SSLCommerz needs both SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASS. Online payment stays off.');
}

// Without keys and outside development the gateway is simply unavailable
export const assertGatewayReady = (name: string, key: string | undefined, isDemo: boolean) => {
  if (!isDemo && noKey(key)) throw new Error(`${name} payment is not available right now`);
};

export const demoOnly = (isDemo: boolean) => (_req: Request, res: Response, next: NextFunction) => {
  if (!isDemo) return res.status(404).json({ success: false, message: 'Not found' });
  next();
};
