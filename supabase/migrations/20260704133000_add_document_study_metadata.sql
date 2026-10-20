alter table public.documents
add column if not exists professor_importance integer null,
add column if not exists is_exam_relevant boolean not null default false,
add column if not exists student_notes text null;

alter table public.documents
drop constraint if exists documents_professor_importance_range;

alter table public.documents
add constraint documents_professor_importance_range
check (professor_importance is null or professor_importance between 1 and 5);
