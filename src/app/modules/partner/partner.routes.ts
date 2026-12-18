import express from 'express';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { PartnerController } from './partner.controller';

const router = express.Router();
const canManage = [authMiddleware, authorize('admin', 'trainingManager')];

router.post('/', ...canManage, PartnerController.createPartner);
router.get('/', PartnerController.getAllPartners);
router.get('/:id', PartnerController.getSinglePartner);
router.patch('/:id', ...canManage, PartnerController.updatePartner);
router.delete('/:id', ...canManage, PartnerController.deletePartner);

export const PartnerRoutes = router;
