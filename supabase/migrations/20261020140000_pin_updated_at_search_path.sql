-- Fix Security Advisor: Function Search Path Mutable.
-- Existing body only assigns NEW.updated_at := now(); pg_catalog is implicitly
-- searched for builtin functions even with an empty search_path.
-- ALTER preserves function OID, body, signature, owner, privileges, security mode
-- and all seven trigger dependencies. No data update or trigger recreation.
begin;

alter function public.set_updated_at() set search_path = '';

commit;
