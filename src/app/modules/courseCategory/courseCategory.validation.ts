import { z } from 'zod';

// Zod Validation: API তে ডাটা আসার সময় চেক করার জন্য
const bodySchema = z.object({
  id: z.number({ required_error: "ID is required" }),
  name: z.string().min(1, "Name is required"),

});

export const categoryValidationSchema = z.object({ body: bodySchema });
