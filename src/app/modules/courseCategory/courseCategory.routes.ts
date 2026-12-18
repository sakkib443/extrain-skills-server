import express from 'express';
import { CategoryController } from './courseCategory.controller';
import validateRequest from '../../middlewares/validateRequest';
import { categoryUpdateSchema, categoryValidationSchema } from './courseCategory.validation';
import { authMiddleware, authorize } from '../../middlewares/auth';


const router = express.Router();
const canManage = [authMiddleware, authorize('admin', 'trainingManager')];


router.post('/create-category', canManage, validateRequest(categoryValidationSchema), CategoryController.createCategoryController);
router.get('/', CategoryController.getAllCategoriesController);
router.get('/:id', CategoryController.getSingleCategoryController);
router.patch('/:id', canManage, validateRequest(categoryUpdateSchema), CategoryController.updateCategoryController);
router.delete('/:id', canManage, CategoryController.deleteCategoryController);

export const CategoryRoutes = router;
