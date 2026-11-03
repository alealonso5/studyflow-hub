import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import { createPlannerMemoryClient } from "./support/planner-memory-client.mjs";
import {
  previewDatabase,
  previewUserA,
  previewUserB,
  snapshotFromDatabase,
} from "./support/planning-preview-fixtures.mjs";
import { uid, task, topic } from "./support/planning-engine-fixtures.mjs";
const {
  loadPlanningSnapshot,
  buildWeeklyPlanInput,
  generatePreview,
  requestPlanningPreview,
  planningSnapshotQueryOptions,
  planningPreviewError,
  previewRange,
  PlanningReadError,
} = await import("../src/features/planning/preview/preview-data.ts");
const { collectAllPages } = await import("../src/lib/supabase/pagination.ts");
const { generateWeeklyPlan } = await import("../src/features/planning/engine/index.ts");
const { observePlanningChanges, isPreviewStale, isPlanningSourceQuery } =
  await import("../src/features/planning/preview/preview-freshness.ts");
function setup(options = {}) {
  let db = previewDatabase();
  const calls = [];
  setSupabaseTestClient(
    createPlannerMemoryClient({
      read: () => structuredClone(db),
      write(next) {
        throw new Error("Generation must not write " + next);
      },
      onCall: (call) => calls.push(call),
      ...options,
    }),
  );
  return {
    calls,
    get db() {
      return db;
    },
    set db(value) {
      db = value;
    },
  };
}
test("adapter runs the real engine over a complete authorized snapshot and preserves exact blocks", async () => {
  const state = setup({ pageLimit: 2 });
  const original = JSON.stringify(state.db);
  const snapshot = await loadPlanningSnapshot(previewUserA, "2026-11-02");
  const result = generatePreview(snapshot);
  assert.deepEqual(result.proposal, generateWeeklyPlan(buildWeeklyPlanInput(snapshot)));
  assert.deepEqual(result.proposal.summary, {
    known_capacity_minutes: 210,
    undefined_days: 2,
    remaining_minutes: 270,
    scheduled_minutes: 210,
    unplanned_minutes: 60,
  });
  assert.equal(JSON.stringify(state.db), original);
  assert.ok(state.calls.every((call) => call.operation === "select"));
  assert.equal(snapshot.tasks.length, 3);
  assert.equal(snapshot.subjects.length, 2);
});
test("pagination continues after server-capped short pages for every source", async () => {
  const state = setup({ pageLimit: 1 });
  const snapshot = await loadPlanningSnapshot(previewUserA, "2026-11-02");
  assert.equal(snapshot.weekly.length, 5);
  assert.equal(snapshot.tasks.length, 3);
  assert.deepEqual(
    state.calls.filter((call) => call.table === "study_tasks").map((call) => call.page.from),
    [0, 1, 2, 3],
  );
  for (const call of state.calls)
    assert.ok(call.filters.some(([field, value]) => field === "user_id" && value === previewUserA));
  assert.equal(generatePreview(snapshot).proposal.days.length, 7);
});
test("large data loads beyond 1000 tasks and includes late-page referenced parents", async () => {
  const state = setup({ pageLimit: 125 });
  const db = state.db;
  db.subject_topics = Array.from({ length: 501 }, (_, i) => ({ ...topic(i + 1), position: i }));
  db.study_tasks = Array.from({ length: 1003 }, (_, i) => task(i + 1, { topic_id: uid(3, 501) }));
  const snapshot = await loadPlanningSnapshot(previewUserA, "2026-11-02");
  assert.equal(snapshot.tasks.length, 1003);
  assert.equal(snapshot.topics.length, 501);
  assert.equal(snapshot.tasks.at(-1).topic_id, uid(3, 501));
  assert.equal(generatePreview(snapshot).proposal.tasks.length, 1003);
});
test("only inclusive seven-day exceptions are read, and zero overrides remain zero", async () => {
  const state = setup();
  state.db.availability_overrides.push(
    {
      id: uid(7, 2),
      user_id: previewUserA,
      availability_date: "2026-11-01",
      available_minutes: 1440,
    },
    {
      id: uid(7, 3),
      user_id: previewUserA,
      availability_date: "2026-11-09",
      available_minutes: 1440,
    },
  );
  const result = generatePreview(await loadPlanningSnapshot(previewUserA, "2026-11-02"));
  assert.equal(result.snapshot.overrides.length, 1);
  assert.equal(result.proposal.days[2].available_minutes, 0);
  assert.equal(result.proposal.days[3].available_minutes, null);
});
test("any source failure rejects generation instead of returning partial data", async () => {
  for (const table of [
    "subjects",
    "exams",
    "subject_topics",
    "study_tasks",
    "study_availability",
    "availability_overrides",
  ]) {
    setup({ fail: (call) => (call.table === table ? "TEST failure" : null) });
    const client = new QueryClient();
    try {
      await assert.rejects(
        requestPlanningPreview(client, previewUserA, "2026-11-02"),
        (error) => error instanceof PlanningReadError && !error.message.includes("TEST failure"),
      );
    } finally {
      client.clear();
    }
  }
});
test("a later-page failure rejects previously successful partial pages", async () => {
  setup({
    pageLimit: 1,
    fail: (call) =>
      call.table === "study_tasks" && call.page?.from === 1 ? "late page outage" : null,
  });
  await assert.rejects(
    loadPlanningSnapshot(previewUserA, "2026-11-02"),
    /No se pudieron cargar tus tareas/,
  );
});
test("pagination detects repeated rows and fails closed instead of looping or hiding duplicates", async () => {
  await assert.rejects(
    collectAllPages(async () => [{ id: "same" }]),
    /datos cambiaron/,
  );
});
test("invalid estimates and missing relationships are surfaced as understandable validation failures", async () => {
  const state = setup();
  state.db.study_tasks[0].estimated_minutes = 0;
  const snapshot = await loadPlanningSnapshot(previewUserA, "2026-11-02");
  let problem;
  try {
    generatePreview(snapshot);
  } catch (error) {
    problem = planningPreviewError(error);
  }
  assert.equal(problem.kind, "validation");
  assert.ok(!problem.message.includes(uid(5, 1)));
  state.db.study_tasks[0].estimated_minutes = 90;
  state.db.subject_topics = [];
  assert.throws(() => generatePreview(snapshotFromDatabase(state.db)), /relación/);
});
test("source-owner isolation works for two users in the same QueryClient", async () => {
  setup({ pageLimit: 1 });
  const client = new QueryClient();
  try {
    const a = await requestPlanningPreview(client, previewUserA, "2026-11-02");
    const b = await requestPlanningPreview(client, previewUserB, "2026-11-02");
    assert.ok(a.snapshot.tasks.every((row) => row.user_id === previewUserA));
    assert.ok(b.snapshot.tasks.every((row) => row.user_id === previewUserB));
    assert.equal(b.proposal.summary.scheduled_minutes, 45);
    assert.equal(b.snapshot.subjects[0].name, "Biología de B");
    assert.ok(!a.snapshot.tasks.some((row) => row.title === "Tarea privada de B"));
    assert.notDeepEqual(
      planningSnapshotQueryOptions(previewUserA, "2026-11-02").queryKey,
      planningSnapshotQueryOptions(previewUserB, "2026-11-02").queryKey,
    );
  } finally {
    client.clear();
  }
});
test("declaring query options never generates or loads a proposal automatically", () => {
  const state = setup();
  planningSnapshotQueryOptions(previewUserA, "2026-11-02");
  assert.equal(state.calls.length, 0);
});
test("regeneration performs fresh reads and returns updated work without writing progress", async () => {
  const state = setup();
  const client = new QueryClient();
  try {
    const first = await requestPlanningPreview(client, previewUserA, "2026-11-02");
    const before = state.calls.length;
    state.db.study_tasks[0].completed_minutes = 60;
    const next = await requestPlanningPreview(client, previewUserA, "2026-11-02");
    assert.ok(state.calls.length > before);
    assert.equal(
      first.proposal.tasks.find((row) => row.task_id === uid(5, 1)).remaining_minutes,
      60,
    );
    assert.equal(
      next.proposal.tasks.find((row) => row.task_id === uid(5, 1)).remaining_minutes,
      30,
    );
    assert.equal(state.db.study_tasks[0].completed_minutes, 60);
    assert.ok(state.calls.every((call) => call.operation === "select"));
  } finally {
    client.clear();
  }
});
test("preview labels are retained independently of subsequent source data changes", () => {
  const snapshot = snapshotFromDatabase();
  const result = generatePreview(snapshot);
  snapshot.tasks[0].title = "Changed";
  assert.equal(result.snapshot.tasks[0].title, "Repasar matrices");
});
test("freshness observes source invalidation/updates for the current user only and unsubscribes", async () => {
  const client = new QueryClient();
  let revision = 0;
  const stop = observePlanningChanges(client, previewUserA, () => revision++);
  try {
    client.setQueryData(["study-tasks", previewUserB, "subject"], []);
    assert.equal(revision, 0);
    client.setQueryData(["study-tasks", previewUserA, "subject"], []);
    assert.equal(revision, 1);
    const generated = revision;
    await client.invalidateQueries({ queryKey: ["study-tasks", previewUserA] });
    assert.ok(revision > generated);
    assert.equal(isPreviewStale("2026-11-02", "2026-11-02", generated, revision), true);
    assert.equal(isPreviewStale("2026-11-02", "2026-11-03", revision, revision), true);
    assert.equal(isPreviewStale("2026-11-02", "2026-11-02", revision, revision), false);
    const before = revision;
    client.setQueryData(["planning-preview-input", previewUserA, "2026-11-02"], {});
    assert.equal(revision, before);
    stop();
    client.setQueryData(["subjects", previewUserA], []);
    assert.equal(revision, before);
  } finally {
    stop();
    client.clear();
  }
});
test("all existing source key families mark the preview as potentially stale", () => {
  for (const prefix of [
    "subjects",
    "exams",
    "subject-topics",
    "study-tasks",
    "study-availability",
    "availability-overrides",
  ])
    assert.equal(isPlanningSourceQuery([prefix, previewUserA], previewUserA), true);
  assert.equal(isPlanningSourceQuery(["documents", previewUserA], previewUserA), false);
});
test("empty subjects/tasks and undefined availability never use demonstration defaults", async () => {
  const state = setup();
  for (const key of Object.keys(state.db)) state.db[key] = [];
  const result = generatePreview(await loadPlanningSnapshot(previewUserA, "2026-11-02"));
  assert.equal(result.snapshot.subjects.length, 0);
  assert.equal(result.proposal.summary.scheduled_minutes, 0);
  assert.equal(result.proposal.summary.undefined_days, 7);
  assert.equal(result.proposal.days.length, 7);
});
test("date bounds validate the civil seven-day horizon before issuing any request", async () => {
  const state = setup();
  assert.deepEqual(previewRange("2026-03-27"), { start: "2026-03-27", end: "2026-04-02" });
  await assert.rejects(loadPlanningSnapshot(previewUserA, "9999-12-26"));
  assert.equal(state.calls.length, 0);
});
