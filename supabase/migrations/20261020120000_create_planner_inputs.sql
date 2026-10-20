-- Phase 1: persistent inputs only. No proposals, blocks or automatic plans.
-- Existing subjects.next_exam_date is intentionally preserved.
begin;

-- A composite key makes ownership enforceable by foreign keys, not just RLS.
alter table public.subjects
  add constraint subjects_id_user_id_key unique (id, user_id);

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  name text not null,
  exam_date date not null,
  description text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint exams_name_not_empty check (length(btrim(name)) > 0),
  constraint exams_subject_owner_fk foreign key (subject_id, user_id)
    references public.subjects(id, user_id) on delete cascade,
  constraint exams_id_subject_user_key unique (id, subject_id, user_id)
);

create index exams_user_date_idx on public.exams(user_id, exam_date);
create index exams_subject_user_idx on public.exams(subject_id, user_id);

create table public.subject_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  title text not null,
  position integer not null default 0,
  difficulty integer not null default 3,
  importance integer not null default 3,
  mastery_level integer null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subject_topics_title_not_empty check (length(btrim(title)) > 0),
  constraint subject_topics_position_non_negative check (position >= 0),
  constraint subject_topics_difficulty_range check (difficulty between 1 and 5),
  constraint subject_topics_importance_range check (importance between 1 and 5),
  constraint subject_topics_mastery_range check (mastery_level is null or mastery_level between 1 and 5),
  constraint subject_topics_subject_owner_fk foreign key (subject_id, user_id)
    references public.subjects(id, user_id) on delete cascade,
  constraint subject_topics_id_subject_user_key unique (id, subject_id, user_id)
);

create index subject_topics_user_idx on public.subject_topics(user_id);
create index subject_topics_subject_position_idx
  on public.subject_topics(subject_id, user_id, position);

create table public.study_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject_id uuid not null,
  topic_id uuid null,
  exam_id uuid null,
  title text not null,
  estimated_minutes integer not null,
  completed_minutes integer not null default 0,
  importance integer not null default 3,
  deadline date null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_tasks_title_not_empty check (length(btrim(title)) > 0),
  constraint study_tasks_estimated_minutes_positive check (estimated_minutes > 0),
  constraint study_tasks_completed_minutes_non_negative check (completed_minutes >= 0),
  constraint study_tasks_importance_range check (importance between 1 and 5),
  constraint study_tasks_status_valid check (status in ('pending', 'in_progress', 'completed', 'cancelled')),
  constraint study_tasks_subject_owner_fk foreign key (subject_id, user_id)
    references public.subjects(id, user_id) on delete cascade,
  -- MATCH SIMPLE allows a null topic/exam while subject and owner stay required.
  -- Direct deletion of a referenced topic/exam requires unlinking its tasks first.
  -- NO ACTION (rather than RESTRICT) also permits the subject's full cascade.
  constraint study_tasks_topic_owner_subject_fk foreign key (topic_id, subject_id, user_id)
    references public.subject_topics(id, subject_id, user_id) on delete no action,
  constraint study_tasks_exam_owner_subject_fk foreign key (exam_id, subject_id, user_id)
    references public.exams(id, subject_id, user_id) on delete no action
);

create index study_tasks_user_deadline_idx on public.study_tasks(user_id, deadline);
create index study_tasks_subject_status_idx on public.study_tasks(subject_id, user_id, status);
create index study_tasks_topic_idx on public.study_tasks(topic_id, subject_id, user_id);
create index study_tasks_exam_idx on public.study_tasks(exam_id, subject_id, user_id);

create table public.study_availability (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  iso_weekday integer not null,
  available_minutes integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_availability_iso_weekday_range check (iso_weekday between 1 and 7),
  constraint study_availability_minutes_range check (available_minutes between 0 and 1440),
  constraint study_availability_user_weekday_key unique (user_id, iso_weekday)
);

comment on column public.study_availability.iso_weekday is 'ISO 8601: Monday = 1, Sunday = 7.';

create table public.availability_overrides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  availability_date date not null,
  available_minutes integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint availability_overrides_minutes_range check (available_minutes between 0 and 1440),
  constraint availability_overrides_user_date_key unique (user_id, availability_date)
);

-- UNIQUE indexes above also support availability queries by user and date/day.
create trigger exams_set_updated_at before update on public.exams
  for each row execute function public.set_updated_at();
create trigger subject_topics_set_updated_at before update on public.subject_topics
  for each row execute function public.set_updated_at();
create trigger study_tasks_set_updated_at before update on public.study_tasks
  for each row execute function public.set_updated_at();
create trigger study_availability_set_updated_at before update on public.study_availability
  for each row execute function public.set_updated_at();
create trigger availability_overrides_set_updated_at before update on public.availability_overrides
  for each row execute function public.set_updated_at();

alter table public.exams enable row level security;
alter table public.subject_topics enable row level security;
alter table public.study_tasks enable row level security;
alter table public.study_availability enable row level security;
alter table public.availability_overrides enable row level security;

create policy "Users can read their own exams" on public.exams
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can insert their own exams" on public.exams
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own exams" on public.exams
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own exams" on public.exams
  for delete to authenticated using (auth.uid() = user_id);

create policy "Users can read their own subject topics" on public.subject_topics
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can insert their own subject topics" on public.subject_topics
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own subject topics" on public.subject_topics
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own subject topics" on public.subject_topics
  for delete to authenticated using (auth.uid() = user_id);

create policy "Users can read their own study tasks" on public.study_tasks
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can insert their own study tasks" on public.study_tasks
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own study tasks" on public.study_tasks
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own study tasks" on public.study_tasks
  for delete to authenticated using (auth.uid() = user_id);

create policy "Users can read their own study availability" on public.study_availability
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can insert their own study availability" on public.study_availability
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own study availability" on public.study_availability
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own study availability" on public.study_availability
  for delete to authenticated using (auth.uid() = user_id);

create policy "Users can read their own availability overrides" on public.availability_overrides
  for select to authenticated using (auth.uid() = user_id);
create policy "Users can insert their own availability overrides" on public.availability_overrides
  for insert to authenticated with check (auth.uid() = user_id);
create policy "Users can update their own availability overrides" on public.availability_overrides
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users can delete their own availability overrides" on public.availability_overrides
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.exams, public.subject_topics, public.study_tasks,
  public.study_availability, public.availability_overrides from public, anon, authenticated;
grant select, insert, update, delete on public.exams, public.subject_topics,
  public.study_tasks, public.study_availability, public.availability_overrides to authenticated;

commit;
