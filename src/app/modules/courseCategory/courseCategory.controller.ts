/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { CategoryService } from './courseCategory.service';
import { Course } from '../courses/course.model';


// CREATE Controller → নতুন category তৈরি
export const createCategoryController = async (req: Request, res: Response) => {
  try {
    const category = await CategoryService.createCategoryServices({ ...req.body, name: req.body.name.trim() });
    res.status(201).json({ 
      success: true, 
      message: "Category created successfully",
      data: category 
    });
  } catch (error: any) {
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

// READ Controller → সব category নিয়ে আসে
export const getAllCategoriesController = async (req: Request, res: Response) => {
  try {
    const categories = await CategoryService.getAllCategoriesServices();
    res.status(200).json({ success: true, data: categories });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// READ Controller → একক category আইডি দিয়ে নিয়ে আসে
export const getSingleCategoryController = async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const category = await CategoryService.getSingleCategoryServices(id);
    if (!category) return res.status(404).json({ success: false, message: 'Category not found' });
    res.status(200).json({ success: true, data: category });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// courseCategory.controller.ts
export const updateCategoryController = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // Number() বাদ দিন
    const updatedCategory = await CategoryService.updateCategoryServices(id, { ...req.body, ...(req.body.name && { name: req.body.name.trim() }) });
    
    if (!updatedCategory) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }
    
    res.status(200).json({ 
      success: true, 
      message: "Category updated successfully", 
      data: updatedCategory 
    });
  } catch (error: any) {
    res.status(error.status || 500).json({ success: false, message: error.message });
  }
};

export const deleteCategoryController = async (req: Request, res: Response) => {
  try {
    const { id } = req.params; // সরাসরি স্ট্রিং আইডি নিবে
    const courseCount = await Course.countDocuments({ category: id });
    if (courseCount > 0) {
      return res.status(409).json({
        success: false,
        message: `This category has ${courseCount} course(s). Move them to another category first.`,
      });
    }
    const deletedCategory = await CategoryService.deleteCategoryServices(id);
    if (!deletedCategory) return res.status(404).json({ success: false, message: 'Category not found' });
    res.status(200).json({ success: true, data: deletedCategory });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const CategoryController = {
  createCategoryController,
  getAllCategoriesController,
  getSingleCategoryController,
  updateCategoryController,
  deleteCategoryController,
};
