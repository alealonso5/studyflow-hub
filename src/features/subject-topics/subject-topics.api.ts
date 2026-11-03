import { getSupabaseClient } from "@/lib/supabase/client";
import type { ReadPage } from "@/lib/supabase/pagination";

import type { CreateSubjectTopicInput, SubjectTopic, UpdateSubjectTopicInput } from "./types";
import { createSubjectTopicSchema, updateSubjectTopicSchema } from "./validation";

const topicColumns =
  "id,user_id,subject_id,title,position,difficulty,importance,mastery_level,created_at,updated_at";

export async function getSubjectTopics(
  userId: string,
  subjectId?: string,
  page?: ReadPage,
): Promise<SubjectTopic[]> {
  let query = getSupabaseClient().from("subject_topics").select(topicColumns).eq("user_id", userId);
  if (subjectId) query = query.eq("subject_id", subjectId);
  query = query.order("position").order("id");
  if (page) query = query.range(page.from, page.to);
  const { data, error } = await query;
  if (error) throw new Error(`Supabase: ${error.message}`);
  return (data ?? []) as SubjectTopic[];
}

export async function createSubjectTopic(
  userId: string,
  input: CreateSubjectTopicInput,
): Promise<SubjectTopic> {
  const values = createSubjectTopicSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("subject_topics")
    .insert({ ...values, user_id: userId })
    .select(topicColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as SubjectTopic;
}

export async function updateSubjectTopic(
  userId: string,
  topicId: string,
  input: UpdateSubjectTopicInput,
): Promise<SubjectTopic> {
  const values = updateSubjectTopicSchema.parse(input);
  const { data, error } = await getSupabaseClient()
    .from("subject_topics")
    .update(values)
    .eq("user_id", userId)
    .eq("id", topicId)
    .select(topicColumns)
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
  return data as SubjectTopic;
}

export async function deleteSubjectTopic(userId: string, topicId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from("subject_topics")
    .delete()
    .eq("user_id", userId)
    .eq("id", topicId)
    .select("id")
    .single();
  if (error) throw new Error(`Supabase: ${error.message}`);
}
