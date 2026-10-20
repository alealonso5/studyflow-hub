import assert from "node:assert/strict";
import test from "node:test";

import { getAvailableMinutesForDate, getIsoWeekday } from "../src/features/availability/helpers.ts";
import {
  setAvailabilityOverrideSchema,
  setStudyAvailabilitySchema,
} from "../src/features/availability/validation.ts";
import { createExamSchema, updateExamSchema } from "../src/features/exams/validation.ts";
import { planningDateSchema } from "../src/features/planning/validation.ts";
import {
  createSubjectTopicSchema,
  updateSubjectTopicSchema,
} from "../src/features/subject-topics/validation.ts";
import { getRemainingTaskMinutes } from "../src/features/study-tasks/helpers.ts";
import {
  createStudyTaskSchema,
  updateStudyTaskSchema,
} from "../src/features/study-tasks/validation.ts";

const subjectId = "20000000-0000-4000-8000-000000000001";

test("partial work is subtracted once, without mutating the task", () => {
  const task = Object.freeze({
    estimated_minutes: 90,
    completed_minutes: 35,
    status: "in_progress",
  });
  assert.equal(getRemainingTaskMinutes(task), 55);
  assert.equal(getRemainingTaskMinutes(task), 55);
  assert.equal(task.completed_minutes, 35);
});

test("work above the estimate never produces negative remaining minutes", () => {
  assert.equal(
    getRemainingTaskMinutes({
      estimated_minutes: 30,
      completed_minutes: 45,
      status: "in_progress",
    }),
    0,
  );
});

test("terminal tasks are not scheduled even if actual time was below the estimate", () => {
  for (const status of ["completed", "cancelled"]) {
    assert.equal(
      getRemainingTaskMinutes({ estimated_minutes: 90, completed_minutes: 15, status }),
      0,
    );
  }
});

test("pending tasks with no completed work retain their full estimate", () => {
  assert.equal(
    getRemainingTaskMinutes({ estimated_minutes: 90, completed_minutes: 0, status: "pending" }),
    90,
  );
});

test("ISO weekdays map Monday to 1 and Sunday to 7 across a complete week", () => {
  for (let index = 0; index < 7; index += 1) {
    assert.equal(getIsoWeekday(`2026-10-${19 + index}`), index + 1);
  }
  assert.equal(getIsoWeekday("2026-03-29"), 7);
  assert.equal(getIsoWeekday("2026-10-25"), 7);
});

test("invalid dates, timestamps and calendar rollovers are rejected", () => {
  for (const value of [
    "",
    "2026-2-01",
    "2026-02-29",
    "2026-04-31",
    "0000-01-01",
    "2026-10-20T00:00:00Z",
  ]) {
    assert.equal(planningDateSchema.safeParse(value).success, false, value);
    assert.throws(() => getIsoWeekday(value));
  }
  assert.equal(planningDateSchema.parse("2028-02-29"), "2028-02-29");
});

test("a zero override wins over positive weekly availability without changing it", () => {
  const weekly = Object.freeze([Object.freeze({ iso_weekday: 1, available_minutes: 120 })]);
  const overrides = Object.freeze([
    Object.freeze({ availability_date: "2026-10-19", available_minutes: 0 }),
  ]);
  assert.equal(getAvailableMinutesForDate("2026-10-19", weekly, overrides), 0);
  assert.equal(getAvailableMinutesForDate("2026-10-26", weekly, overrides), 120);
  assert.equal(weekly[0].available_minutes, 120);
});

test("an override can add time on a day with no weekly entry", () => {
  assert.equal(
    getAvailableMinutesForDate(
      "2026-10-20",
      [],
      [{ availability_date: "2026-10-20", available_minutes: 45 }],
    ),
    45,
  );
  assert.equal(getAvailableMinutesForDate("2026-10-21", [], []), 0);
  assert.equal(
    getAvailableMinutesForDate("2026-10-19", [{ iso_weekday: 1, available_minutes: 0 }], []),
    0,
  );
});

test("weekly availability enforces ISO days and whole minutes within a day", () => {
  for (const available_minutes of [0, 1440]) {
    assert.equal(
      setStudyAvailabilitySchema.safeParse({ iso_weekday: 7, available_minutes }).success,
      true,
    );
  }
  for (const iso_weekday of [0, 8, 1.5]) {
    assert.equal(
      setStudyAvailabilitySchema.safeParse({ iso_weekday, available_minutes: 60 }).success,
      false,
    );
  }
  for (const available_minutes of [-1, 1441, 0.5, Infinity, NaN]) {
    assert.equal(
      setStudyAvailabilitySchema.safeParse({ iso_weekday: 1, available_minutes }).success,
      false,
    );
    assert.equal(
      setAvailabilityOverrideSchema.safeParse({
        availability_date: "2026-10-20",
        available_minutes,
      }).success,
      false,
    );
  }
  assert.equal(
    setAvailabilityOverrideSchema.safeParse({
      availability_date: "2026-10-20",
      available_minutes: 0,
    }).success,
    true,
  );
});

test("exams validate required dates and trim names, with optional descriptions", () => {
  assert.deepEqual(
    createExamSchema.parse({ subject_id: subjectId, name: " Parcial ", exam_date: "2026-10-22" }),
    {
      subject_id: subjectId,
      name: "Parcial",
      exam_date: "2026-10-22",
    },
  );
  assert.equal(
    createExamSchema.safeParse({ subject_id: subjectId, name: " ", exam_date: "2026-10-22" })
      .success,
    false,
  );
  assert.equal(
    createExamSchema.safeParse({ subject_id: subjectId, name: "Parcial", exam_date: "2026-02-29" })
      .success,
    false,
  );
  assert.deepEqual(updateExamSchema.parse({ description: null }), { description: null });
});

test("topics allow unknown mastery, but ratings and positions must be valid", () => {
  const base = { subject_id: subjectId, title: "Grafos", mastery_level: null };
  assert.equal(createSubjectTopicSchema.safeParse(base).success, true);
  for (const field of ["difficulty", "importance", "mastery_level"]) {
    for (const value of [0, 6, 1.5]) {
      assert.equal(createSubjectTopicSchema.safeParse({ ...base, [field]: value }).success, false);
    }
  }
  assert.equal(createSubjectTopicSchema.safeParse({ ...base, position: -1 }).success, false);
  assert.equal(createSubjectTopicSchema.safeParse({ ...base, position: 0 }).success, true);
});

test("tasks can be created without a topic or exam", () => {
  const input = { subject_id: subjectId, title: "Repasar", estimated_minutes: 60 };
  assert.deepEqual(createStudyTaskSchema.parse(input), input);
  assert.equal(
    createStudyTaskSchema.safeParse({ ...input, topic_id: null, exam_id: null }).success,
    true,
  );
  assert.equal(createStudyTaskSchema.safeParse({ ...input, completed_minutes: 75 }).success, true);
});

test("task counters, statuses, references and deadlines reject invalid inputs", () => {
  const base = { subject_id: subjectId, title: "Repasar", estimated_minutes: 60 };
  for (const patch of [
    { estimated_minutes: 0 },
    { estimated_minutes: 1.5 },
    { estimated_minutes: 2147483648 },
    { completed_minutes: -1 },
    { completed_minutes: 0.5 },
    { importance: 6 },
    { topic_id: "invalid" },
    { exam_id: "invalid" },
    { deadline: "2026-04-31" },
    { status: "unknown" },
    { title: " " },
  ]) {
    assert.equal(createStudyTaskSchema.safeParse({ ...base, ...patch }).success, false);
  }
});

test("updates cannot move entities to another subject or inject ownership", () => {
  for (const schema of [updateExamSchema, updateSubjectTopicSchema, updateStudyTaskSchema]) {
    assert.equal(schema.safeParse({ subject_id: subjectId }).success, false);
    assert.equal(schema.safeParse({ user_id: subjectId }).success, false);
    assert.equal(schema.safeParse({ created_at: "2026-10-20" }).success, false);
  }
  assert.deepEqual(
    updateStudyTaskSchema.parse({ topic_id: null, exam_id: null, completed_minutes: 35 }),
    {
      topic_id: null,
      exam_id: null,
      completed_minutes: 35,
    },
  );
});
