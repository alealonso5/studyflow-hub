import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import { createPlannerMemoryClient } from "./support/planner-memory-client.mjs";

const { taskFormValues, parseTaskForm, getTaskRelationErrors, getTaskError } =
  await import("../src/features/study-tasks/form-inputs.ts");
const { selectStudyTasks, getTaskProgressPercent } =
  await import("../src/features/study-tasks/presentation.ts");
const { getRemainingTaskMinutes } = await import("../src/features/study-tasks/helpers.ts");
const { tasksQueryOptions } = await import("../src/features/planning/query-options.ts");
const api = await import("../src/features/study-tasks/study-tasks.api.ts");
const user = "10000000-0000-4000-8000-000000000001";
const subject = "20000000-0000-4000-8000-000000000001";
const topicId = "30000000-0000-4000-8000-000000000001";
const examId = "40000000-0000-4000-8000-000000000001";
const task = (fields = {}) => ({
  id: "t1",
  user_id: user,
  subject_id: subject,
  title: "Repaso",
  estimated_minutes: 90,
  completed_minutes: 35,
  importance: 3,
  deadline: null,
  topic_id: null,
  exam_id: null,
  status: "in_progress",
  created_at: "2026-10-20T00:00:00Z",
  updated_at: "2026-10-20T00:00:00Z",
  ...fields,
});
const values = () => ({ ...taskFormValues(), title: " Repaso ", estimated_minutes: "90" });

test("simple form needs only a title and estimate and explicitly allows no associations", () => {
  const result = parseTaskForm(subject, values());
  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    subject_id: subject,
    title: "Repaso",
    estimated_minutes: 90,
    completed_minutes: 0,
    importance: 3,
    deadline: null,
    status: "pending",
    topic_id: null,
    exam_id: null,
  });
});

test("form rejects missing titles, blank/invalid minutes, unknown states and ratings", () => {
  for (const invalid of [
    { title: " " },
    { estimated_minutes: "" },
    { estimated_minutes: "0" },
    { estimated_minutes: "1.5" },
    { estimated_minutes: "2147483648" },
    { completed_minutes: "" },
    { completed_minutes: "-1" },
    { completed_minutes: "1.5" },
    { importance: "6" },
    { status: "unknown" },
    { topic_id: "invalid" },
    { exam_id: "invalid" },
  ]) {
    assert.equal(
      parseTaskForm(subject, { ...values(), ...invalid }).success,
      false,
      JSON.stringify(invalid),
    );
  }
  assert.match(
    parseTaskForm(subject, { ...values(), estimated_minutes: "" }).error.issues[0].message,
    /Introduce minutos enteros/,
  );
});

test("deadline validates civil dates without timezone conversion and can be cleared", () => {
  assert.equal(
    parseTaskForm(subject, { ...values(), deadline: "2028-02-29" }).data.deadline,
    "2028-02-29",
  );
  assert.equal(parseTaskForm(subject, { ...values(), deadline: "2026-02-29" }).success, false);
  assert.equal(parseTaskForm(subject, values()).data.deadline, null);
});

test("editing roundtrips every persisted field, including overtime and cleared links", () => {
  const original = task({
    completed_minutes: 125,
    topic_id: topicId,
    exam_id: examId,
    status: "cancelled",
    deadline: "2026-12-02",
    importance: 5,
  });
  const result = parseTaskForm(subject, taskFormValues(original));
  assert.equal(result.success, true);
  for (const [field, value] of Object.entries(result.data)) assert.equal(value, original[field]);
  assert.equal(
    parseTaskForm(subject, { ...taskFormValues(original), topic_id: "", exam_id: "", deadline: "" })
      .data.topic_id,
    null,
  );
});

test("remaining work reuses the real helper: 90 minus 35 is 55; terminal states are independent", () => {
  assert.equal(getRemainingTaskMinutes(task()), 55);
  assert.equal(getTaskProgressPercent(task()), 39);
  for (const status of ["completed", "cancelled"]) {
    assert.equal(getRemainingTaskMinutes(task({ status })), 0);
    assert.equal(getTaskProgressPercent(task({ status })), 39);
  }
  assert.equal(getRemainingTaskMinutes(task({ completed_minutes: 120 })), 0);
  assert.equal(getTaskProgressPercent(task({ completed_minutes: 120 })), 100);
});

test("every status survives form parsing without automatically rewriting minutes", () => {
  for (const status of ["pending", "in_progress", "completed", "cancelled"]) {
    const result = parseTaskForm(subject, { ...values(), status, completed_minutes: "35" });
    assert.equal(result.data.status, status);
    assert.equal(result.data.completed_minutes, 35);
  }
});

test("filters isolate both owner and subject and cover cancelled tasks as well", () => {
  const rows = [
    task(),
    task({ id: "done", status: "completed" }),
    task({ id: "pending", status: "pending" }),
    task({ id: "cancel", status: "cancelled" }),
    task({ user_id: "other" }),
    task({ subject_id: "other" }),
  ];
  assert.equal(selectStudyTasks(rows, user, subject).length, 4);
  for (const status of ["pending", "in_progress", "completed", "cancelled"])
    assert.equal(selectStudyTasks(rows, user, subject, status)[0].status, status);
  assert.deepEqual(selectStudyTasks([], user, subject), []);
});

test("deadline order puts undated tasks last and breaks ties by creation then id without mutating", () => {
  const rows = [
    task({ id: "z" }),
    task({ id: "b", deadline: "2026-11-02" }),
    task({ id: "a", deadline: "2026-11-02" }),
    task({ id: "early", deadline: "2026-10-01" }),
  ];
  assert.deepEqual(
    selectStudyTasks(rows, user, subject).map((row) => row.id),
    ["early", "a", "b", "z"],
  );
  assert.equal(rows[0].id, "z");
});

test("importance is descending; creation order is stable and independent of deadline", () => {
  const rows = [
    task({ id: "new", importance: 5, created_at: "2026-10-21", deadline: "2026-10-01" }),
    task({ id: "old", importance: 1, created_at: "2026-10-19" }),
    task({ id: "middle", importance: 5, created_at: "2026-10-20", deadline: "2026-10-02" }),
  ];
  assert.deepEqual(
    selectStudyTasks(rows, user, subject, "all", "importance").map((row) => row.id),
    ["new", "middle", "old"],
  );
  assert.deepEqual(
    selectStudyTasks(rows, user, subject, "all", "created").map((row) => row.id),
    ["old", "middle", "new"],
  );
});

test("relation checks reject records from other users/subjects and missing records", () => {
  const input = parseTaskForm(subject, { ...values(), topic_id: topicId, exam_id: examId }).data;
  const parent = { user_id: user, subject_id: subject };
  assert.deepEqual(
    getTaskRelationErrors(user, input, [{ ...parent, id: topicId }], [{ ...parent, id: examId }]),
    {},
  );
  for (const change of [{ user_id: "other" }, { subject_id: "other" }]) {
    assert.deepEqual(
      Object.keys(
        getTaskRelationErrors(
          user,
          input,
          [{ ...parent, ...change, id: topicId }],
          [{ ...parent, ...change, id: examId }],
        ),
      ),
      ["topic_id", "exam_id"],
    );
  }
  assert.equal(Object.keys(getTaskRelationErrors(user, input, [], [])).length, 2);
  assert.deepEqual(getTaskRelationErrors(user, parseTaskForm(subject, values()).data, [], []), {});
});

test("FK errors explain the relationship; other failures retain their actual message", () => {
  assert.match(
    getTaskError(new Error("Supabase: foreign key constraint")),
    /asignatura, el tema y el examen/,
  );
  assert.equal(
    getTaskError(new Error("Supabase: permission denied")),
    "Supabase: permission denied",
  );
});

test("query caches and invalidation are isolated by both user and subject", async () => {
  const client = new QueryClient();
  const a = tasksQueryOptions(user, subject),
    b = tasksQueryOptions("other", subject),
    c = tasksQueryOptions(user, "other");
  try {
    for (const options of [a, b, c]) client.setQueryData(options.queryKey, [options.queryKey]);
    await client.invalidateQueries({ queryKey: a.queryKey });
    assert.equal(client.getQueryState(a.queryKey).isInvalidated, true);
    assert.equal(client.getQueryState(b.queryKey).isInvalidated, false);
    assert.equal(client.getQueryState(c.queryKey).isInvalidated, false);
    assert.equal(tasksQueryOptions("", subject).enabled, false);
  } finally {
    client.clear();
  }
});

test("actual APIs create/edit/reload/transition/delete parsed form data with a memory client", async () => {
  let db = { study_tasks: [], subject_topics: [], exams: [] };
  setSupabaseTestClient(
    createPlannerMemoryClient({
      read: () => structuredClone(db),
      write: (next) => {
        db = next;
      },
    }),
  );
  const created = await api.createStudyTask(user, parseTaskForm(subject, values()).data);
  assert.equal(created.status, "pending");
  const parsed = parseTaskForm(subject, {
    ...taskFormValues(created),
    completed_minutes: "35",
    status: "in_progress",
  }).data;
  const { subject_id: _, ...changes } = parsed;
  const edited = await api.updateStudyTask(user, created.id, changes);
  assert.equal(getRemainingTaskMinutes(edited), 55);
  assert.equal((await tasksQueryOptions(user, subject).queryFn())[0].completed_minutes, 35);
  assert.deepEqual(await tasksQueryOptions("other", subject).queryFn(), []);
  assert.deepEqual(await tasksQueryOptions(user, "other").queryFn(), []);
  for (const status of ["completed", "cancelled", "pending"]) {
    const row = await api.updateStudyTask(user, created.id, { status });
    assert.equal(row.completed_minutes, 35);
    assert.equal(getRemainingTaskMinutes(row), status === "pending" ? 55 : 0);
  }
  await api.deleteStudyTask(user, created.id);
  assert.deepEqual(await api.getStudyTasks(user, subject), []);
});

test("failed writes preserve stored tasks and do not mask FK failures", async () => {
  let db = { study_tasks: [], subject_topics: [], exams: [] };
  setSupabaseTestClient(
    createPlannerMemoryClient({
      read: () => structuredClone(db),
      write: (next) => {
        db = next;
      },
    }),
  );
  const row = await api.createStudyTask(user, parseTaskForm(subject, values()).data);
  await assert.rejects(
    api.updateStudyTask(user, row.id, { title: "ERROR DE PRUEBA" }),
    /Simulated write failure/,
  );
  await assert.rejects(api.updateStudyTask(user, row.id, { topic_id: topicId }), /foreign key/);
  assert.equal(db.study_tasks[0].title, "Repaso");
  assert.equal(db.study_tasks[0].topic_id, null);
});
