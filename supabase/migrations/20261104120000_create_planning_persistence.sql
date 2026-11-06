-- Phase 3B-2A. Prepared only; review before applying exclusively to TEST.
-- Requires the seven historical migrations. PostgreSQL 15+ (column SET NULL).
begin;

-- TRUNCATE bypasses RLS and row-level source triggers. Some Supabase defaults
-- grant it on historical tables. Existing application CRUD never needs it.
revoke truncate on public.subjects, public.documents, public.exams, public.subject_topics,
  public.study_tasks, public.study_availability, public.availability_overrides
  from public, anon, authenticated;

create schema planning_private;
revoke all on schema planning_private from public, anon, authenticated, service_role;

-- No auth FK deliberately: tombstones let auth.users cascades complete safely.
-- Contains only a UUID and a counter; never exposed through the Data API.
create table planning_private.source_versions (
  user_id uuid primary key,
  revision bigint not null default 0 check (revision >= 0)
);
alter table planning_private.source_versions enable row level security;
revoke all on planning_private.source_versions from public, anon, authenticated, service_role;

alter table public.study_tasks
  add constraint study_tasks_id_subject_user_key unique (id, subject_id, user_id);

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  engine_version text not null default 'weekly-v1' check (engine_version = 'weekly-v1'),
  status text not null default 'draft' check (status in ('draft', 'accepted')),
  revision integer not null default 1 check (revision > 0),
  source_revision bigint not null check (source_revision >= 0),
  source_snapshot jsonb not null check (jsonb_typeof(source_snapshot) = 'object'),
  max_block_minutes integer not null check (max_block_minutes between 1 and 1440),
  policy jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  constraint study_plans_id_user_key unique (id, user_id),
  constraint study_plans_horizon check (
    start_date between date '0001-01-01' and date '9999-12-25'
    and end_date = start_date + 6
  ),
  constraint study_plans_policy check (policy = jsonb_build_object(
    'max_block_minutes', max_block_minutes,
    'deadline_inclusive', true, 'exam_day_excluded', true
  )),
  constraint study_plans_acceptance check (
    (status = 'draft' and accepted_at is null)
    or (status = 'accepted' and accepted_at is not null)
  )
);
create index study_plans_user_created_idx on public.study_plans(user_id, created_at desc, id desc);
create index study_plans_accepted_horizon_idx on public.study_plans(user_id, start_date, end_date)
  where status = 'accepted';

create table public.study_blocks (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null,
  user_id uuid not null,
  task_id uuid,
  subject_id uuid,
  block_date date not null,
  position integer not null check (position between 1 and 10080),
  minutes integer not null check (minutes between 1 and 1440),
  task_title text not null,
  subject_name text not null,
  subject_color text not null,
  origin text not null check (origin in ('proposed', 'manual')),
  priority_score numeric check (priority_score between 0 and 100),
  selection_reason text check (selection_reason in ('priority', 'subject_balance', 'deadline_protection')),
  explanation jsonb not null check (jsonb_typeof(explanation) = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint study_blocks_plan_owner_fk foreign key (plan_id, user_id)
    references public.study_plans(id, user_id) on delete cascade,
  constraint study_blocks_task_owner_subject_fk foreign key (task_id, subject_id, user_id)
    references public.study_tasks(id, subject_id, user_id) on delete set null (task_id),
  constraint study_blocks_subject_owner_fk foreign key (subject_id, user_id)
    references public.subjects(id, user_id) on delete set null (subject_id),
  constraint study_blocks_reference_pair check (subject_id is not null or task_id is null),
  constraint study_blocks_day_position_key unique (plan_id, block_date, position)
);
create index study_blocks_plan_owner_idx on public.study_blocks(plan_id, user_id);
create index study_blocks_task_owner_subject_idx on public.study_blocks(task_id, subject_id, user_id);
create index study_blocks_subject_owner_idx on public.study_blocks(subject_id, user_id);

create trigger study_plans_set_updated_at before update on public.study_plans
  for each row execute function public.set_updated_at();
create trigger study_blocks_set_updated_at before update on public.study_blocks
  for each row execute function public.set_updated_at();

alter table public.study_plans enable row level security;
alter table public.study_blocks enable row level security;
create policy study_plans_owner_read on public.study_plans
  for select to authenticated using ((select auth.uid()) = user_id);
create policy study_blocks_owner_read on public.study_blocks
  for select to authenticated using (
    (select auth.uid()) = user_id and exists (
      select 1 from public.study_plans p where p.id = plan_id and p.user_id = (select auth.uid())
    )
  );
-- RLS is defense in depth; clients have no INSERT/UPDATE/DELETE/TRUNCATE grant.
revoke all on public.study_plans, public.study_blocks from public, anon, authenticated, service_role;
grant select on public.study_plans, public.study_blocks to authenticated;

-- VOLATILE and an actual write are intentional: acquire the per-user mutex AND
-- reject an obsolete repeatable-read snapshot with a serialization failure.
create function planning_private.lock_owner() returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_revision bigint;
begin
  if v_user is null or not exists (select 1 from auth.users where id = v_user) then
    raise exception using errcode = '42501', message = 'PLANNING_AUTH_REQUIRED';
  end if;
  insert into planning_private.source_versions as v (user_id, revision) values (v_user, 0)
    on conflict (user_id) do update set revision = v.revision
    returning revision into v_revision;
  return v_revision;
end;
$$;

create function planning_private.source_changed() returns trigger
language plpgsql volatile security definer set search_path = '' as $$
declare v_user uuid;
begin
  -- Sorted ownership locks also cover privileged ownership changes.
  for v_user in
    select distinct owner_id from (values
      (case when tg_op <> 'INSERT' then old.user_id end),
      (case when tg_op <> 'DELETE' then new.user_id end)
    ) as owners(owner_id) where owner_id is not null order by owner_id
  loop
    insert into planning_private.source_versions as v (user_id, revision) values (v_user, 1)
      on conflict (user_id) do update set revision = v.revision + 1;
  end loop;
  if tg_op = 'DELETE' then return old; else return new; end if;
end;
$$;
-- Existing CRUD participates without frontend/API rewrites, including cascades.
create trigger planning_source_version before insert or update or delete on public.subjects
  for each row execute function planning_private.source_changed();
create trigger planning_source_version before insert or update or delete on public.exams
  for each row execute function planning_private.source_changed();
create trigger planning_source_version before insert or update or delete on public.subject_topics
  for each row execute function planning_private.source_changed();
create trigger planning_source_version before insert or update or delete on public.study_tasks
  for each row execute function planning_private.source_changed();
create trigger planning_source_version before insert or update or delete on public.study_availability
  for each row execute function planning_private.source_changed();
create trigger planning_source_version before insert or update or delete on public.availability_overrides
  for each row execute function planning_private.source_changed();

create function planning_private.check_horizon(p_start date, p_max integer) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_start is null or p_start < date '0001-01-01' or p_start > date '9999-12-25'
    or p_max is null or p_max not between 1 and 1440 then
    raise exception using errcode = 'SF001', message = 'PLANNING_INVALID_HORIZON_OR_POLICY';
  end if;
end;
$$;
create function planning_private.check_source(p_expected text, p_current bigint) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_expected is null or p_expected !~ '^(0|[1-9][0-9]{0,18})$' then
    raise exception using errcode = 'SF001', message = 'PLANNING_INVALID_SOURCE_REVISION';
  end if;
  if p_expected::numeric <> p_current then
    raise exception using errcode = 'SF003', message = 'PLANNING_STALE_SOURCE';
  end if;
end;
$$;

-- Called only AFTER lock_owner(), with a fresh statement snapshot. Not a hash
-- supplied by the browser. JSON aggregates are not truncated by PostgREST max_rows.
create function planning_private.source_input(p_user uuid, p_start date, p_max integer) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'user_id', p_user, 'start_date', p_start, 'max_block_minutes', p_max,
    'subjects', (select coalesce(jsonb_agg(to_jsonb(s) order by s.id), '[]'::jsonb) from
      (select id,user_id,name from public.subjects where user_id=p_user) s),
    'exams', (select coalesce(jsonb_agg(to_jsonb(e) order by e.id), '[]'::jsonb) from
      (select id,user_id,subject_id,name,exam_date from public.exams where user_id=p_user) e),
    'topics', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from
      (select id,user_id,subject_id,title,difficulty,importance,mastery_level
       from public.subject_topics where user_id=p_user) t),
    'tasks', (select coalesce(jsonb_agg(to_jsonb(t) order by t.id), '[]'::jsonb) from
      (select id,user_id,subject_id,topic_id,exam_id,title,estimated_minutes,completed_minutes,
        importance,deadline,status from public.study_tasks where user_id=p_user) t),
    'weekly_availability', (select coalesce(jsonb_agg(to_jsonb(w) order by w.iso_weekday), '[]'::jsonb) from
      (select user_id,iso_weekday,available_minutes from public.study_availability where user_id=p_user) w),
    'availability_overrides', (select coalesce(jsonb_agg(to_jsonb(o) order by o.availability_date), '[]'::jsonb) from
      (select user_id,availability_date,available_minutes from public.availability_overrides
       where user_id=p_user and availability_date between p_start and p_start+6) o)
  );
$$;

create function public.get_planning_source_snapshot(p_start_date date, p_max_block_minutes integer default 60)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_revision bigint;
begin
  perform planning_private.check_horizon(p_start_date, p_max_block_minutes);
  v_revision := planning_private.lock_owner();
  return jsonb_build_object('source_revision', v_revision::text,
    'input', planning_private.source_input(auth.uid(), p_start_date, p_max_block_minutes));
end;
$$;

create function planning_private.plan_payload(p_id uuid, p_user uuid) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'plan', to_jsonb(p) || jsonb_build_object('source_revision', p.source_revision::text),
    'blocks', (select coalesce(jsonb_agg(to_jsonb(b) order by b.block_date, b.position, b.id), '[]'::jsonb)
      from public.study_blocks b where b.plan_id = p.id and b.user_id = p_user),
    'current_source_revision', coalesce(v.revision,0)::text,
    'is_stale', p.source_revision <> coalesce(v.revision,0)
  ) from public.study_plans p
    left join planning_private.source_versions v on v.user_id=p.user_id
    where p.id=p_id and p.user_id=p_user;
$$;

create function planning_private.validate_blocks(
  p_user uuid, p_start date, p_max integer, p_blocks jsonb, p_exclude uuid default null
) returns void language plpgsql volatile set search_path = '' as $$
declare b jsonb; message jsonb; t record; g record; v_date date; v_capacity integer; v_reserved bigint;
begin
  perform planning_private.check_horizon(p_start, p_max);
  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array' then
    raise exception using errcode='SF001', message='PLANNING_BLOCKS_ARRAY_REQUIRED';
  end if;
  if jsonb_array_length(p_blocks) > 10080 or octet_length(p_blocks::text) > 8388608 then
    raise exception using errcode='SF001', message='PLANNING_PAYLOAD_TOO_LARGE';
  end if;
  for b in select value from jsonb_array_elements(p_blocks) loop
    if jsonb_typeof(b) <> 'object' or not (b ?& array['task_id','subject_id','date','order','minutes'])
      or b - array['id','task_id','subject_id','date','order','minutes','explanation','priority_score','selection_reason'] <> '{}'::jsonb then
      raise exception using errcode='SF001', message='PLANNING_INVALID_BLOCK_FIELDS';
    end if;
    if jsonb_typeof(b->'task_id') <> 'string' or jsonb_typeof(b->'subject_id') <> 'string'
      or (b->>'task_id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or (b->>'subject_id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      or jsonb_typeof(b->'date') <> 'string' or (b->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(b->'order') <> 'number' or (b->>'order') !~ '^[0-9]+$'
      or jsonb_typeof(b->'minutes') <> 'number' or (b->>'minutes') !~ '^[0-9]+$' then
      raise exception using errcode='SF001', message='PLANNING_INVALID_BLOCK_VALUES';
    end if;
    if b ? 'id' and (jsonb_typeof(b->'id') <> 'string'
      or (b->>'id') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then
      raise exception using errcode='SF001', message='PLANNING_INVALID_BLOCK_ID';
    end if;
    if (b->>'minutes')::integer not between 1 and p_max or (b->>'order')::integer not between 1 and 10080 then
      raise exception using errcode='SF001', message='PLANNING_INVALID_MINUTES_OR_ORDER';
    end if;
    if b ? 'explanation' then
      if jsonb_typeof(b->'explanation') <> 'array' then
        raise exception using errcode='SF001', message='PLANNING_INVALID_EXPLANATION';
      end if;
      if jsonb_array_length(b->'explanation') > 20 then
        raise exception using errcode='SF001', message='PLANNING_INVALID_EXPLANATION';
      end if;
      for message in select value from jsonb_array_elements(b->'explanation') loop
        if jsonb_typeof(message) <> 'string' or length(message #>> '{}') > 2000 then
          raise exception using errcode='SF001', message='PLANNING_INVALID_EXPLANATION';
        end if;
      end loop;
    end if;
    if b ? 'priority_score' and b->'priority_score' <> 'null'::jsonb then
      if jsonb_typeof(b->'priority_score') <> 'number' or (b->>'priority_score')::numeric not between 0 and 100 then
        raise exception using errcode='SF001', message='PLANNING_INVALID_PRIORITY';
      end if;
    end if;
    if b ? 'selection_reason' and b->'selection_reason' <> 'null'::jsonb then
      if jsonb_typeof(b->'selection_reason') <> 'string'
        or (b->>'selection_reason') not in ('priority','subject_balance','deadline_protection') then
        raise exception using errcode='SF001', message='PLANNING_INVALID_REASON';
      end if;
    end if;
    v_date := (b->>'date')::date;
    if v_date < p_start or v_date > p_start+6 then
      raise exception using errcode='SF001', message='PLANNING_BLOCK_OUTSIDE_HORIZON';
    end if;
    select task.*, e.exam_date into t from public.study_tasks task
      left join public.exams e on e.id=task.exam_id and e.user_id=task.user_id and e.subject_id=task.subject_id
      where task.id=(b->>'task_id')::uuid and task.user_id=p_user and task.subject_id=(b->>'subject_id')::uuid;
    if not found then
      raise exception using errcode='42501', message='PLANNING_REFERENCE_NOT_ACCESSIBLE';
    end if;
    if t.status not in ('pending','in_progress') or t.completed_minutes >= t.estimated_minutes
      or (t.deadline is not null and v_date > t.deadline)
      or (t.exam_date is not null and v_date >= t.exam_date) then
      raise exception using errcode='SF001', message='PLANNING_TASK_NOT_ELIGIBLE_ON_DATE';
    end if;
  end loop;
  if exists (select 1 from jsonb_to_recordset(p_blocks) as x(date date, "order" integer)
    group by date, "order" having count(*) > 1)
    or exists (select 1 from jsonb_to_recordset(p_blocks) as x(id uuid)
      where id is not null group by id having count(*) > 1) then
    raise exception using errcode='SF001', message='PLANNING_DUPLICATE_BLOCK_OR_POSITION';
  end if;
  for g in select x.date, sum(x.minutes) as total
    from jsonb_to_recordset(p_blocks) as x(date date, minutes integer) group by x.date
  loop
    select coalesce(
      (select o.available_minutes from public.availability_overrides o
        where o.user_id=p_user and o.availability_date=g.date),
      (select w.available_minutes from public.study_availability w
        where w.user_id=p_user and w.iso_weekday=extract(isodow from g.date)::integer)
    ) into v_capacity;
    if v_capacity is null or g.total > v_capacity then
      raise exception using errcode='SF001', message='PLANNING_DAY_CAPACITY_EXCEEDED_OR_UNDEFINED';
    end if;
  end loop;
  for g in select x.task_id, sum(x.minutes) as total
    from jsonb_to_recordset(p_blocks) as x(task_id uuid, minutes integer) group by x.task_id
  loop
    select * into t from public.study_tasks where id=g.task_id and user_id=p_user;
    select coalesce(sum(b.minutes),0) into v_reserved from public.study_blocks b
      join public.study_plans p on p.id=b.plan_id and p.user_id=b.user_id
      where b.user_id=p_user and b.task_id=g.task_id and p.status='accepted'
        and (p_exclude is null or p.id <> p_exclude);
    if g.total + v_reserved > greatest(t.estimated_minutes-t.completed_minutes,0) then
      raise exception using errcode='SF006', message='PLANNING_TASK_REMAINING_OR_RESERVATION_EXCEEDED';
    end if;
  end loop;
exception
  when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
    raise exception using errcode='SF001', message='PLANNING_INVALID_BLOCK_VALUES';
end;
$$;

create function planning_private.replace_blocks(
  p_plan public.study_plans, p_blocks jsonb, p_initial boolean
) returns void language plpgsql volatile set search_path = '' as $$
declare b jsonb; v_old jsonb; v_previous jsonb; v_same boolean; v_subject record; v_task record;
begin
  perform planning_private.validate_blocks(p_plan.user_id,p_plan.start_date,p_plan.max_block_minutes,p_blocks,p_plan.id);
  select coalesce(jsonb_object_agg(id::text,to_jsonb(x)), '{}'::jsonb) into v_old
    from public.study_blocks x where plan_id=p_plan.id and user_id=p_plan.user_id;
  -- A supplied UUID must already belong to THIS draft. New blocks omit it.
  for b in select value from jsonb_array_elements(p_blocks) loop
    if b ? 'id' and not (v_old ? ((b->>'id')::uuid::text)) then
      raise exception using errcode='42501', message='PLANNING_BLOCK_NOT_ACCESSIBLE';
    end if;
  end loop;
  delete from public.study_blocks where plan_id=p_plan.id and user_id=p_plan.user_id;
  for b in select value from jsonb_array_elements(p_blocks) loop
    v_previous := v_old->((b->>'id')::uuid::text);
    v_same := v_previous is not null and v_previous->>'task_id'=b->>'task_id'
      and v_previous->>'subject_id'=b->>'subject_id' and v_previous->>'block_date'=b->>'date'
      and (v_previous->>'position')::integer=(b->>'order')::integer
      and (v_previous->>'minutes')::integer=(b->>'minutes')::integer;
    select * into v_subject from public.subjects where id=(b->>'subject_id')::uuid and user_id=p_plan.user_id;
    select * into v_task from public.study_tasks where id=(b->>'task_id')::uuid and user_id=p_plan.user_id;
    insert into public.study_blocks (
      id,plan_id,user_id,task_id,subject_id,block_date,position,minutes,
      task_title,subject_name,subject_color,origin,priority_score,selection_reason,explanation,created_at
    ) values (
      coalesce((b->>'id')::uuid, gen_random_uuid()),p_plan.id,p_plan.user_id,
      (b->>'task_id')::uuid,(b->>'subject_id')::uuid,(b->>'date')::date,
      (b->>'order')::integer,(b->>'minutes')::integer,v_task.title,v_subject.name,v_subject.color,
      case when p_initial then 'proposed' when v_same then v_previous->>'origin' else 'manual' end,
      case when p_initial then (b->>'priority_score')::numeric when v_same then (v_previous->>'priority_score')::numeric end,
      case when p_initial then b->>'selection_reason' when v_same then v_previous->>'selection_reason' end,
      case when p_initial then coalesce(b->'explanation','[]'::jsonb)
        when v_same then v_previous->'explanation'
        else jsonb_build_array('Bloque editado manualmente; la explicación original del motor ya no describe esta distribución.') end,
      coalesce((v_previous->>'created_at')::timestamptz, now())
    );
  end loop;
end;
$$;

create function public.save_study_plan_draft(
  p_start_date date, p_source_revision text, p_blocks jsonb, p_max_block_minutes integer default 60
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_revision bigint; v_plan public.study_plans;
begin
  perform planning_private.check_horizon(p_start_date,p_max_block_minutes);
  v_revision := planning_private.lock_owner();
  perform planning_private.check_source(p_source_revision,v_revision);
  insert into public.study_plans (
    user_id,start_date,end_date,source_revision,source_snapshot,max_block_minutes,policy
  ) values (
    auth.uid(),p_start_date,p_start_date+6,v_revision,
    planning_private.source_input(auth.uid(),p_start_date,p_max_block_minutes),
    p_max_block_minutes,jsonb_build_object('max_block_minutes',p_max_block_minutes,
      'deadline_inclusive',true,'exam_day_excluded',true)
  ) returning * into v_plan;
  perform planning_private.replace_blocks(v_plan,p_blocks,true);
  return planning_private.plan_payload(v_plan.id,auth.uid());
end;
$$;

create function public.get_study_plan(p_plan_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode='42501', message='PLANNING_AUTH_REQUIRED';
  end if;
  v_payload := planning_private.plan_payload(p_plan_id,auth.uid());
  if v_payload is null then
    raise exception using errcode='SF007', message='PLANNING_PLAN_NOT_FOUND';
  end if;
  return v_payload;
end;
$$;

create function public.list_study_plans(
  p_status text default null, p_before_created_at timestamptz default null,
  p_before_id uuid default null, p_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_cursor jsonb := 'null'::jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode='42501', message='PLANNING_AUTH_REQUIRED';
  end if;
  if p_limit is null or p_limit not between 1 and 100
    or (p_status is not null and p_status not in ('draft','accepted'))
    or (p_before_created_at is null) <> (p_before_id is null) then
    raise exception using errcode='SF001', message='PLANNING_INVALID_LIST_OPTIONS';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into v_rows
  from (
    select p.id,p.user_id,p.start_date,p.end_date,p.engine_version,p.status,p.revision,
      p.source_revision::text,p.max_block_minutes,p.policy,p.created_at,p.updated_at,p.accepted_at,
      p.source_revision <> coalesce(v.revision,0) as is_stale
    from public.study_plans p left join planning_private.source_versions v on v.user_id=p.user_id
    where p.user_id=auth.uid() and (p_status is null or p.status=p_status)
      and (p_before_created_at is null or (p.created_at,p.id) < (p_before_created_at,p_before_id))
    order by p.created_at desc,p.id desc limit p_limit+1
  ) x;
  if jsonb_array_length(v_rows) > p_limit then
    v_cursor := jsonb_build_object('created_at',v_rows->(p_limit-1)->'created_at','id',v_rows->(p_limit-1)->'id');
    v_rows := v_rows - p_limit;
  end if;
  return jsonb_build_object('plans',v_rows,'next_cursor',v_cursor);
end;
$$;

create function public.update_study_plan_draft(
  p_plan_id uuid, p_expected_revision integer, p_blocks jsonb
) returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_revision bigint; v_plan public.study_plans;
begin
  v_revision := planning_private.lock_owner();
  select * into v_plan from public.study_plans where id=p_plan_id and user_id=auth.uid() for update;
  if not found then raise exception using errcode='SF007', message='PLANNING_PLAN_NOT_FOUND'; end if;
  if p_expected_revision is null or p_expected_revision < 1 then
    raise exception using errcode='SF001', message='PLANNING_INVALID_REVISION';
  end if;
  if v_plan.revision <> p_expected_revision then
    raise exception using errcode='SF002', message='PLANNING_REVISION_CONFLICT';
  end if;
  if v_plan.status <> 'draft' then
    raise exception using errcode='SF004', message='PLANNING_ACCEPTED_IMMUTABLE';
  end if;
  perform planning_private.check_source(v_plan.source_revision::text,v_revision);
  perform planning_private.replace_blocks(v_plan,p_blocks,false);
  update public.study_plans set revision=revision+1 where id=v_plan.id and user_id=auth.uid();
  return planning_private.plan_payload(v_plan.id,auth.uid());
end;
$$;

create function public.accept_study_plan(p_plan_id uuid, p_expected_revision integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v_revision bigint; v_plan public.study_plans; v_blocks jsonb;
begin
  v_revision := planning_private.lock_owner();
  select * into v_plan from public.study_plans where id=p_plan_id and user_id=auth.uid() for update;
  if not found then raise exception using errcode='SF007', message='PLANNING_PLAN_NOT_FOUND'; end if;
  if p_expected_revision is null or p_expected_revision < 1 then
    raise exception using errcode='SF001', message='PLANNING_INVALID_REVISION';
  end if;
  if v_plan.revision <> p_expected_revision then
    raise exception using errcode='SF002', message='PLANNING_REVISION_CONFLICT';
  end if;
  if v_plan.status <> 'draft' then
    raise exception using errcode='SF004', message='PLANNING_ACCEPTED_IMMUTABLE';
  end if;
  perform planning_private.check_source(v_plan.source_revision::text,v_revision);
  if exists (select 1 from public.study_plans where user_id=auth.uid() and status='accepted'
    and start_date <= v_plan.end_date and end_date >= v_plan.start_date) then
    raise exception using errcode='SF005', message='PLANNING_ACCEPTED_HORIZON_OVERLAP';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'task_id',task_id,'subject_id',subject_id,'date',block_date,'order',position,'minutes',minutes
  )),'[]'::jsonb) into v_blocks from public.study_blocks where plan_id=v_plan.id and user_id=auth.uid();
  if jsonb_array_length(v_blocks)=0 then
    raise exception using errcode='SF001', message='PLANNING_EMPTY_PLAN_CANNOT_BE_ACCEPTED';
  end if;
  -- No client hash: authoritative tables + global accepted reservations, locked
  -- against all six source write paths and all other persistence RPCs for this user.
  perform planning_private.validate_blocks(auth.uid(),v_plan.start_date,v_plan.max_block_minutes,v_blocks,v_plan.id);
  update public.study_plans set status='accepted',accepted_at=now(),revision=revision+1
    where id=v_plan.id and user_id=auth.uid();
  return planning_private.plan_payload(v_plan.id,auth.uid());
end;
$$;

-- The subject SET NULL action may run before the task cascade. Clear both
-- links in that case so MATCH SIMPLE cannot leave a dangling task UUID.
create function planning_private.clear_deleted_subject_links() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.subject_id is null then new.task_id := null; end if;
  return new;
end;
$$;
create trigger study_blocks_clear_deleted_subject before update of subject_id on public.study_blocks
  for each row execute function planning_private.clear_deleted_subject_links();

-- Supabase can have additional default grants. Remove them explicitly.
revoke all on all functions in schema planning_private from public, anon, authenticated, service_role;
revoke all on function public.get_planning_source_snapshot(date,integer),
  public.save_study_plan_draft(date,text,jsonb,integer),
  public.get_study_plan(uuid),
  public.list_study_plans(text,timestamptz,uuid,integer),
  public.update_study_plan_draft(uuid,integer,jsonb),
  public.accept_study_plan(uuid,integer)
from public, anon, authenticated, service_role;
grant execute on function public.get_planning_source_snapshot(date,integer),
  public.save_study_plan_draft(date,text,jsonb,integer),
  public.get_study_plan(uuid),
  public.list_study_plans(text,timestamptz,uuid,integer),
  public.update_study_plan_draft(uuid,integer,jsonb),
  public.accept_study_plan(uuid,integer)
to authenticated;

comment on table public.study_plans is
  'Planned work only. Authenticated writes exclusively through checked, transactional RPCs.';
comment on table public.study_blocks is
  'Persistent UUIDs, not engine IDs. Source deletion nulls references; historical labels remain.';
comment on function public.accept_study_plan(uuid,integer) is
  'Accept a fresh draft atomically; reserve a non-overlapping 7-day horizon. Never changes task progress.';

notify pgrst, 'reload schema';
commit;
