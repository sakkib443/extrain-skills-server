import { Batch } from './batch.model';
import { IBatch } from './batch.interface';
import { batchesOfMentor } from '../mentor/mentor.access';
import { ClassSchedule } from '../classSchedule/classSchedule.model';

// The course on a batch card, with its mentor for a batch that has none of its own
const COURSE = { path: 'courseId', select: 'title image type mentor', populate: { path: 'mentor', select: 'name image designation' } };

// The form sends '' for "no mentor", which is not an id
const clean = (payload: Partial<IBatch>): Partial<IBatch> => ((payload.mentorId as unknown) === '' ? { ...payload, mentorId: null } : payload);

// Create a new batch — batch id MUST be provided manually by admin
const createBatch = async (body: Partial<IBatch>): Promise<IBatch> => {
    const payload = clean(body);
    const id = (payload.id || '').trim();
    if (!id) {
        throw new Error('Batch ID is required. Please enter a batch ID manually.');
    }

    const existing = await Batch.findOne({ id, isDeleted: false }).lean();
    if (existing) {
        throw new Error(`Batch ID "${id}" already exists. Please choose a different ID.`);
    }

    const now = new Date();
    const startDate = new Date(payload.startDate || now);
    const endDate = new Date(payload.endDate || now);

    let status: 'active' | 'completed' | 'upcoming' = 'upcoming';
    if (now >= startDate && now <= endDate) {
        status = 'active';
    } else if (now > endDate) {
        status = 'completed';
    }

    const batchData = {
        ...payload,
        id,
        name: payload.name || `${payload.courseName} - ${id}`,
        status,
        isDeleted: false,
    };

    const newBatch = await Batch.create(batchData);
    return newBatch;
};

// Get all batches (with courseId populated)
const getAllBatches = async (): Promise<IBatch[]> => {
    const batches = await Batch.find({ isDeleted: false })
        .populate(COURSE)
        .populate('mentorId', 'name image designation')
        .sort({ createdAt: -1 });
    return batches;
};

// Get single batch by ID
const getBatchById = async (id: string): Promise<IBatch | null> => {
    const batch = await Batch.findOne({ id, isDeleted: false })
        .populate('courseId', 'title image type')
        .populate('mentorId', 'name image designation');
    return batch;
};

// Get batches by course
const getBatchesByCourse = async (courseId: string): Promise<IBatch[]> => {
    const batches = await Batch.find({ courseId, isDeleted: false })
        .populate('courseId', 'title image type')
        .sort({ createdAt: -1 });
    return batches;
};

// Update batch — allow editing id manually too, with uniqueness check
const updateBatch = async (id: string, body: Partial<IBatch>): Promise<IBatch | null> => {
    const payload = clean(body);
    if (payload.id !== undefined) {
        const newId = (payload.id || '').trim();
        if (!newId) {
            throw new Error('Batch ID cannot be empty.');
        }
        if (newId !== id) {
            const clash = await Batch.findOne({ id: newId, isDeleted: false }).lean();
            if (clash) {
                throw new Error(`Batch ID "${newId}" already exists.`);
            }
        }
        payload.id = newId;
    }

    const batch = await Batch.findOneAndUpdate(
        { id, isDeleted: false },
        payload,
        { new: true }
    ).populate('courseId', 'title image type');
    return batch;
};

// Delete batch (soft delete)
const deleteBatch = async (id: string): Promise<IBatch | null> => {
    const batch = await Batch.findOneAndUpdate(
        { id, isDeleted: false },
        { isDeleted: true },
        { new: true }
    );
    // Classes still to come must not stay on anybody's schedule
    if (batch) await ClassSchedule.updateMany({ batchId: batch._id, isDeleted: false, date: { $gt: new Date() }, status: 'scheduled' }, { isDeleted: true });
    return batch;
};

// Get batches by mentor (via userId)
const getBatchesByMentor = async (userId: string): Promise<IBatch[]> => {
    const mine = await batchesOfMentor(userId);
    if (!mine) return [];
    const batches = await Batch.find(mine)
        .populate(COURSE)
        .populate('mentorId', 'name image designation')
        .sort({ startDate: -1 });
    return batches;
};

export const BatchService = {
    createBatch,
    getAllBatches,
    getBatchById,
    getBatchesByCourse,
    getBatchesByMentor,
    updateBatch,
    deleteBatch,
};
