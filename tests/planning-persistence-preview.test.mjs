import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { input, subject, task, userId } from "./support/planning-engine-fixtures.mjs";
const {
  generatePersistablePreview,
  saveGeneratedPreview,
  createSingleFlight,
  StalePlanningProposalError,
} = await import("../src/features/planning/preview/preview-data.ts");
const { draftInputFromProposal } =
  await import("../src/features/planning/persistence/persistence.api.ts");
const userB = "20000000-0000-4000-8000-000000000002";

function generated(owner = userId) {
  const sourceInput = input({
    user_id: owner,
    subjects: [subject(1, { user_id: owner })],
    tasks: [task(1, { user_id: owner, subject_id: subject(1).id, estimated_minutes: 95 })],
  });
  return generatePersistablePreview({ source_revision: "7", input: sourceInput });
}

test("generated proposal saves all exact blocks and minutes from its authorized snapshot", async () => {
  const preview = generated();
  let written;
  const saved = await saveGeneratedPreview(
    preview,
    userId,
    async () => preview.source,
    async (value) => ((written = value), { plan: { id: "local-plan" } }),
  );
  const expected = draftInputFromProposal(preview.source, preview.proposal);
  assert.deepEqual(written, expected);
  assert.equal(saved.plan.id, "local-plan");
  assert.deepEqual(
    written.blocks.map(({ task_id, subject_id, date, order, minutes }) => [
      task_id,
      subject_id,
      date,
      order,
      minutes,
    ]),
    preview.proposal.days.flatMap((day) =>
      day.blocks.map((block) => [
        block.task_id,
        block.subject_id,
        day.date,
        block.order,
        block.minutes,
      ]),
    ),
  );
});

test("changed authoritative revision rejects save and keeps the proposal available", async () => {
  const preview = generated();
  let writes = 0;
  await assert.rejects(
    saveGeneratedPreview(
      preview,
      userId,
      async () => ({ ...preview.source, source_revision: "8" }),
      async () => writes++,
    ),
    StalePlanningProposalError,
  );
  assert.equal(writes, 0);
  assert.ok(preview.proposal.days.length === 7);
});

test("single-flight save coalesces repeated clicks into one write", async () => {
  let writes = 0;
  let finish;
  const save = createSingleFlight(() => {
    writes++;
    return new Promise((resolve) => (finish = resolve));
  });
  const first = save(generated());
  const second = save(generated());
  assert.equal(first, second);
  assert.equal(writes, 1);
  finish("saved");
  assert.equal(await first, "saved");
});

test("proposal cannot be saved under another user's session", async () => {
  const preview = generated();
  let reads = 0;
  await assert.rejects(
    saveGeneratedPreview(
      preview,
      userB,
      async () => (reads++, preview.source),
      async () => {},
    ),
    StalePlanningProposalError,
  );
  assert.equal(reads, 0);
});

test("failed save leaves its generated proposal intact for recovery", async () => {
  const preview = generated();
  const before = structuredClone(preview);
  await assert.rejects(
    saveGeneratedPreview(
      preview,
      userId,
      async () => preview.source,
      async () => {
        throw new Error("offline");
      },
    ),
    /offline/,
  );
  assert.deepEqual(preview, before);
});
