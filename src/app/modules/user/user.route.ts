import express from 'express';
import { UserController } from './user.controller';
import validateRequest from '../../middlewares/validateRequest';
import { signupValidationSchema, googleLoginValidationSchema } from './user.validation';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { fixDuplicateUserIds } from './user.migration';
import { People } from './people';

const router = express.Router();

router.post('/signup', validateRequest(signupValidationSchema), UserController.createUserController);
router.post('/google-login', validateRequest(googleLoginValidationSchema), UserController.googleLoginController);
// Everyone's details: admins only
router.get('/', authMiddleware, authorize('admin'), UserController.getAllUsersController);

// Migration endpoint to fix duplicate user IDs (run once) - MUST be before /:id routes
// Super admin only (authorize with no roles lets only superAdmin through)
router.post('/fix-duplicate-ids', authMiddleware, authorize(), async (req, res) => {
    try {
        const result = await fixDuplicateUserIds();
        res.status(200).json(result);
    } catch (error: any) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// The People pages of the admin
router.get('/people', authMiddleware, authorize('admin', 'trainingManager'), People.list);
router.post('/people', authMiddleware, authorize('admin'), People.create);
// authorize with no roles: super admin only
router.post('/people/view-as', authMiddleware, authorize(), People.viewAs);
router.get('/people/:id', authMiddleware, authorize('admin'), People.one);
router.patch('/people/:id', authMiddleware, authorize('admin'), People.update);
router.patch('/people/:id/password', authMiddleware, authorize('admin'), People.setPassword);
router.delete('/people/:id', authMiddleware, authorize('admin'), People.remove);

// Routes with :id parameter - these must come AFTER specific routes
// One person: themselves or staff (checked in the controller)
router.get('/:id', authMiddleware, UserController.getSingleUserController);
// Changing or removing someone: admins only, with super-admin rules in the controller
router.patch('/:id', authMiddleware, authorize('admin'), UserController.updateUserController);
router.delete('/:id', authMiddleware, authorize('admin'), UserController.deleteUserController);

export const UserRoutes = router;
