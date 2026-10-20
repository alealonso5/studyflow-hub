import { z } from "zod";

import { planningDateSchema, planningTitleSchema } from "../planning/validation.ts";

export const createExamSchema = z
  .object({
    subject_id: z.string().uuid(),
    name: planningTitleSchema,
    exam_date: planningDateSchema,
    description: z.string().trim().nullable().optional(),
  })
  .strict();

export const updateExamSchema = createExamSchema.omit({ subject_id: true }).partial();
