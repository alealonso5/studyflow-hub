import { getSupabaseClient } from "@/lib/supabase/client";

import type { CreateExamInput, Exam, UpdateExamInput } from "./types";
import { createExamSchema, updateExamSchema } from "./validation";

const examColumns = "id,user_id,subject_id,name,exam_date,description,created_at,updated_at";

export async function getExams(userId: string, subjectId?: string): Promise<Exam[]> {
  let query = getSupabaseClient().from("exams").select(examColumns).eq("user_id", userId);
  if (subjectId) query = query.eq("subject_id", subjectId);
  const { data, error } = await query.order("exam_date").order("id");
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (data ?? []) as Exam[];
}

export async function createExam(userId: string, input: CreateExamInput): Promise<Exam> {
  const values = createExamSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("exams")
    .insert({ ...values, user_id: userId })
    .select(examColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as Exam;
}

export async function updateExam(
  userId: string,
  examId: string,
  input: UpdateExamInput,
): Promise<Exam> {
  const values = updateExamSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("exams")
    .update(values)
    .eq("user_id", userId)
    .eq("id", examId)
    .select(examColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as Exam;
}

export async function deleteExam(userId: string, examId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("exams")
    .delete()
    .eq("user_id", userId)
    .eq("id", examId)
    .select("id")
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
}
