import express from 'express';
import { CourseModuleController } from './courseModule.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { OwnCourse } from '../mentor/mentor.access';

const router = express.Router();

// Public: Get modules by course (for course detail page curriculum)
router.get('/course/:courseId', CourseModuleController.getModulesByCourse);
router.get('/:id', CourseModuleController.getSingleModule);

// Admin/Mentor: Module CRUD
router.post(
  '/create',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byBody,
  CourseModuleController.createModule
);

router.patch(
  '/:id',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byModule,
  CourseModuleController.updateModule
);

router.delete(
  '/:id',
  authMiddleware,
  authorize('admin', 'trainingManager'),
  CourseModuleController.deleteModule
);

router.patch(
  '/reorder/:courseId',
  authMiddleware,
  authorize('admin', 'trainingManager', 'mentor'),
  OwnCourse.byParam,
  CourseModuleController.reorderModules
);

export const ModuleRoutes = router;
