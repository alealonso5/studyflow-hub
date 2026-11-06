import assert from "node:assert/strict";
import test from "node:test";
import {
  validatePersistenceTestTarget,
  runPersistenceHttpCheck,
} from "../scripts/verify-planning-persistence-supabase.mjs";
const ref = "abcdefghijklmnopqrst";
const args = ["--confirm-test-project", ref, "--allow-write-test-fixtures"];
const env = () => ({
  PLANNER_TEST_SUPABASE_URL: "https://" + ref + ".supabase.co",
  PLANNER_TEST_SUPABASE_PUBLIC_KEY: "sb_publishable_fixture_only",
  PLANNER_TEST_USER_A_EMAIL: "fixture-a@example.invalid",
  PLANNER_TEST_USER_A_PASSWORD: "fixture only A",
  PLANNER_TEST_USER_B_EMAIL: "fixture-b@example.invalid",
  PLANNER_TEST_USER_B_PASSWORD: "fixture only B",
});
const original = "https://originalprojectonly1.supabase.co";
test("remote persistence verification requires both target confirmation and explicit fixture-write authorization", () => {
  assert.throws(() => validatePersistenceTestTarget([], env(), original), /Confirma/);
  assert.throws(() => validatePersistenceTestTarget(args.slice(0, 2), env(), original), /Confirma/);
  assert.equal(validatePersistenceTestTarget(args, env(), original).accounts.length, 2);
});
test("verification refuses the original configured Supabase project", () => {
  assert.throws(
    () => validatePersistenceTestTarget(args, env(), env().PLANNER_TEST_SUPABASE_URL),
    /rechaza/,
  );
});
test("verification rejects mismatched hosts, HTTP, embedded credentials, paths, query strings and fragments", () => {
  for (const url of [
    "http://" + ref + ".supabase.co",
    "https://otherreferenceabcd.supabase.co",
    "https://" + ref + ".supabase.co/something",
    "https://" + ref + ".supabase.co?x=1",
    "https://" + ref + ".supabase.co#x",
    "https://user:fixture@" + ref + ".supabase.co",
  ])
    assert.throws(() =>
      validatePersistenceTestTarget(args, { ...env(), PLANNER_TEST_SUPABASE_URL: url }, original),
    );
});
test("verification rejects privileged or wrong-project legacy JWT keys", () => {
  const jwt = (claims) =>
    "fixture." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".fixture";
  for (const claims of [
    { role: "service_role", ref },
    { role: "anon", ref: "differentprojectonly1" },
  ])
    assert.throws(
      () =>
        validatePersistenceTestTarget(
          args,
          { ...env(), PLANNER_TEST_SUPABASE_PUBLIC_KEY: jwt(claims) },
          original,
        ),
      /pública/,
    );
  assert.ok(
    validatePersistenceTestTarget(
      args,
      { ...env(), PLANNER_TEST_SUPABASE_PUBLIC_KEY: jwt({ role: "anon", ref }) },
      original,
    ),
  );
});
test("verification requires two distinct accounts and never invents login credentials", () => {
  assert.throws(
    () =>
      validatePersistenceTestTarget(
        args,
        { ...env(), PLANNER_TEST_USER_B_EMAIL: env().PLANNER_TEST_USER_A_EMAIL },
        original,
      ),
    /dos cuentas/,
  );
  assert.throws(
    () =>
      validatePersistenceTestTarget(args, { ...env(), PLANNER_TEST_USER_B_PASSWORD: "" }, original),
    /dos cuentas/,
  );
});
test("running the HTTP verifier without authorization makes zero network requests", async () => {
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => {
    requests++;
    throw Error("Network forbidden");
  };
  try {
    await assert.rejects(runPersistenceHttpCheck([], {}), /Confirma/);
    assert.equal(requests, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
