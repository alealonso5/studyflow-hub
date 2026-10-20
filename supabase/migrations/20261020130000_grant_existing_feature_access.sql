-- Fresh Supabase projects may not grant Data API access to new public tables.
-- RLS policies alone do not grant SELECT/INSERT/UPDATE/DELETE privileges.
-- Preserve the historical migrations and existing policies; grant only the
-- operations used by the current authenticated subjects/documents modules.
begin;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.subjects, public.documents to authenticated;

commit;
