import express from 'express';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { SettingsController } from './settings.controller';

const router = express.Router();
const canManage = [authMiddleware, authorize('admin')];

// Get site settings (public)
router.get('/', SettingsController.getSettingsController);

// Update site settings (admin only)
router.patch('/', ...canManage, SettingsController.updateSettingsController);

export const SettingsRoutes = router;
