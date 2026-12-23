/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { UserService } from './user.service';
import { forgetAccount } from '../../middlewares/auth';

export const createUserController = async (req: Request, res: Response) => {
  try {
    const data = req.body
    const result = await UserService.createUserServices(data);
    res.status(200).json({
      success: true,
      message: 'Registration successful! You are now logged in.',
      data: result.user,
      token: result.token,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const googleLoginController = async (req: Request, res: Response) => {
  try {
    const result = await UserService.googleLoginServices(req.body?.accessToken);
    res.status(200).json({
      success: true,
      message: 'Google login successful!',
      data: result.user,
      token: result.token,
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getAllUsersController = async (req: Request, res: Response) => {
  try {
    const users = await UserService.getAllUsersServices();
    res.status(200).json({ success: true, data: users });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const STAFF = ['superAdmin', 'admin', 'trainingManager'];
const ROLES = ['superAdmin', 'admin', 'trainingManager', 'mentor', 'student', 'parent'];
const STATUSES = ['active', 'blocked', 'pending'];
// What an admin may change here; a password goes through its own route, where it is hashed
const EDITABLE = ['firstName', 'lastName', 'email', 'phoneNumber', 'image', 'role', 'status'];

export const getSingleUserController = async (req: Request, res: Response) => {
  try {
    const requester = (req as any).user;
    const user = await UserService.getSingleUserServices(req.params.id);
    // Someone else's details only for staff; the same "not found" either way, so ids cannot be probed
    if (!user || (!STAFF.includes(requester.role) && String((user as any)._id) !== String(requester._id)))
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, data: user });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// An admin may not touch a super admin, make one, or change their own role
const guardChange = (requester: any, target: any, payload: Record<string, any> = {}) => {
  const isSuper = requester.role === 'superAdmin';
  if (!isSuper && (target.role === 'superAdmin' || payload.role === 'superAdmin')) return 'Only a super admin can change a super admin';
  if (String(target._id) === String(requester._id) && payload.role && payload.role !== target.role) return 'You cannot change your own role';
  return '';
};

export const updateUserController = async (req: Request, res: Response) => {
  try {
    const payload: Record<string, any> = {};
    for (const key of EDITABLE) if (req.body?.[key] !== undefined) payload[key] = req.body[key];
    if (!Object.keys(payload).length) return res.status(400).json({ success: false, message: 'Nothing to update' });
    if (payload.role !== undefined && !ROLES.includes(payload.role)) return res.status(400).json({ success: false, message: 'Unknown role' });
    if (payload.status !== undefined && !STATUSES.includes(payload.status)) return res.status(400).json({ success: false, message: 'Unknown status' });

    const target = await UserService.getSingleUserServices(req.params.id);
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    const refused = guardChange((req as any).user, target, payload);
    if (refused) return res.status(403).json({ success: false, message: refused });

    const updatedUser = await UserService.updateUserServices(req.params.id, payload);
    forgetAccount(String((target as any)._id));
    if (!updatedUser)
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, data: updatedUser });
  } catch (error: any) {
    if (error?.code === 11000) return res.status(400).json({ success: false, message: 'Another account already uses this email' });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteUserController = async (req: Request, res: Response) => {
  try {
    const requester = (req as any).user;
    const target = await UserService.getSingleUserServices(req.params.id);
    if (!target) return res.status(404).json({ success: false, message: 'User not found' });
    if (String((target as any)._id) === String(requester._id)) return res.status(400).json({ success: false, message: 'You cannot delete your own account' });
    const refused = guardChange(requester, target);
    if (refused) return res.status(403).json({ success: false, message: refused });

    const deletedUser = await UserService.deleteUserServices(req.params.id);
    forgetAccount(String((target as any)._id));
    if (!deletedUser)
      return res
        .status(404)
        .json({ success: false, message: 'User not found' });
    res.status(200).json({ success: true, data: deletedUser });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const UserController = {
  createUserController,
  googleLoginController,
  deleteUserController,
  updateUserController,
  getAllUsersController,
  getSingleUserController,
};
