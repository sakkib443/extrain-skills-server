import { Schema, model } from 'mongoose';
import { IBlog } from './blog.interface';

const blogSchema = new Schema<IBlog>(
    {
        // sparse: posts from before the slug existed have none
        slug: { type: String, unique: true, sparse: true, trim: true },
        title: { type: String, required: true, trim: true },
        titleBn: { type: String },
        excerpt: { type: String },
        excerptBn: { type: String },
        content: { type: String, required: true },
        contentBn: { type: String },
        category: { type: String, default: 'Other' },
        author: { type: String, default: 'Extrain Skills' },
        image: { type: String, default: '' },
        tags: [{ type: String }],
        status: {
            type: String,
            enum: ['published', 'draft'],
            default: 'published'
        },
        featured: { type: Boolean, default: false },
    },
    { timestamps: true }
);

export const Blog = model<IBlog>('Blog', blogSchema);
