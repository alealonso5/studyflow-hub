import { getSupabaseClient } from "@/lib/supabase/client";
import type { ReadPage } from "@/lib/supabase/pagination";

import { planningDateSchema } from "../planning/validation";
import type {
  AvailabilityOverride,
  IsoWeekday,
  SetAvailabilityOverrideInput,
  SetStudyAvailabilityInput,
  StudyAvailability,
} from "./types";
import {
  isoWeekdaySchema,
  setAvailabilityOverrideSchema,
  setStudyAvailabilitySchema,
} from "./validation";

const availabilityColumns = "id,user_id,iso_weekday,available_minutes,created_at,updated_at";
const overrideColumns = "id,user_id,availability_date,available_minutes,created_at,updated_at";

export async function getStudyAvailability(
  userId: string,
  page?: ReadPage,
): Promise<StudyAvailability[]> {
  let query = getSupabaseClient()
    .from("study_availability")
    .select(availabilityColumns)
    .eq("user_id", userId)
    .order("iso_weekday");
  if (page) query = query.range(page.from, page.to);
  const { data, error } = await query;
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (data ?? []) as StudyAvailability[];
}

export async function setStudyAvailability(
  userId: string,
  input: SetStudyAvailabilityInput,
): Promise<StudyAvailability> {
  const values = setStudyAvailabilitySchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("study_availability")
    .upsert({ ...values, user_id: userId }, { onConflict: "user_id,iso_weekday" })
    .select(availabilityColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as StudyAvailability;
}

export async function deleteStudyAvailability(userId: string, weekday: IsoWeekday): Promise<void> {
  const day = isoWeekdaySchema.parse(weekday);
  const { error } = await getSupabaseClient()
    .from("study_availability")
    .delete()
    .eq("user_id", userId)
    .eq("iso_weekday", day)
    .select("id")
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
}

export async function getAvailabilityOverrides(
  userId: string,
  startDate: string,
  endDate: string,
  page?: ReadPage,
): Promise<AvailabilityOverride[]> {
  const start = planningDateSchema.parse(startDate);
  const end = planningDateSchema.parse(endDate);
  if (start > end) throw new Error("La fecha inicial no puede ser posterior a la final.");
  let query = getSupabaseClient()
    .from("availability_overrides")
    .select(overrideColumns)
    .eq("user_id", userId)
    .gte("availability_date", start)
    .lte("availability_date", end)
    .order("availability_date");
  if (page) query = query.range(page.from, page.to);
  const { data, error } = await query;
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (data ?? []) as AvailabilityOverride[];
}

export async function setAvailabilityOverride(
  userId: string,
  input: SetAvailabilityOverrideInput,
): Promise<AvailabilityOverride> {
  const values = setAvailabilityOverrideSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("availability_overrides")
    .upsert({ ...values, user_id: userId }, { onConflict: "user_id,availability_date" })
    .select(overrideColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as AvailabilityOverride;
}

export async function deleteAvailabilityOverride(userId: string, date: string): Promise<void> {
  const day = planningDateSchema.parse(date);
  const { error } = await getSupabaseClient()
    .from("availability_overrides")
    .delete()
    .eq("user_id", userId)
    .eq("availability_date", day)
    .select("id")
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
}
