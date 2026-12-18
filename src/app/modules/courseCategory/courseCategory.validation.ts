import { z } from 'zod';

// Zod Validation: API তে ডাটা আসার সময় চেক করার জন্য
const bodySchema = z.object({
  id: z.number().int().positive().optional(), // given by the server when left out
  name: z.string({ required_error: "Name is required" }).trim().min(1, "Name is required").max(60),

});

export const categoryValidationSchema = z.object({ body: bodySchema });
export const categoryUpdateSchema = z.object({ body: bodySchema.partial() });
