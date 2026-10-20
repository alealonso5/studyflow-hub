create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null references public.subjects(id) on delete cascade,
  title text not null,
  document_type text not null,
  file_path text not null,
  file_name text not null,
  file_size bigint null,
  mime_type text null,
  page_count integer null,
  difficulty integer null,
  exercise_count integer null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_title_not_empty check (length(btrim(title)) > 0),
  constraint documents_type_valid check (document_type in ('notes', 'exercises', 'exam', 'test')),
  constraint documents_difficulty_range check (difficulty is null or difficulty between 1 and 5),
  constraint documents_page_count_positive check (page_count is null or page_count > 0),
  constraint documents_exercise_count_non_negative check (
    exercise_count is null or exercise_count >= 0
  )
);

create index if not exists documents_user_id_idx on public.documents(user_id);
create index if not exists documents_subject_id_idx on public.documents(subject_id);
create index if not exists documents_user_subject_type_idx
  on public.documents(user_id, subject_id, document_type);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists documents_set_updated_at on public.documents;

create trigger documents_set_updated_at
before update on public.documents
for each row
execute function public.set_updated_at();

alter table public.documents enable row level security;

create policy "Users can read their own documents"
on public.documents
for select
using (auth.uid() = user_id);

create policy "Users can insert documents for their subjects"
on public.documents
for insert
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.subjects
    where subjects.id = documents.subject_id
      and subjects.user_id = auth.uid()
  )
);

create policy "Users can update their own documents"
on public.documents
for update
using (auth.uid() = user_id)
with check (
  auth.uid() = user_id
  and exists (
    select 1
    from public.subjects
    where subjects.id = documents.subject_id
      and subjects.user_id = auth.uid()
  )
);

create policy "Users can delete their own documents"
on public.documents
for delete
using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('study-documents', 'study-documents', false, 52428800, array['application/pdf'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Users can read their own study document files"
on storage.objects
for select
using (
  bucket_id = 'study-documents'
  and auth.uid()::text = (storage.foldername(name))[1]
);

create policy "Users can upload their own study document files"
on storage.objects
for insert
with check (
  bucket_id = 'study-documents'
  and auth.uid()::text = (storage.foldername(name))[1]
);

create policy "Users can update their own study document files"
on storage.objects
for update
using (
  bucket_id = 'study-documents'
  and auth.uid()::text = (storage.foldername(name))[1]
)
with check (
  bucket_id = 'study-documents'
  and auth.uid()::text = (storage.foldername(name))[1]
);

create policy "Users can delete their own study document files"
on storage.objects
for delete
using (
  bucket_id = 'study-documents'
  and auth.uid()::text = (storage.foldername(name))[1]
);
