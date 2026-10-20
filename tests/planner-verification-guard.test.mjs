import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("../scripts/verify-planner-supabase.mjs", import.meta.url));
const cwd = fileURLToPath(new URL("../", import.meta.url));

function run(args, variables = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("PLANNER_TEST_")),
  );
  return spawnSync(process.execPath, [script, ...args], {
    cwd,
    env: { ...env, ...variables },
    encoding: "utf8",
  });
}

test("remote verification refuses to run without explicit project confirmation", () => {
  const result = run([]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No se ha conectado/);
});

test("remote verification refuses a URL belonging to another project", () => {
  const result = run(["--confirm-test-project", "studyflowverificationonly"], {
    PLANNER_TEST_SUPABASE_URL: "https://anotherverificationproject.supabase.co",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /URL no coincide/);
});

test("remote verification rejects privileged keys before authenticating", () => {
  const result = run(["--confirm-test-project", "studyflowverificationonly"], {
    PLANNER_TEST_SUPABASE_URL: "https://studyflowverificationonly.supabase.co",
    PLANNER_TEST_SUPABASE_PUBLIC_KEY: "sb_secret_" + "verification-placeholder",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /nunca secret\/service_role/);
});
