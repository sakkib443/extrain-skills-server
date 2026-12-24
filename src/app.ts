import cors, { CorsOptions } from 'cors';
import express, { Application, Request, Response } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import mongoSanitize from 'express-mongo-sanitize';

import { UserRoutes } from './app/modules/user/user.route';
import { StudentRoutes } from './app/modules/student/student.route';
import { MentorRoutes } from './app/modules/mentor/mentor.routes';
import { CourseRoutes } from './app/modules/courses/course.routes';
import { CategoryRoutes } from './app/modules/courseCategory/courseCategory.routes';
import { AuthRoutes } from './app/modules/auth/auth.routes';
import { CertificateRoutes } from './app/modules/certificate/certificate.routes';
import { BatchRoutes } from './app/modules/batch/batch.routes';
import { BlogRoutes } from './app/modules/blog/blog.routes';
import { ContactRoutes } from './app/modules/contact/contact.routes';
import { SettingsRoutes } from './app/modules/settings/settings.routes';
import { PartnerRoutes } from './app/modules/partner/partner.routes';
import { SeminarRoutes } from './app/modules/seminar/seminar.routes';
import { ModuleRoutes } from './app/modules/courseModule/courseModule.routes';
import { LessonRoutes } from './app/modules/lesson/lesson.routes';
import { EnrollmentRoutes } from './app/modules/enrollment/enrollment.routes';
import { PaymentRoutes } from './app/modules/payment/payment.routes';
import { InvoiceRoutes } from './app/modules/invoice/invoice.routes';
import { InstallmentRoutes } from './app/modules/installment/installment.routes';
import { ClassScheduleRoutes } from './app/modules/classSchedule/classSchedule.routes';
import { AttendanceRoutes } from './app/modules/attendance/attendance.routes';
import { ExamRoutes } from './app/modules/exam/exam.routes';
import { AssignmentRoutes } from './app/modules/assignment/assignment.routes';
import { AnalyticsRoutes } from './app/modules/analytics/analytics.routes';
import { NotificationRoutes } from './app/modules/notification/notification.routes';
import { OrderRoutes } from './app/modules/order/order.routes';
import { CouponRoutes } from './app/modules/coupon/coupon';
import { FileRoutes, UploadRoutes } from './app/modules/upload/upload';
import { PageViewRoutes } from './app/modules/pageView/pageView.routes';
import { ChatbotRoutes } from './app/modules/chatbot/chatbot.routes';
import globalErrorHandler from './app/middlewares/globalErrorHandler';

const app: Application = express();

// Live, the API sits behind one proxy (Coolify's). Trust that one hop, so each visitor is
// known by their own IP: the request limits then count per visitor, not for everyone at once.
// Only the address the proxy adds is used, so a visitor cannot pick their IP by sending the header.
app.set('trust proxy', 1);

// ✅ Security: Helmet (HTTP headers)
app.use(helmet());

// ✅ Security: CORS
const corsOptions: CorsOptions = {
  origin: [
    'http://localhost:3000',
    'http://localhost:5005',
    'https://extrainweb.com',
    'https://www.extrainweb.com',
    // The academy website itself: without it the browser blocks every API call from the site
    'https://extrainskills.com',
    'https://www.extrainskills.com',
    /\.vercel\.app$/,
    // The deployed site's own address(es), comma separated, from the server settings
    ...String(process.env.CLIENT_URL || '').split(',').map(url => url.trim().replace(/\/$/, '')).filter(Boolean),
  ],
  methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
  // Browsers remember this check for a while instead of asking before every API call (Chrome keeps it up to 2 hours)
  maxAge: 86400,
  credentials: true,
};
app.use(cors(corsOptions));

// On the developer's own computer every page, tab and test counts as one visitor, so the limits
// would lock the developer out. They are off only there; a visitor from anywhere else is still counted.
const isLocalDev = (req: Request) =>
  process.env.NODE_ENV === 'development' && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip || '');

// ✅ Security: Rate Limiting (global — 500 req per 15min per IP)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  skip: isLocalDev,
  max: 500, // increase for dev — reduce to 100 in production
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please try again later.' },
});
app.use('/api', globalLimiter);

// Uploaded pictures and videos. Outside /api, so a page full of pictures does not use up a visitor's requests
app.use('/uploads', FileRoutes);

// ✅ Security: Auth Rate Limiting (stricter — failed attempts per 15min)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  skip: isLocalDev,
  max: 50, // dev-friendly; reduce to ~10 in production
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true, // only count failed logins toward the limit
  message: { success: false, message: 'Too many login attempts. Please try again after 15 minutes.' },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// ✅ Parsers
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// ✅ Security: NoSQL Injection Prevention
app.use(mongoSanitize());

// ─── Application Routes ─────────────────────────────────────
app.use('/api/user', UserRoutes);
app.use('/api/auth', AuthRoutes);
app.use('/api/students', StudentRoutes);
app.use('/api/mentors', MentorRoutes);
app.use('/api/courses', CourseRoutes);
app.use('/api/categories', CategoryRoutes);
app.use('/api/certificate', CertificateRoutes);
app.use('/api/batch', BatchRoutes);
app.use('/api/batches', BatchRoutes);
app.use('/api/blogs', BlogRoutes);
app.use('/api/contacts', ContactRoutes);
app.use('/api/settings', SettingsRoutes);
app.use('/api/partners', PartnerRoutes);
app.use('/api/seminars', SeminarRoutes);
// ── LMS Core Routes (Phase 2) ────────────────────────────────
app.use('/api/modules', ModuleRoutes);
app.use('/api/lessons', LessonRoutes);
app.use('/api/enrollments', EnrollmentRoutes);
app.use('/api/payment', PaymentRoutes);
app.use('/api/invoice', InvoiceRoutes);
app.use('/api/installments', InstallmentRoutes);
app.use('/api/classes', ClassScheduleRoutes);
app.use('/api/attendance', AttendanceRoutes);
app.use('/api/exams', ExamRoutes);
app.use('/api/assignments', AssignmentRoutes);
app.use('/api/analytics', AnalyticsRoutes);
app.use('/api/notifications', NotificationRoutes);
app.use('/api/chatbot', ChatbotRoutes);
app.use('/api/orders', OrderRoutes);
app.use('/api/coupons', CouponRoutes);
app.use('/api/views', PageViewRoutes);
app.use('/api/uploads', UploadRoutes);

// Health check
app.get('/', (req: Request, res: Response) => {
  res.status(200).json({ success: true, message: 'Extrain Skills Server is running! 🚀' });
});

// Global error handler
app.use(globalErrorHandler);

export default app;
