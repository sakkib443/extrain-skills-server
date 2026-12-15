import express from 'express';
import { ContactController } from './contact.controller';
import { authMiddleware, authorize } from '../../middlewares/auth';

const router = express.Router();

// Create contact message (public - anyone can submit)
router.post('/create', ContactController.createContactController);

// Everything below shows people's names, emails and phone numbers: admins only
router.use(authMiddleware, authorize('admin', 'trainingManager'));

// Get all contact messages (admin only)
router.get('/', ContactController.getAllContactsController);

// Get unread messages count (admin only)
router.get('/unread-count', ContactController.getUnreadCountController);

// Get single contact message by ID (admin only)
router.get('/:id', ContactController.getSingleContactController);

// Update contact status by ID (admin only)
router.patch('/:id', ContactController.updateContactController);

// Delete contact message by ID (admin only)
router.delete('/:id', ContactController.deleteContactController);

export const ContactRoutes = router;
