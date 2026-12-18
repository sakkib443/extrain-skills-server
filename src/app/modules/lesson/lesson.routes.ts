import express from 'express';
import { LessonController } from './lesson.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { OwnCourse } from '../mentor/mentor.access';

const router = express.Router();

// ── Public: Get lessons (limited info for non-enrolled) ─────
router.get('/module/:moduleId', LessonController.getLessonsByModule);
router.get('/course/:courseId', LessonController.getLessonsByCourse);
router.get('/:id', LessonController.getSingleLesson);

// ── Admin/Mentor: Lesson CRUD ───────────────────────────────
router.post(
  '/create',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byBody,
  LessonController.createLesson
);

router.patch(
  '/:id',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byLesson,
  LessonController.updateLesson
);

router.delete(
  '/:id',
  authMiddleware,
  authorize('admin', 'trainingManager'),
  LessonController.deleteLesson
);

// ── Materials ───────────────────────────────────────────────
router.post(
  '/:id/materials',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byLesson,
  LessonController.addMaterial
);

router.delete(
  '/:id/materials/:materialId',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byLesson,
  LessonController.removeMaterial
);

// ── Student Progress ────────────────────────────────────────
router.post(
  '/:id/progress',
  authMiddleware,
  authorize('student'),
  LessonController.updateProgress
);

router.get(
  '/progress/:courseId/:studentId',
  authMiddleware,
  LessonController.getStudentProgress
);

export const LessonRoutes = router;
