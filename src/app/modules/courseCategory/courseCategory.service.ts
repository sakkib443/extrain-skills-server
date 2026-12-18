import { ICategory } from "./courseCategory.interface";
import { Category } from "./courseCategory.model";


// CREATE → নতুন category তৈরি করে
// The same name twice (capital letters aside) would show two equal choices in the course filter
const refuseTakenName = async (name?: string, exceptId?: string) => {
  if (!name) return;
  const pattern = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
  if (await Category.exists({ name: pattern, ...(exceptId && { _id: { $ne: exceptId } }) })) {
    throw Object.assign(new Error('A category with this name already exists'), { status: 409 });
  }
};

// The number is given here when none is sent: one more than the highest
const createCategoryServices = async (payload: Partial<ICategory>): Promise<ICategory> => {
  await refuseTakenName(payload.name);
  const last = await Category.findOne().sort({ id: -1 });
  const newCategory = await Category.create({ ...payload, id: payload.id ?? (last?.id || 0) + 1 });
  return newCategory;
};

// READ → সব category নিয়ে আসে - ID অনুযায়ী ascending order
const getAllCategoriesServices = async (): Promise<ICategory[]> => {
  const categories = await Category.find({}).sort({ _id: 1 });
  return categories;
};

// READ → একক category আইডি দিয়ে নিয়ে আসে
const getSingleCategoryServices = async (id: number): Promise<ICategory | null> => {
  const category = await Category.findOne({ id });
  return category;
};

// DELETE → মঙ্গোডিবি _id দিয়ে ডিলিট
const deleteCategoryServices = async (id: string): Promise<ICategory | null> => {
  return await Category.findByIdAndDelete(id);
};

// UPDATE → মঙ্গোডিবি _id দিয়ে আপডেট
const updateCategoryServices = async (
  id: string,
  payload: Partial<ICategory>
): Promise<ICategory | null> => {
  await refuseTakenName(payload.name, id);
  return await Category.findByIdAndUpdate(id, payload, { new: true, runValidators: true });
};

export const CategoryService = {
  createCategoryServices,
  getAllCategoriesServices,
  getSingleCategoryServices,
  updateCategoryServices,
  deleteCategoryServices,
};
