/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { ZodError } from 'zod';
import { MentorService } from './mentor.service';
import { mentorFields } from './mentor.validation';

const fail = (res: Response, error: any) => {
  const first = error instanceof ZodError && error.errors[0];
  res.status(first ? 400 : 500).json({ success: false, message: first ? first.message : error.message });
};

const pick = <T extends object>(clean: T, sent: object) => Object.fromEntries(Object.entries(clean).filter(([key]) => key in sent)) as Partial<T>;

// CREATE → নতুন Mentor তৈরি
export const createMentorController = async (req: Request, res: Response) => {
  try {
    const mentor = await MentorService.createMentorServices(mentorFields.parse(req.body));
    res.status(201).json({
      success: true,
      message: 'Mentor created successfully',
      data: mentor,
    });
  } catch (error: any) {
    fail(res, error);
  }
};

// READ ALL → সব Mentor
export const getAllMentorsController = async (req: Request, res: Response) => {
  try {
    const mentors = await MentorService.getAllMentorsServices();
    res.status(200).json({
      success: true,
      message: 'Mentors fetched successfully',
      data: mentors,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// READ SINGLE → নির্দিষ্ট Mentor
export const getSingleMentorController = async (req: Request, res: Response) => {
  try {
    const mentor = await MentorService.getSingleMentorServices(req.params.id);
    if (!mentor) {
      return res.status(404).json({
        success: false,
        message: 'Mentor not found',
      });
    }
    res.status(200).json({
      success: true,
      message: 'Mentor fetched successfully',
      data: mentor,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// UPDATE → Mentor আপডেট
export const updateMentorController = async (req: Request, res: Response) => {
  try {
    const updatedMentor = await MentorService.updateMentorServices(
      req.params.id,
      // Only what was sent, so an older form that leaves something out does not empty it
      pick(mentorFields.partial().parse(req.body), req.body)
    );
    if (!updatedMentor) {
      return res.status(404).json({
        success: false,
        message: 'Mentor not found',
      });
    }
    res.status(200).json({
      success: true,
      message: 'Mentor updated successfully',
      data: updatedMentor,
    });
  } catch (error: any) {
    fail(res, error);
  }
};

// DELETE → Mentor ডিলিট
export const deleteMentorController = async (req: Request, res: Response) => {
  try {
    const deletedMentor = await MentorService.deleteMentorServices(req.params.id);
    if (!deletedMentor) {
      return res.status(404).json({
        success: false,
        message: 'Mentor not found',
      });
    }
    res.status(200).json({
      success: true,
      message: 'Mentor deleted successfully',
      data: deletedMentor,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET MY PROFILE → Mentor নিজের প্রোফাইল (token-based)
export const getMyMentorProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?._id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const { Mentor } = await import('./mentor.model');
    const mentor = await Mentor.findOne({ userId }).populate('userId', 'email role status');
    if (!mentor) return res.status(404).json({ success: false, message: 'Mentor profile not found' });
    res.status(200).json({ success: true, data: mentor });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// UPDATE MY PROFILE → Mentor নিজের প্রোফাইল আপডেট
export const updateMyMentorProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?._id;
    if (!userId) return res.status(401).json({ success: false, message: 'Unauthorized' });
    const { Mentor } = await import('./mentor.model');
    const mentor = await Mentor.findOne({ userId });
    if (!mentor) return res.status(404).json({ success: false, message: 'Mentor not found' });

    const updates = pick(mentorFields.partial().parse(req.body), req.body);
    const updated = await Mentor.findByIdAndUpdate(mentor._id, updates, { new: true })
      .populate('userId', 'email role status');
    res.status(200).json({ success: true, message: 'Profile updated', data: updated });
  } catch (error: any) {
    fail(res, error);
  }
};

export const MentorController = {
  createMentorController,
  getAllMentorsController,
  getSingleMentorController,
  updateMentorController,
  deleteMentorController,
  getMyMentorProfile,
  updateMyMentorProfile,
};
