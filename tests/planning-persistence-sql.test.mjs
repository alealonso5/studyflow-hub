import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { readFile } from "node:fs/promises";
import { createPersistenceDatabase } from "./support/persistence-database.mjs";
let db;
before(async () => {
  db = await createPersistenceDatabase();
});
after(async () => {
  await db?.close();
});
test("all eight actual migrations install in isolated PostgreSQL/WASM", async () => {
  const { rows } = await db.query(
    "select count(*)::int as total from pg_tables where schemaname='public' and tablename in ('subjects','documents','exams','subject_topics','study_tasks','study_availability','availability_overrides','study_plans','study_blocks')",
  );
  assert.equal(rows[0].total, 9);
});
test("the 159 historical SQL assertions remain valid after migration eight", async () => {
  const results = await db.exec(
    await readFile(new URL("../supabase/tests/planner_inputs.sql", import.meta.url), "utf8"),
  );
  const summary = results.flatMap((r) => r.rows).find((r) => r.resultado === "PASS_SQL_SIMULADO");
  assert.ok(summary);
  assert.equal(Number(summary.aserciones_superadas), 159);
});
test("transactional persistence SQL covers 163 security and business-rule assertions", async () => {
  const results = await db.exec(
    await readFile(new URL("../supabase/tests/planning_persistence.sql", import.meta.url), "utf8"),
  );
  const summary = results
    .flatMap((r) => r.rows)
    .find((r) => r.resultado === "PASS_PERSISTENCE_SQL_SIMULATED_AUTH");
  assert.ok(summary);
  assert.equal(Number(summary.aserciones_superadas), 163);
});
test("SQL fixtures and private counters are rolled back, with no residual users or plans", async () => {
  for (const table of [
    "auth.users",
    "public.study_plans",
    "public.study_blocks",
    "planning_private.source_versions",
  ]) {
    const { rows } = await db.query("select count(*)::int as total from " + table);
    assert.equal(rows[0].total, 0, table);
  }
});

test("one-result SQL Editor catalog reports the new ACLs, RLS, RPCs and source triggers", async () => {
  const results = await db.exec(
    await readFile(
      new URL("../supabase/checks/planning_persistence_catalog.sql", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(results[0].rows[0].verificacion.resultado, "PASS_CATALOG");
});
