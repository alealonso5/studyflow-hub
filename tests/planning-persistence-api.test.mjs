import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test, { before, after, beforeEach } from "node:test";
import {
  createPersistenceDatabase,
  createPersistenceRpcClient,
} from "./support/persistence-database.mjs";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import {
  previewDatabase,
  previewUserA,
  previewUserB,
} from "./support/planning-preview-fixtures.mjs";
import { uid } from "./support/planning-engine-fixtures.mjs";
const api = await import("../src/features/planning/persistence/persistence.api.ts");
const { generateWeeklyPlan } = await import("../src/features/planning/engine/index.ts");
let db, calls;
before(async () => {
  db = await createPersistenceDatabase();
});
after(async () => {
  await db?.close();
});
beforeEach(async () => {
  await db.query("delete from auth.users where id in ($1,$2)", [previewUserA, previewUserB]);
  for (const id of [previewUserA, previewUserB])
    await db.query("insert into auth.users(id) values($1)", [id]);
  for (const [table, rows] of Object.entries(previewDatabase()))
    for (const row of rows) {
      const keys = Object.keys(row);
      await db.query(
        "insert into public." +
          table +
          "(" +
          keys.join(",") +
          ") values(" +
          keys.map((_, i) => "$" + (i + 1)).join(",") +
          ")",
        Object.values(row),
      );
    }
  calls = [];
  setSupabaseTestClient(createPersistenceRpcClient(db, previewUserA, calls));
});
async function proposed(start = "2026-11-02") {
  const snapshot = await api.getPlanningSourceSnapshot(start);
  const proposal = generateWeeklyPlan(snapshot.input);
  return { snapshot, proposal, input: api.draftInputFromProposal(snapshot, proposal) };
}
async function saved(start) {
  const value = await proposed(start);
  return { ...value, detail: await api.saveStudyPlanDraft(value.input) };
}
const kind = (expected) => (error) =>
  error instanceof api.PlanningPersistenceError && error.kind === expected;

test("database snapshot is complete, authoritative, owned and directly usable by the unchanged engine", async () => {
  const { snapshot, proposal, input } = await proposed();
  assert.equal(snapshot.input.subjects.length, 2);
  assert.equal(snapshot.input.tasks.length, 3);
  assert.ok(snapshot.input.tasks.every((t) => t.user_id === previewUserA));
  assert.equal(proposal.summary.scheduled_minutes, 210);
  assert.ok(input.blocks.every((b) => !Object.hasOwn(b, "id")));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "get_planning_source_snapshot");
});

test("actual TS APIs atomically save and recover every block with durable UUIDs and exact ordering", async () => {
  const { detail, input, proposal } = await saved();
  assert.equal(detail.plan.status, "draft");
  assert.equal(detail.plan.revision, 1);
  assert.equal(detail.blocks.length, input.blocks.length);
  assert.deepEqual(
    detail.blocks.map((b) => [b.task_id, b.block_date, b.position, b.minutes]),
    input.blocks.map((b) => [b.task_id, b.date, b.order, b.minutes]),
  );
  assert.ok(
    detail.blocks.every((b) => !proposal.days.flatMap((d) => d.blocks).some((p) => p.id === b.id)),
  );
  assert.deepEqual(await api.getStudyPlan(detail.plan.id), detail);
});

test("saving, reading and accepting never changes source data, recorded progress or source revision", async () => {
  const before = await api.getPlanningSourceSnapshot("2026-11-02");
  const { detail } = await saved();
  const accepted = await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  assert.equal(accepted.plan.status, "accepted");
  assert.equal(accepted.plan.revision, 2);
  assert.deepEqual(await api.getPlanningSourceSnapshot("2026-11-02"), before);
  const row = (
    await db.query(
      "select completed_minutes,status,estimated_minutes from public.study_tasks where id=$1",
      [uid(5, 1)],
    )
  ).rows[0];
  assert.deepEqual(row, { completed_minutes: 30, status: "pending", estimated_minutes: 90 });
});

test("draft replacement moves, changes duration, retains one UUID, adds and removes blocks", async () => {
  const { detail } = await saved();
  const block = detail.blocks.find((b) => b.task_id === uid(5, 3));
  const next = {
    id: block.id,
    task_id: block.task_id,
    subject_id: block.subject_id,
    date: "2026-11-03",
    order: 1,
    minutes: 30,
  };
  let edited = await api.updateStudyPlanDraft({
    plan_id: detail.plan.id,
    expected_revision: 1,
    blocks: [next],
  });
  assert.equal(edited.plan.revision, 2);
  assert.equal(edited.blocks.length, 1);
  assert.equal(edited.blocks[0].id, block.id);
  assert.equal(edited.blocks[0].minutes, 30);
  assert.equal(edited.blocks[0].origin, "manual");
  assert.equal(edited.blocks[0].priority_score, null);
  assert.match(edited.blocks[0].explanation[0], /editado manualmente/);
  edited = await api.updateStudyPlanDraft({
    plan_id: detail.plan.id,
    expected_revision: 2,
    blocks: [next, { ...next, id: undefined, date: "2026-11-02", order: 1, minutes: 30 }],
  });
  assert.equal(edited.blocks.length, 2);
  assert.notEqual(edited.blocks[0].id, edited.blocks[1].id);
});

test("old revisions are rejected and an invalid replacement leaves the entire prior plan unchanged", async () => {
  const { detail } = await saved();
  const edited = await api.updateStudyPlanDraft({
    plan_id: detail.plan.id,
    expected_revision: 1,
    blocks: [],
  });
  await assert.rejects(
    api.updateStudyPlanDraft({ plan_id: detail.plan.id, expected_revision: 1, blocks: [] }),
    kind("revision_conflict"),
  );
  const blocks = [
    { task_id: uid(5, 3), subject_id: uid(2, 2), date: "2026-11-02", order: 1, minutes: 60 },
    { task_id: uid(5, 2), subject_id: uid(2, 2), date: "2026-11-02", order: 2, minutes: 60 },
  ];
  await assert.rejects(
    api.updateStudyPlanDraft({ plan_id: detail.plan.id, expected_revision: 2, blocks }),
    kind("validation"),
  );
  assert.deepEqual(await api.getStudyPlan(detail.plan.id), edited);
});

test("accepted plans reject draft mutations and repeat acceptance without changing blocks", async () => {
  const { detail } = await saved();
  const accepted = await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  await assert.rejects(
    api.updateStudyPlanDraft({ plan_id: detail.plan.id, expected_revision: 2, blocks: [] }),
    kind("immutable_plan"),
  );
  await assert.rejects(
    api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 }),
    kind("revision_conflict"),
  );
  assert.deepEqual(await api.getStudyPlan(detail.plan.id), accepted);
});

test("cancellation preserves accepted history and blocks while releasing accepted state", async () => {
  const { detail } = await saved();
  const accepted = await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  const cancelled = await api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 2 });
  assert.equal(cancelled.plan.status, "cancelled");
  assert.equal(cancelled.plan.revision, 3);
  assert.equal(cancelled.plan.accepted_at, accepted.plan.accepted_at);
  assert.deepEqual(cancelled.blocks, accepted.blocks);
  assert.deepEqual(await api.getStudyPlan(detail.plan.id), cancelled);
  assert.equal((await api.listStudyPlans({ status: "accepted" })).plans.length, 0);
  assert.equal((await api.listStudyPlans({ status: "cancelled" })).plans.length, 1);
  await assert.rejects(
    api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 2 }),
    kind("revision_conflict"),
  );
  await assert.rejects(
    api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 3 }),
    kind("not_accepted"),
  );
});

test("another authenticated user cannot cancel an accepted plan", async () => {
  const { detail } = await saved();
  await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  setSupabaseTestClient(createPersistenceRpcClient(db, previewUserB, calls));
  await assert.rejects(
    api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 2 }),
    kind("not_found"),
  );
});

test("simultaneous cancellation attempts cannot update the same plan twice", async () => {
  const { detail } = await saved();
  await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  const results = await Promise.allSettled([
    api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 2 }),
    api.cancelStudyPlan({ plan_id: detail.plan.id, expected_revision: 2 }),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  const final = await api.getStudyPlan(detail.plan.id);
  assert.equal(final.plan.status, "cancelled");
  assert.equal(final.plan.revision, 3);
});

for (const [source, statement, args] of [
  ["subjects", "update public.subjects set name='Changed fixture' where id=$1", [uid(2, 1)]],
  ["exams", "update public.exams set exam_date='2026-11-04' where id=$1", [uid(4, 1)]],
  ["topics", "update public.subject_topics set difficulty=5 where id=$1", [uid(3, 1)]],
  ["tasks", "update public.study_tasks set completed_minutes=31 where id=$1", [uid(5, 1)]],
  [
    "weekly",
    "update public.study_availability set available_minutes=91 where user_id=$1 and iso_weekday=1",
    [previewUserA],
  ],
  [
    "overrides",
    "update public.availability_overrides set available_minutes=5 where user_id=$1",
    [previewUserA],
  ],
])
  test(
    "authoritative freshness rejects changed " + source + " on save, edit and accept",
    async () => {
      const { detail, input } = await saved();
      await db.query(statement, args);
      assert.equal((await api.getStudyPlan(detail.plan.id)).is_stale, true);
      await assert.rejects(api.saveStudyPlanDraft(input), kind("stale_source"));
      await assert.rejects(
        api.updateStudyPlanDraft({ plan_id: detail.plan.id, expected_revision: 1, blocks: [] }),
        kind("stale_source"),
      );
      await assert.rejects(
        api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 }),
        kind("stale_source"),
      );
    },
  );

test("two simulated identities cannot read, update, accept or reference each other's data through actual RPCs", async () => {
  const a = await saved();
  setSupabaseTestClient(createPersistenceRpcClient(db, previewUserB, calls));
  assert.equal((await api.listStudyPlans()).plans.length, 0);
  await assert.rejects(api.getStudyPlan(a.detail.plan.id), kind("not_found"));
  await assert.rejects(
    api.updateStudyPlanDraft({ plan_id: a.detail.plan.id, expected_revision: 1, blocks: [] }),
    kind("not_found"),
  );
  await assert.rejects(
    api.acceptStudyPlan({ plan_id: a.detail.plan.id, expected_revision: 1 }),
    kind("not_found"),
  );
  const b = await proposed();
  await assert.rejects(
    api.saveStudyPlanDraft({ ...b.input, blocks: a.input.blocks }),
    kind("permission"),
  );
  const bPlan = await api.saveStudyPlanDraft(b.input);
  assert.equal(bPlan.plan.user_id, previewUserB);
  assert.equal(bPlan.blocks[0].task_title, "Tarea privada de B");
  setSupabaseTestClient(createPersistenceRpcClient(db, previewUserA, calls));
  await assert.rejects(api.getStudyPlan(bPlan.plan.id), kind("not_found"));
});

test("owner-scoped keyset pagination lists every plan once and filters state", async () => {
  for (let i = 0; i < 3; i++) await saved();
  const ids = new Set();
  let cursor = null;
  do {
    const page = await api.listStudyPlans({ limit: 1, cursor });
    assert.equal(page.plans.length, 1);
    assert.ok(!ids.has(page.plans[0].id));
    ids.add(page.plans[0].id);
    cursor = page.next_cursor;
  } while (cursor);
  assert.equal(ids.size, 3);
  assert.equal((await api.listStudyPlans({ status: "accepted" })).plans.length, 0);
});

test("overlap is rejected at acceptance even when both drafts were saved before the first acceptance", async () => {
  const a = await saved(),
    b = await saved();
  await api.acceptStudyPlan({ plan_id: a.detail.plan.id, expected_revision: 1 });
  await assert.rejects(
    api.acceptStudyPlan({ plan_id: b.detail.plan.id, expected_revision: 1 }),
    kind("overlap"),
  );
  assert.equal((await api.getStudyPlan(b.detail.plan.id)).plan.status, "draft");
});

test("source deletion preserves accepted history and nullable links without blocking existing CRUD", async () => {
  const { detail } = await saved();
  await api.acceptStudyPlan({ plan_id: detail.plan.id, expected_revision: 1 });
  await db.query("delete from public.subjects where id=$1", [uid(2, 1)]);
  const result = await api.getStudyPlan(detail.plan.id);
  const historical = result.blocks.find((b) => b.task_title === "Repasar matrices");
  assert.equal(historical.task_id, null);
  assert.equal(historical.subject_id, null);
  assert.equal(historical.subject_name, "Álgebra");
  assert.equal(result.plan.status, "accepted");
  assert.equal(result.is_stale, true);
});

test("Zod rejects privileged fields, invalid revisions/dates and engine IDs before making any RPC", async () => {
  const { input } = await proposed();
  calls.length = 0;
  for (const value of [
    { ...input, user_id: previewUserB },
    { ...input, source_revision: "-1" },
    { ...input, source_revision: "9223372036854775808" },
    { ...input, start_date: "9999-12-26" },
    { ...input, blocks: [{ ...input.blocks[0], id: "engine-id" }] },
    { ...input, blocks: [{ ...input.blocks[0], id: uid(8, 1) }] },
    { ...input, blocks: [{ ...input.blocks[0], minutes: 1.5 }] },
  ])
    assert.throws(() => api.saveStudyPlanDraft(value), kind("validation"));
  assert.throws(
    () => api.acceptStudyPlan({ plan_id: uid(8, 1), expected_revision: 0 }),
    kind("validation"),
  );
  assert.equal(calls.length, 0);
});

test("proposal conversion preserves caller data and refuses a different owner, horizon or policy", async () => {
  const { snapshot, proposal } = await proposed();
  const before = JSON.stringify({ snapshot, proposal });
  api.draftInputFromProposal(snapshot, proposal);
  assert.equal(JSON.stringify({ snapshot, proposal }), before);
  assert.throws(
    () => api.draftInputFromProposal(snapshot, { ...proposal, user_id: previewUserB }),
    kind("validation"),
  );
  assert.throws(
    () => api.draftInputFromProposal(snapshot, { ...proposal, start_date: "2026-11-03" }),
    kind("validation"),
  );
  const invalidDays = structuredClone(proposal);
  invalidDays.days[1].date = invalidDays.days[0].date;
  assert.throws(() => api.draftInputFromProposal(snapshot, invalidDays), kind("validation"));
  assert.throws(
    () => api.draftInputFromProposal(snapshot, { ...proposal, end_date: "2026-11-07" }),
    kind("validation"),
  );
});

test("error mapping distinguishes permissions, conflicts, staleness, reservations, retryable concurrency and network", () => {
  for (const [code, expected] of Object.entries({
    42501: "permission",
    SF001: "validation",
    SF002: "revision_conflict",
    SF003: "stale_source",
    SF004: "immutable_plan",
    SF005: "overlap",
    SF006: "reservation_conflict",
    SF007: "not_found",
    SF008: "not_accepted",
    40001: "concurrency",
    "40P01": "concurrency",
    57014: "concurrency",
    22007: "validation",
  })) {
    const error = api.mapPlanningPersistenceError({
      code,
      message: "internal UUID or private detail",
    });
    assert.equal(error.kind, expected);
    assert.doesNotMatch(error.message, /internal UUID/);
  }
  assert.equal(api.mapPlanningPersistenceError({ message: "offline" }).kind, "network");
});

test("malformed server results fail closed and write failures are never automatically retried", async () => {
  let count = 0;
  setSupabaseTestClient({
    rpc: async () => {
      count++;
      return { data: {}, error: null };
    },
  });
  await assert.rejects(api.getStudyPlan(uid(8, 1)), kind("unexpected"));
  assert.equal(count, 1);
  count = 0;
  setSupabaseTestClient({
    rpc: async () => {
      count++;
      throw new TypeError("fetch failed");
    },
  });
  await assert.rejects(
    api.acceptStudyPlan({ plan_id: uid(8, 1), expected_revision: 1 }),
    kind("network"),
  );
  assert.equal(count, 1);
});

test("source snapshot JSON includes more than 1000 tasks without a PostgREST page ceiling", async () => {
  await db.query(
    "insert into public.study_tasks(user_id,subject_id,title,estimated_minutes) select $1,$2,'Large fixture '||g,30 from generate_series(1,1003) as g",
    [previewUserA, uid(2, 2)],
  );
  const snapshot = await api.getPlanningSourceSnapshot("2026-11-02");
  assert.equal(snapshot.input.tasks.length, 1006);
  assert.equal(generateWeeklyPlan(snapshot.input).tasks.length, 1006);
});
