import { isValidObjectId } from 'mongoose';
import { Blog } from './blog.model';
import { IBlog } from './blog.interface';

const slugify = (value: string) =>
    value.toLowerCase().trim().replace(/[^a-z0-9\u0980-\u09FF]+/g, '-').replace(/^-+|-+$/g, '');

// A free address for the post: "my-post", then "my-post-2", "my-post-3"…
const freeSlug = async (wanted: string, exceptId?: string) => {
    const base = slugify(wanted) || 'blog';
    for (let n = 1; ; n++) {
        const slug = n === 1 ? base : `${base}-${n}`;
        const taken = await Blog.exists({ slug, ...(exceptId && { _id: { $ne: exceptId } }) });
        if (!taken) return slug;
    }
};

// The address holds the post's slug; the old database id still works
const byKey = (key: string) => (isValidObjectId(key) ? { $or: [{ _id: key }, { slug: key }] } : { slug: key });

const createBlogService = async (payload: IBlog) =>
    Blog.create({ ...payload, slug: await freeSlug(payload.slug || payload.title) });

// Visitors only get published posts; the admin list asks for drafts too
const getAllBlogsService = async (withDrafts = false) =>
    Blog.find(withDrafts ? {} : { status: 'published' }).sort({ createdAt: -1 });

const getSingleBlogService = async (key: string, withDrafts = false) =>
    Blog.findOne({ ...byKey(key), ...(!withDrafts && { status: 'published' }) });

const updateBlogService = async (id: string, payload: Partial<IBlog>) => {
    const blog = await Blog.findById(id);
    if (!blog) return null;
    const changes = { ...payload };
    if (payload.slug && payload.slug !== blog.slug) changes.slug = await freeSlug(payload.slug, id);
    else if (!blog.slug) changes.slug = await freeSlug(payload.title || blog.title, id);
    else delete changes.slug; // the address stays, so links already shared keep working
    blog.set(changes);
    return blog.save();
};

const deleteBlogService = async (id: string) => Blog.findByIdAndDelete(id);

const getFeaturedBlogsService = async () =>
    Blog.find({ featured: true, status: 'published' }).sort({ createdAt: -1 }).limit(5);

const getBlogsByCategoryService = async (category: string) =>
    Blog.find({ category, status: 'published' }).sort({ createdAt: -1 });

export const BlogService = {
    createBlogService,
    getAllBlogsService,
    getSingleBlogService,
    updateBlogService,
    deleteBlogService,
    getFeaturedBlogsService,
    getBlogsByCategoryService,
};
