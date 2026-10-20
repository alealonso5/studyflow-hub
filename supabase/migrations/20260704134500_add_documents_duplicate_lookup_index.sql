create index if not exists documents_duplicate_lookup_idx
on public.documents(user_id, subject_id, document_type, lower(file_name));
