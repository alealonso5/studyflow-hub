import type { PlanningDate } from "../planning/types";

export type Exam = {
  id: string;
  user_id: string;
  subject_id: string;
  name: string;
  exam_date: PlanningDate;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type CreateExamInput = {
  subject_id: string;
  name: string;
  exam_date: PlanningDate;
  description?: string | null;
};

// Ownership and subject are immutable through the data API.
export type UpdateExamInput = Partial<Omit<CreateExamInput, "subject_id">>;
