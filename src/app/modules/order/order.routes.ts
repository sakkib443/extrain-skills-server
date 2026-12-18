/* eslint-disable @typescript-eslint/no-explicit-any */
import express, { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import validateRequest from '../../middlewares/validateRequest';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { captureValidationSchema, payValidationSchema, placeValidationSchema } from './order.validation';
import { OrderService } from './order.service';

const router = express.Router();
const limit = (max: number) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many requests. Please try again later.' } });

const send = (res: Response, run: () => Promise<unknown>, created = 200) =>
  run()
    .then(data => res.status(created).json({ success: true, data }))
    .catch((error: any) =>
      res.status(error.status || 500).json({ success: false, message: error.message, code: error.code, data: error.data })
    );

// Public: the landing page saves the form while it is being filled in
router.post('/capture', limit(120), validateRequest(captureValidationSchema), (req: Request, res: Response) =>
  send(res, async () => {
    await OrderService.capture(req.body);
    return null;
  })
);

// Public: the order button. Also opens the student account.
router.post('/place', limit(20), validateRequest(placeValidationSchema), (req: Request, res: Response) =>
  send(res, () => OrderService.place(req.body), 201)
);

// Public: the order button with online payment. Places the order, then answers with the SSLCommerz page.
router.post('/pay', limit(20), validateRequest(payValidationSchema), (req: Request, res: Response) =>
  send(res, () => OrderService.payOnline(req.body), 201)
);

// Public: the page after the payment. Shows the order (no names or numbers) by its SSLCommerz id.
router.get('/receipt/:ref', limit(120), (req: Request, res: Response) => send(res, () => OrderService.receipt(String(req.params.ref))));

// Public: logs in the buyer whose account the paid order just opened, with the one-time code from
// the payment's return address
router.post('/session', limit(20), (req: Request, res: Response) =>
  send(res, () => OrderService.claimSession(String(req.body?.ref || ''), String(req.body?.code || '')))
);

// A logged-in student opened the checkout page: kept under Incomplete Orders until the order is in
router.post('/checkout-start', limit(60), authMiddleware, authorize('student'), (req: Request, res: Response) =>
  send(res, () => OrderService.checkoutStart(String((req as any).user._id), String(req.body?.courseId || '')))
);

// Names and phone numbers: admins only
router.use(authMiddleware, authorize('admin', 'trainingManager'));
router.get('/leads', (_req: Request, res: Response) => send(res, () => OrderService.list()));
router.delete('/leads/:id', (req: Request, res: Response) => send(res, () => OrderService.remove(req.params.id)));

export const OrderRoutes = router;
