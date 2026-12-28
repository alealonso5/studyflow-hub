-- Dedicated TEST/local only, run as postgres AFTER migration 9 is reviewed/applied.
-- Random, transaction-local fixtures. No VALIDACION rows are read/modified.
-- SQL roles/claims simulated: NOT a test of real Auth, HTTP or simultaneous sessions.
begin;
create temp table persistence_results(label text, tested_role name) on commit drop;
create temp table persistence_ids as
  select key, gen_random_uuid() as id from unnest(array[
    'ua','ub','sa','sa2','sb','ta','ta2','tb','ea','topic'
  ]) as key;
create temp table persistence_state(key text primary key, value jsonb) on commit drop;
create function pg_temp.fixture_id(p_key text) returns uuid language sql stable set search_path='' as $$
  select id from pg_temp.persistence_ids where key=p_key;
$$;
create function pg_temp.remember(p_key text,p_value jsonb) returns void language sql set search_path='' as $$
  insert into pg_temp.persistence_state values(p_key,p_value) on conflict(key) do update set value=excluded.value;
$$;
create function pg_temp.recall(p_key text) returns jsonb language sql stable set search_path='' as $$
  select value from pg_temp.persistence_state where key=p_key;
$$;
create function pg_temp.base_blocks(p_date date default date '2026-11-02',p_minutes integer default 60)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_array(jsonb_build_object(
    'task_id',pg_temp.fixture_id('ta'),'subject_id',pg_temp.fixture_id('sa'),
    'date',p_date,'order',1,'minutes',p_minutes,
    'priority_score',80.5,'selection_reason','priority','explanation',jsonb_build_array('Fixture de recomendación')
  ));
$$;
create function pg_temp.source_revision() returns text language sql volatile set search_path='' as $$
  select public.get_planning_source_snapshot(date '2026-11-02')->>'source_revision';
$$;
create function pg_temp.assert_true(actual boolean,label text) returns void
language plpgsql set search_path='' as $$
begin
  if actual is distinct from true then raise exception 'FAIL: %',label; end if;
  insert into pg_temp.persistence_results values(label,current_user);
end;
$$;
create function pg_temp.expect_error(statement text,expected_state text,label text) returns void
language plpgsql set search_path='' as $$
begin
  begin execute statement;
  exception when others then
    if sqlstate <> expected_state then
      raise exception 'FAIL: %; expected %, received %: %',label,expected_state,sqlstate,sqlerrm;
    end if;
    insert into pg_temp.persistence_results values(label,current_user);
    return;
  end;
  raise exception 'FAIL: %; expected %, statement succeeded',label,expected_state;
end;
$$;
do $$
declare n name;
begin
  select nspname into n from pg_catalog.pg_namespace where oid=pg_my_temp_schema();
  execute format('grant usage on schema %I to authenticated,anon',n);
  execute format('grant select on %I.persistence_ids to authenticated,anon',n);
  execute format('grant select,insert,update on %I.persistence_state to authenticated,anon',n);
  execute format('grant select,insert on %I.persistence_results to authenticated,anon',n);
  execute format('revoke all on all functions in schema %I from public',n);
  execute format('grant execute on all functions in schema %I to authenticated,anon',n);
end;
$$;

-- Catalog, ACLs and immutable historical trigger configuration.
do $$
declare t text; f record;
begin
  foreach t in array array['study_plans','study_blocks'] loop
    perform pg_temp.assert_true((select relrowsecurity from pg_class where oid=('public.'||t)::regclass),
      t||': RLS enabled');
    perform pg_temp.assert_true(has_table_privilege('authenticated','public.'||t,'SELECT'),t||': authenticated SELECT');
    perform pg_temp.assert_true(not has_table_privilege('authenticated','public.'||t,'INSERT,UPDATE,DELETE,TRUNCATE'),
      t||': direct writes revoked');
    perform pg_temp.assert_true(not has_table_privilege('anon','public.'||t,'SELECT,INSERT,UPDATE,DELETE'),
      t||': anonymous grants revoked');
  end loop;
  foreach t in array array['subjects','documents','exams','subject_topics','study_tasks','study_availability','availability_overrides'] loop
    perform pg_temp.assert_true(not has_table_privilege('authenticated','public.'||t,'TRUNCATE')
      and not has_table_privilege('anon','public.'||t,'TRUNCATE'),t||': inherited TRUNCATE revoked');
  end loop;
  perform pg_temp.assert_true(not has_schema_privilege('authenticated','planning_private','USAGE'),
    'private schema inaccessible');
  for f in select p.oid,p.proname,p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='planning_private' or (n.nspname='public' and p.proname in (
      'get_planning_source_snapshot','save_study_plan_draft','get_study_plan','list_study_plans',
      'update_study_plan_draft','accept_study_plan','cancel_study_plan'))
  loop
    perform pg_temp.assert_true(f.proconfig @> array['search_path=""'],f.proname||': pinned search_path');
    perform pg_temp.assert_true(not has_function_privilege('anon',f.oid,'EXECUTE'),f.proname||': anon EXECUTE revoked');
  end loop;
  foreach t in array array['subjects','exams','subject_topics','study_tasks','study_availability','availability_overrides'] loop
    perform pg_temp.assert_true(exists(select 1 from pg_trigger where tgrelid=('public.'||t)::regclass
      and tgname='planning_source_version' and tgenabled='O'),t||': source trigger enabled');
  end loop;
end;
$$;

insert into auth.users(id,email) select id,'persistence-'||id||'@example.invalid'
  from pg_temp.persistence_ids where key in ('ua','ub');
insert into public.subjects(id,user_id,name) values
  (pg_temp.fixture_id('sa'),pg_temp.fixture_id('ua'),'PERSISTENCE FIXTURE A'),
  (pg_temp.fixture_id('sa2'),pg_temp.fixture_id('ua'),'PERSISTENCE FIXTURE A2'),
  (pg_temp.fixture_id('sb'),pg_temp.fixture_id('ub'),'PERSISTENCE FIXTURE B');
insert into public.exams(id,user_id,subject_id,name,exam_date) values
  (pg_temp.fixture_id('ea'),pg_temp.fixture_id('ua'),pg_temp.fixture_id('sa'),'Fixture examen','2026-11-05');
insert into public.subject_topics(id,user_id,subject_id,title) values
  (pg_temp.fixture_id('topic'),pg_temp.fixture_id('ua'),pg_temp.fixture_id('sa'),'Fixture tema');
insert into public.study_tasks(id,user_id,subject_id,title,estimated_minutes,completed_minutes,topic_id,exam_id,deadline) values
  (pg_temp.fixture_id('ta'),pg_temp.fixture_id('ua'),pg_temp.fixture_id('sa'),'Tarea A',180,30,
    pg_temp.fixture_id('topic'),pg_temp.fixture_id('ea'),'2026-11-04'),
  (pg_temp.fixture_id('ta2'),pg_temp.fixture_id('ua'),pg_temp.fixture_id('sa2'),'Tarea A2',1000,0,null,null,null),
  (pg_temp.fixture_id('tb'),pg_temp.fixture_id('ub'),pg_temp.fixture_id('sb'),'Tarea B',45,0,null,null,null);
insert into public.study_availability(user_id,iso_weekday,available_minutes) values
  (pg_temp.fixture_id('ua'),1,90),(pg_temp.fixture_id('ua'),2,60),
  (pg_temp.fixture_id('ua'),3,120),(pg_temp.fixture_id('ua'),5,0),
  (pg_temp.fixture_id('ua'),6,60),(pg_temp.fixture_id('ub'),1,90);
insert into public.availability_overrides(user_id,availability_date,available_minutes) values
  (pg_temp.fixture_id('ua'),'2026-11-04',0);

select set_config('request.jwt.claim.sub',pg_temp.fixture_id('ua')::text,true);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.fixture_id('ua'),'role','authenticated')::text,true);
set local role authenticated;

select pg_temp.remember('source',public.get_planning_source_snapshot('2026-11-02'));
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('source')->'input'->'subjects')=2,'snapshot contains complete owned subjects');
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('source')->'input'->'tasks')=2,'snapshot excludes B tasks');
select pg_temp.assert_true(pg_temp.recall('source')->'input'->'availability_overrides'->0->>'available_minutes'='0','snapshot preserves zero exception');
select pg_temp.remember('plan',public.save_study_plan_draft(
  '2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks()));
select pg_temp.assert_true(pg_temp.recall('plan')->'plan'->>'status'='draft','save draft state');
select pg_temp.assert_true(pg_temp.recall('plan')->'plan'->>'revision'='1','initial revision one');
select pg_temp.assert_true(pg_temp.recall('plan')->'plan'->>'user_id'=pg_temp.fixture_id('ua')::text,'owner derived from identity');
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('plan')->'blocks')=1,'all blocks saved');
select pg_temp.assert_true((pg_temp.recall('plan')->'blocks'->0->>'id')::uuid is not null,'persistent UUID allocated');
select pg_temp.assert_true(pg_temp.recall('plan')->'blocks'->0->>'task_title'='Tarea A','labels come from source tables');
select pg_temp.assert_true(public.get_study_plan((pg_temp.recall('plan')->'plan'->>'id')::uuid)=pg_temp.recall('plan'),
  'get recovers one coherent plan and all blocks');
select pg_temp.assert_true(jsonb_array_length(public.list_study_plans()->'plans')=1,'list includes own draft');
select pg_temp.assert_true((select completed_minutes=30 and status='pending' and estimated_minutes=180
  from public.study_tasks where id=pg_temp.fixture_id('ta')),'saving preserves academic progress');

-- Every failed save must roll back both header and blocks, including failure late in replacement.
select pg_temp.remember('count',to_jsonb((select count(*) from public.study_plans)));
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-01'))$s$,'SF001','reject block before horizon');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-09'))$s$,'SF001','reject block after horizon');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-04'))$s$,'SF001','zero override overrides positive week');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks('2026-11-05'),'{0,task_id}',to_jsonb(pg_temp.fixture_id('ta2'))) ||
  '[]'::jsonb)$s$,'42501','subject/task mismatch rejected');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-05','order',1,'minutes',30)))$s$,'SF001','undefined day never assumed free');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-06','order',1,'minutes',30)))$s$,'SF001','explicit weekly zero rejected');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-02',60) ||
  jsonb_set(pg_temp.base_blocks('2026-11-02',40),'{0,order}','2'))$s$,'SF001','reject total daily overload');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-02',0))$s$,'SF001','reject zero minutes');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-02',61))$s$,'SF001','respect max block minutes');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks(),'{0,minutes}','1.5'))$s$,'SF001','reject fractional minutes');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks() || pg_temp.base_blocks())$s$,'SF001','reject duplicate day order');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks(),'{0,task_id}',to_jsonb(pg_temp.fixture_id('tb'))))$s$,'42501','reject B reference');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks(),'{0,user_id}',to_jsonb(pg_temp.fixture_id('ub'))))$s$,'SF001','reject forged owner field');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks(),'{0,id}','"engine-block-1"'))$s$,'SF001','reject engine ID as UUID');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_set(pg_temp.base_blocks(),'{0,id}',to_jsonb(pg_temp.fixture_id('sa'))))$s$,'42501','new block cannot choose durable UUID');
select pg_temp.assert_true(to_jsonb((select count(*) from public.study_plans))=pg_temp.recall('count'),
  'invalid saves leave no partial plans');
select pg_temp.assert_true((select count(*)=1 from public.study_blocks),'invalid saves leave no partial blocks');

-- Direct table writes are forbidden, even for one's own draft.
select pg_temp.expect_error($s$update public.study_plans set user_id=pg_temp.fixture_id('ub')$s$,'42501','owner cannot be changed directly');
select pg_temp.expect_error($s$delete from public.study_blocks$s$,'42501','direct block deletion forbidden');
select pg_temp.expect_error($s$insert into public.study_plans(user_id) values(auth.uid())$s$,'42501','direct plan insertion forbidden');
select pg_temp.expect_error($s$select * from planning_private.source_versions$s$,'42501','private source version unreadable');

-- Atomic edit: retain one UUID, add one block, then remove it.
select pg_temp.remember('edited',public.update_study_plan_draft(
  (pg_temp.recall('plan')->'plan'->>'id')::uuid,1,
  jsonb_set(jsonb_set(pg_temp.base_blocks('2026-11-03',45),'{0,id}',pg_temp.recall('plan')->'blocks'->0->'id'),
    '{0,order}','2') || pg_temp.base_blocks('2026-11-02',45)));
select pg_temp.assert_true(pg_temp.recall('edited')->'plan'->>'revision'='2','successful edit increments revision');
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('edited')->'blocks')=2,'atomic edit retains and adds blocks');
select pg_temp.assert_true(exists(select 1 from public.study_blocks
  where id=(pg_temp.recall('plan')->'blocks'->0->>'id')::uuid and block_date='2026-11-03' and minutes=45),
  'move and duration edit preserve persistent UUID');
select pg_temp.assert_true((select bool_and(origin='manual' and priority_score is null) from public.study_blocks),
  'manual edits clear outdated engine rationale/priority');
select pg_temp.expect_error($s$select public.update_study_plan_draft(
  (pg_temp.recall('plan')->'plan'->>'id')::uuid,1,pg_temp.base_blocks())$s$,'SF002','stale edit revision rejected');
select pg_temp.expect_error($s$select public.update_study_plan_draft(
  (pg_temp.recall('plan')->'plan'->>'id')::uuid,2,
  jsonb_set(pg_temp.base_blocks(),'{0,minutes}','0'))$s$,'SF001','invalid replacement rejected');
select pg_temp.assert_true(public.get_study_plan((pg_temp.recall('plan')->'plan'->>'id')::uuid)=pg_temp.recall('edited'),
  'failed replacement preserves original blocks and revision');
select pg_temp.remember('edited',public.update_study_plan_draft(
  (pg_temp.recall('plan')->'plan'->>'id')::uuid,2,
  jsonb_set(pg_temp.base_blocks('2026-11-02',45),'{0,id}',pg_temp.recall('edited')->'blocks'->0->'id')));
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('edited')->'blocks')=1,'omitted block removed atomically');

-- Source freshness: every write path bumps the database-owned version, even
-- if the values are restored. No browser fingerprint is consulted.
do $$
declare statement text; v_plan jsonb;
begin
  foreach statement in array array[
    'update public.subjects set name=name||'' test'' where id=pg_temp.fixture_id(''sa''); update public.subjects set name=''PERSISTENCE FIXTURE A'' where id=pg_temp.fixture_id(''sa'')',
    'update public.exams set exam_date=''2026-11-06'' where id=pg_temp.fixture_id(''ea''); update public.exams set exam_date=''2026-11-05'' where id=pg_temp.fixture_id(''ea'')',
    'update public.subject_topics set difficulty=4 where id=pg_temp.fixture_id(''topic''); update public.subject_topics set difficulty=3 where id=pg_temp.fixture_id(''topic'')',
    'update public.study_tasks set completed_minutes=31 where id=pg_temp.fixture_id(''ta''); update public.study_tasks set completed_minutes=30 where id=pg_temp.fixture_id(''ta'')',
    'update public.study_availability set available_minutes=91 where user_id=auth.uid() and iso_weekday=1; update public.study_availability set available_minutes=90 where user_id=auth.uid() and iso_weekday=1',
    'update public.availability_overrides set available_minutes=1 where user_id=auth.uid() and availability_date=''2026-11-04''; update public.availability_overrides set available_minutes=0 where user_id=auth.uid() and availability_date=''2026-11-04'''
  ] loop
    v_plan := public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks());
    execute statement;
    perform pg_temp.expect_error(format('select public.accept_study_plan(%L,1)',v_plan->'plan'->>'id'),
      'SF003','accept rejects changed source: '||split_part(statement,' ',2));
    perform pg_temp.expect_error(format('select public.update_study_plan_draft(%L,1,pg_temp.base_blocks())',v_plan->'plan'->>'id'),
      'SF003','edit rejects changed source: '||split_part(statement,' ',2));
    perform pg_temp.assert_true((public.get_study_plan((v_plan->'plan'->>'id')::uuid)->>'is_stale')::boolean,
      'get reports changed source: '||split_part(statement,' ',2));
  end loop;
end;
$$;
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',
  pg_temp.recall('source')->>'source_revision',pg_temp.base_blocks())$s$,'SF003','old generation token rejected');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',
  '9999999999999999999',pg_temp.base_blocks())$s$,'SF003','invented source token not trusted');

-- Eligibility, missing parents, insert/delete phantoms and aggregate task budget.
select pg_temp.remember('before_new_source',to_jsonb(pg_temp.source_revision()));
insert into public.study_tasks(user_id,subject_id,title,estimated_minutes)
  values(auth.uid(),pg_temp.fixture_id('sa2'),'New source fixture',10);
select pg_temp.assert_true(to_jsonb(pg_temp.source_revision())<>pg_temp.recall('before_new_source'),'source INSERT invalidates snapshot');
delete from public.study_tasks where user_id=auth.uid() and title='New source fixture';
select pg_temp.assert_true(to_jsonb(pg_temp.source_revision())<>pg_temp.recall('before_new_source'),'source DELETE invalidates snapshot');
select pg_temp.remember('before_complete',public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks()));
update public.study_tasks set status='completed' where id=pg_temp.fixture_id('ta');
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('before_complete')->'plan'->>'id')::uuid,1)$s$,
  'SF003','completed task invalidates earlier draft');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks())$s$,
  'SF001','current completed task cannot be scheduled');
update public.study_tasks set status='pending' where id=pg_temp.fixture_id('ta');

update public.availability_overrides set available_minutes=120 where user_id=auth.uid() and availability_date='2026-11-04';
select pg_temp.remember('boundary',public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks('2026-11-04',10)));
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('boundary')->'blocks')=1,'deadline day is inclusive');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  pg_temp.base_blocks('2026-11-02',90)||pg_temp.base_blocks('2026-11-03',60)||pg_temp.base_blocks('2026-11-04',10),90)$s$,
  'SF006','aggregate task minutes cannot exceed remaining work');
insert into public.availability_overrides(user_id,availability_date,available_minutes) values(auth.uid(),'2026-11-05',120);
update public.study_tasks set deadline=null where id=pg_temp.fixture_id('ta');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks('2026-11-05'))$s$,
  'SF001','exam day is exclusive even with capacity');
update public.exams set exam_date='2026-11-06' where id=pg_temp.fixture_id('ea');
update public.study_tasks set deadline='2026-11-04' where id=pg_temp.fixture_id('ta');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks('2026-11-05'))$s$,
  'SF001','day after deadline rejected even before exam');
update public.exams set exam_date='2026-11-05' where id=pg_temp.fixture_id('ea');
delete from public.availability_overrides where user_id=auth.uid() and availability_date='2026-11-05';
update public.availability_overrides set available_minutes=0 where user_id=auth.uid() and availability_date='2026-11-04';
update public.study_tasks set estimated_minutes=90 where id=pg_temp.fixture_id('ta2');

-- Accept only after all deliberate source changes above are over.
select pg_temp.remember('current',public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks('2026-11-02',45)));
select pg_temp.remember('before_accept',public.get_planning_source_snapshot('2026-11-02'));
select pg_temp.remember('accepted',public.accept_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid,1));
select pg_temp.assert_true(pg_temp.recall('accepted')->'plan'->>'status'='accepted','explicit acceptance succeeds');
select pg_temp.assert_true(pg_temp.recall('accepted')->'plan'->>'revision'='2','accept increments revision');
select pg_temp.assert_true(pg_temp.recall('accepted')->'plan'->>'accepted_at' is not null,'accept records timestamp');
select pg_temp.assert_true(public.get_planning_source_snapshot('2026-11-02')=pg_temp.recall('before_accept'),
  'accept changes no source data or source version');
select pg_temp.assert_true((select completed_minutes=30 and status='pending' and estimated_minutes=180 from public.study_tasks
  where id=pg_temp.fixture_id('ta')),'accept preserves recorded minutes, status and estimate');
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid,1)$s$,
  'SF002','second old-revision acceptance rejected');
select pg_temp.expect_error($s$select public.update_study_plan_draft((pg_temp.recall('current')->'plan'->>'id')::uuid,2,
  pg_temp.base_blocks())$s$,'SF004','accepted plan cannot be edited');
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid,2)$s$,
  'SF004','accepted plan cannot be accepted again');
select pg_temp.expect_error($s$update public.study_plans set status='draft'$s$,'42501','accepted status cannot be reset directly');

select pg_temp.remember('overlap',public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks('2026-11-02',30)));
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('overlap')->'plan'->>'id')::uuid,1)$s$,
  'SF005','accepted horizons cannot overlap');
select pg_temp.assert_true(public.get_study_plan((pg_temp.recall('overlap')->'plan'->>'id')::uuid)->'plan'->>'status'='draft',
  'overlap failure preserves draft');
select pg_temp.remember('empty',public.save_study_plan_draft('2026-11-16',pg_temp.source_revision(),'[]'));
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('empty')->'plan'->>'id')::uuid,1)$s$,
  'SF001','empty drafts cannot be accepted');

-- Two non-overlapping drafts may compete for the same remaining task.
select pg_temp.remember('reservation1',public.save_study_plan_draft('2026-11-09',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-09','order',1,'minutes',60))));
select pg_temp.remember('reservation2',public.save_study_plan_draft('2026-11-16',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-16','order',1,'minutes',60))));
select public.accept_study_plan((pg_temp.recall('reservation1')->'plan'->>'id')::uuid,1);
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('reservation2')->'plan'->>'id')::uuid,1)$s$,
  'SF006','accept rechecks reservations created since generation');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-23',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-23','order',1,'minutes',60)))$s$,'SF006','saving cannot duplicate accepted reservations');
select pg_temp.remember('reservation2',public.update_study_plan_draft(
  (pg_temp.recall('reservation2')->'plan'->>'id')::uuid,1,
  jsonb_build_array(jsonb_build_object('id',pg_temp.recall('reservation2')->'blocks'->0->'id',
    'task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-16','order',1,'minutes',30))));
select pg_temp.remember('reservation2',public.accept_study_plan((pg_temp.recall('reservation2')->'plan'->>'id')::uuid,2));
select pg_temp.assert_true(pg_temp.recall('reservation2')->'plan'->>'status'='accepted',
  'non-overlapping horizon and exact remaining reservation accepted');
select pg_temp.remember('reservation2_accepted_at',pg_temp.recall('reservation2')->'plan'->'accepted_at');
select pg_temp.remember('reservation2',public.cancel_study_plan(
  (pg_temp.recall('reservation2')->'plan'->>'id')::uuid,3));
select pg_temp.assert_true(pg_temp.recall('reservation2')->'plan'->>'status'='cancelled'
  and pg_temp.recall('reservation2')->'plan'->>'revision'='4'
  and pg_temp.recall('reservation2')->'plan'->'accepted_at'=pg_temp.recall('reservation2_accepted_at'),
  'cancellation increments revision and preserves acceptance history');
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('reservation2')->'blocks')=1,
  'cancellation retains historical blocks');
select pg_temp.expect_error($s$select public.cancel_study_plan((pg_temp.recall('reservation2')->'plan'->>'id')::uuid,3)$s$,
  'SF002','old-revision cancellation is rejected');
select pg_temp.expect_error($s$select public.cancel_study_plan((pg_temp.recall('reservation2')->'plan'->>'id')::uuid,4)$s$,
  'SF008','cancelled plan cannot be cancelled again');
select pg_temp.remember('reservation3',public.save_study_plan_draft('2026-11-23',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('ta2'),'subject_id',pg_temp.fixture_id('sa2'),
    'date','2026-11-23','order',1,'minutes',30))));
select pg_temp.remember('reservation3',public.accept_study_plan(
  (pg_temp.recall('reservation3')->'plan'->>'id')::uuid,1));
select pg_temp.assert_true(pg_temp.recall('reservation3')->'plan'->>'status'='accepted',
  'a new plan can use minutes released by cancellation');

-- Pagination uses a total key, including ties in created_at inside this transaction.
select pg_temp.remember('page1',public.list_study_plans(null,null,null,1));
select pg_temp.remember('page2',public.list_study_plans(null,
  (pg_temp.recall('page1')->'next_cursor'->>'created_at')::timestamptz,
  (pg_temp.recall('page1')->'next_cursor'->>'id')::uuid,1));
select pg_temp.assert_true(jsonb_array_length(pg_temp.recall('page1')->'plans')=1
  and jsonb_array_length(pg_temp.recall('page2')->'plans')=1
  and pg_temp.recall('page1')->'plans'->0->>'id' <> pg_temp.recall('page2')->'plans'->0->>'id',
  'keyset pages do not repeat a plan');
select pg_temp.assert_true((select bool_and(value->>'status'='accepted')
  from jsonb_array_elements(public.list_study_plans('accepted')->'plans')),'accepted status filter');
select pg_temp.remember('a_revision_before_b',to_jsonb(pg_temp.source_revision()));

reset role;
select set_config('request.jwt.claim.sub',pg_temp.fixture_id('ub')::text,true);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.fixture_id('ub'),'role','authenticated')::text,true);
set local role authenticated;
select pg_temp.assert_true((select count(*)=0 from public.study_plans),'RLS hides A plans from B');
select pg_temp.assert_true((select count(*)=0 from public.study_blocks),'RLS hides A blocks from B');
select pg_temp.expect_error($s$select public.get_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid)$s$,
  'SF007','B cannot fetch A plan by UUID');
select pg_temp.expect_error($s$select public.update_study_plan_draft((pg_temp.recall('overlap')->'plan'->>'id')::uuid,1,
  pg_temp.base_blocks())$s$,'SF007','B cannot edit A draft');
select pg_temp.expect_error($s$select public.accept_study_plan((pg_temp.recall('overlap')->'plan'->>'id')::uuid,1)$s$,
  'SF007','B cannot accept A draft');
select pg_temp.expect_error($s$select public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),pg_temp.base_blocks())$s$,
  '42501','B cannot save blocks referring to A');
select pg_temp.assert_true(jsonb_array_length(public.list_study_plans()->'plans')=0,'B list excludes A plans');
select pg_temp.remember('b_plan',public.save_study_plan_draft('2026-11-02',pg_temp.source_revision(),
  jsonb_build_array(jsonb_build_object('task_id',pg_temp.fixture_id('tb'),'subject_id',pg_temp.fixture_id('sb'),
    'date','2026-11-02','order',1,'minutes',30))));
select pg_temp.assert_true((select count(*)=1 from public.study_plans),'B sees own plan');
update public.subjects set name='PERSISTENCE FIXTURE B edited' where id=pg_temp.fixture_id('sb');

reset role;
select set_config('request.jwt.claim.sub',pg_temp.fixture_id('ua')::text,true);
select set_config('request.jwt.claims',jsonb_build_object('sub',pg_temp.fixture_id('ua'),'role','authenticated')::text,true);
set local role authenticated;
select pg_temp.assert_true(to_jsonb(pg_temp.source_revision())=pg_temp.recall('a_revision_before_b'),'B changes do not invalidate A');
select pg_temp.assert_true((select count(*)=0 from public.study_plans where user_id=pg_temp.fixture_id('ub')),'A cannot see B plan');
select pg_temp.expect_error($s$select public.get_study_plan((pg_temp.recall('b_plan')->'plan'->>'id')::uuid)$s$,
  'SF007','A cannot fetch B plan');

-- Source deletion preserves history without blocking existing subject/task CRUD.
delete from public.study_tasks where id=pg_temp.fixture_id('ta');
select pg_temp.remember('after_task_delete',public.get_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid));
select pg_temp.assert_true(pg_temp.recall('after_task_delete')->'blocks'->0->'task_id'='null'::jsonb,
  'deleting a task nulls link instead of deleting historical block');
select pg_temp.assert_true(pg_temp.recall('after_task_delete')->'blocks'->0->>'task_title'='Tarea A',
  'task label preserved after source deletion');
select pg_temp.assert_true((pg_temp.recall('after_task_delete')->>'is_stale')::boolean,'source deletion reports stale');
delete from public.subjects where id=pg_temp.fixture_id('sa');
select pg_temp.remember('after_subject_delete',public.get_study_plan((pg_temp.recall('current')->'plan'->>'id')::uuid));
select pg_temp.assert_true(pg_temp.recall('after_subject_delete')->'blocks'->0->'subject_id'='null'::jsonb,
  'subject cascade nulls historical subject link');
select pg_temp.assert_true(pg_temp.recall('after_subject_delete')->'blocks'->0->>'subject_name'='PERSISTENCE FIXTURE A',
  'subject label preserved after source deletion');
select pg_temp.assert_true(pg_temp.recall('after_subject_delete')->'plan'->>'status'='accepted',
  'source deletion does not reset accepted status');

reset role;
select set_config('request.jwt.claim.sub','',true);
select set_config('request.jwt.claims','{"role":"anon"}',true);
set local role anon;
select pg_temp.expect_error($s$select * from public.study_plans$s$,'42501','anon cannot read plans');
select pg_temp.expect_error($s$select * from public.study_blocks$s$,'42501','anon cannot read blocks');
select pg_temp.expect_error($s$select public.get_planning_source_snapshot('2026-11-02')$s$,'42501','anon cannot obtain snapshot');
select pg_temp.expect_error($s$select public.accept_study_plan(gen_random_uuid(),1)$s$,'42501','anon cannot accept');
select pg_temp.expect_error($s$select public.cancel_study_plan(gen_random_uuid(),1)$s$,'42501','anon cannot cancel');
select pg_temp.expect_error($s$select public.list_study_plans()$s$,'42501','anon cannot list plans');
reset role;

-- Exercise auth cascade using ONLY the two random fixture identities.
delete from auth.users where id in (pg_temp.fixture_id('ua'),pg_temp.fixture_id('ub'));
select pg_temp.assert_true(not exists(select 1 from public.study_plans where user_id in
  (pg_temp.fixture_id('ua'),pg_temp.fixture_id('ub'))),'auth deletion removes owned plans');
select pg_temp.assert_true(not exists(select 1 from public.study_blocks where user_id in
  (pg_temp.fixture_id('ua'),pg_temp.fixture_id('ub'))),'auth deletion removes owned blocks');
select pg_temp.assert_true((select count(*) from pg_temp.persistence_results) >= 100,'full SQL suite reached final checks');
select 'PASS_PERSISTENCE_SQL_SIMULATED_AUTH' as resultado,
  count(*) as aserciones_superadas,
  jsonb_build_object('auth','roles/claims simulados','concurrencia','requiere dos sesiones reales',
    'limpieza','ROLLBACK a continuación') as alcance
from pg_temp.persistence_results;
rollback;
