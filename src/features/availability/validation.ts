import { z } from "zod";

import { planningDateSchema } from "../planning/validation.ts";

export const isoWeekdaySchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal(6),
  z.literal(7),
]);

const availableMinutesSchema = z.number().int().min(0).max(1440);

export const setStudyAvailabilitySchema = z
  .object({ iso_weekday: isoWeekdaySchema, available_minutes: availableMinutesSchema })
  .strict();

export const setAvailabilityOverrideSchema = z
  .object({ availability_date: planningDateSchema, available_minutes: availableMinutesSchema })
  .strict();
