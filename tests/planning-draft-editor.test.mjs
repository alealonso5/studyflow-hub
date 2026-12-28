import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import { exam, input, subject, task, uid, userId } from "./support/planning-engine-fixtures.mjs";
const editor = await import("../src/features/planning/preview/draft-editor.ts");

function detail(patch = {}) {
  const ownerSubject = subject(1);
  const ownerTask = task(1, {
    subject_id: ownerSubject.id,
    estimated_minutes: 120,
    completed_minutes: 15,
  });
  const source = input({ subjects: [ownerSubject], tasks: [ownerTask] });
  return {
    plan: {
      id: uid(9, 1),
      user_id: userId,
      start_date: "2026-11-02",
      end_date: "2026-11-08",
      engine_version: "weekly-v1",
      status: "draft",
      revision: 3,
      source_revision: "7",
      source_snapshot: source,
      max_block_minutes: 60,
      policy: { max_block_minutes: 60, deadline_inclusive: true, exam_day_excluded: true },
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
      accepted_at: null,
      ...(patch.plan ?? {}),
    },
    blocks: [
      {
        id: uid(10, 1),
        plan_id: uid(9, 1),
        user_id: userId,
        task_id: ownerTask.id,
        subject_id: ownerSubject.id,
        block_date: "2026-11-02",
        position: 1,
        minutes: 45,
        task_title: ownerTask.title,
        subject_name: ownerSubject.name,
        subject_color: "#123456",
        origin: "proposed",
        priority_score: 75,
        selection_reason: "priority",
        explanation: ["Guardada"],
        created_at: "2026-11-01T10:00:00Z",
        updated_at: "2026-11-01T10:00:00Z",
      },
    ],
    current_source_revision: "7",
    is_stale: false,
    ...(patch.detail ?? {}),
  };
}

test("moving a block to another valid day keeps its durable ID and day order", () => {
  const saved = detail();
  const blocks = editor.editableBlocksFromDetail(saved);
  const moved = editor.editDraftBlock(blocks, blocks[0].key, { date: "2026-11-03" });
  assert.equal(moved[0].date, "2026-11-03");
  assert.equal(moved[0].id, saved.blocks[0].id);
  assert.equal(moved[0].order, 1);
  assert.equal(editor.validateDraftBlockEdits(saved, moved), null);
});

test("editing block duration preserves all durable identity and sends the exact minutes", () => {
  const saved = detail();
  const changed = editor.editDraftBlock(
    editor.editableBlocksFromDetail(saved),
    editor.editableBlocksFromDetail(saved)[0].key,
    {
      minutes: 55,
    },
  );
  assert.deepEqual(editor.updateInputsFromEditableBlocks(changed), [
    {
      id: saved.blocks[0].id,
      task_id: saved.blocks[0].task_id,
      subject_id: saved.blocks[0].subject_id,
      date: "2026-11-02",
      order: 1,
      minutes: 55,
    },
  ]);
  assert.equal(editor.validateDraftBlockEdits(saved, changed), null);
});

test("new blocks use local React keys and omit an ID from persistence input", () => {
  const saved = detail();
  const taskRow = saved.plan.source_snapshot.tasks[0];
  const subjectRow = saved.plan.source_snapshot.subjects[0];
  const blocks = editor.addEditableDraftBlock(editor.editableBlocksFromDetail(saved), {
    task_id: taskRow.id,
    subject_id: subjectRow.id,
    task_title: taskRow.title,
    subject_name: subjectRow.name,
    date: "2026-11-03",
    minutes: 30,
  });
  assert.match(blocks[1].key, /^local:/);
  assert.equal(blocks[1].id, undefined);
  assert.equal(Object.hasOwn(editor.updateInputsFromEditableBlocks(blocks)[1], "id"), false);
  assert.equal(editor.validateDraftBlockEdits(saved, blocks), null);
});

test("identical task, date and duration blocks are allowed when the other limits pass", () => {
  const saved = detail();
  const original = editor.editableBlocksFromDetail(saved);
  const first = original[0];
  const duplicate = editor.addEditableDraftBlock(original, {
    task_id: first.task_id,
    subject_id: first.subject_id,
    task_title: first.task_title,
    subject_name: first.subject_name,
    date: first.date,
    minutes: first.minutes,
  });
  assert.equal(duplicate.length, 2);
  assert.equal(duplicate[1].task_id, duplicate[0].task_id);
  assert.equal(duplicate[1].date, duplicate[0].date);
  assert.equal(duplicate[1].minutes, duplicate[0].minutes);
  assert.equal(editor.validateDraftBlockEdits(saved, duplicate), null);
});

test("manual add lock rejects a second synchronous activation and can be released", () => {
  const lock = editor.createDraftBlockAddLock();
  assert.equal(lock.acquire(), true);
  assert.equal(lock.acquire(), false);
  lock.release();
  assert.equal(lock.acquire(), true);
});

test("subject selection offers only owned pending tasks with draft minutes remaining", () => {
  const saved = detail();
  const sourceSubject = saved.plan.source_snapshot.subjects[0];
  const sourceTask = saved.plan.source_snapshot.tasks[0];
  const original = editor.editableBlocksFromDetail(saved);
  assert.deepEqual(
    editor.draftSourceSubjects(saved).map((row) => row.id),
    [sourceSubject.id],
  );
  assert.deepEqual(
    editor.availableDraftTasks(saved, original, sourceSubject.id).map((row) => row.id),
    [sourceTask.id],
  );
  assert.equal(editor.availableMinutesForDraftTask(saved, original, sourceTask), 60);
  assert.equal(
    editor.availableMinutesForDraftTask(saved, original, sourceTask, { [sourceTask.id]: 30 }),
    30,
  );
  assert.deepEqual(
    editor.availableDraftTasks(saved, original, sourceSubject.id, { [sourceTask.id]: 60 }),
    [],
  );
  assert.deepEqual(editor.availableDraftTasks(saved, original, uid(2, 99)), []);
  assert.deepEqual(
    editor.availableDraftTasks(
      { ...saved, plan: { ...saved.plan, status: "accepted" } },
      original,
      sourceSubject.id,
    ),
    [],
  );
});

test("accepted reservations are subtracted before adding or saving blocks", () => {
  const saved = detail();
  const taskRow = saved.plan.source_snapshot.tasks[0];
  assert.match(
    editor.validateDraftBlockEdits(saved, editor.editableBlocksFromDetail(saved), {
      [taskRow.id]: 75,
    }),
    /30 minutos pendientes disponibles tras las reservas aceptadas/,
  );
});

test("multiple local blocks for one task are allowed only up to the remaining task minutes", () => {
  const saved = detail();
  const taskRow = saved.plan.source_snapshot.tasks[0];
  const subjectRow = saved.plan.source_snapshot.subjects[0];
  const first = editor.addEditableDraftBlock(editor.editableBlocksFromDetail(saved), {
    task_id: taskRow.id,
    subject_id: subjectRow.id,
    task_title: taskRow.title,
    subject_name: subjectRow.name,
    date: "2026-11-03",
    minutes: 30,
  });
  const second = editor.addEditableDraftBlock(first, {
    task_id: taskRow.id,
    subject_id: subjectRow.id,
    task_title: taskRow.title,
    subject_name: subjectRow.name,
    date: "2026-11-04",
    minutes: 30,
  });
  assert.equal(second.filter((block) => block.task_id === taskRow.id).length, 3);
  assert.equal(editor.validateDraftBlockEdits(saved, second), null);
  const tooMuch = editor.addEditableDraftBlock(second, {
    task_id: taskRow.id,
    subject_id: subjectRow.id,
    task_title: taskRow.title,
    subject_name: subjectRow.name,
    date: "2026-11-05",
    minutes: 1,
  });
  assert.match(editor.validateDraftBlockEdits(saved, tooMuch), /minutos pendientes/);
});

test("a new block cannot make a day exceed its configured capacity", () => {
  const saved = detail();
  const taskRow = saved.plan.source_snapshot.tasks[0];
  const subjectRow = saved.plan.source_snapshot.subjects[0];
  let blocks = editor.editableBlocksFromDetail(saved);
  for (let index = 0; index < 3; index++)
    blocks = editor.addEditableDraftBlock(blocks, {
      task_id: taskRow.id,
      subject_id: subjectRow.id,
      task_title: taskRow.title,
      subject_name: subjectRow.name,
      date: "2026-11-02",
      minutes: 30,
    });
  assert.match(editor.validateDraftBlockEdits(saved, blocks), /superan los 120 disponibles/);
});

test("local task choices fail closed when source data belongs to another account", () => {
  const saved = detail();
  const foreign = {
    ...saved,
    plan: { ...saved.plan, user_id: uid(20, 2) },
  };
  assert.deepEqual(editor.draftSourceSubjects(foreign), []);
  assert.deepEqual(
    editor.availableDraftTasks(foreign, [], saved.plan.source_snapshot.subjects[0].id),
    [],
  );
});

test("accepted reservations are loaded across pages and scoped to the signed-in user", async () => {
  const first = detail({
    plan: { id: uid(9, 10), status: "accepted" },
  });
  const second = detail({ plan: { id: uid(9, 11), status: "accepted" } });
  const details = [first, second].map((row, index) => ({
    ...row,
    blocks: row.blocks.map((block) => ({
      ...block,
      id: uid(8, 100 + index),
      plan_id: row.plan.id,
      minutes: 30,
    })),
  }));
  const summary = (row) => {
    const { source_snapshot: _source, ...plan } = row.plan;
    return { ...plan, is_stale: false };
  };
  let listCalls = 0;
  setSupabaseTestClient({
    async rpc(name, args) {
      if (name === "list_study_plans") {
        listCalls++;
        return {
          data:
            args.p_before_id === null
              ? {
                  plans: [summary(details[0])],
                  next_cursor: { created_at: "2026-11-01T10:00:00Z", id: details[0].plan.id },
                }
              : { plans: [summary(details[1])], next_cursor: null },
          error: null,
        };
      }
      if (name === "get_study_plan")
        return { data: details.find((row) => row.plan.id === args.p_plan_id) ?? null, error: null };
      throw new Error("Unexpected RPC");
    },
  });
  const reservations = await editor.loadAcceptedPlanReservations(userId);
  assert.equal(listCalls, 2);
  assert.equal(reservations[details[0].blocks[0].task_id], 60);
});

test("removing a block keeps the edit local and discard restores the opened version", () => {
  const saved = detail();
  const original = editor.editableBlocksFromDetail(saved);
  const changed = editor.removeDraftBlock(original, original[0].key);
  assert.equal(changed.length, 0);
  assert.equal(editor.draftBlocksChanged(original, changed), true);
  const discarded = editor.discardEditableBlocks(original);
  assert.deepEqual(discarded, original);
  assert.equal(editor.draftBlocksChanged(original, discarded), false);
});

test("day validation distinguishes unavailable capacity from an explicit zero", () => {
  const saved = detail();
  const original = editor.editableBlocksFromDetail(saved);
  const moved = editor.editDraftBlock(original, original[0].key, { date: "2026-11-03" });
  const unknown = {
    ...saved,
    plan: {
      ...saved.plan,
      source_snapshot: {
        ...saved.plan.source_snapshot,
        weekly_availability: saved.plan.source_snapshot.weekly_availability.filter(
          (row) => row.iso_weekday !== 2,
        ),
      },
    },
  };
  const zero = {
    ...saved,
    plan: {
      ...saved.plan,
      source_snapshot: {
        ...saved.plan.source_snapshot,
        weekly_availability: saved.plan.source_snapshot.weekly_availability.map((row) =>
          row.iso_weekday === 2 ? { ...row, available_minutes: 0 } : row,
        ),
      },
    },
  };
  assert.match(
    editor.validateDraftBlockEdits(unknown, moved),
    /no tiene disponibilidad configurada/,
  );
  assert.match(editor.validateDraftBlockEdits(zero, moved), /superan los 0 disponibles/);
});

test("daily capacity rejects a moved block that exceeds the target day", () => {
  const saved = detail();
  const crowded = {
    ...saved,
    blocks: [
      ...saved.blocks,
      {
        ...saved.blocks[0],
        id: uid(10, 2),
        block_date: "2026-11-03",
        position: 1,
        minutes: 45,
      },
      {
        ...saved.blocks[0],
        id: uid(10, 3),
        block_date: "2026-11-03",
        position: 2,
        minutes: 45,
      },
    ],
  };
  const blocks = editor.editableBlocksFromDetail(crowded);
  const moved = editor.editDraftBlock(blocks, blocks[0].key, { date: "2026-11-03" });
  assert.match(editor.validateDraftBlockEdits(crowded, moved), /superan los 120 disponibles/);
});

test("deadline and exam rules reject incompatible block days", () => {
  const deadlineDetail = detail();
  deadlineDetail.plan.source_snapshot.tasks[0].deadline = "2026-11-02";
  const deadlineMove = editor.editDraftBlock(
    editor.editableBlocksFromDetail(deadlineDetail),
    editor.editableBlocksFromDetail(deadlineDetail)[0].key,
    { date: "2026-11-03" },
  );
  assert.match(editor.validateDraftBlockEdits(deadlineDetail, deadlineMove), /fecha límite/);

  const examRow = exam(1, { exam_date: "2026-11-03" });
  const examDetail = detail();
  examDetail.plan.source_snapshot.exams = [examRow];
  examDetail.plan.source_snapshot.tasks[0].exam_id = examRow.id;
  const examMove = editor.editDraftBlock(
    editor.editableBlocksFromDetail(examDetail),
    editor.editableBlocksFromDetail(examDetail)[0].key,
    { date: "2026-11-03" },
  );
  assert.match(editor.validateDraftBlockEdits(examDetail, examMove), /antes del día del examen/);
});

test("accepted and stale plans cannot be edited and concurrent revisions are detected", () => {
  const opened = detail();
  assert.match(
    editor.validateDraftBlockEdits({ ...opened, plan: { ...opened.plan, status: "accepted" } }, []),
    /Solo se pueden editar borradores/,
  );
  assert.match(
    editor.validateDraftBlockEdits({ ...opened, is_stale: true }, []),
    /datos de estudio cambiaron/,
  );
  assert.match(
    editor.draftRevisionError(opened, { ...opened, plan: { ...opened.plan, revision: 4 } }),
    /cambió desde que lo abriste/,
  );
  assert.match(
    editor.draftRevisionError(opened, { ...opened, current_source_revision: "8" }),
    /datos académicos cambiaron/,
  );
});

test("single-flight draft update lock coalesces rapid save attempts", async () => {
  const lock = editor.createDraftSaveLock();
  let writes = 0;
  let release;
  const operation = () => {
    writes++;
    return new Promise((resolve) => (release = resolve));
  };
  const first = lock.run(operation);
  const second = lock.run(operation);
  assert.equal(writes, 1);
  assert.equal(await second, undefined);
  release("updated");
  assert.equal(await first, "updated");
});

test("accepts a current nonempty draft with its opened revision and reloads confirmed state", async () => {
  const opened = detail();
  const confirmed = { ...opened, plan: { ...opened.plan, status: "accepted", revision: 4 } };
  let command;
  let confirmationReads = 0;
  const result = await editor.acceptDraftPlan(opened, {
    loadCurrent: async () => opened,
    listPlans: async () => ({ plans: [], next_cursor: null }),
    accept: async (value) => {
      command = value;
      return confirmed;
    },
    loadConfirmed: async () => {
      confirmationReads++;
      return confirmed;
    },
  });
  assert.deepEqual(command, { plan_id: opened.plan.id, expected_revision: opened.plan.revision });
  assert.equal(confirmationReads, 1);
  assert.equal(result.plan.status, "accepted");
});

test("empty and stale drafts are rejected before acceptance writes", async () => {
  const opened = detail();
  let writes = 0;
  const empty = { ...opened, blocks: [] };
  await assert.rejects(
    editor.acceptDraftPlan(empty, { accept: async () => writes++ }),
    /al menos un bloque/,
  );
  await assert.rejects(
    editor.acceptDraftPlan(opened, {
      loadCurrent: async () => ({ ...opened, plan: { ...opened.plan, revision: 4 } }),
      accept: async () => writes++,
    }),
    /cambió desde que lo abriste/,
  );
  await assert.rejects(
    editor.acceptDraftPlan(opened, {
      loadCurrent: async () => ({ ...opened, is_stale: true, current_source_revision: "8" }),
      accept: async () => writes++,
    }),
    /datos académicos cambiaron/,
  );
  assert.equal(writes, 0);
});

test("known accepted date conflicts and owner mismatches fail closed", async () => {
  const opened = detail();
  let writes = 0;
  const acceptedPlan = {
    ...opened.plan,
    id: uid(9, 2),
    status: "accepted",
    start_date: "2026-11-08",
    end_date: "2026-11-14",
  };
  const listPlans = async () => ({ plans: [acceptedPlan], next_cursor: null });
  await assert.rejects(
    editor.acceptDraftPlan(opened, {
      loadCurrent: async () => opened,
      listPlans,
      accept: async () => writes++,
    }),
    /coincide con estas fechas/,
  );
  await assert.rejects(
    editor.acceptDraftPlan(opened, {
      loadCurrent: async () => ({ ...opened, plan: { ...opened.plan, user_id: uid(1, 999) } }),
      accept: async () => writes++,
    }),
    /aislamiento/,
  );
  await assert.rejects(
    editor.acceptDraftPlan(opened, {
      loadCurrent: async () => opened,
      listPlans: async () => ({
        plans: [{ ...acceptedPlan, user_id: uid(1, 999), start_date: "2026-12-01" }],
        next_cursor: null,
      }),
      accept: async () => writes++,
    }),
    /aislamiento/,
  );
  assert.equal(writes, 0);
});

test("cancellation uses the opened accepted revision and reloads the cancelled history", async () => {
  const opened = detail({
    plan: { status: "accepted", revision: 5, accepted_at: "2026-11-02T10:00:00Z" },
  });
  const cancelled = { ...opened, plan: { ...opened.plan, status: "cancelled", revision: 6 } };
  let command;
  let reads = 0;
  const result = await editor.cancelAcceptedPlan(opened, {
    loadCurrent: async () => opened,
    cancel: async (value) => ((command = value), cancelled),
    loadConfirmed: async () => {
      reads++;
      return cancelled;
    },
  });
  assert.deepEqual(command, { plan_id: opened.plan.id, expected_revision: 5 });
  assert.equal(reads, 1);
  assert.equal(result.plan.status, "cancelled");
  assert.equal(result.blocks.length, opened.blocks.length);
});

test("cancellation fails closed for stale revisions, changed owners and nonaccepted plans", async () => {
  const opened = detail({ plan: { status: "accepted", revision: 5 } });
  let writes = 0;
  await assert.rejects(
    editor.cancelAcceptedPlan(opened, {
      loadCurrent: async () => ({ ...opened, plan: { ...opened.plan, revision: 6 } }),
      cancel: async () => writes++,
    }),
    /cambió desde que la abriste/,
  );
  await assert.rejects(
    editor.cancelAcceptedPlan(opened, {
      loadCurrent: async () => ({ ...opened, plan: { ...opened.plan, user_id: uid(1, 999) } }),
      cancel: async () => writes++,
    }),
    /aislamiento/,
  );
  await assert.rejects(
    editor.cancelAcceptedPlan(
      { ...opened, plan: { ...opened.plan, status: "draft" } },
      {
        cancel: async () => writes++,
      },
    ),
    /estén aceptadas/,
  );
  assert.equal(writes, 0);
});

test("successful edit submits only retained blocks with the revision that was opened", async () => {
  const opened = detail();
  const blocks = editor.editDraftBlock(
    editor.editableBlocksFromDetail(opened),
    editor.editableBlocksFromDetail(opened)[0].key,
    { date: "2026-11-03", minutes: 50 },
  );
  let command;
  const updated = await editor.saveDraftEdits(
    opened,
    blocks,
    async () => opened,
    async (value) => ((command = value), { ...opened, plan: { ...opened.plan, revision: 4 } }),
  );
  assert.equal(command.plan_id, opened.plan.id);
  assert.equal(command.expected_revision, 3);
  assert.deepEqual(command.blocks, [
    {
      id: opened.blocks[0].id,
      task_id: opened.blocks[0].task_id,
      subject_id: opened.blocks[0].subject_id,
      date: "2026-11-03",
      order: 1,
      minutes: 50,
    },
  ]);
  assert.equal(updated.plan.revision, 4);
});

test("successful save omits local keys so Supabase assigns new block identifiers", async () => {
  const opened = detail();
  const taskRow = opened.plan.source_snapshot.tasks[0];
  const subjectRow = opened.plan.source_snapshot.subjects[0];
  const blocks = editor.addEditableDraftBlock(editor.editableBlocksFromDetail(opened), {
    task_id: taskRow.id,
    subject_id: subjectRow.id,
    task_title: taskRow.title,
    subject_name: subjectRow.name,
    date: "2026-11-03",
    minutes: 30,
  });
  let command;
  await editor.saveDraftEdits(
    opened,
    blocks,
    async () => opened,
    async (value) => ((command = value), opened),
  );
  assert.equal(command.blocks.length, 2);
  assert.equal(command.blocks[0].id, opened.blocks[0].id);
  assert.equal(Object.hasOwn(command.blocks[1], "id"), false);
});

test("save preflight detects stale source or concurrent revisions before writing", async () => {
  const opened = detail();
  const blocks = editor.editDraftBlock(
    editor.editableBlocksFromDetail(opened),
    editor.editableBlocksFromDetail(opened)[0].key,
    { minutes: 50 },
  );
  let writes = 0;
  await assert.rejects(
    editor.saveDraftEdits(
      opened,
      blocks,
      async () => ({ ...opened, plan: { ...opened.plan, revision: 4 } }),
      async () => writes++,
    ),
    /cambió desde que lo abriste/,
  );
  await assert.rejects(
    editor.saveDraftEdits(
      opened,
      blocks,
      async () => ({ ...opened, is_stale: true, current_source_revision: "8" }),
      async () => writes++,
    ),
    /datos académicos cambiaron/,
  );
  assert.equal(writes, 0);
});
