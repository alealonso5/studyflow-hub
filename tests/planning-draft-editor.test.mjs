import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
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
  const moved = editor.editDraftBlock(blocks, saved.blocks[0].id, { date: "2026-11-03" });
  assert.equal(moved[0].date, "2026-11-03");
  assert.equal(moved[0].id, saved.blocks[0].id);
  assert.equal(moved[0].order, 1);
  assert.equal(editor.validateDraftBlockEdits(saved, moved), null);
});

test("editing block duration preserves all durable identity and sends the exact minutes", () => {
  const saved = detail();
  const changed = editor.editDraftBlock(
    editor.editableBlocksFromDetail(saved),
    saved.blocks[0].id,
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

test("removing a block keeps the edit local and discard restores the opened version", () => {
  const saved = detail();
  const original = editor.editableBlocksFromDetail(saved);
  const changed = editor.removeDraftBlock(original, original[0].id);
  assert.equal(changed.length, 0);
  assert.equal(editor.draftBlocksChanged(original, changed), true);
  const discarded = editor.discardEditableBlocks(original);
  assert.deepEqual(discarded, original);
  assert.equal(editor.draftBlocksChanged(original, discarded), false);
});

test("day validation distinguishes unavailable capacity from an explicit zero", () => {
  const saved = detail();
  const original = editor.editableBlocksFromDetail(saved);
  const moved = editor.editDraftBlock(original, original[0].id, { date: "2026-11-03" });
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
  const moved = editor.editDraftBlock(blocks, crowded.blocks[0].id, { date: "2026-11-03" });
  assert.match(editor.validateDraftBlockEdits(crowded, moved), /superan los 120 disponibles/);
});

test("deadline and exam rules reject incompatible block days", () => {
  const deadlineDetail = detail();
  deadlineDetail.plan.source_snapshot.tasks[0].deadline = "2026-11-02";
  const deadlineMove = editor.editDraftBlock(
    editor.editableBlocksFromDetail(deadlineDetail),
    deadlineDetail.blocks[0].id,
    { date: "2026-11-03" },
  );
  assert.match(editor.validateDraftBlockEdits(deadlineDetail, deadlineMove), /fecha límite/);

  const examRow = exam(1, { exam_date: "2026-11-03" });
  const examDetail = detail();
  examDetail.plan.source_snapshot.exams = [examRow];
  examDetail.plan.source_snapshot.tasks[0].exam_id = examRow.id;
  const examMove = editor.editDraftBlock(
    editor.editableBlocksFromDetail(examDetail),
    examDetail.blocks[0].id,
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

test("successful edit submits only retained blocks with the revision that was opened", async () => {
  const opened = detail();
  const blocks = editor.editDraftBlock(
    editor.editableBlocksFromDetail(opened),
    opened.blocks[0].id,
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

test("save preflight detects stale source or concurrent revisions before writing", async () => {
  const opened = detail();
  const blocks = editor.editDraftBlock(
    editor.editableBlocksFromDetail(opened),
    opened.blocks[0].id,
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
