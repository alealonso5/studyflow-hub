import type { PlanningDate, PlanningRating } from "../planning/types";

export type StudyTaskStatus = "pending" | "in_progress" | "completed" | "cancelled";

export type StudyTask = {
  id: string;
  user_id: string;
  subject_id: string;
  topic_id: string | null;
  exam_id: string | null;
  title: string;
  estimated_minutes: number;
  completed_minutes: number;
  importance: PlanningRating;
  deadline: PlanningDate | null;
  status: StudyTaskStatus;
  created_at: string;
  updated_at: string;
};

export type CreateStudyTaskInput = {
  subject_id: string;
  topic_id?: string | null;
  exam_id?: string | null;
  title: string;
  estimated_minutes: number;
  completed_minutes?: number;
  importance?: PlanningRating;
  deadline?: PlanningDate | null;
  status?: StudyTaskStatus;
};

export type UpdateStudyTaskInput = Partial<Omit<CreateStudyTaskInput, "subject_id">>;
