import { planningDateSchema } from "../planning/validation.ts";
import type { AvailabilityOverride, IsoWeekday, StudyAvailability } from "./types";
import { setAvailabilityOverrideSchema, setStudyAvailabilitySchema } from "./validation.ts";

type WeeklyMinutes = readonly Pick<StudyAvailability, "iso_weekday" | "available_minutes">[];
type OverrideMinutes = readonly Pick<
  AvailabilityOverride,
  "availability_date" | "available_minutes"
>[];
export type EffectiveAvailability = { date: string; iso_weekday: IsoWeekday } & (
  | { source: "weekly" | "override"; available_minutes: number }
  | { source: "undefined"; available_minutes: null }
);

export function getIsoWeekday(date: string): IsoWeekday {
  const civilDate = planningDateSchema.parse(date);
  return (new Date(civilDate + "T00:00:00.000Z").getUTCDay() || 7) as IsoWeekday;
}
/** Compatibility helper: unknown days still yield 0. Use the richer resolver for planning. */
export function getAvailableMinutesForDate(
  date: string,
  weekly: WeeklyMinutes,
  overrides: OverrideMinutes,
): number {
  return getEffectiveAvailabilityForDate(date, weekly, overrides).available_minutes ?? 0;
}
/** Inputs must belong to one user. Missing availability differs from an explicit zero. */
export function getEffectiveAvailabilityForDate(
  date: string,
  weekly: WeeklyMinutes,
  overrides: OverrideMinutes,
): EffectiveAvailability {
  const iso_weekday = getIsoWeekday(date);
  const override = overrides.find((item) => item.availability_date === date);
  if (override) {
    const { available_minutes } = setAvailabilityOverrideSchema.parse({
      availability_date: override.availability_date,
      available_minutes: override.available_minutes,
    });
    return { date, iso_weekday, source: "override", available_minutes };
  }
  const day = weekly.find((item) => item.iso_weekday === iso_weekday);
  if (day) {
    const { available_minutes } = setStudyAvailabilitySchema.parse({
      iso_weekday: day.iso_weekday,
      available_minutes: day.available_minutes,
    });
    return { date, iso_weekday, source: "weekly", available_minutes };
  }
  return { date, iso_weekday, source: "undefined", available_minutes: null };
}
/** UTC is only civil-date arithmetic, never a student's midnight timestamp. */
export function addCivilDays(date: string, days: number): string {
  const valid = planningDateSchema.parse(date);
  if (!Number.isInteger(days))
    throw new Error("El desplazamiento debe ser un número entero de días.");
  const next = new Date(valid + "T00:00:00.000Z");
  next.setUTCDate(next.getUTCDate() + days);
  if (!Number.isFinite(next.getTime()))
    throw new Error("La fecha queda fuera del intervalo admitido.");
  return planningDateSchema.parse(next.toISOString().split("T")[0]);
}
/** Seven consecutive civil dates; deterministic, no clock, network, React or AI. */
export function getSevenDayAvailability(
  startDate: string,
  weekly: WeeklyMinutes,
  overrides: OverrideMinutes,
): EffectiveAvailability[] {
  return Array.from({ length: 7 }, (_, index) =>
    getEffectiveAvailabilityForDate(addCivilDays(startDate, index), weekly, overrides),
  );
}
