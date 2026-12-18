import { batchesOfMentor } from '../mentor/mentor.access';
import { Types } from 'mongoose';
import { Enrollment } from './enrollment.model';
import { Course } from '../courses/course.model';
import { User } from '../user/user.model';
import { NotificationService } from '../notification/notification.service';
import { getCourseCost } from '../payment/coursePrice';
import { normalizeBdPhone, phoneVariants, realEmail } from '../../utils/phone';

// ─── Create Enrollment (after payment) ──────────────────────
const createEnrollment = async (payload: {
  studentId: string;
  courseId: string;
  batchId?: string;
  payment: {
    amount: number;
    method: 'bkash' | 'sslcommerz' | 'manual' | 'free';
    transactionId?: string;
    gatewayData?: Record<string, unknown>;
  };
}) => {
  // Only a free course can be taken for free
  if (payload.payment.method === 'free' && (await getCourseCost(payload.courseId)) > 0) {
    throw new Error('This course is not free. Please complete the payment.');
  }

  // Check if already enrolled
  const existing = await Enrollment.findOne({
    studentId: payload.studentId,
    courseId: payload.courseId,
    isDeleted: false,
  });

  if (existing && existing.status === 'active') {
    throw new Error('Already enrolled in this course');
  }

  // ── Helper: Send admin notification ──────────────────────
  const notifyAdmins = async () => {
    try {
      const [student, course] = await Promise.all([
        User.findById(payload.studentId).select('firstName lastName name').lean(),
        Course.findById(payload.courseId).select('title').lean(),
      ]);
      const studentName = student
        ? `${(student as any).firstName || (student as any).name || 'Student'} ${(student as any).lastName || ''}`.trim()
        : 'Unknown Student';
      const courseName = (course as any)?.title || 'Unknown Course';
      console.log(`📢 Sending admin notification: ${studentName} ordered ${courseName}`);
      await NotificationService.triggerNewOrderForAdmins(
        studentName,
        courseName,
        payload.payment.amount,
        payload.payment.method,
      );
      console.log('✅ Admin notification sent successfully');
    } catch (notifErr) {
      console.error('❌ Admin notification (new order) failed:', notifErr);
    }
  };

  // If there's an existing cancelled/expired enrollment, update it
  if (existing) {
    // Earlier tries at the payment page stay in the order's history
    const earlierTries = (existing.payment as any)?.gatewayData?.events;
    existing.status = payload.payment.method === 'free' ? 'active' : 'pending';
    existing.payment = {
      ...payload.payment,
      ...(earlierTries?.length && { gatewayData: { ...(payload.payment.gatewayData || {}), events: earlierTries } }),
      status: payload.payment.method === 'free' ? 'paid' : 'pending',
      paidAt: payload.payment.method === 'free' ? new Date() : undefined,
    } as any;
    await existing.save();
    if (existing.status === 'active') {
      await Course.findByIdAndUpdate(payload.courseId, { $inc: { totalStudentsEnroll: 1 } });
    }
    // Notify admins about re-enrollment too
    await notifyAdmins();
    return existing;
  }

  const enrollment = await Enrollment.create({
    studentId: payload.studentId,
    courseId: payload.courseId,
    batchId: payload.batchId,
    status: payload.payment.method === 'free' ? 'active' : 'pending',
    payment: {
      amount: payload.payment.amount,
      method: payload.payment.method,
      transactionId: payload.payment.transactionId,
      gatewayData: payload.payment.gatewayData,
      status: payload.payment.method === 'free' ? 'paid' : 'pending',
      paidAt: payload.payment.method === 'free' ? new Date() : undefined,
    },
  });

  // Update course's enrolled count
  if (enrollment.status === 'active') {
    await Course.findByIdAndUpdate(payload.courseId, {
      $inc: { totalStudentsEnroll: 1 },
    });
  }

  // ── Notify admins about new order ───────
  await notifyAdmins();

  return enrollment;
};

// ─── Verify Payment & Activate ──────────────────────────────
// details: what the gateway reported (bank transaction id, card or wallet, its own time), kept on the
// order so the admin statement can show exactly how and when the money came in
const verifyPayment = async (
  transactionOrId: string,
  verifiedTrxId: string,
  paidAmount?: number,
  details?: Record<string, unknown>,
) => {
  // Find by transaction id (the gateway's own id is kept in gatewayData.tranId, because transactionId
  // is replaced once the payment is verified), then by _id
  let enrollment = await Enrollment.findOne({
    isDeleted: false,
    $or: [{ 'payment.transactionId': transactionOrId }, { 'payment.gatewayData.tranId': transactionOrId }],
  });
  if (!enrollment && Types.ObjectId.isValid(transactionOrId)) {
    enrollment = await Enrollment.findById(transactionOrId);
  }
  if (!enrollment) throw new Error('Enrollment not found');

  // SSLCommerz reports one payment twice (IPN and the buyer's return): the second report changes nothing
  if (enrollment.payment.status === 'paid' && enrollment.status === 'active') return enrollment;

  // The gateway must have received the full price of this order
  if (paidAmount !== undefined && !(paidAmount >= (enrollment.payment.amount ?? 0))) {
    throw new Error('Paid amount does not match the course price');
  }

  enrollment.payment.status = 'paid';
  enrollment.payment.transactionId = verifiedTrxId || transactionOrId;
  enrollment.payment.paidAt = new Date();
  enrollment.status = 'active';
  if (details) {
    enrollment.payment.gatewayData = { ...(enrollment.payment.gatewayData || {}), ...details };
    enrollment.markModified('payment.gatewayData');
  }

  // ── Batch Auto-Assign ──────────────────────────────────
  if (!enrollment.batchId) {
    try {
      const { Batch } = await import('../batch/batch.model');
      const course = await Course.findById(enrollment.courseId);
      if (course) {
        // Find an active or upcoming batch for this course
        const availableBatch = await Batch.findOne({
          courseName: course.title,
          status: { $in: ['active', 'upcoming'] },
          isDeleted: false,
        }).sort({ startDate: 1 });

        if (availableBatch) {
          enrollment.batchId = availableBatch._id;
        }
      }
    } catch (batchErr) {
      console.error('Batch auto-assign failed (non-blocking):', batchErr);
    }
  }

  await enrollment.save();

  // Update course enrolled count
  await Course.findByIdAndUpdate(enrollment.courseId, {
    $inc: { totalStudentsEnroll: 1 },
  });

  return enrollment;
};



// ─── Get Student Enrollments ────────────────────────────────
const getStudentEnrollments = async (studentId: string) => {
  const enrollments = await Enrollment.find({ studentId, isDeleted: false })
    .populate({
      path: 'courseId',
      select: 'title image slug fee type durationMonth lectures totalExam totalProject technology courseStart courseOverview details curriculum softwareYoullLearn jobPositions rating totalStudentsEnroll mentor',
      populate: {
        path: 'mentor',
        select: 'name image designation subject specialized_area education_qualification work_experience training_experience details lifeJourney',
      },
    })
    .populate({
      path: 'batchId',
      select: 'id name classDays classTime startDate endDate status maxStudents mentorId',
      populate: { path: 'mentorId', select: 'name image designation subject' },
    })
    .sort({ createdAt: -1 });
  return enrollments;
};

// ─── Get Course Enrollments (Admin) ─────────────────────────
const getCourseEnrollments = async (courseId: string) => {
  const enrollments = await Enrollment.find({ courseId, isDeleted: false })
    .populate('studentId', 'firstName lastName email phoneNumber')
    .populate('batchId', 'name')
    .sort({ createdAt: -1 });
  return enrollments;
};

// ─── Check if Student has Active Enrollment ─────────────────
const checkAccess = async (studentId: string, courseId: string) => {
  const enrollment = await Enrollment.findOne({
    studentId,
    courseId,
    status: 'active',
    isDeleted: false,
  });
  return { hasAccess: !!enrollment, enrollment };
};

// ─── Get All Enrollments (Admin) ────────────────────────────
const getAllEnrollments = async (query: {
  status?: string;
  page?: number;
  limit?: number;
  includeDeleted?: boolean;
}) => {
  const { status, page = 1, limit = 20, includeDeleted = false } = query;
  // An online payment that never went through is not an order: older ones made before the
  // payment are listed under Incomplete Orders instead
  const filter: any = { $nor: [{ 'payment.method': { $in: ['sslcommerz', 'bkash'] }, 'payment.status': { $ne: 'paid' }, status: 'pending' }] };
  if (!includeDeleted) {
    filter.isDeleted = false;
  }
  if (status) filter.status = status;

  const total = await Enrollment.countDocuments(filter);
  const enrollments = await Enrollment.find(filter)
    .populate('studentId', 'firstName lastName email phoneNumber')
    .populate('courseId', 'title image slug fee')
    .populate('batchId', 'name')
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit);

  return {
    enrollments,
    meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
  };
};

// ─── Cancel Enrollment ──────────────────────────────────────
const cancelEnrollment = async (enrollmentId: string) => {
  const enrollment = await Enrollment.findByIdAndUpdate(
    enrollmentId,
    { status: 'cancelled' },
    { new: true }
  );
  if (!enrollment) throw new Error('Enrollment not found');
  return enrollment;
};

// ─── Admin: Manual Enroll ───────────────────────────────────
const adminEnroll = async (payload: {
  studentId: string;
  courseId: string;
  batchId?: string;
}) => {
  return createEnrollment({
    ...payload,
    payment: { amount: 0, method: 'manual' },
  });
};

// ─── Get Enrollment Stats ───────────────────────────────────
const getStats = async () => {
  const [total, active, pending, cancelled, pendingPayment] = await Promise.all([
    Enrollment.countDocuments({ isDeleted: false }),
    Enrollment.countDocuments({ status: 'active', isDeleted: false }),
    Enrollment.countDocuments({ status: 'pending', isDeleted: false }),
    Enrollment.countDocuments({ status: 'cancelled', isDeleted: false }),
    Enrollment.countDocuments({ 'payment.status': 'pending', isDeleted: false }),
  ]);

  // Revenue calculation
  const revenueResult = await Enrollment.aggregate([
    { $match: { 'payment.status': 'paid', isDeleted: false } },
    { $group: { _id: null, totalRevenue: { $sum: '$payment.amount' } } },
  ]);

  return {
    total,
    active,
    pending,
    cancelled,
    pendingPayment,
    totalRevenue: revenueResult[0]?.totalRevenue || 0,
  };
};

// ─── Admin: Edit an order after it was placed ───────────────
// The buyer's name, email and phone live on their account; the money, statuses and location live
// on the order. Only the fields sent are changed. A move to "active" does what confirming does
// (batch, seat count); a move away from it gives the seat back.
const ORDER_STATUSES = ['pending', 'active', 'cancelled', 'completed'];
const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'];
const PAYMENT_METHODS = ['bkash', 'sslcommerz', 'manual', 'free'];

const autoAssignBatch = async (enrollment: any) => {
  if (enrollment.batchId) return;
  try {
    const { Batch } = await import('../batch/batch.model');
    const course = await Course.findById(enrollment.courseId);
    if (!course) return;
    const batch = await Batch.findOne({
      courseName: course.title,
      status: { $in: ['active', 'upcoming'] },
      isDeleted: false,
    }).sort({ startDate: 1 });
    if (batch) enrollment.batchId = batch._id;
  } catch (e) {
    console.error('Batch auto-assign failed:', e);
  }
};

const updateOrderDetails = async (enrollmentId: string, body: Record<string, any>) => {
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Order not found');

  // ── The buyer's account ──
  const student = await User.findById(enrollment.studentId);
  if (!student) throw new Error('The student account for this order was not found');

  if (body.firstName !== undefined) {
    const firstName = String(body.firstName).trim();
    if (!firstName) throw new Error('First name cannot be empty');
    student.firstName = firstName;
  }
  if (body.lastName !== undefined) student.lastName = String(body.lastName).trim();

  if (body.email !== undefined) {
    const email = String(body.email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('That email address does not look right');
    if (email !== student.email) {
      const taken = await User.findOne({ email, _id: { $ne: student._id } });
      if (taken) throw new Error('Another account already uses this email');
      student.email = email;
    }
  }

  if (body.phoneNumber !== undefined) {
    const raw = String(body.phoneNumber).trim();
    const phone = raw ? normalizeBdPhone(raw) : '';
    if (raw && !phone) throw new Error('Enter a Bangladeshi mobile number, like 01712345678');
    if (phone && phone !== normalizeBdPhone(student.phoneNumber)) {
      const taken = await User.findOne({ phoneNumber: { $in: phoneVariants(phone) }, _id: { $ne: student._id }, isDeleted: false });
      if (taken) throw new Error('Another account already uses this phone number');
    }
    student.phoneNumber = phone;
  }

  // ── The order ──
  const payment: any = enrollment.payment;
  const wasActive = ['active', 'completed'].includes(enrollment.status);

  if (body.amount !== undefined) {
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount < 0) throw new Error('Total amount must be 0 or more');
    payment.amount = Math.round(amount);
  }
  if (body.paidAmount !== undefined) {
    if (body.paidAmount === null || body.paidAmount === '') {
      payment.paidAmount = undefined;
    } else {
      const paid = Number(body.paidAmount);
      if (!Number.isFinite(paid) || paid < 0) throw new Error('Paid amount must be 0 or more');
      if (paid > payment.amount) throw new Error('Paid amount cannot be more than the total');
      payment.paidAmount = Math.round(paid);
    }
  }
  if (body.paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(body.paymentStatus)) throw new Error('Unknown payment status');
    if (body.paymentStatus === 'paid' && payment.status !== 'paid') payment.paidAt = new Date();
    payment.status = body.paymentStatus;
  }
  if (body.method !== undefined) {
    if (!PAYMENT_METHODS.includes(body.method)) throw new Error('Unknown payment method');
    payment.method = body.method;
  }
  if (body.transactionId !== undefined) payment.transactionId = String(body.transactionId).trim();
  if (body.location !== undefined) {
    payment.gatewayData = { ...(payment.gatewayData || {}), location: String(body.location).trim() };
    enrollment.markModified('payment.gatewayData');
  }

  if (body.status !== undefined) {
    if (!ORDER_STATUSES.includes(body.status)) throw new Error('Unknown order status');
    enrollment.status = body.status;
  }
  const isActive = ['active', 'completed'].includes(enrollment.status);
  if (isActive && !wasActive) await autoAssignBatch(enrollment);

  await student.save();
  await enrollment.save();

  if (isActive !== wasActive) {
    await Course.updateOne(
      { _id: enrollment.courseId, ...(isActive ? {} : { totalStudentsEnroll: { $gt: 0 } }) },
      { $inc: { totalStudentsEnroll: isActive ? 1 : -1 } }
    );
  }

  return Enrollment.findById(enrollment._id)
    .populate('studentId', 'firstName lastName email phoneNumber')
    .populate('courseId', 'title image slug fee')
    .populate('batchId', 'name');
};

// ─── Admin: Set a new password for a student ────────────────
const setStudentPassword = async (enrollmentId: string, password: string) => {
  const value = String(password || '');
  if (value.length < 6) throw new Error('The password needs at least 6 characters');
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Enrollment not found');
  const student = await User.findById(enrollment.studentId);
  if (!student) throw new Error('The student account was not found');
  if (student.role !== 'student') throw new Error('Only a student password can be changed here');
  student.password = value; // hashed by the model before saving
  student.isPasswordChanged = true;
  await student.save();
  return { email: student.email, phoneNumber: student.phoneNumber };
};

// ─── Approve Enrollment (Admin) ─────────────────────────────
const approveEnrollment = async (enrollmentId: string) => {
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Enrollment not found');
  if (enrollment.status === 'active') throw new Error('Already active');

  enrollment.status = 'active';
  enrollment.payment.status = 'paid';
  enrollment.payment.paidAt = new Date();
  enrollment.payment.paidAmount = undefined; // confirming means the whole price is in

  // Auto-assign batch if not already assigned
  if (!enrollment.batchId) {
    try {
      const { Batch } = await import('../batch/batch.model');
      const course = await Course.findById(enrollment.courseId);
      if (course) {
        const availableBatch = await Batch.findOne({
          courseName: course.title,
          status: { $in: ['active', 'upcoming'] },
          isDeleted: false,
        }).sort({ startDate: 1 });
        if (availableBatch) {
          enrollment.batchId = availableBatch._id;
        }
      }
    } catch (e) {
      console.error('Batch auto-assign failed:', e);
    }
  }

  await enrollment.save();

  await Course.findByIdAndUpdate(enrollment.courseId, {
    $inc: { totalStudentsEnroll: 1 },
  });

  return enrollment;
};

// ─── Get Student Payment History ────────────────────────────
const getStudentPayments = async (studentId: string) => {
  const enrollments = await Enrollment.find({ studentId, isDeleted: false })
    .populate('courseId', 'title image slug fee type')
    .sort({ createdAt: -1 });

  // Also fetch installments
  let installments: any[] = [];
  try {
    const { Installment } = await import('../installment/installment.model');
    installments = await Installment.find({ studentId, isDeleted: false })
      .populate('courseId', 'title')
      .sort({ dueDate: 1 });
  } catch (e) {
    console.error('Installment fetch failed:', e);
  }

  return { enrollments, installments };
};


// ─── Mentor: Get students in mentor's batches ──────────────
const getMentorStudents = async (userId: string) => {
  const { Batch } = await import('../batch/batch.model');
  const mine = await batchesOfMentor(userId);
  if (!mine) return { students: [], batches: [] };

  const mentorBatches = await Batch.find(mine)
    .populate('courseId', 'title image type')
    .lean();

  if (mentorBatches.length === 0) return { students: [], batches: mentorBatches };

  const batchIds = mentorBatches.map(b => b._id);

  // Find all enrollments in those batches
  const students = await Enrollment.find({
    batchId: { $in: batchIds },
    isDeleted: false,
    // Not the orders still waiting for payment or cancelled
    status: { $in: ['active', 'completed', 'expired'] },
  })
    .populate('studentId', 'firstName lastName name email phoneNumber image')
    .populate('courseId', 'title image slug fee')
    .populate('batchId', 'id name courseName classTime classDays')
    .sort({ createdAt: -1 })
    .lean();

  // The made-up email of someone who signed up by phone is not shown
  for (const { studentId } of students as unknown as { studentId: { email?: string } | null }[]) if (studentId) studentId.email = realEmail(studentId.email);
  return { students, batches: mentorBatches };
};


// ─── Admin: Transfer student to another course ────────────
const transferCourse = async (enrollmentId: string, newCourseId: string, newBatchId?: string) => {
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Enrollment not found');

  const oldCourseId = enrollment.courseId;
  
  // Check if student already enrolled in new course
  const existing = await Enrollment.findOne({
    studentId: enrollment.studentId,
    courseId: newCourseId,
    isDeleted: false,
    status: { $in: ['active', 'pending'] },
  });
  if (existing) throw new Error('Student is already enrolled in the target course');

  // Update enrollment to new course
  enrollment.courseId = newCourseId as any;
  enrollment.batchId = newBatchId ? (newBatchId as any) : undefined;
  enrollment.completionPercent = 0;
  enrollment.studentStatus = 'active';
  await enrollment.save();

  // Update old course count
  await Course.findByIdAndUpdate(oldCourseId, { $inc: { totalStudentsEnroll: -1 } });
  // Update new course count
  await Course.findByIdAndUpdate(newCourseId, { $inc: { totalStudentsEnroll: 1 } });

  return enrollment;
};

// ─── Soft-delete Enrollment (from Enrollments page) ────────
// Sets enrollment status to 'deleted' so Orders page shows "Deleted" status
const softDeleteEnrollment = async (enrollmentId: string) => {
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Enrollment not found');

  // Decrease course enrolled count if it was active
  if (enrollment.status === 'active') {
    await Course.findByIdAndUpdate(enrollment.courseId, {
      $inc: { totalStudentsEnroll: -1 },
    });
  }

  enrollment.status = 'deleted' as any;
  enrollment.isDeleted = true;
  await enrollment.save();

  return enrollment;
};

// ─── Hard-delete Order (from Orders page) ──────────────────
// Completely removes the enrollment document from the database
const hardDeleteOrder = async (enrollmentId: string) => {
  const enrollment = await Enrollment.findById(enrollmentId);
  if (!enrollment) throw new Error('Order not found');

  // Decrease course enrolled count if it was active
  if (enrollment.status === 'active') {
    await Course.findByIdAndUpdate(enrollment.courseId, {
      $inc: { totalStudentsEnroll: -1 },
    });
  }

  // Also delete related installments if any
  try {
    const { Installment } = await import('../installment/installment.model');
    await Installment.deleteMany({ enrollmentId: enrollment._id });
  } catch (e) {
    console.error('Installment cleanup failed:', e);
  }

  await Enrollment.findByIdAndDelete(enrollmentId);

  return { message: 'Order deleted permanently' };
};

export const EnrollmentService = {
  createEnrollment,
  verifyPayment,
  getStudentEnrollments,
  getCourseEnrollments,
  checkAccess,
  getAllEnrollments,
  cancelEnrollment,
  adminEnroll,
  getStats,
  approveEnrollment,
  getStudentPayments,
  getMentorStudents,
  transferCourse,
  softDeleteEnrollment,
  hardDeleteOrder,
  updateOrderDetails,
  setStudentPassword,
};
