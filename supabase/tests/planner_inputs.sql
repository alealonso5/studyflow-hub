-- Run only in a disposable/local or dedicated test Supabase database as postgres.
-- Requires all six migrations, including 20261020130000_grant_existing_feature_access.
-- psql -X -v ON_ERROR_STOP=1 -f supabase/tests/planner_inputs.sql <test connection>
-- Also works after optional migration 7 (search_path hardening).
-- All fixture data and test functions are rolled back. No pgTAP dependency.
-- The LAST SELECT is a visible summary BEFORE ROLLBACK, not a void assertion.
begin;

-- Materialize this session's pg_temp_N before creating helper functions.
-- The log is private to this connection, not a public/Data API table.
create temp table planner_test_results (
  label text not null,
  tested_role name not null
) on commit drop;

create function pg_temp.assert_true(actual boolean, label text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if actual is distinct from true then raise exception 'FAIL: %', label; end if;
  insert into pg_temp.planner_test_results values (label, current_user);
end;
$$;

create function pg_temp.expect_error(statement text, expected_state text, label text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate <> expected_state then
      raise exception 'FAIL: %; expected SQLSTATE %, received %: %', label, expected_state, sqlstate, sqlerrm;
    end if;
    insert into pg_temp.planner_test_results values (label, current_user);
    return;
  end;
  raise exception 'FAIL: %; expected SQLSTATE %, statement succeeded', label, expected_state;
end;
$$;

create function pg_temp.assert_affected(statement text, expected_count bigint, label text) returns void
language plpgsql security invoker set search_path = '' as $$
declare actual_count bigint;
begin
  execute statement;
  get diagnostics actual_count = row_count;
  perform pg_temp.assert_true(actual_count = expected_count, label);
end;
$$;

-- GRANT ON SCHEMA needs the real namespace, not the pg_temp lookup alias.
-- Resolve only this session's namespace and quote identifiers with %I.
do $$
declare temporary_schema name;
begin
  select nspname into temporary_schema from pg_catalog.pg_namespace
    where oid = pg_catalog.pg_my_temp_schema();
  if temporary_schema is null then
    raise exception 'The session temporary schema was not initialized';
  end if;
  execute pg_catalog.format('grant usage on schema %I to authenticated, anon', temporary_schema);
  execute pg_catalog.format('grant select, insert on table %I.planner_test_results to authenticated, anon', temporary_schema);
  execute pg_catalog.format('revoke all on function %1$I.assert_true(boolean, text), %1$I.expect_error(text, text, text), %1$I.assert_affected(text, bigint, text) from public', temporary_schema);
  execute pg_catalog.format('grant execute on function %1$I.assert_true(boolean, text), %1$I.expect_error(text, text, text), %1$I.assert_affected(text, bigint, text) to authenticated, anon', temporary_schema);
end;
$$;

set local search_path = pg_catalog;
do $$
declare table_name text;
begin
  foreach table_name in array array['subjects', 'documents', 'exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides'] loop
    perform pg_temp.assert_true(exists (
      select 1 from pg_catalog.pg_trigger t
      join pg_catalog.pg_class c on c.oid = t.tgrelid
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = table_name and not t.tgisinternal
        and t.tgfoid = pg_catalog.to_regprocedure('public.set_updated_at()') and t.tgenabled in ('O', 'A')
    ), table_name || ': expected trigger is enabled');
  end loop;
end;
$$;

insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'planner-a@example.invalid'),
  ('10000000-0000-4000-8000-000000000002', 'planner-b@example.invalid');

insert into public.subjects (id, user_id, name, next_exam_date) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'A1', '2026-10-25'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'A2', null),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', 'B1', null);

insert into public.subject_topics (id, user_id, subject_id, title) values
  ('30000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'A1 topic'),
  ('30000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'A2 topic'),
  ('30000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'B1 topic');

insert into public.exams (id, user_id, subject_id, name, exam_date) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'A1 exam', '2026-10-22'),
  ('40000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'A2 exam', '2026-10-23'),
  ('40000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'B1 exam', '2026-10-24'),
  ('40000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'A1 second exam', '2026-10-30');

insert into public.study_tasks (id, user_id, subject_id, topic_id, exam_id, title, estimated_minutes) values
  ('50000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'A1 linked', 90),
  ('50000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', null, null, 'A1 standalone', 60),
  ('50000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', '30000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'B1 linked', 30);

insert into public.study_availability (id, user_id, iso_weekday, available_minutes) values
  ('60000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, 120),
  ('60000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 1, 60);

insert into public.availability_overrides (id, user_id, availability_date, available_minutes) values
  ('70000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '2026-10-19', 0),
  ('70000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', '2026-10-19', 30);

-- Existing documents remain compatible with the subjects table's additional key.
insert into public.documents (id, user_id, subject_id, title, document_type, file_path, file_name) values
  ('80000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Existing document', 'notes', 'test-only/no-storage-object.pdf', 'test.pdf');

-- Exercise all seven triggers (including legacy tables), not only their metadata.
do $$
declare table_name text; timestamps_ok boolean;
begin
  foreach table_name in array array['subjects', 'documents', 'exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides'] loop
    perform pg_temp.assert_affected(format('update public.%I set updated_at = %L where user_id = %L', table_name, '2000-01-01T00:00:00Z', '10000000-0000-4000-8000-000000000001'),
      case table_name when 'subjects' then 2 when 'exams' then 3 when 'subject_topics' then 2 when 'study_tasks' then 2 else 1 end,
      table_name || ': trigger fixture update');
    execute format('select bool_and(updated_at = pg_catalog.transaction_timestamp()) from public.%I where user_id = %L', table_name, '10000000-0000-4000-8000-000000000001') into timestamps_ok;
    perform pg_temp.assert_true(timestamps_ok, table_name || ': trigger sets transaction timestamp');
  end loop;
end;
$$;

select pg_temp.assert_true(
  (select count(*) = 5 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relrowsecurity
      and c.relname in ('exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides')),
  'RLS enabled on all five tables'
);

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

select pg_temp.assert_true(auth.uid() = '10000000-0000-4000-8000-000000000001'::uuid, 'tests run as A');
select pg_temp.assert_true(current_user = 'authenticated' and not (select rolbypassrls or rolsuper from pg_catalog.pg_roles where rolname = current_user), 'A uses a non-bypass authenticated role');
select pg_temp.assert_true(pg_catalog.has_schema_privilege(current_user, pg_catalog.pg_my_temp_schema(), 'USAGE'), 'authenticated can use this session temporary schema');
select pg_temp.assert_true((select count(*) = 3 from public.exams), 'A sees only own exams');
select pg_temp.assert_true((select count(*) = 2 from public.subject_topics), 'A sees only own topics');
select pg_temp.assert_true((select count(*) = 2 from public.study_tasks), 'A sees only own tasks');
select pg_temp.assert_true((select count(*) = 1 from public.study_availability), 'A sees only own weekly availability');
select pg_temp.assert_true((select count(*) = 1 from public.availability_overrides), 'A sees only own overrides');
select pg_temp.assert_true((select count(*) = 2 from public.exams where subject_id = '20000000-0000-4000-8000-000000000001'), 'multiple exams per subject');
select pg_temp.assert_true((select next_exam_date = '2026-10-25'::date from public.subjects where id = '20000000-0000-4000-8000-000000000001'), 'legacy exam date unchanged');
select pg_temp.assert_true((select topic_id is null and exam_id is null from public.study_tasks where id = '50000000-0000-4000-8000-000000000002'), 'standalone task allowed');

-- Every table: another user's rows cannot be changed or deleted, nor reassigned.
do $$
declare table_name text; timestamps_ok boolean;
begin
  foreach table_name in array array['exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides'] loop
    perform pg_temp.expect_error(format('truncate public.%I', table_name), '42501', table_name || ': authenticated cannot bypass RLS with truncate');
    perform pg_temp.assert_affected(format('update public.%I set updated_at = now() where user_id = %L', table_name, '10000000-0000-4000-8000-000000000002'), 0, table_name || ': cannot update B');
    perform pg_temp.assert_affected(format('delete from public.%I where user_id = %L', table_name, '10000000-0000-4000-8000-000000000002'), 0, table_name || ': cannot delete B');
    perform pg_temp.expect_error(format('update public.%I set user_id = %L', table_name, '10000000-0000-4000-8000-000000000002'), '42501', table_name || ': cannot transfer ownership');
    perform pg_temp.assert_affected(format('update public.%I set updated_at = %L', table_name, '2000-01-01T00:00:00Z'), case table_name when 'exams' then 3 when 'subject_topics' then 2 when 'study_tasks' then 2 else 1 end, table_name || ': owner can update');
    execute format('select bool_and(updated_at > %L::timestamptz) from public.%I', '2000-01-01T00:00:00Z', table_name) into timestamps_ok;
    perform pg_temp.assert_true(timestamps_ok, table_name || ': updated_at trigger is active');
  end loop;
end;
$$;

-- Explicit WITH CHECK tests for inserts on every table.
select pg_temp.expect_error($sql$insert into public.exams (user_id, subject_id, name, exam_date) values ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Spoof', '2026-10-22')$sql$, '42501', 'cannot insert B exam');
select pg_temp.expect_error($sql$insert into public.subject_topics (user_id, subject_id, title) values ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Spoof')$sql$, '42501', 'cannot insert B topic');
select pg_temp.expect_error($sql$insert into public.study_tasks (user_id, subject_id, title, estimated_minutes) values ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'Spoof', 30)$sql$, '42501', 'cannot insert B task');
select pg_temp.expect_error($sql$insert into public.study_availability (user_id, iso_weekday, available_minutes) values ('10000000-0000-4000-8000-000000000002', 2, 30)$sql$, '42501', 'cannot insert B weekly availability');
select pg_temp.expect_error($sql$insert into public.availability_overrides (user_id, availability_date, available_minutes) values ('10000000-0000-4000-8000-000000000002', '2026-10-20', 30)$sql$, '42501', 'cannot insert B override');

-- Owner inserts use the same authenticated role as the browser, not postgres.
select pg_temp.assert_affected($sql$insert into public.exams (id, user_id, subject_id, name, exam_date) values ('40000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Owner insert', '2026-10-26')$sql$, 1, 'owner inserts exam');
select pg_temp.assert_affected($sql$delete from public.exams where id = '40000000-0000-4000-8000-000000000009'$sql$, 1, 'owner deletes exam');
select pg_temp.assert_affected($sql$insert into public.subject_topics (id, user_id, subject_id, title) values ('30000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Owner insert')$sql$, 1, 'owner inserts topic');
select pg_temp.assert_affected($sql$delete from public.subject_topics where id = '30000000-0000-4000-8000-000000000009'$sql$, 1, 'owner deletes topic');
select pg_temp.assert_affected($sql$insert into public.study_tasks (id, user_id, subject_id, title, estimated_minutes) values ('50000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Owner insert', 30)$sql$, 1, 'owner inserts task');
select pg_temp.assert_affected($sql$delete from public.study_tasks where id = '50000000-0000-4000-8000-000000000009'$sql$, 1, 'owner deletes task');
select pg_temp.assert_affected($sql$insert into public.study_availability (user_id, iso_weekday, available_minutes) values ('10000000-0000-4000-8000-000000000001', 7, 1440)$sql$, 1, 'owner inserts Sunday');
select pg_temp.assert_affected($sql$delete from public.study_availability where iso_weekday = 7$sql$, 1, 'owner deletes Sunday');
select pg_temp.assert_affected($sql$insert into public.availability_overrides (user_id, availability_date, available_minutes) values ('10000000-0000-4000-8000-000000000001', '2026-10-20', 0)$sql$, 1, 'owner inserts zero override');
select pg_temp.assert_affected($sql$delete from public.availability_overrides where availability_date = '2026-10-20'$sql$, 1, 'owner deletes override');

-- Parent ownership is a constraint, independent of the client and RLS filters.
select pg_temp.expect_error($sql$insert into public.exams (user_id, subject_id, name, exam_date) values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'Wrong owner', '2026-10-22')$sql$, '23503', 'exam subject ownership');
select pg_temp.expect_error($sql$insert into public.subject_topics (user_id, subject_id, title) values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'Wrong owner')$sql$, '23503', 'topic subject ownership');
select pg_temp.expect_error($sql$insert into public.study_tasks (user_id, subject_id, title, estimated_minutes) values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'Wrong owner', 30)$sql$, '23503', 'task subject ownership');

do $$
declare related_id text; field_name text;
begin
  foreach field_name in array array['topic_id', 'exam_id'] loop
    foreach related_id in array array['00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'] loop
      -- Missing parent, other subject of A, and parent belonging to B.
      if right(related_id, 1) <> '1' then
        related_id := (case field_name when 'topic_id' then '3' else '4' end) || substring(related_id from 2);
      end if;
      perform pg_temp.expect_error(format('update public.study_tasks set %I = %L where id = %L', field_name, related_id, '50000000-0000-4000-8000-000000000002'), '23503', field_name || ': invalid parent');
      perform pg_temp.expect_error(format('insert into public.study_tasks (user_id, subject_id, title, estimated_minutes, %I) values (%L, %L, %L, 30, %L)', field_name, '10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Invalid relation', related_id), '23503', field_name || ': invalid insert');
    end loop;
  end loop;
end;
$$;

select pg_temp.expect_error($sql$update public.study_tasks set subject_id = '20000000-0000-4000-8000-000000000002' where id = '50000000-0000-4000-8000-000000000001'$sql$, '23503', 'task cannot move away from its linked topic/exam');
select pg_temp.expect_error($sql$update public.subject_topics set subject_id = '20000000-0000-4000-8000-000000000002' where id = '30000000-0000-4000-8000-000000000001'$sql$, '23503', 'referenced topic cannot change subject');
select pg_temp.expect_error($sql$update public.exams set subject_id = '20000000-0000-4000-8000-000000000002' where id = '40000000-0000-4000-8000-000000000001'$sql$, '23503', 'referenced exam cannot change subject');
select pg_temp.expect_error($sql$delete from public.subject_topics where id = '30000000-0000-4000-8000-000000000001'$sql$, '23503', 'referenced topic deletion requires unlink');
select pg_temp.expect_error($sql$delete from public.exams where id = '40000000-0000-4000-8000-000000000001'$sql$, '23503', 'referenced exam deletion requires unlink');

-- SQL constraints protect callers that bypass TypeScript validation.
select pg_temp.expect_error($sql$update public.exams set name = ' '$sql$, '23514', 'empty exam name');
select pg_temp.expect_error($sql$update public.subject_topics set title = ' '$sql$, '23514', 'empty topic title');
select pg_temp.expect_error($sql$update public.subject_topics set position = -1$sql$, '23514', 'negative topic position');
select pg_temp.expect_error($sql$update public.subject_topics set difficulty = 0$sql$, '23514', 'topic difficulty range');
select pg_temp.expect_error($sql$update public.subject_topics set importance = 6$sql$, '23514', 'topic importance range');
select pg_temp.expect_error($sql$update public.subject_topics set mastery_level = 6$sql$, '23514', 'mastery range');
select pg_temp.expect_error($sql$update public.study_tasks set title = ' '$sql$, '23514', 'empty task title');
select pg_temp.expect_error($sql$update public.study_tasks set estimated_minutes = 0$sql$, '23514', 'positive estimate');
select pg_temp.expect_error($sql$update public.study_tasks set completed_minutes = -1$sql$, '23514', 'nonnegative completed minutes');
select pg_temp.expect_error($sql$update public.study_tasks set importance = 6$sql$, '23514', 'task importance range');
select pg_temp.expect_error($sql$update public.study_tasks set status = 'unknown'$sql$, '23514', 'valid task status');
select pg_temp.expect_error($sql$update public.study_availability set iso_weekday = 0$sql$, '23514', 'ISO Monday is 1');
select pg_temp.expect_error($sql$update public.study_availability set iso_weekday = 8$sql$, '23514', 'ISO Sunday is 7');
select pg_temp.expect_error($sql$update public.study_availability set available_minutes = -1$sql$, '23514', 'weekly negative minutes');
select pg_temp.expect_error($sql$update public.study_availability set available_minutes = 1441$sql$, '23514', 'weekly daily maximum');
select pg_temp.expect_error($sql$update public.availability_overrides set available_minutes = -1$sql$, '23514', 'override negative minutes');
select pg_temp.expect_error($sql$update public.availability_overrides set available_minutes = 1441$sql$, '23514', 'override daily maximum');
select pg_temp.expect_error($sql$insert into public.study_availability (user_id, iso_weekday, available_minutes) values ('10000000-0000-4000-8000-000000000001', 1, 30)$sql$, '23505', 'one weekly entry per day');
select pg_temp.expect_error($sql$insert into public.availability_overrides (user_id, availability_date, available_minutes) values ('10000000-0000-4000-8000-000000000001', '2026-10-19', 30)$sql$, '23505', 'one override per date');

update public.study_tasks set completed_minutes = 35, status = 'in_progress' where id = '50000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select greatest(estimated_minutes - completed_minutes, 0) = 55 from public.study_tasks where id = '50000000-0000-4000-8000-000000000001'), 'remaining work subtracts cumulative progress');
update public.study_tasks set completed_minutes = 100 where id = '50000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select greatest(estimated_minutes - completed_minutes, 0) = 0 from public.study_tasks where id = '50000000-0000-4000-8000-000000000001'), 'overtime allowed without negative remaining work');

-- Upserts support editing existing configuration, including zero minutes.
-- Check the reverse direction while A's rows still exist.
reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.assert_true(current_user = 'authenticated' and auth.uid() = '10000000-0000-4000-8000-000000000002'::uuid, 'reverse checks run as B');
do $$
declare table_name text; hidden boolean;
begin
  foreach table_name in array array['exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides'] loop
    execute format('select count(*) = 0 from public.%I where user_id = %L', table_name, '10000000-0000-4000-8000-000000000001') into hidden;
    perform pg_temp.assert_true(hidden, table_name || ': B cannot read A');
    perform pg_temp.assert_affected(format('update public.%I set updated_at = now() where user_id = %L', table_name, '10000000-0000-4000-8000-000000000001'), 0, table_name || ': B cannot update A');
    perform pg_temp.assert_affected(format('delete from public.%I where user_id = %L', table_name, '10000000-0000-4000-8000-000000000001'), 0, table_name || ': B cannot delete A');
  end loop;
end;
$$;
reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;

insert into public.study_availability (user_id, iso_weekday, available_minutes)
values ('10000000-0000-4000-8000-000000000001', 1, 0)
on conflict (user_id, iso_weekday) do update set available_minutes = excluded.available_minutes;
insert into public.availability_overrides (user_id, availability_date, available_minutes)
values ('10000000-0000-4000-8000-000000000001', '2026-10-19', 1440)
on conflict (user_id, availability_date) do update set available_minutes = excluded.available_minutes;
select pg_temp.assert_true((select available_minutes = 0 from public.study_availability), 'weekly zero allowed');
select pg_temp.assert_true((select available_minutes = 1440 from public.availability_overrides), 'override upper boundary allowed');

-- Unlinking permits deleting a topic/exam while retaining the task itself.
update public.study_tasks set topic_id = null, exam_id = null where id = '50000000-0000-4000-8000-000000000001';
select pg_temp.assert_affected($sql$delete from public.subject_topics where id = '30000000-0000-4000-8000-000000000001'$sql$, 1, 'owner can delete unlinked topic');
select pg_temp.assert_affected($sql$delete from public.exams where id = '40000000-0000-4000-8000-000000000001'$sql$, 1, 'owner can delete unlinked exam');
select pg_temp.assert_true((select count(*) = 2 from public.study_tasks), 'unlinking does not delete tasks');

-- Put both links back on another task to exercise the whole subject cascade.
insert into public.study_tasks (user_id, subject_id, topic_id, exam_id, title, estimated_minutes)
values ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'Cascade test', 10);
delete from public.subjects where user_id = '10000000-0000-4000-8000-000000000001';
select pg_temp.assert_true((select count(*) = 0 from public.study_tasks), 'subject cascade removes linked and standalone tasks');
select pg_temp.assert_true((select count(*) = 0 from public.subject_topics), 'subject cascade removes topics');
select pg_temp.assert_true((select count(*) = 0 from public.exams), 'subject cascade removes exams');
select pg_temp.assert_true((select count(*) = 0 from public.documents), 'existing document cascade is preserved');
select pg_temp.assert_affected($sql$delete from public.study_availability$sql$, 1, 'owner can delete weekly entry');
select pg_temp.assert_affected($sql$delete from public.availability_overrides$sql$, 1, 'owner can delete override');

reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
set local role authenticated;
select pg_temp.assert_true((select count(*) = 1 from public.exams), 'B exam survived A operations');
select pg_temp.assert_true((select count(*) = 1 from public.subject_topics), 'B topic survived A operations');
select pg_temp.assert_true((select count(*) = 1 from public.study_tasks), 'B task survived A operations');
select pg_temp.assert_true((select count(*) = 1 from public.study_availability), 'B weekly availability survived');
select pg_temp.assert_true((select count(*) = 1 from public.availability_overrides), 'B override survived');

reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
select pg_temp.assert_true(current_user = 'anon' and auth.uid() is null, 'anon has no inherited user claims');
select pg_temp.assert_true(pg_catalog.has_schema_privilege(current_user, pg_catalog.pg_my_temp_schema(), 'USAGE'), 'anon can use this session temporary schema');
do $$
declare table_name text;
begin
  foreach table_name in array array['exams', 'subject_topics', 'study_tasks', 'study_availability', 'availability_overrides'] loop
    perform pg_temp.expect_error(format('select * from public.%I', table_name), '42501', table_name || ': anonymous access denied');
  end loop;
end;
$$;
reset role;

do $$
begin
  perform pg_temp.assert_true(exists (select 1 from pg_temp.planner_test_results where tested_role = 'authenticated')
    and exists (select 1 from pg_temp.planner_test_results where tested_role = 'anon'), 'assertions reached both restricted roles');
end;
$$;

-- Keep the last SELECT INSIDE the transaction. An earlier error cannot produce
-- a false PASS after ROLLBACK in an editor that keeps executing statements.
select 'PASS_SQL_SIMULADO' as resultado,
  (select count(*) from pg_temp.planner_test_results) as aserciones_superadas,
  (select jsonb_object_agg(tested_role, total) from (
    select tested_role, count(*) as total from pg_temp.planner_test_results group by tested_role
  ) counts) as aserciones_por_rol,
  (select jsonb_agg(jsonb_build_object('role', role_name,
    'schema_usage', pg_catalog.has_schema_privilege(role_name, pg_catalog.pg_my_temp_schema(), 'USAGE'),
    'schema_create_effective', pg_catalog.has_schema_privilege(role_name, pg_catalog.pg_my_temp_schema(), 'CREATE'),
    'database_temp', pg_catalog.has_database_privilege(role_name, current_database(), 'TEMP')))
    from (values ('authenticated'::name), ('anon'::name)) roles(role_name)) as permisos_temporales,
  'Roles/JWT claims simulados; no prueba login ni HTTP' as alcance,
  'ROLLBACK es la siguiente instruccion; comprobar limpieza en otra consulta' as limpieza;

rollback;
