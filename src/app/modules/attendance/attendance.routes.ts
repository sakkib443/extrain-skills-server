import express from 'express';
import { AttendanceController } from './attendance.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { ownBatch } from '../mentor/mentor.access';
import { Attendance } from './attendance.model';

const router = express.Router();

// Take/Update attendance
router.post('/', authMiddleware, authorize('mentor', 'admin'), ownBatch((req) => [req.body.batchId]), AttendanceController.takeAttendance);

// Get attendance by batch + date
router.get('/', authMiddleware, ownBatch((req) => [req.query.batchId]), AttendanceController.getByDate);

// Get attendance history for a batch
router.get('/history/:batchId', authMiddleware, ownBatch(), AttendanceController.getHistory);

// Get attendance stats for a batch
router.get('/stats/:batchId', authMiddleware, ownBatch(), AttendanceController.getStats);

// Delete attendance
router.delete('/:id', authMiddleware, authorize('mentor', 'admin'), ownBatch(async (req) => [(await Attendance.findById(req.params.id).select('batchId').lean())?.batchId]), AttendanceController.deleteAttendance);

export const AttendanceRoutes = router;
