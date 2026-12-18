import { z } from 'zod';

const text = (max: number) => z.string().trim().max(max);

// Only a title and the writing itself are needed; everything else may be left empty
const fields = z.object({
    title: text(200).min(1, 'Title is required'),
    content: text(100000).min(1, 'Content is required'),
    slug: text(200).optional(),
    titleBn: text(200).optional(),
    excerpt: text(500).optional(),
    excerptBn: text(500).optional(),
    contentBn: text(100000).optional(),
    category: text(60).optional().transform((v) => (v === '' ? undefined : v)),
    author: text(80).optional().transform((v) => (v === '' ? undefined : v)),
    image: text(1000).regex(/^(https?:\/\/\S+|\/\S+)?$/, 'Paste a full picture link, or a path that starts with /').optional(),
    tags: z.array(text(40).min(1)).max(12).optional(),
    status: z.enum(['published', 'draft']).optional(),
    featured: z.boolean().optional(),
});

export const createBlogSchema = z.object({ body: fields });
export const updateBlogSchema = z.object({ body: fields.partial() });
