import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
const { getLocalToday, formatPlanningDate } =
  await import("../src/features/planning/civil-dates.ts");
const { getExamTiming, getNextExamDate, sortExams } =
  await import("../src/features/exams/presentation.ts");
const { getFormErrors, getPlanningError, parseExamForm, parseTopicForm } =
  await import("../src/features/planning/form-inputs.ts");
const { examsQueryOptions, plannerMutationKey, topicsQueryOptions } =
  await import("../src/features/planning/query-options.ts");
const { getNextTopicPosition, getTopicMoveUpdates, moveSubjectTopic, sortTopics } =
  await import("../src/features/subject-topics/ordering.ts");
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";

const user = "10000000-0000-4000-8000-000000000001";
const subject = "20000000-0000-4000-8000-000000000001";
const topic = (id, position, fields = {}) => ({
  id,
  position,
  user_id: user,
  subject_id: subject,
  title: id,
  difficulty: 3,
  importance: 3,
  mastery_level: null,
  ...fields,
});
const exam = (id, date, fields = {}) => ({
  id,
  user_id: user,
  subject_id: subject,
  name: id,
  exam_date: date,
  description: null,
  ...fields,
});
const topicForm = { title: " Grafos ", difficulty: "3", importance: "5", mastery_level: "" };

test("exam form trims text, clears blank description and retains the civil date", () => {
  const result = parseExamForm(subject, {
    name: " Parcial ",
    exam_date: "2028-02-29",
    description: "  ",
  });
  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    subject_id: subject,
    name: "Parcial",
    exam_date: "2028-02-29",
    description: null,
  });
});

test("exam form reports required names and impossible dates through existing schemas", () => {
  const result = parseExamForm(subject, { name: " ", exam_date: "2026-02-29", description: "" });
  assert.equal(result.success, false);
  const errors = getFormErrors(result.error);
  assert.ok(errors.name && errors.exam_date);
});

test("topic form separates difficulty, importance and unknown mastery", () => {
  const result = parseTopicForm(subject, topicForm);
  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    subject_id: subject,
    title: "Grafos",
    difficulty: 3,
    importance: 5,
    mastery_level: null,
  });
  assert.equal(parseTopicForm(subject, { ...topicForm, mastery_level: "1" }).data.mastery_level, 1);
});

test("topic form rejects fractional, missing and out-of-range ratings and empty titles", () => {
  for (const field of ["difficulty", "importance", "mastery_level"]) {
    for (const value of ["0", "6", "2.5", "NaN"]) {
      const result = parseTopicForm(subject, { ...topicForm, [field]: value });
      assert.equal(result.success, false);
      assert.match(getFormErrors(result.error)[field], /entre 1 y 5/);
    }
  }
  assert.equal(parseTopicForm(subject, { ...topicForm, difficulty: "" }).success, false);
  assert.equal(parseTopicForm(subject, { ...topicForm, title: " " }).success, false);
});

test("forms only construct their own fields and never write academic progress or legacy dates", () => {
  const topicResult = parseTopicForm(subject, { ...topicForm, progress: 100, user_id: "other" });
  assert.ok(!("progress" in topicResult.data) && !("user_id" in topicResult.data));
  const examResult = parseExamForm(subject, {
    name: "Final",
    exam_date: "2026-10-22",
    description: "Bloque 1",
    next_exam_date: "2000-01-01",
  });
  assert.ok(!("next_exam_date" in examResult.data));
});

test("today counts as upcoming, yesterday as past, with chronological deterministic ordering", () => {
  assert.equal(getExamTiming("2026-10-19", "2026-10-20"), "past");
  assert.equal(getExamTiming("2026-10-20", "2026-10-20"), "today");
  assert.equal(getExamTiming("2026-10-21", "2026-10-20"), "upcoming");
  const input = Object.freeze([
    exam("b", "2026-10-22"),
    exam("a", "2026-10-22"),
    exam("c", "2026-10-19"),
  ]);
  assert.deepEqual(
    sortExams(input).map((item) => item.id),
    ["c", "a", "b"],
  );
  assert.equal(input[0].id, "b");
});

test("next exam ignores past and other subjects and never falls back to a legacy date", () => {
  const records = [
    exam("past", "2026-10-19"),
    exam("other", "2026-10-20", { subject_id: "other" }),
    exam("later", "2026-11-01"),
    exam("today", "2026-10-20"),
  ];
  assert.equal(getNextExamDate(records, subject, "2026-10-20"), "2026-10-20");
  assert.equal(getNextExamDate(records, subject, "2026-11-02"), null);
  assert.equal(getNextExamDate([], subject, "2026-10-20"), null);
});

test("local today follows the student's timezone while date formatting preserves the civil day", () => {
  assert.equal(getLocalToday(new Date(2026, 9, 20, 23, 59)), "2026-10-20");
  assert.match(formatPlanningDate("2026-10-20"), /20.*2026/);
  for (const [TZ, expected] of [
    ["America/Los_Angeles", "2026-10-19"],
    ["Europe/Madrid", "2026-10-20"],
    ["Pacific/Kiritimati", "2026-10-20"],
  ]) {
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        "./tests/support/planner-api-loader.mjs",
        "--input-type=module",
        "-e",
        "import {getLocalToday} from './src/features/planning/civil-dates.ts'; console.log(getLocalToday(new Date('2026-10-20T01:00:00Z')));",
      ],
      { env: { ...process.env, TZ }, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), expected, TZ);
  }
});

test("topic ordering resolves tied positions by id and appends after the last position", () => {
  const records = Object.freeze([topic("b", 0), topic("a", 0), topic("c", 7)]);
  assert.deepEqual(
    sortTopics(records).map((item) => item.id),
    ["a", "b", "c"],
  );
  assert.equal(getNextTopicPosition(records), 8);
  assert.equal(getNextTopicPosition([]), 0);
  assert.throws(() => getNextTopicPosition([topic("a", 2147483647)]), /límite/);
  assert.equal(records[0].id, "b");
});

test("moving a topic normalizes ties and gaps to the requested order without mutating input", () => {
  const records = [topic("a", 0), topic("b", 0), topic("c", 9)];
  const updates = getTopicMoveUpdates(records, "b", "up");
  const applied = records.map((item) => ({
    ...item,
    ...updates.find((update) => update.id === item.id),
  }));
  assert.deepEqual(
    sortTopics(applied).map((item) => item.id),
    ["b", "a", "c"],
  );
  assert.deepEqual(
    records.map((item) => item.position),
    [0, 0, 9],
  );
  const down = getTopicMoveUpdates(applied, "b", "down");
  assert.deepEqual(
    sortTopics(
      applied.map((item) => ({ ...item, ...down.find((update) => update.id === item.id) })),
    ).map((item) => item.id),
    ["a", "b", "c"],
  );
});

test("boundary moves are no-ops and stale ids fail explicitly", () => {
  const records = [topic("a", 0), topic("b", 1)];
  assert.deepEqual(getTopicMoveUpdates(records, "a", "up"), []);
  assert.deepEqual(getTopicMoveUpdates(records, "b", "down"), []);
  assert.throws(() => getTopicMoveUpdates(records, "missing", "up"), /Actualiza/);
});

function fakeUpdates(failAt = Infinity) {
  const writes = [];
  let current;
  setSupabaseTestClient({
    from(table) {
      const builder = {
        update(input) {
          current = { table, input, filters: [] };
          writes.push(current);
          return builder;
        },
        eq(field, value) {
          current.filters.push([field, value]);
          return builder;
        },
        select() {
          return builder;
        },
        single() {
          return Promise.resolve(
            writes.length === failAt
              ? { data: null, error: { message: "Network interrupted" } }
              : { data: { id: "updated" }, error: null },
          );
        },
      };
      return builder;
    },
  });
  return writes;
}

test("reordering uses actual existing API updates scoped by user and changes position only", async () => {
  const writes = fakeUpdates();
  await moveSubjectTopic(user, subject, [topic("a", 0), topic("b", 1)], "b", "up");
  assert.equal(writes.length, 2);
  assert.ok(
    writes.every(
      (write) =>
        write.table === "subject_topics" &&
        Object.keys(write.input).join() === "position" &&
        write.filters.some(([field, value]) => field === "user_id" && value === user),
    ),
  );
});

test("reordering rejects foreign users, subjects and duplicate ids before accessing the client", async () => {
  const writes = fakeUpdates();
  for (const records of [
    [topic("a", 0, { user_id: "other" })],
    [topic("a", 0, { subject_id: "other" })],
    [topic("a", 0), topic("a", 1)],
  ]) {
    await assert.rejects(moveSubjectTopic(user, subject, records, "a", "up"), /no corresponde/);
  }
  assert.equal(writes.length, 0);
});

test("partial reorder failure stops further writes and reports that stored order needs refreshing", async () => {
  const writes = fakeUpdates(2);
  await assert.rejects(
    moveSubjectTopic(user, subject, [topic("a", 5), topic("b", 5), topic("c", 5)], "c", "up"),
    /orden guardado.*Network interrupted/,
  );
  assert.equal(writes.length, 2);
});

test("foreign-key deletion errors explain dependencies without concealing the Supabase detail", () => {
  assert.match(
    getPlanningError(
      new Error('Supabase: violates foreign key constraint "study_tasks_topic_owner_subject_fk"'),
      "delete",
    ),
    /tareas vinculadas.*Supabase:/,
  );
  assert.equal(
    getPlanningError(new Error("Supabase: permission denied")),
    "Supabase: permission denied",
  );
});

test("query and mutation caches are isolated by user and subject", async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const a = examsQueryOptions(user),
    b = examsQueryOptions("other");
  client.setQueryData(a.queryKey, [exam("a", "2026-10-20")]);
  client.setQueryData(b.queryKey, [exam("b", "2026-10-21", { user_id: "other" })]);
  await client.invalidateQueries({ queryKey: a.queryKey });
  assert.equal(client.getQueryState(a.queryKey).isInvalidated, true);
  assert.equal(client.getQueryState(b.queryKey).isInvalidated, false);
  assert.notDeepEqual(
    topicsQueryOptions(user, subject).queryKey,
    topicsQueryOptions(user, "other-subject").queryKey,
  );
  assert.notDeepEqual(plannerMutationKey(user, subject), plannerMutationKey("other", subject));
  assert.equal(examsQueryOptions(undefined).enabled, false);
  assert.throws(() => examsQueryOptions(undefined).queryFn(), /Inicia sesión/);
  client.clear();
});
