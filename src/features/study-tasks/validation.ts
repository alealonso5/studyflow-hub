import { z } from "zod";

import {
  planningDateSchema,
  planningMinutesSchema,
  planningRatingSchema,
  planningTitleSchema,
} from "../planning/validation.ts";

export const studyTaskStatusSchema = z.enum(["pending", "in_progress", "completed", "cancelled"]);

export const createStudyTaskSchema = z
  .object({
    subject_id: z.string().uuid(),
    topic_id: z.string().uuid().nullable().optional(),
    exam_id: z.string().uuid().nullable().optional(),
    title: planningTitleSchema,
    estimated_minutes: planningMinutesSchema.min(1),
    completed_minutes: planningMinutesSchema.optional(),
    importance: planningRatingSchema.optional(),
    deadline: planningDateSchema.nullable().optional(),
    status: studyTaskStatusSchema.optional(),
  })
  .strict();

export const updateStudyTaskSchema = createStudyTaskSchema.omit({ subject_id: true }).partial();
