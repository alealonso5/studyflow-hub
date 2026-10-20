export type Subject = {
  id: string;
  user_id: string;
  name: string;
  color: string;
  difficulty: number;
  progress: number;
  next_exam_date: string | null;
  estimated_hours: number | null;
  created_at: string;
  updated_at: string;
};

export type CreateSubjectInput = {
  name: string;
  color: string;
  difficulty: number;
  progress: number;
  next_exam_date: string | null;
  estimated_hours: number | null;
};

export type UpdateSubjectInput = Partial<CreateSubjectInput>;
