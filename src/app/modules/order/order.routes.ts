/* eslint-disable @typescript-eslint/no-explicit-any */
import express, { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import validateRequest from '../../middlewares/validateRequest';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { captureValidationSchema, placeValidationSchema } from './order.validation';
import { OrderService } from './order.service';

const router = express.Router();
const limit = (max: number) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many requests. Please try again later.' } });

const send = (res: Response, run: () => Promise<unknown>, created = 200) =>
  run()
    .then(data => res.status(created).json({ success: true, data }))
    .catch((error: any) => res.status(error.status || 500).json({ success: false, message: error.message }));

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

// Names and phone numbers: admins only
router.use(authMiddleware, authorize('admin', 'trainingManager'));
router.get('/leads', (req: Request, res: Response) => send(res, () => OrderService.list(String(req.query.status || 'incomplete'))));
router.delete('/leads/:id', (req: Request, res: Response) => send(res, () => OrderService.remove(req.params.id)));

export const OrderRoutes = router;
