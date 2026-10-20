import { planningDateSchema } from "../planning/validation.ts";
import type { AvailabilityOverride, IsoWeekday, StudyAvailability } from "./types";

export function getIsoWeekday(date: string): IsoWeekday {
  const civilDate = planningDateSchema.parse(date);
  return (new Date(`${civilDate}T00:00:00.000Z`).getUTCDay() || 7) as IsoWeekday;
}

/** Pass availability for one user. An explicit zero override takes precedence. */
export function getAvailableMinutesForDate(
  date: string,
  weekly: readonly Pick<StudyAvailability, "iso_weekday" | "available_minutes">[],
  overrides: readonly Pick<AvailabilityOverride, "availability_date" | "available_minutes">[],
): number {
  const weekday = getIsoWeekday(date);
  const override = overrides.find((item) => item.availability_date === date);
  return (
    override?.available_minutes ??
    weekly.find((item) => item.iso_weekday === weekday)?.available_minutes ??
    0
  );
}
