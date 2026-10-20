create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text not null default '#2563eb',
  difficulty integer not null default 3,
  progress integer not null default 0,
  next_exam_date date null,
  estimated_hours numeric null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subjects_name_not_empty check (length(btrim(name)) > 0),
  constraint subjects_difficulty_range check (difficulty between 1 and 5),
  constraint subjects_progress_range check (progress between 0 and 100),
  constraint subjects_estimated_hours_non_negative check (
    estimated_hours is null or estimated_hours >= 0
  )
);

create index if not exists subjects_user_id_idx on public.subjects(user_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists subjects_set_updated_at on public.subjects;

create trigger subjects_set_updated_at
before update on public.subjects
for each row
execute function public.set_updated_at();

alter table public.subjects enable row level security;

create policy "Users can read their own subjects"
on public.subjects
for select
using (auth.uid() = user_id);

create policy "Users can insert their own subjects"
on public.subjects
for insert
with check (auth.uid() = user_id);

create policy "Users can update their own subjects"
on public.subjects
for update
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "Users can delete their own subjects"
on public.subjects
for delete
using (auth.uid() = user_id);
