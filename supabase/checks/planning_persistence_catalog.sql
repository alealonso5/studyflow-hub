-- Read-only, one visible result for SQL Editor. No academic data or credentials.
-- Run as postgres after the reviewed migration 9, exclusively in TEST.
with expected_tables(name) as (
  values ('study_plans'),('study_blocks')
), tables as (
  select e.name,c.oid,c.relrowsecurity,
    pg_catalog.has_table_privilege('authenticated',c.oid,'SELECT') as authenticated_read,
    pg_catalog.has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE') as authenticated_write,
    pg_catalog.has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') as anonymous_access
  from expected_tables e left join pg_catalog.pg_class c
    on c.oid=pg_catalog.to_regclass('public.'||e.name)
), signatures(signature) as (
  values ('public.get_planning_source_snapshot(date,integer)'),
    ('public.save_study_plan_draft(date,text,jsonb,integer)'),
    ('public.get_study_plan(uuid)'),('public.list_study_plans(text,timestamptz,uuid,integer)'),
    ('public.update_study_plan_draft(uuid,integer,jsonb)'),('public.accept_study_plan(uuid,integer)'),
    ('public.cancel_study_plan(uuid,integer)')
), functions as (
  select s.signature,p.oid,p.prosecdef,p.proconfig,
    pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') as authenticated_execute,
    pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') as anonymous_execute
  from signatures s left join pg_catalog.pg_proc p
    on p.oid=pg_catalog.to_regprocedure(s.signature)
), source_tables(name) as (
  values ('subjects'),('exams'),('subject_topics'),('study_tasks'),('study_availability'),('availability_overrides')
), source_triggers as (
  select s.name, exists (
    select 1 from pg_catalog.pg_trigger t where t.tgrelid=pg_catalog.to_regclass('public.'||s.name)
      and t.tgname='planning_source_version' and t.tgenabled='O'
      and t.tgfoid=pg_catalog.to_regprocedure('planning_private.source_changed()')
  ) as enabled from source_tables s
)
select jsonb_build_object(
  'resultado',case when
    (select bool_and(oid is not null and relrowsecurity and authenticated_read
      and not authenticated_write and not anonymous_access) from tables)
    and (select bool_and(oid is not null and prosecdef and proconfig @> array['search_path=""']
      and authenticated_execute and not anonymous_execute) from functions)
    and (select bool_and(enabled) from source_triggers)
    and not pg_catalog.has_schema_privilege('authenticated','planning_private','USAGE')
    and exists(select 1 from pg_catalog.pg_trigger where tgname='study_blocks_clear_deleted_subject'
      and tgrelid='public.study_blocks'::regclass and tgenabled='O')
    then 'PASS_CATALOG' else 'REVIEW_REQUIRED' end,
  'tablas',(select jsonb_agg(to_jsonb(t)) from tables t),
  'rpc',(select jsonb_agg(to_jsonb(f)) from functions f),
  'triggers_de_origen',(select jsonb_agg(to_jsonb(t)) from source_triggers t),
  'limite','Catálogo solamente. No demuestra Auth HTTP, concurrencia ni validación funcional.'
) as verificacion;
