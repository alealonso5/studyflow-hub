export type DocumentType = "notes" | "exercises" | "exam" | "test";

export type StudyDocument = {
  id: string;
  user_id: string;
  subject_id: string;
  title: string;
  document_type: DocumentType;
  file_path: string;
  file_name: string;
  file_size: number | null;
  mime_type: string | null;
  page_count: number | null;
  difficulty: number | null;
  professor_importance: number | null;
  is_exam_relevant: boolean;
  exercise_count: number | null;
  student_notes: string | null;
  uploaded_at: string;
  created_at: string;
  updated_at: string;
};

export type UploadDocumentInput = {
  file: File;
  document_type: DocumentType;
};

export type UpdateDocumentInput = {
  title?: string;
  document_type?: DocumentType;
  page_count?: number | null;
  difficulty?: number | null;
  professor_importance?: number | null;
  is_exam_relevant?: boolean;
  exercise_count?: number | null;
  student_notes?: string | null;
};
