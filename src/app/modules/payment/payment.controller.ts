/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { BkashService } from './bkash.service';
import { SSL_CALLBACK, SslcommerzService } from './sslcommerz.service';
import { OrderService } from '../order/order.service';
import { EnrollmentService } from '../enrollment/enrollment.service';
import { getCoursePrice } from './coursePrice';
import { isSslDemo, sslConfigured } from './demoMode';
import { Enrollment } from '../enrollment/enrollment.model';
import config from '../../config';

// ═══════════════════════════════════════════════════════════════
// bKash Payment
// ═══════════════════════════════════════════════════════════════

// ─── Initiate bKash Payment ─────────────────────────────────
const initiate = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { courseId } = req.body;

    if (!courseId) {
      return res.status(400).json({ success: false, message: 'courseId is required' });
    }
    const amount = await getCoursePrice(courseId);

    const invoiceNumber = `INV-${Date.now()}-${Math.random().toString(36).substring(7)}`;

    const result = await BkashService.createPayment({
      amount: amount,
      courseId,
      studentId: user._id,
      invoiceNumber,
    });

    // Create pending enrollment
    try {
      await EnrollmentService.createEnrollment({
        studentId: user._id,
        courseId,
        payment: {
          amount: amount,
          method: 'bkash',
          transactionId: result.paymentID,
        },
      });
    } catch (enrollErr: any) {
      if (!enrollErr.message.includes('Already enrolled')) {
        console.error('Enrollment create error:', enrollErr.message);
      }
    }

    res.status(200).json({
      success: true,
      message: 'Payment initiated',
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Payment initiation failed',
    });
  }
};

// ─── Execute bKash Payment (callback) ────────────────────────
const execute = async (req: Request, res: Response) => {
  try {
    const { paymentID } = req.body;

    if (!paymentID) {
      return res.status(400).json({ success: false, message: 'paymentID is required' });
    }

    const result = await BkashService.executePayment(paymentID);

    if (result.statusCode === '0000' || result.transactionStatus === 'Completed') {
      const trxId = result.trxID || result.paymentID;
      const paid: any = await EnrollmentService.verifyPayment(paymentID, trxId, result.isDemo ? undefined : Number(result.amount));
      if (paid?.studentId && paid?.courseId) await OrderService.markOrdered(String(paid.studentId), String(paid.courseId), 'paid').catch(() => null);

      return res.status(200).json({
        success: true,
        message: 'Payment successful! Course access activated.',
        data: result,
      });
    }

    res.status(400).json({
      success: false,
      message: result.statusMessage || 'Payment execution failed',
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Payment execution failed',
    });
  }
};

// ─── Check bKash Payment Status ──────────────────────────────
const status = async (req: Request, res: Response) => {
  try {
    const { paymentID } = req.params;
    const result = await BkashService.queryPayment(paymentID);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Status check failed',
    });
  }
};

// ─── Demo: Simulate successful payment ───────────────────────
const demoComplete = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { paymentID, courseId } = req.body;

    const trxId = `DEMO_TRX_${Date.now()}`;

    try {
      await EnrollmentService.verifyPayment(paymentID, trxId);
    } catch {
      await EnrollmentService.createEnrollment({
        studentId: user._id,
        courseId,
        payment: {
          amount: await getCoursePrice(courseId),
          method: 'bkash',
          transactionId: trxId,
        },
      });
    }

    await OrderService.markOrdered(String(user._id), String(courseId), 'paid').catch(() => null);
    res.status(200).json({
      success: true,
      message: 'Demo payment completed! Course access activated.',
      data: { paymentID, trxID: trxId, transactionStatus: 'Completed' },
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Demo payment failed',
    });
  }
};

// ═══════════════════════════════════════════════════════════════
// SSLCommerz Payment
// ═══════════════════════════════════════════════════════════════

// ─── Which online payment the website may offer (public) ─────
// Two yes/no answers, never a key. "test" means sandbox or demo: no real money moves.
const gateways = async (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      sslcommerz: {
        available: sslConfigured || isSslDemo,
        test: !(sslConfigured && config.sslcommerz.is_live),
      },
    },
  });
};

// ─── Initiate SSLCommerz Payment ─────────────────────────────
const sslInit = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { courseId } = req.body;

    if (!courseId) {
      return res.status(400).json({ success: false, message: 'courseId is required' });
    }

    // Only the payment page opens here. The order appears once SSLCommerz confirms the money;
    // until then the try is kept under Incomplete Orders.
    const result = await OrderService.payFromAccount(String(user._id), String(courseId), req.body.returnPath);

    res.status(200).json({
      success: true,
      message: 'SSLCommerz session initiated',
      data: result,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'SSLCommerz initiation failed',
    });
  }
};

// ─── Shared: confirm an SSLCommerz payment and open the course ─
// The IPN and the buyer's return both land here. Nothing in the request is trusted: the val_id is
// checked with SSLCommerz's own validator, and the transaction id and amount used are the ones it
// gives back. verifyPayment then refuses any amount below the order's price.
// Returns the paid enrollment, or null when the payment is not confirmed.
const settleSsl = async (fields: any) => {
  const valId = fields?.val_id ? String(fields.val_id) : '';
  if (!valId) return null;

  const validation: any = await SslcommerzService.validateTransaction(valId);
  if (!['VALID', 'VALIDATED'].includes(validation?.status)) {
    console.warn('[sslcommerz] payment not confirmed:', validation?.status, validation?.reason || '');
    return null;
  }
  // A checkout attempt becomes an order only now; a payment that is not one is an older order
  const confirm = async (tranId: string, amount: number | undefined, details: Record<string, unknown>) => {
    const order = await OrderService.settle(tranId, valId, amount, details);
    return order !== undefined ? order : EnrollmentService.verifyPayment(tranId, valId, amount, details);
  };
  if (validation.isDemo) {
    return confirm(String(fields.tran_id), undefined, {
      valId, cardType: 'DEMO-Demo payment', tranDate: new Date().toISOString(), currency: 'BDT',
    });
  }
  // Only what the statement needs; card numbers, even masked, are not kept
  const text = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : String(v).slice(0, 120));
  return confirm(String(validation.tran_id), Number(validation.amount), {
    valId,
    bankTranId: text(validation.bank_tran_id),
    cardType: text(validation.card_type),
    cardBrand: text(validation.card_brand),
    cardIssuer: text(validation.card_issuer),
    tranDate: text(validation.tran_date),
    currency: text(validation.currency_type || validation.currency),
    storeAmount: validation.store_amount !== undefined ? Number(validation.store_amount) : undefined,
    riskLevel: text(validation.risk_title),
  });
};

// A payment page that ended without money is written on the order (never on a paid one), so the
// admin statement shows every try. A failed card or wallet also marks the payment failed.
const noteAttempt = async (tranId: string, type: 'failed' | 'cancelled', reason: unknown) => {
  if (!tranId) return;
  if (await OrderService.noteAttempt(tranId, type, reason).catch(() => false)) return;
  const event: Record<string, unknown> = { type, at: new Date() };
  if (reason) event.reason = String(reason).slice(0, 200);
  await Enrollment.updateOne(
    { 'payment.gatewayData.tranId': tranId, 'payment.status': { $ne: 'paid' } },
    {
      $push: { 'payment.gatewayData.events': event },
      ...(type === 'failed' && { $set: { 'payment.status': 'failed' } }),
    },
  ).catch((e) => console.error('[sslcommerz] could not note the attempt:', e?.message || e));
};

const findByTran = async (tranId: string): Promise<any> => {
  if (!tranId) return null;
  const attempt: any = await OrderService.attemptOf(tranId).catch(() => null);
  if (attempt) return { payment: { amount: attempt.amount, gatewayData: { returnPath: attempt.returnPath } } };
  return Enrollment.findOne({ 'payment.gatewayData.tranId': tranId }).select('payment').lean().catch(() => null);
};

// Only a path on our own website, so the link can never send a buyer somewhere else
const safePath = (path: unknown) => (typeof path === 'string' && /^\/[a-z0-9\-/]*$/i.test(path) ? path : '');

// Where the buyer lands on the website after the payment page
const returnUrl = (status: 'success' | 'failed' | 'cancelled', tranId: string, enrollment?: any, code = '') => {
  const query = new URLSearchParams({ status });
  if (tranId) query.set('ref', tranId);
  if (code) query.set('code', code);
  const back = safePath(enrollment?.payment?.gatewayData?.returnPath);
  if (back) query.set('back', back);
  return `${config.client_url.replace(/\/+$/, '')}/payment/return?${query}`;
};

// A form POST from SSLCommerz, or the same address opened again in the browser
const fieldsOf = (req: Request): any => ({ ...req.query, ...req.body });

// ─── SSLCommerz IPN (server to server) ───────────────────────
// Arrives even when the buyer closes the tab. SSLCommerz retries until it gets a 200.
const sslIPN = async (req: Request, res: Response) => {
  try {
    await settleSsl(req.body);
  } catch (error: any) {
    console.error('SSL IPN error:', error?.message || error);
  }
  res.status(200).json({ success: true }); // Always return 200 for IPN
};

// ─── SSLCommerz Success (the buyer's browser) ────────────────
// Opens the course here too, so the buyer never waits for a slow IPN. Whichever comes first
// does it; the other one changes nothing.
const sslSuccess = async (req: Request, res: Response) => {
  const fields = fieldsOf(req);
  const tranId = String(fields.tran_id || '');
  try {
    const enrollment: any = await settleSsl(fields);
    if (enrollment) {
      const ref = enrollment.payment?.gatewayData?.tranId || tranId;
      // A new account made by this order: a one-time code logs the buyer in on the next page
      const code = await OrderService.issueLoginCode(ref).catch(() => '');
      return res.redirect(303, returnUrl('success', ref, enrollment, code));
    }
  } catch (error: any) {
    console.error('SSL success error:', error?.message || error);
  }
  return res.redirect(303, returnUrl('failed', tranId, await findByTran(tranId)));
};

// ─── SSLCommerz Fail / Cancel (the buyer's browser) ──────────
// The order stays pending, so the buyer can simply try again.
const sslFail = async (req: Request, res: Response) => {
  const fields = fieldsOf(req);
  const tranId = String(fields.tran_id || '');
  await noteAttempt(tranId, 'failed', fields.error || fields.failedreason);
  res.redirect(303, returnUrl('failed', tranId, await findByTran(tranId)));
};

const sslCancel = async (req: Request, res: Response) => {
  const tranId = String(fieldsOf(req).tran_id || '');
  await noteAttempt(tranId, 'cancelled', '');
  res.redirect(303, returnUrl('cancelled', tranId, await findByTran(tranId)));
};

// ─── Demo payment page (development machine only) ────────────
// Stands in for SSLCommerz while there are no keys. Its buttons send the same form POSTs the real
// gateway sends, so the whole round trip can be tried locally.
const demoGatewayPage = async (req: Request, res: Response) => {
  const tranId = String(req.query.tran_id || '').replace(/[^\w-]/g, '');
  const enrollment: any = await findByTran(tranId);
  const amount = Number(enrollment?.payment?.amount || 0).toLocaleString('en-US');
  const button = (path: string, label: string, color: string, extra = '') => `
    <form method="post" action="${SSL_CALLBACK}/${path}">
      <input type="hidden" name="tran_id" value="${tranId}">${extra}
      <button style="width:100%;padding:12px;border:0;border-radius:6px;background:${color};color:#fff;font:600 16px system-ui;cursor:pointer">${label}</button>
    </form>`;
  // Like the real SSLCommerz page, its buttons post here and the answer sends the buyer back to the
  // website, so the website must be an allowed form target (the default policy allows only this server)
  const site = new URL(config.client_url).origin;
  res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; form-action 'self' ${site}; frame-ancestors 'none'`);
  res.type('html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Demo payment</title></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#eef2f7;font:15px system-ui;color:#1f2937">
  <main style="width:min(380px,92vw);background:#fff;border-radius:8px;box-shadow:0 10px 30px #0002;padding:24px;display:grid;gap:12px">
    <p style="margin:0;font-weight:700;color:#1d4ed8">SSLCommerz — demo</p>
    <p style="margin:0;color:#6b7280">No real money. This page only exists on a development machine without SSLCommerz keys.</p>
    <p style="margin:0;font-size:32px;font-weight:700">৳${amount}</p>
    <p style="margin:0 0 6px;color:#6b7280;word-break:break-all">${tranId || 'no transaction'}</p>
    ${button('success', 'Pay (success)', '#16a34a', `<input type="hidden" name="val_id" value="DEMO_VAL_${Date.now()}"><input type="hidden" name="status" value="VALID">`)}
    ${button('fail', 'Fail the payment', '#dc2626', '<input type="hidden" name="status" value="FAILED">')}
    ${button('cancel', 'Cancel', '#6b7280', '<input type="hidden" name="status" value="CANCELLED">')}
  </main>
</body></html>`);
};

// ═══════════════════════════════════════════════════════════════
// Manual Payment (Bank Transfer)
// ═══════════════════════════════════════════════════════════════

// ─── Submit Manual Payment ───────────────────────────────────
const submitManualPayment = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { courseId, bankName, transactionId, senderNumber, notes } = req.body;

    if (!courseId || !transactionId) {
      return res.status(400).json({
        success: false,
        message: 'courseId and transactionId are required',
      });
    }
    const amount = await getCoursePrice(courseId);

    const enrollment = await EnrollmentService.createEnrollment({
      studentId: user._id,
      courseId,
      payment: {
        amount: amount,
        method: 'manual',
        transactionId: transactionId,
      },
    });

    // Store extra info in gatewayData
    if (enrollment) {
      const { Enrollment } = await import('../enrollment/enrollment.model');
      await Enrollment.findByIdAndUpdate(enrollment._id, {
        'payment.gatewayData': {
          bankName,
          senderNumber,
          notes,
          submittedAt: new Date(),
        },
      });
    }

    await OrderService.markOrdered(String(user._id), String(courseId), 'ordered').catch(() => null);
    res.status(200).json({
      success: true,
      message: 'Manual payment submitted. Awaiting admin verification.',
      data: enrollment,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Manual payment submission failed',
    });
  }
};

// ─── Free Course Enrollment ──────────────────────────────────
const enrollFree = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const { courseId } = req.body;

    if (!courseId) {
      return res.status(400).json({ success: false, message: 'courseId is required' });
    }

    const enrollment = await EnrollmentService.createEnrollment({
      studentId: user._id,
      courseId,
      payment: {
        amount: 0,
        method: 'free',
      },
    });

    res.status(200).json({
      success: true,
      message: 'Successfully enrolled in free course!',
      data: enrollment,
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      message: error.message || 'Free enrollment failed',
    });
  }
};

export const PaymentController = {
  // bKash
  initiate,
  execute,
  status,
  demoComplete,
  // SSLCommerz
  gateways,
  sslInit,
  sslIPN,
  sslSuccess,
  sslFail,
  sslCancel,
  demoGatewayPage,
  // Manual
  submitManualPayment,
  // Free
  enrollFree,
};
