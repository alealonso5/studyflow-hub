import { getSupabaseClient } from "@/lib/supabase/client";

import type {
  DocumentType,
  StudyDocument,
  UpdateDocumentInput,
  UploadDocumentInput,
} from "./types";

const DOCUMENTS_BUCKET = "study-documents";
const documentColumns =
  "id,user_id,subject_id,title,document_type,file_path,file_name,file_size,mime_type,page_count,difficulty,professor_importance,is_exam_relevant,exercise_count,student_notes,uploaded_at,created_at,updated_at";

function toErrorMessage(message: string) {
  return `Supabase: ${message}`;
}

export async function getDocumentsBySubject(
  userId: string,
  subjectId: string,
): Promise<StudyDocument[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select(documentColumns)
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .order("uploaded_at", { ascending: false });

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return (data ?? []) as StudyDocument[];
}

export async function getDocumentsForUser(userId: string): Promise<StudyDocument[]> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select(documentColumns)
    .eq("user_id", userId)
    .order("uploaded_at", { ascending: false });

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return (data ?? []) as StudyDocument[];
}

export async function findDuplicateDocuments({
  documentType,
  fileNames,
  subjectId,
  userId,
}: {
  documentType: DocumentType;
  fileNames: string[];
  subjectId: string;
  userId: string;
}): Promise<StudyDocument[]> {
  const normalizedFileNames = new Set(fileNames.map(normalizeFileName));

  if (normalizedFileNames.size === 0) {
    return [];
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .select(documentColumns)
    .eq("user_id", userId)
    .eq("subject_id", subjectId)
    .eq("document_type", documentType);

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return ((data ?? []) as StudyDocument[]).filter((document) =>
    normalizedFileNames.has(normalizeFileName(document.file_name)),
  );
}

export async function uploadDocument(
  userId: string,
  subjectId: string,
  input: UploadDocumentInput,
): Promise<StudyDocument> {
  const supabase = getSupabaseClient();
  const documentId = crypto.randomUUID();
  const safeFileName = sanitizeFileName(input.file.name);
  const filePath = `${userId}/${subjectId}/${documentId}/${safeFileName}`;

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(filePath, input.file, {
      cacheControl: "3600",
      contentType: input.file.type || "application/pdf",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(toErrorMessage(uploadError.message));
  }

  const { data, error } = await supabase
    .from("documents")
    .insert({
      id: documentId,
      user_id: userId,
      subject_id: subjectId,
      title: titleFromFileName(input.file.name),
      document_type: input.document_type,
      file_path: filePath,
      file_name: input.file.name,
      file_size: input.file.size,
      mime_type: input.file.type || "application/pdf",
    })
    .select(documentColumns)
    .single();

  if (error) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([filePath]);
    throw new Error(toErrorMessage(error.message));
  }

  return data as StudyDocument;
}

export async function replaceDocumentFile(
  document: StudyDocument,
  file: File,
): Promise<{ document: StudyDocument; oldFileDeleteError: string | null }> {
  const supabase = getSupabaseClient();
  const safeFileName = sanitizeFileName(file.name);
  const filePath = `${document.user_id}/${document.subject_id}/${document.id}/${Date.now()}-${safeFileName}`;

  const { error: uploadError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(filePath, file, {
      cacheControl: "3600",
      contentType: file.type || "application/pdf",
      upsert: false,
    });

  if (uploadError) {
    throw new Error(toErrorMessage(uploadError.message));
  }

  const { data, error } = await supabase
    .from("documents")
    .update({
      file_path: filePath,
      file_name: file.name,
      file_size: file.size,
      mime_type: file.type || "application/pdf",
    })
    .eq("id", document.id)
    .select(documentColumns)
    .single();

  if (error) {
    await supabase.storage.from(DOCUMENTS_BUCKET).remove([filePath]);
    throw new Error(toErrorMessage(error.message));
  }

  const { error: removeError } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .remove([document.file_path]);

  return {
    document: data as StudyDocument,
    oldFileDeleteError: removeError ? toErrorMessage(removeError.message) : null,
  };
}

export async function updateDocument(
  documentId: string,
  input: UpdateDocumentInput,
): Promise<StudyDocument> {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("documents")
    .update(input)
    .eq("id", documentId)
    .select(documentColumns)
    .single();

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return data as StudyDocument;
}

export async function deleteDocument(documentId: string, filePath: string): Promise<void> {
  const supabase = getSupabaseClient();
  const { error: storageError } = await supabase.storage.from(DOCUMENTS_BUCKET).remove([filePath]);

  if (storageError) {
    throw new Error(toErrorMessage(storageError.message));
  }

  const { error } = await supabase.from("documents").delete().eq("id", documentId);

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }
}

export function getDocumentsBucketName() {
  return DOCUMENTS_BUCKET;
}

export function documentsForType(documents: StudyDocument[], type: DocumentType) {
  return documents.filter((document) => document.document_type === type);
}

function sanitizeFileName(fileName: string) {
  const fallback = "document.pdf";
  const normalized = fileName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return normalized || fallback;
}

function titleFromFileName(fileName: string) {
  const withoutExtension = fileName.replace(/\.pdf$/i, "");
  const title = withoutExtension.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

  return title || "Documento PDF";
}

function normalizeFileName(fileName: string) {
  return fileName.trim().toLowerCase();
}
