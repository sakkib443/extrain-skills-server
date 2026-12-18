import { z } from "zod";

const bodySchema = z.object({
  id: z.number(),
  title: z.string().min(1, "Title is required"),
  slug: z.string().min(1, "Slug is required"),

  // category কে ObjectId হিসেবে নেবে (string with length validation)
  category: z.string().min(1, "Category is required"),

  type: z.string().min(1, "Type is required"),
  courseKind: z.enum(["full", "short"]).optional(),
  image: z.string().regex(/^(https?:\/\/|\/)\S+$/, "Image must be a full link or a path starting with /"),
  fee: z.string().min(1, "Fee is required"),
  offerPrice: z.string().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  tagline: z.string().optional(),
  previewVideo: z.string().optional(),
  roadmap: z.array(z.object({ title: z.string().min(1), text: z.string().min(1) })).optional(),
  rating: z.number().min(0).max(5),
  totalRating: z.number().min(0),
  totalStudentsEnroll: z.number().min(0),

  // Mentor কে ObjectId হিসেবে নেবে (string with length validation)
  mentor: z.string().min(1, "Mentor ID is required"),

  technology: z.string().optional().default(""),
  courseStart: z.string().optional().default("Start anytime"),
  durationMonth: z.number().min(0).default(0),
  lectures: z.number().min(0).default(0),
  totalExam: z.number().min(0),
  totalProject: z.number().min(0),
  details: z.string().min(1, "Details are required"),
  courseOverview: z.string().min(1, "Course overview is required"),
  curriculum: z.array(z.string().min(1)),
  courseIncludes: z.array(
    z.object({
      icon: z.string().min(1),
      text: z.string().min(1),
    })
  ),
  softwareYoullLearn: z.array(z.string().min(1)),
  jobPositions: z.array(z.string().min(1)),
});

export const courseValidationSchema = z.object({ body: bodySchema });
