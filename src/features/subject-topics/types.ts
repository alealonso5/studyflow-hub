import type { PlanningRating } from "../planning/types";

export type SubjectTopic = {
  id: string;
  user_id: string;
  subject_id: string;
  title: string;
  position: number;
  difficulty: PlanningRating;
  importance: PlanningRating;
  mastery_level: PlanningRating | null;
  created_at: string;
  updated_at: string;
};

export type CreateSubjectTopicInput = {
  subject_id: string;
  title: string;
  position?: number;
  difficulty?: PlanningRating;
  importance?: PlanningRating;
  mastery_level?: PlanningRating | null;
};

export type UpdateSubjectTopicInput = Partial<Omit<CreateSubjectTopicInput, "subject_id">>;
