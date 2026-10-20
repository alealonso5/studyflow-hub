import { z } from "zod";

export const planningRatingSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]);

export const planningDateSchema = z.string().refine((value) => {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, "La fecha debe ser una fecha valida con formato YYYY-MM-DD.");

export const planningTitleSchema = z.string().trim().min(1, "El nombre o titulo es obligatorio.");
export const planningMinutesSchema = z.number().int().min(0).max(2147483647);
