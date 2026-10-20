import { z } from "zod";

import { planningRatingSchema, planningTitleSchema } from "../planning/validation.ts";

export const createSubjectTopicSchema = z
  .object({
    subject_id: z.string().uuid(),
    title: planningTitleSchema,
    position: z.number().int().min(0).max(2147483647).optional(),
    difficulty: planningRatingSchema.optional(),
    importance: planningRatingSchema.optional(),
    mastery_level: planningRatingSchema.nullable().optional(),
  })
  .strict();

export const updateSubjectTopicSchema = createSubjectTopicSchema
  .omit({ subject_id: true })
  .partial();
