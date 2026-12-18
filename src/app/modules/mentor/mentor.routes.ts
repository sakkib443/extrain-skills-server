import express from 'express';
import { MentorController } from './mentor.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';

const router = express.Router();
const canManage = [authMiddleware, authorize('admin', 'trainingManager')];

// Mentor self-profile (token-based)
router.get('/me', authMiddleware, MentorController.getMyMentorProfile);
router.patch('/me/update', authMiddleware, MentorController.updateMyMentorProfile);

router.post('/create-mentor', canManage, MentorController.createMentorController);
router.get('/', MentorController.getAllMentorsController);
router.get('/:id', MentorController.getSingleMentorController);
router.patch('/:id', canManage, MentorController.updateMentorController);
router.delete('/:id', canManage, MentorController.deleteMentorController);

export const MentorRoutes = router;
