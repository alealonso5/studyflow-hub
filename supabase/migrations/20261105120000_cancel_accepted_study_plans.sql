begin;

alter table public.study_plans
  drop constraint study_plans_status_check,
  add constraint study_plans_status_check
    check (status in ('draft', 'accepted', 'cancelled')),
  drop constraint study_plans_acceptance,
  add constraint study_plans_acceptance check (
    (status = 'draft' and accepted_at is null)
    or (status in ('accepted', 'cancelled') and accepted_at is not null)
  );

create or replace function public.list_study_plans(
  p_status text default null, p_before_created_at timestamptz default null,
  p_before_id uuid default null, p_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_rows jsonb; v_cursor jsonb := 'null'::jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode='42501', message='PLANNING_AUTH_REQUIRED';
  end if;
  if p_limit is null or p_limit not between 1 and 100
    or (p_status is not null and p_status not in ('draft','accepted','cancelled'))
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

create function public.cancel_study_plan(p_plan_id uuid, p_expected_revision integer)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare v_revision bigint; v_plan public.study_plans;
begin
  -- Serialize all persistence writes for this owner and lock the target row.
  v_revision := planning_private.lock_owner();
  select * into v_plan from public.study_plans
    where id=p_plan_id and user_id=auth.uid() for update;
  if not found then
    raise exception using errcode='SF007', message='PLANNING_PLAN_NOT_FOUND';
  end if;
  if p_expected_revision is null or p_expected_revision < 1 then
    raise exception using errcode='SF001', message='PLANNING_INVALID_REVISION';
  end if;
  if v_plan.revision <> p_expected_revision then
    raise exception using errcode='SF002', message='PLANNING_REVISION_CONFLICT';
  end if;
  if v_plan.status <> 'accepted' then
    raise exception using errcode='SF008', message='PLANNING_PLAN_NOT_ACCEPTED';
  end if;

  -- Keep accepted_at and all blocks as history. Existing reservation queries
  -- count only status='accepted', so this state change releases those minutes.
  update public.study_plans
    set status='cancelled', revision=revision+1
    where id=v_plan.id and user_id=auth.uid();
  return planning_private.plan_payload(v_plan.id,auth.uid());
end;
$$;

revoke all on function public.cancel_study_plan(uuid,integer)
  from public, anon, authenticated, service_role;
grant execute on function public.cancel_study_plan(uuid,integer) to authenticated;

comment on function public.cancel_study_plan(uuid,integer) is
  'Cancel an accepted plan atomically, retaining blocks and acceptance history while releasing accepted reservations.';

notify pgrst, 'reload schema';
commit;
