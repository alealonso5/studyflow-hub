// Real PostgreSQL/WASM, isolated memory only. Auth/storage schemas are minimal stubs.
// Not a Supabase server, no HTTP/JWT verification and no simultaneous DB sessions.
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
export const migrationDirectory = new URL("../../supabase/migrations/", import.meta.url);
export async function createPersistenceDatabase() {
  const db = new PGlite();
  try {
    await db.exec(
      `
      create role anon nologin;
      create role authenticated nologin;
      create role service_role nologin bypassrls;
      create schema auth;
      create table auth.users(id uuid primary key, email text);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
      $$;
      grant usage on schema auth to anon, authenticated;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,
        file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
      create function storage.foldername(text) returns text[] language sql immutable as $$
        select string_to_array($1,'/');
      $$;
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon, authenticated;
      alter default privileges in schema public grant all on tables to anon,authenticated,service_role;
      alter default privileges in schema public grant execute on functions to anon,authenticated,service_role;
    `,
    );
    const files = (await readdir(migrationDirectory))
      .filter((name) => name.endsWith(".sql"))
      .sort();
    for (const file of files)
      await db.exec(await readFile(new URL(file, migrationDirectory), "utf8"));
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
export async function asUser(db, userId, action, role = "authenticated") {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)", [userId ?? ""]);
    await tx.query("select set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: userId, role }),
    ]);
    // role is selected from this closed test-only set, never arbitrary SQL.
    if (role === "authenticated") await tx.exec("set local role authenticated");
    else if (role === "anon") await tx.exec("set local role anon");
    else throw new Error("Unknown simulated role");
    return action(tx);
  });
}
export function createPersistenceRpcClient(db, userId, calls = []) {
  const names = new Set([
    "get_planning_source_snapshot",
    "save_study_plan_draft",
    "get_study_plan",
    "list_study_plans",
    "update_study_plan_draft",
    "accept_study_plan",
    "cancel_study_plan",
  ]);
  return {
    async rpc(name, args) {
      if (!names.has(name)) throw new Error("Unexpected RPC");
      calls.push({ name, args: structuredClone(args) });
      try {
        const entries = Object.entries(args);
        const values = entries.map(([, value]) =>
          typeof value === "object" && value !== null ? JSON.stringify(value) : value,
        );
        const placeholders = entries.map(([key], i) => {
          if (!/^p_[a-z_]+$/.test(key)) throw new Error("Unexpected test argument");
          return key + " => $" + (i + 1);
        });
        const data = await asUser(
          db,
          userId,
          async (tx) =>
            (
              await tx.query(
                "select public." + name + "(" + placeholders.join(",") + ") as data",
                values,
              )
            ).rows[0].data,
        );
        return { data, error: null };
      } catch (error) {
        return { data: null, error: { code: error.code, message: error.message } };
      }
    },
  };
}
