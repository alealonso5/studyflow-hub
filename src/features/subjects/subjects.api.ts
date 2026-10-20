import { getSupabaseClient } from "@/lib/supabase/client";

import type { CreateSubjectInput, Subject, UpdateSubjectInput } from "./types";

const subjectColumns =
  "id,user_id,name,color,difficulty,progress,next_exam_date,estimated_hours,created_at,updated_at";

function toErrorMessage(message: string) {
  return `Supabase: ${message}`;
}

export async function getSubjects(userId: string): Promise<Subject[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("subjects")
    .select(subjectColumns)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return (data ?? []) as Subject[];
}

export async function createSubject(userId: string, input: CreateSubjectInput): Promise<Subject> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("subjects")
    .insert({ ...input, user_id: userId })
    .select(subjectColumns)
    .single();

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return data as Subject;
}

export async function updateSubject(
  subjectId: string,
  input: UpdateSubjectInput,
): Promise<Subject> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("subjects")
    .update(input)
    .eq("id", subjectId)
    .select(subjectColumns)
    .single();

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return data as Subject;
}

export async function deleteSubject(subjectId: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error } = await supabase.from("subjects").delete().eq("id", subjectId);

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }
}
