-- Run the WHOLE file in TEST SQL Editor as postgres.
-- A single SELECT returns all sections in one grid. OK is a catalog check only.
-- Works with six migrations; reports optional migration 7 separately as pending.
begin transaction read only;

with
expected_tables(table_name) as (
  values ('subjects'), ('documents'), ('exams'), ('subject_topics'),
    ('study_tasks'), ('study_availability'), ('availability_overrides')
),
expected_versions(version) as (
  values ('20260704120000'), ('20260704130000'), ('20260704133000'),
    ('20260704134500'), ('20261020120000'), ('20261020130000')
),
relations as (
  select e.table_name, c.oid, coalesce(c.relrowsecurity, false) as rls
  from expected_tables e
  left join pg_catalog.pg_namespace n on n.nspname = 'public'
  left join pg_catalog.pg_class c on c.relnamespace = n.oid
    and c.relname = e.table_name and c.relkind = 'r'
),
policies as (
  select p.tablename, p.policyname, p.cmd, p.roles, p.qual, p.with_check
  from pg_catalog.pg_policies p join expected_tables e on e.table_name = p.tablename
  where p.schemaname = 'public'
),
triggers as (
  select r.table_name, t.tgname, t.tgenabled,
    t.tgfoid = pg_catalog.to_regprocedure('public.set_updated_at()') as correct_function,
    pg_catalog.pg_get_triggerdef(t.oid) as definition
  from relations r join pg_catalog.pg_trigger t on t.tgrelid = r.oid
  where not t.tgisinternal
),
permissions as (
  select r.table_name,
    pg_catalog.has_table_privilege('authenticated', r.oid, 'SELECT') as can_select,
    pg_catalog.has_table_privilege('authenticated', r.oid, 'INSERT') as can_insert,
    pg_catalog.has_table_privilege('authenticated', r.oid, 'UPDATE') as can_update,
    pg_catalog.has_table_privilege('authenticated', r.oid, 'DELETE') as can_delete,
    pg_catalog.has_table_privilege('authenticated', r.oid, 'TRUNCATE') as can_truncate,
    pg_catalog.has_table_privilege('anon', r.oid, 'SELECT') as anon_can_select
  from relations r
),
function_info as (
  select p.oid, p.prosecdef as security_definer, p.proconfig,
    pg_catalog.pg_get_functiondef(p.oid) as definition,
    exists (select 1 from pg_catalog.unnest(p.proconfig) setting
      where setting in ('search_path=""', 'search_path=')) as empty_search_path
  from pg_catalog.pg_proc p
  where p.oid = pg_catalog.to_regprocedure('public.set_updated_at()')
),
report as (
  select 1 as position, 'Migraciones base'::text as section,
    case when (select count(*) from expected_versions e
      join supabase_migrations.schema_migrations m on m.version = e.version) = 6
      then 'OK' else 'REVISAR' end as status,
    'Las seis versiones base presentes; no se verifica checksum de archivos'::text as expected,
    coalesce((select jsonb_agg(jsonb_build_object('version', m.version, 'name', m.name) order by m.version)
      from supabase_migrations.schema_migrations m), '[]'::jsonb) as detail
  union all
  select 2, 'RLS de las siete tablas',
    case when (select count(*) from relations where oid is not null and rls) = 7 then 'OK' else 'REVISAR' end,
    '7 tablas existentes con RLS activado',
    (select jsonb_agg(jsonb_build_object('table', table_name, 'exists', oid is not null, 'rls', rls) order by table_name) from relations)
  union all
  select 3, 'Politicas RLS', 'INSPECCIONAR',
    'SELECT/INSERT/UPDATE/DELETE por tabla; revisar USING/WITH CHECK, no solo contar',
    coalesce((select jsonb_agg(to_jsonb(p) order by p.tablename, p.cmd, p.policyname) from policies p), '[]'::jsonb)
  union all
  select 4, 'Claves y restricciones', 'INSPECCIONAR',
    'Revisar FK compuestas, UNIQUE y CHECK en las definiciones',
    coalesce((select jsonb_agg(jsonb_build_object('table', r.table_name, 'name', con.conname,
      'definition', pg_catalog.pg_get_constraintdef(con.oid)) order by r.table_name, con.conname)
      from relations r join pg_catalog.pg_constraint con on con.conrelid = r.oid), '[]'::jsonb)
  union all
  select 5, 'Triggers updated_at',
    case when (select count(distinct table_name) from triggers
      where correct_function and tgenabled in ('O', 'A')) = 7 then 'OK' else 'REVISAR' end,
    'Cada tabla tiene un trigger activo hacia public.set_updated_at()',
    coalesce((select jsonb_agg(to_jsonb(t) order by t.table_name, t.tgname) from triggers t), '[]'::jsonb)
  union all
  select 6, 'Permisos authenticated/anon',
    case when (select count(*) from permissions where can_select and can_insert and can_update and can_delete) = 7
      and not exists (select 1 from permissions where table_name not in ('subjects', 'documents')
        and (can_truncate or anon_can_select)) then 'OK' else 'REVISAR' end,
    'DML authenticated en 7 tablas; sin TRUNCATE authenticated ni SELECT anon en las 5 nuevas',
    (select jsonb_agg(to_jsonb(p) order by p.table_name) from permissions p)
  union all
  select 7, 'Bucket study-documents',
    case when exists (select 1 from storage.buckets where id = 'study-documents' and not public
      and file_size_limit = 52428800 and allowed_mime_types = array['application/pdf']::text[])
      then 'OK' else 'REVISAR' end,
    'Privado, 52428800 bytes (50 MiB), solo application/pdf',
    coalesce((select jsonb_agg(jsonb_build_object('id', id, 'public', public,
      'file_size_limit', file_size_limit, 'allowed_mime_types', allowed_mime_types))
      from storage.buckets where id = 'study-documents'), '[]'::jsonb)
  union all
  select 8, 'set_updated_at: search_path',
    case when exists (select 1 from function_info where empty_search_path and not security_definer)
      then 'OK' else 'PENDIENTE_O_REVISAR' end,
    'search_path vacio y SECURITY INVOKER; pendiente antes de migracion 7',
    coalesce((select jsonb_agg(to_jsonb(f)) from function_info f), '[]'::jsonb)
  union all
  select 9, 'Migracion de endurecimiento 7',
    case when exists (select 1 from supabase_migrations.schema_migrations where version = '20261020140000')
      then 'REGISTRADA' else 'PENDIENTE' end,
    '20261020140000 pendiente hasta autorizar y aplicar con CLI',
    jsonb_build_object('version', '20261020140000', 'runtime_isolation_proven', false)
)
select section as seccion, status as estado, expected as esperado, detail as detalle
from report order by position;

rollback;
