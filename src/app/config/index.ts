import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(process.cwd(), '.env') });

export default {
  port: process.env.PORT || 5000,
  database_url: process.env.DATABASE_URL,
  bcrypt_salt_rounds: process.env.BCRYPT_SALT_ROUNDS || '12',

  // JWT
  jwt: {
    access_secret: process.env.JWT_ACCESS_SECRET as string,
    // A login lasts a year and starts again from each dashboard visit (see /auth/me), so nobody in use
    // is signed out. Set here, not from the server's settings, so an old short setting cannot cut it.
    access_expires_in: '365d',
    refresh_secret: process.env.JWT_REFRESH_SECRET as string,
    refresh_expires_in: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  },

  // Cloudinary
  cloudinary: {
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  },

  // SSLCommerz
  sslcommerz: {
    store_id: process.env.SSLCOMMERZ_STORE_ID,
    store_pass: process.env.SSLCOMMERZ_STORE_PASS,
    is_live: process.env.SSLCOMMERZ_IS_LIVE === 'true',
  },

  // bKash
  bkash: {
    app_key: process.env.BKASH_APP_KEY,
    app_secret: process.env.BKASH_APP_SECRET,
    username: process.env.BKASH_USERNAME,
    password: process.env.BKASH_PASSWORD,
    grant_token_url: process.env.BKASH_GRANT_TOKEN_URL,
  },

  // Email
  email: {
    sendgrid_api_key: process.env.SENDGRID_API_KEY,
    from_email: process.env.FROM_EMAIL || 'noreply@extrainweb.com',
    from_name: process.env.FROM_NAME || 'Extrain Skills',
  },

  // SMS
  sms: {
    api_key: process.env.BULKSMS_API_KEY,
    sender_id: process.env.BULKSMS_SENDER_ID || 'Extrain',
  },

  // Client
  client_url: process.env.CLIENT_URL || 'http://localhost:3000',

  // Where SSLCommerz posts its results. It must be a real domain (its firewall turns away addresses
  // with a raw IP in them); the website forwards /api/payment/sslcommerz/* here, so the website's
  // address works.
  server_url: (process.env.SERVER_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, ''),
};
