import express from 'express';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { StudentController } from './student.controller';
import validateRequest from '../../middlewares/validateRequest';
import { studentValidationSchema } from './student.validation';

const router = express.Router();

// Student records hold personal details: staff only to read, admins only to change
router.post('/create-student', authMiddleware, authorize('admin'), validateRequest(studentValidationSchema), StudentController.createStudentController);
router.get('/', authMiddleware, authorize('admin', 'trainingManager'), StudentController.getAllStudentsController);
router.get('/:id', authMiddleware, authorize('admin', 'trainingManager'), StudentController.getSingleStudentController);
router.patch('/:id', authMiddleware, authorize('admin'), StudentController.updateStudentController);
router.delete('/:id', authMiddleware, authorize('admin'), StudentController.deleteStudentController);

export const StudentRoutes = router;
