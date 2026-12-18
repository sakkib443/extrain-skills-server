import express from 'express';
import { BlogController } from './blog.controller';
import validateRequest from '../../middlewares/validateRequest';
import { authMiddleware, authorize } from '../../middlewares/auth';
import { createBlogSchema, updateBlogSchema } from './blog.validation';

const router = express.Router();
const canManage = [authMiddleware, authorize('admin', 'trainingManager')];

// The dashboard: drafts included
router.get('/manage', canManage, BlogController.getManagedBlogsController);
router.get('/manage/:id', canManage, BlogController.getManagedBlogController);
router.post('/create', canManage, validateRequest(createBlogSchema), BlogController.createBlogController);
router.patch('/:id', canManage, validateRequest(updateBlogSchema), BlogController.updateBlogController);
router.delete('/:id', canManage, BlogController.deleteBlogController);

// The website: published posts only
router.get('/', BlogController.getAllBlogsController);
router.get('/featured', BlogController.getFeaturedBlogsController);
router.get('/category/:category', BlogController.getBlogsByCategoryController);
router.get('/:id', BlogController.getSingleBlogController); // slug, or the old id

export const BlogRoutes = router;
