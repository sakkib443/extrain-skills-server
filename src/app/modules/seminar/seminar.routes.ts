import express from 'express';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { SeminarController } from './seminar.controller';
import validateRequest from '../../middlewares/validateRequest';
import {
  createSeminarValidation,
  updateSeminarValidation,
  seminarRegistrationValidation,
  updateCallStatusValidation,
  seminarAttendeeValidation,
} from './seminar.validation';

const router = express.Router();
const canManage = [authMiddleware, authorize('admin', 'trainingManager')];

// ==========================================
// SEMINAR CRUD (Admin)
// ==========================================
router.post(
  '/create',
  ...canManage,
  validateRequest(createSeminarValidation),
  SeminarController.createSeminar
);
router.get('/', SeminarController.getAllSeminars);
router.get('/today', SeminarController.getTodaySeminar);
router.get('/:id', SeminarController.getSingleSeminar);
router.patch('/:id', ...canManage, SeminarController.updateSeminar);
router.patch('/:id/toggle-live', ...canManage, SeminarController.toggleLiveToday);
router.delete('/:id', ...canManage, SeminarController.deleteSeminar);

// ==========================================
// REGISTRATION (Public)
// ==========================================
router.post(
  '/:id/register',
  validateRequest(seminarRegistrationValidation),
  SeminarController.registerForSeminar
);

// ==========================================
// REGISTRATION Management (Admin)
// ==========================================
router.get('/:id/registrations', ...canManage, SeminarController.getRegistrations);
router.get('/:id/registrations/stats', ...canManage, SeminarController.getRegistrationStats);
router.patch(
  '/registrations/:regId/call-status',
  ...canManage,
  validateRequest(updateCallStatusValidation),
  SeminarController.updateCallStatus
);

// ==========================================
// LIVE JOIN (Public - Part 2)
// ==========================================
router.post(
  '/:id/join',
  validateRequest(seminarAttendeeValidation),
  SeminarController.joinSeminar
);
router.get('/:id/attendees', ...canManage, SeminarController.getAttendees);

export const SeminarRoutes = router;
