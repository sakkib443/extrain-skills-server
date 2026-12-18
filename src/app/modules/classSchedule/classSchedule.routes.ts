import express from 'express';
import { ClassScheduleController } from './classSchedule.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { ClassFolder } from './classFolder';

const router = express.Router();

const staff = [authMiddleware, authorize('admin', 'trainingManager', 'mentor')];

// ── Batch Materials: one folder per class (BEFORE /:id) ──
router.get('/files/:key', ClassFolder.sendFile);
router.get('/folder-counts', ...staff, ClassFolder.countFolders);
router.post('/folders/:batchId', ...staff, ClassFolder.ownBatch, ClassFolder.createFolder);
router.patch('/folder/:id', ...staff, ClassFolder.ownBatch, ClassFolder.updateFolder);

// ── Student routes (BEFORE /:id) ─────────────────────────
router.get('/student/schedule', authMiddleware, ClassScheduleController.studentSchedule);
router.get('/student/today', authMiddleware, ClassScheduleController.todayClasses);

// ── Mentor routes (BEFORE /:id) ──────────────────────────
router.get('/mentor/my-classes', authMiddleware, authorize('mentor'), ClassScheduleController.myClasses);

// ── Admin / Training Manager routes ──────────────────────
router.post('/', ...staff, ClassFolder.ownBatch, ClassScheduleController.create);
router.get('/all', authMiddleware, authorize('admin', 'trainingManager'), ClassScheduleController.getAll);
router.get('/stats', authMiddleware, authorize('admin', 'trainingManager'), ClassScheduleController.stats);

// ── Parameterized routes (AFTER named routes) ────────────
// Staff only: it shows any batch's class link and files. Students use /student/schedule.
router.get('/:id', ...staff, ClassFolder.ownBatch, ClassScheduleController.getOne);
router.patch('/:id', ...staff, ClassFolder.ownBatch, ClassScheduleController.update);
router.delete('/:id', ...staff, ClassFolder.ownBatch, ClassScheduleController.remove);

// ── Mentor actions on specific class ─────────────────────
router.patch('/:id/recording', ...staff, ClassFolder.ownBatch, ClassScheduleController.uploadRecording);
router.post('/:id/recording', ...staff, ClassFolder.ownBatch, ClassScheduleController.addRecording);
router.delete('/:id/recording/:index', ...staff, ClassFolder.ownBatch, ClassScheduleController.removeRecording);
router.post('/:id/material', ...staff, ClassFolder.ownBatch, ClassScheduleController.addMaterial);
router.delete('/:id/material/:index', ...staff, ClassFolder.ownBatch, ClassScheduleController.removeMaterial);
router.patch('/:id/send-to-students', ...staff, ClassFolder.ownBatch, ClassScheduleController.sendToStudents);

// ── Get classes by batch ─────────────────────────────────
// Staff only: the classes carry the meeting links. Students use /student/schedule, which checks their enrollment.
router.get('/batch/:batchId', ...staff, ClassFolder.ownBatch, ClassScheduleController.getByBatch);

export const ClassScheduleRoutes = router;
