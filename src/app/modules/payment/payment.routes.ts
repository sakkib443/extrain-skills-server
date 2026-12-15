import express from 'express';
import { PaymentController } from './payment.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { demoOnly, isBkashDemo, isSslDemo } from './demoMode';

const router = express.Router();

// ═══════ bKash Routes ═══════════════════════════════════════
router.post(
  '/bkash/initiate',
  authMiddleware,
  authorize('student'),
  PaymentController.initiate
);

router.post(
  '/bkash/execute',
  authMiddleware,
  PaymentController.execute
);

router.get(
  '/bkash/status/:paymentID',
  authMiddleware,
  PaymentController.status
);

router.post(
  '/bkash/demo-complete',
  demoOnly(isBkashDemo),
  authMiddleware,
  PaymentController.demoComplete
);

// ═══════ SSLCommerz Routes ══════════════════════════════════
// Public: whether the website may offer online payment (yes/no only, never a key)
router.get('/gateways', PaymentController.gateways);

router.post(
  '/sslcommerz/init',
  authMiddleware,
  authorize('student'),
  PaymentController.sslInit
);

// IPN (no auth — SSLCommerz server calls this)
router.post('/sslcommerz/ipn', PaymentController.sslIPN);

// SSLCommerz form-POSTs the buyer's browser to these. Each records the result and sends the buyer
// on to the website. GET too, for a buyer who opens the same address again.
router.post('/sslcommerz/success', PaymentController.sslSuccess);
router.get('/sslcommerz/success', PaymentController.sslSuccess);
router.post('/sslcommerz/fail', PaymentController.sslFail);
router.get('/sslcommerz/fail', PaymentController.sslFail);
router.post('/sslcommerz/cancel', PaymentController.sslCancel);
router.get('/sslcommerz/cancel', PaymentController.sslCancel);

// Stand-in payment page while there are no SSLCommerz keys (development machine only)
router.get('/sslcommerz/demo-gateway', demoOnly(isSslDemo), PaymentController.demoGatewayPage);


// ═══════ Manual Payment ═════════════════════════════════════
router.post(
  '/manual/submit',
  authMiddleware,
  authorize('student'),
  PaymentController.submitManualPayment
);

// ═══════ Free Enrollment ════════════════════════════════════
router.post(
  '/free/enroll',
  authMiddleware,
  authorize('student'),
  PaymentController.enrollFree
);

export const PaymentRoutes = router;
