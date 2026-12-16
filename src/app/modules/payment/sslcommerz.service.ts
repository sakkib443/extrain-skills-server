/* eslint-disable @typescript-eslint/no-explicit-any */
// ─── SSLCommerz Payment Service ──────────────────────────────
// Docs: https://developer.sslcommerz.com/doc/v4/
// Real calls need SSLCOMMERZ_STORE_ID and SSLCOMMERZ_STORE_PASS. On a development machine without
// them, a demo gateway page stands in (see demoGatewayPage in payment.controller).

import config from '../../config';
import { isSslDemo as IS_DEMO, sslConfigured } from './demoMode';

const BASE_URL = config.sslcommerz.is_live
  ? 'https://securepay.sslcommerz.com'
  : 'https://sandbox.sslcommerz.com';

// SSLCommerz sends its results as a form POST, which a Next.js page cannot take. So every result
// comes to this API, which records it and then sends the buyer on to the website.
export const SSL_CALLBACK = `${config.server_url}/api/payment/sslcommerz`;

// ── 1. Init Payment Session ──────────────────────────────────
const initSession = async (payload: {
  amount: number;
  courseId: string;
  courseName: string;
  studentId: string;
  studentName: string;
  studentEmail: string;
  studentPhone?: string;
  invoiceNumber: string;
}) => {
  const {
    amount, courseId, courseName, studentId,
    studentName, studentEmail, studentPhone, invoiceNumber,
  } = payload;

  // Demo mode: the invoice number is the transaction id, as it is with the real gateway
  if (IS_DEMO) {
    return {
      status: 'SUCCESS',
      GatewayPageURL: `${SSL_CALLBACK}/demo-gateway?tran_id=${encodeURIComponent(invoiceNumber)}`,
      sessionkey: `demo_session_${Date.now()}`,
      tran_id: invoiceNumber,
      isDemo: true,
    };
  }

  if (!sslConfigured) throw new Error('Card payment is not available right now');

  // Real SSLCommerz API call
  const formData = new URLSearchParams();
  formData.append('store_id', config.sslcommerz.store_id!);
  formData.append('store_passwd', config.sslcommerz.store_pass!);
  formData.append('total_amount', String(amount));
  formData.append('currency', 'BDT');
  formData.append('tran_id', invoiceNumber);
  formData.append('success_url', `${SSL_CALLBACK}/success`);
  formData.append('fail_url', `${SSL_CALLBACK}/fail`);
  formData.append('cancel_url', `${SSL_CALLBACK}/cancel`);
  formData.append('ipn_url', `${SSL_CALLBACK}/ipn`);
  formData.append('cus_name', studentName);
  formData.append('cus_email', studentEmail);
  formData.append('cus_phone', studentPhone || '01700000000');
  formData.append('cus_add1', 'Dhaka, Bangladesh');
  formData.append('cus_city', 'Dhaka');
  formData.append('cus_country', 'Bangladesh');
  formData.append('shipping_method', 'NO');
  formData.append('product_name', courseName);
  formData.append('product_category', 'Education');
  formData.append('product_profile', 'non-physical-goods');
  formData.append('value_a', courseId);
  formData.append('value_b', studentId);

  // The buyer always gets the same clean message; `gatewayReason` keeps SSLCommerz's own reason
  // for the order history, so the admin can see why the page did not open.
  const refused = (reason: string) =>
    Object.assign(new Error('The payment page could not be opened. Please try again in a moment.'), {
      gatewayReason: reason.replace(/\s+/g, ' ').trim().slice(0, 200),
    });

  // The session endpoint is /gwprocess/v4/api.php. Without api.php the host answers with a web page.
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/gwprocess/v4/api.php`, {
      method: 'POST',
      body: formData,
      // A gateway that does not answer should not keep the buyer waiting on a spinning button
      signal: AbortSignal.timeout(15000),
    });
  } catch (e: any) {
    const why = e?.name === 'TimeoutError' ? 'no answer in 15 seconds' : e?.cause?.code || e?.message || 'network error';
    console.error('[sslcommerz] could not reach the gateway:', why);
    throw refused(`Could not reach SSLCommerz ${config.sslcommerz.is_live ? 'live' : 'sandbox'} (${why})`);
  }

  // api.php always answers JSON, even for wrong keys. Anything else is a firewall or proxy page:
  // log it here and give the buyer a clean message.
  const raw = await response.text();
  let data: any;
  try {
    data = JSON.parse(raw);
  } catch {
    console.error('[sslcommerz] non-JSON session response', {
      status: response.status,
      contentType: response.headers.get('content-type'),
      bodySnippet: raw.slice(0, 300),
    });
    const title = raw.match(/<title>([^<]*)<\/title>/i)?.[1];
    throw refused(`SSLCommerz sent a web page instead of a payment session (HTTP ${response.status}${title ? `: ${title}` : ''}). Usually a firewall block, check SERVER_URL`);
  }
  if (data?.status !== 'SUCCESS' || !data?.GatewayPageURL) {
    console.error('[sslcommerz] session refused:', data?.failedreason || data?.status);
    throw refused(`SSLCommerz refused (${config.sslcommerz.is_live ? 'live' : 'sandbox'} mode): ${data?.failedreason || data?.status || 'no reason given'}`);
  }
  return { ...data, tran_id: invoiceNumber };
};

// ── 2. Validate Transaction ──────────────────────────────────
const validateTransaction = async (valId: string) => {
  if (IS_DEMO) {
    return {
      status: 'VALID',
      tran_id: valId,
      amount: '0',
      store_amount: '0',
      card_type: 'DEMO',
      tran_date: new Date().toISOString(),
      isDemo: true,
    };
  }

  if (!sslConfigured) return { status: 'INVALID', reason: 'SSLCommerz is not configured' };

  const query = new URLSearchParams({
    val_id: valId,
    store_id: config.sslcommerz.store_id!,
    store_passwd: config.sslcommerz.store_pass!,
    format: 'json',
  });
  const response = await fetch(`${BASE_URL}/validator/api/validationserverAPI.php?${query}`);
  const raw = await response.text();
  try {
    return JSON.parse(raw);
  } catch {
    // Without an answer the payment cannot be confirmed: treat it as not valid, so the order stays unpaid
    return { status: 'INVALID', reason: `non-JSON validator response (HTTP ${response.status})` };
  }
};

export const SslcommerzService = {
  initSession,
  validateTransaction,
};
