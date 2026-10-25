import { planningDateSchema } from "../planning/validation";
import type { IsoWeekday } from "./types";
import { setAvailabilityOverrideSchema, setStudyAvailabilitySchema } from "./validation";

export const isoDays: { value: IsoWeekday; label: string }[] = [
  { value: 1, label: "Lunes" },
  { value: 2, label: "Martes" },
  { value: 3, label: "Miércoles" },
  { value: 4, label: "Jueves" },
  { value: 5, label: "Viernes" },
  { value: 6, label: "Sábado" },
  { value: 7, label: "Domingo" },
];
const minutes = (value: string) => (value.trim() === "" ? Number.NaN : Number(value));
const options = {
  errorMap: (issue: { path: (string | number)[] }, context: { defaultError: string }) => ({
    message:
      issue.path[0] === "available_minutes"
        ? "Introduce minutos enteros entre 0 y 1440. Un campo vacío no equivale a cero."
        : context.defaultError,
  }),
};
export function parseWeeklyAvailabilityForm(iso_weekday: IsoWeekday, value: string) {
  return setStudyAvailabilitySchema.safeParse(
    { iso_weekday, available_minutes: minutes(value) },
    options,
  );
}
export function parseOverrideForm(date: string, value: string) {
  return setAvailabilityOverrideSchema.safeParse(
    { availability_date: date, available_minutes: minutes(value) },
    options,
  );
}
export function getMonthRange(month: string) {
  if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Selecciona un mes válido.");
  const start = planningDateSchema.parse(month + "-01");
  const end = new Date(start + "T00:00:00.000Z");
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { start, end: planningDateSchema.parse(end.toISOString().split("T")[0]) };
}
export function formatAvailableMinutes(value: number | null, dayOff = true): string {
  if (value === null) return "Sin definir";
  if (value === 0) return dayOff ? "0 min · Sin estudio" : "0 min";
  const hours = Math.floor(value / 60),
    rest = value % 60;
  return [hours ? hours + " h" : "", rest ? rest + " min" : ""].filter(Boolean).join(" ");
}
