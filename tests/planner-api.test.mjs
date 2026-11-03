import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";

const exams = await import("../src/features/exams/exams.api.ts");
const topics = await import("../src/features/subject-topics/subject-topics.api.ts");
const tasks = await import("../src/features/study-tasks/study-tasks.api.ts");
const availability = await import("../src/features/availability/availability.api.ts");
const userId = "10000000-0000-4000-8000-000000000001";
const subjectId = "20000000-0000-4000-8000-000000000001";
const recordId = "30000000-0000-4000-8000-000000000001";

function fakeClient(response = { data: null, error: null }) {
  const calls = [];
  const builder = { then: (resolve, reject) => Promise.resolve(response).then(resolve, reject) };
  for (const method of [
    "select",
    "insert",
    "update",
    "delete",
    "upsert",
    "eq",
    "gte",
    "lte",
    "order",
    "single",
  ]) {
    builder[method] = (...args) => {
      calls.push([method, ...args]);
      return builder;
    };
  }
  setSupabaseTestClient({
    from: (table) => {
      calls.push(["from", table]);
      return builder;
    },
  });
  return calls;
}

test("API lists scope every query by user and optional subject", async () => {
  for (const [read, table] of [
    [exams.getExams, "exams"],
    [topics.getSubjectTopics, "subject_topics"],
    [tasks.getStudyTasks, "study_tasks"],
  ]) {
    const calls = fakeClient({ data: [{ id: recordId }], error: null });
    assert.deepEqual(await read(userId, subjectId), [{ id: recordId }]);
    assert.deepEqual(calls[0], ["from", table]);
    assert.ok(
      calls.some((call) => call[0] === "eq" && call[1] === "user_id" && call[2] === userId),
    );
    assert.ok(
      calls.some((call) => call[0] === "eq" && call[1] === "subject_id" && call[2] === subjectId),
    );
  }
});

test("API creates validate, normalize and set ownership before calling Supabase", async () => {
  for (const [create, input] of [
    [exams.createExam, { subject_id: subjectId, name: " Parcial ", exam_date: "2026-10-22" }],
    [topics.createSubjectTopic, { subject_id: subjectId, title: " Grafos " }],
    [tasks.createStudyTask, { subject_id: subjectId, title: " Repasar ", estimated_minutes: 90 }],
  ]) {
    const calls = fakeClient({ data: { id: recordId }, error: null });
    assert.deepEqual(await create(userId, input), { id: recordId });
    const payload = calls.find((call) => call[0] === "insert")[1];
    assert.equal(payload.user_id, userId);
    assert.equal(payload.subject_id, subjectId);
    assert.equal(payload.name ?? payload.title, (input.name ?? input.title).trim());
  }
});

test("invalid API create/update input never reaches the client", async () => {
  const calls = fakeClient();
  await assert.rejects(
    tasks.createStudyTask(userId, { subject_id: subjectId, title: "X", estimated_minutes: 0 }),
  );
  await assert.rejects(
    exams.createExam(userId, { subject_id: subjectId, name: "X", exam_date: "2026-02-29" }),
  );
  await assert.rejects(topics.updateSubjectTopic(userId, recordId, { user_id: recordId }));
  assert.deepEqual(calls, []);
});

test("updates scope by user and id and retain explicit null links", async () => {
  for (const [update, patch] of [
    [exams.updateExam, { description: null }],
    [topics.updateSubjectTopic, { mastery_level: null }],
    [tasks.updateStudyTask, { topic_id: null, exam_id: null, completed_minutes: 35 }],
  ]) {
    const calls = fakeClient({ data: { id: recordId }, error: null });
    await update(userId, recordId, patch);
    assert.deepEqual(calls.find((call) => call[0] === "update")[1], patch);
    assert.ok(
      calls.some((call) => call[0] === "eq" && call[1] === "user_id" && call[2] === userId),
    );
    assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "id" && call[2] === recordId));
  }
});

test("delete APIs require a visible row and propagate database rejection", async () => {
  for (const remove of [exams.deleteExam, topics.deleteSubjectTopic, tasks.deleteStudyTask]) {
    const calls = fakeClient({ data: null, error: { message: "No visible row" } });
    await assert.rejects(remove(userId, recordId), /Supabase: No visible row/);
    assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "user_id"));
    assert.ok(calls.some((call) => call[0] === "single"));
  }
});

test("availability upserts preserve zero and use the intended unique keys", async () => {
  for (const [set, input, onConflict] of [
    [
      availability.setStudyAvailability,
      { iso_weekday: 1, available_minutes: 0 },
      "user_id,iso_weekday",
    ],
    [
      availability.setAvailabilityOverride,
      { availability_date: "2026-10-19", available_minutes: 0 },
      "user_id,availability_date",
    ],
  ]) {
    const calls = fakeClient({ data: { id: recordId }, error: null });
    await set(userId, input);
    assert.deepEqual(
      calls.find((call) => call[0] === "upsert"),
      ["upsert", { ...input, user_id: userId }, { onConflict }],
    );
  }
});

test("override ranges are inclusive, scoped and reject reversed dates before querying", async () => {
  let calls = fakeClient({ data: [], error: null });
  assert.deepEqual(
    await availability.getAvailabilityOverrides(userId, "2026-10-19", "2026-10-25"),
    [],
  );
  assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "user_id" && call[2] === userId));
  assert.ok(calls.some((call) => call[0] === "gte" && call[2] === "2026-10-19"));
  assert.ok(calls.some((call) => call[0] === "lte" && call[2] === "2026-10-25"));
  calls = fakeClient();
  await assert.rejects(
    availability.getAvailabilityOverrides(userId, "2026-10-25", "2026-10-19"),
    /fecha inicial/,
  );
  assert.deepEqual(calls, []);
});

test("availability reads and deletes scope by user, weekday or date", async () => {
  let calls = fakeClient({ data: [], error: null });
  assert.deepEqual(await availability.getStudyAvailability(userId), []);
  assert.ok(calls.some((call) => call[0] === "eq" && call[1] === "user_id" && call[2] === userId));
  for (const [remove, key, field] of [
    [availability.deleteStudyAvailability, 1, "iso_weekday"],
    [availability.deleteAvailabilityOverride, "2026-10-19", "availability_date"],
  ]) {
    calls = fakeClient({ data: { id: recordId }, error: null });
    await remove(userId, key);
    assert.ok(
      calls.some((call) => call[0] === "eq" && call[1] === "user_id" && call[2] === userId),
    );
    assert.ok(calls.some((call) => call[0] === "eq" && call[1] === field && call[2] === key));
  }
});

test("database errors do not become empty successful lists", async () => {
  for (const read of [
    () => exams.getExams(userId, subjectId),
    () => topics.getSubjectTopics(userId, subjectId),
    () => tasks.getStudyTasks(userId, subjectId),
    () => availability.getStudyAvailability(userId),
  ]) {
    fakeClient({ data: null, error: { message: "permission denied" } });
    await assert.rejects(read(), /Supabase: permission denied/);
  }
});
