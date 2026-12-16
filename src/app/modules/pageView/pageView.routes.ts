/* eslint-disable @typescript-eslint/no-explicit-any */
import express, { Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { PageViewService } from './pageView.service';

const router = express.Router();

const send = (res: Response, run: () => Promise<unknown>) =>
  run()
    .then((data) => res.status(200).json({ success: true, data }))
    .catch((error: any) => res.status(error.status || 500).json({ success: false, message: error.message }));

// Public: the page tells the server it was opened (a random device id, no personal details)
router.post(
  '/',
  rateLimit({ windowMs: 15 * 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false, message: { success: false, message: 'Too many requests' } }),
  (req: Request, res: Response) => send(res, () => PageViewService.record(req.body || {}, String(req.headers['user-agent'] || ''))),
);

// Admins: the numbers
router.get('/summary', authMiddleware, authorize('admin', 'trainingManager'), (req: Request, res: Response) =>
  send(res, () => PageViewService.summary(String(req.query.page || '/earn-with-ai-video-editing'), Number(req.query.days) || 30)),
);

// Admins: the dashboard's card
router.get('/overview', authMiddleware, authorize('admin', 'trainingManager'), (req: Request, res: Response) =>
  send(res, () => PageViewService.overview(String(req.query.page || '/earn-with-ai-video-editing'))),
);

export const PageViewRoutes = router;
