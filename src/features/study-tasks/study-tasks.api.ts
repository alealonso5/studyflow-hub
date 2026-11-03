import { getSupabaseClient } from "@/lib/supabase/client";
import type { ReadPage } from "@/lib/supabase/pagination";

import type { CreateStudyTaskInput, StudyTask, UpdateStudyTaskInput } from "./types";
import { createStudyTaskSchema, updateStudyTaskSchema } from "./validation";

const taskColumns =
  "id,user_id,subject_id,topic_id,exam_id,title,estimated_minutes,completed_minutes,importance,deadline,status,created_at,updated_at";

export async function getStudyTasks(
  userId: string,
  subjectId?: string,
  page?: ReadPage,
): Promise<StudyTask[]> {
  let query = getSupabaseClient().from("study_tasks").select(taskColumns).eq("user_id", userId);
  if (subjectId) query = query.eq("subject_id", subjectId);
  query = query.order("deadline", { nullsFirst: false }).order("created_at").order("id");
  if (page) query = query.range(page.from, page.to);
  const { data, error } = await query;
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (data ?? []) as StudyTask[];
}

export async function createStudyTask(
  userId: string,
  input: CreateStudyTaskInput,
): Promise<StudyTask> {
  const values = createStudyTaskSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("study_tasks")
    .insert({ ...values, user_id: userId })
    .select(taskColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as StudyTask;
}

export async function updateStudyTask(
  userId: string,
  taskId: string,
  input: UpdateStudyTaskInput,
): Promise<StudyTask> {
  const values = updateStudyTaskSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("study_tasks")
    .update(values)
    .eq("user_id", userId)
    .eq("id", taskId)
    .select(taskColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as StudyTask;
}

export async function deleteStudyTask(userId: string, taskId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("study_tasks")
    .delete()
    .eq("user_id", userId)
    .eq("id", taskId)
    .select("id")
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
}
