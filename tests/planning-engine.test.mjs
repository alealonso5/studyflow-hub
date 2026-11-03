import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { generateWeeklyPlan } from "../src/features/planning/engine/index.ts";
import { getRemainingTaskMinutes } from "../src/features/study-tasks/helpers.ts";
import { addCivilDays } from "../src/features/availability/helpers.ts";
import {
  input,
  task,
  exam,
  topic,
  subject,
  weekly,
  override,
  uid,
  userId,
  deepFreeze,
} from "./support/planning-engine-fixtures.mjs";
const blocks = (plan) => plan.days.flatMap((day) => day.blocks);
const minutesFor = (plan, id) =>
  blocks(plan)
    .filter((block) => block.task_id === id)
    .reduce((sum, block) => sum + block.minutes, 0);
function assertInvariants(data, plan) {
  assert.equal(plan.days.length, 7);
  const byId = new Map(data.tasks.map((task) => [task.id, task]));
  const byExam = new Map(data.exams.map((exam) => [exam.id, exam]));
  const totals = new Map();
  for (const day of plan.days) {
    assert.equal(
      day.allocated_minutes,
      day.blocks.reduce((sum, block) => sum + block.minutes, 0),
    );
    assert.ok(day.allocated_minutes <= (day.available_minutes ?? 0));
    assert.equal(
      day.unallocated_minutes,
      day.available_minutes === null ? null : day.available_minutes - day.allocated_minutes,
    );
    day.blocks.forEach((block, index) => {
      const task = byId.get(block.task_id);
      assert.ok(task);
      assert.equal(block.subject_id, task.subject_id);
      assert.equal(block.date, day.date);
      assert.equal(block.order, index + 1);
      assert.ok(
        Number.isInteger(block.minutes) &&
          block.minutes > 0 &&
          block.minutes <= plan.policy.max_block_minutes,
      );
      assert.ok(block.priority.score >= 0 && block.priority.score <= 100);
      assert.ok(block.explanation.length >= 3);
      assert.ok(task.status !== "completed" && task.status !== "cancelled");
      if (task.deadline) assert.ok(block.date <= task.deadline);
      if (task.exam_id) assert.ok(block.date < byExam.get(task.exam_id).exam_date);
      totals.set(task.id, (totals.get(task.id) ?? 0) + block.minutes);
    });
  }
  for (const task of data.tasks)
    assert.ok((totals.get(task.id) ?? 0) <= getRemainingTaskMinutes(task));
  assert.equal(
    plan.summary.remaining_minutes,
    plan.summary.scheduled_minutes + plan.summary.unplanned_minutes,
  );
  assert.equal(
    plan.summary.scheduled_minutes,
    blocks(plan).reduce((sum, block) => sum + block.minutes, 0),
  );
  assert.equal(
    plan.summary.unplanned_minutes,
    plan.unplanned.reduce((sum, work) => sum + work.unplanned_minutes, 0),
  );
  assert.equal(new Set(blocks(plan).map((block) => block.id)).size, blocks(plan).length);
}
test("normal week schedules several subjects with daily capacity respected", () => {
  const data = input({
    tasks: [
      task(1, { estimated_minutes: 180 }),
      task(2, { subject_id: uid(2, 2), estimated_minutes: 180 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.summary.scheduled_minutes, 360);
  assert.equal(plan.unplanned.length, 0);
  assert.equal(new Set(plan.days[0].blocks.map((block) => block.subject_id)).size, 2);
});
test("imminent exam reserves all needed capacity and never schedules on exam day", () => {
  const data = input({
    exams: [exam(1, { exam_date: "2026-11-03" })],
    tasks: [
      task(1, { exam_id: uid(4, 1), estimated_minutes: 120, importance: 1 }),
      task(2, { subject_id: uid(2, 2), estimated_minutes: 120, importance: 5 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(
    plan.days[0].blocks.every((block) => block.task_id === uid(5, 1)),
    true,
  );
  assert.equal(minutesFor(plan, uid(5, 1)), 120);
});
test("simultaneous deadlines preserve feasibility while balancing subjects", () => {
  const data = input({
    tasks: [
      task(1, { deadline: "2026-11-03", estimated_minutes: 120 }),
      task(2, { deadline: "2026-11-03", subject_id: uid(2, 2), estimated_minutes: 120 }),
      task(3, { estimated_minutes: 120 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.unplanned.length, 0);
  assert.equal(
    blocks(plan)
      .filter((block) => [uid(5, 1), uid(5, 2)].includes(block.task_id))
      .every((block) => block.date <= "2026-11-03"),
    true,
  );
});
test("daily zero and undefined capacity remain distinct and receive no blocks", () => {
  const data = input({ weekly_availability: [weekly(1, 0), weekly(3, 60)], tasks: [task(1)] });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.days[0].available_minutes, 0);
  assert.equal(plan.days[0].capacity_source, "weekly");
  assert.equal(plan.days[1].available_minutes, null);
  assert.equal(plan.days[1].capacity_source, "undefined");
  assert.equal(plan.days[0].blocks.length + plan.days[1].blocks.length, 0);
  assert.ok(plan.warnings.some((warning) => warning.code === "UNDEFINED_AVAILABILITY"));
});
test("an explicit zero override cancels positive weekly capacity", () => {
  const data = input({
    tasks: [task(1, { deadline: "2026-11-02" })],
    availability_overrides: [override("2026-11-02", 0)],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.days[0].available_minutes, 0);
  assert.equal(plan.days[0].capacity_source, "override");
  assert.equal(plan.summary.scheduled_minutes, 0);
  assert.equal(plan.unplanned[0].reason, "deadline_capacity_shortfall");
});
test("an override can add capacity on an otherwise undefined day", () => {
  const data = input({
    weekly_availability: [],
    availability_overrides: [override("2026-11-02", 45)],
    tasks: [task(1)],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.summary.scheduled_minutes, 45);
  assert.equal(plan.summary.undefined_days, 6);
});
test("partial completion is subtracted once; completed/cancelled/overtime tasks are ignored", () => {
  const data = input({
    tasks: [
      task(1, { completed_minutes: 35 }),
      task(2, { status: "completed", completed_minutes: 10 }),
      task(3, { status: "cancelled" }),
      task(4, { completed_minutes: 120 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.summary.remaining_minutes, 55);
  assert.equal(minutesFor(plan, uid(5, 1)), 55);
  assert.deepEqual(
    plan.ignored_tasks.map((item) => item.reason),
    ["completed", "cancelled", "no_remaining_work"],
  );
});
test("long tasks split into bounded blocks over multiple dates", () => {
  const data = input({ tasks: [task(1, { estimated_minutes: 300 })], max_block_minutes: 45 });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(minutesFor(plan, uid(5, 1)), 300);
  assert.equal(new Set(blocks(plan).map((block) => block.date)).size, 3);
});
test("insufficient capacity reports exactly the unplanned minutes", () => {
  const data = input({ weekly_availability: [weekly(1, 30)], tasks: [task(1)] });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.summary.scheduled_minutes, 30);
  assert.equal(plan.summary.unplanned_minutes, 60);
  assert.ok(plan.warnings.some((warning) => warning.code === "HORIZON_OVERLOAD"));
});
test("tasks without topic or exam are valid and omit the absent scoring factors", () => {
  const plan = generateWeeklyPlan(input({ tasks: [task(1)] }));
  const priority = plan.tasks[0].initial_priority;
  assert.equal(priority.available_weight, 4);
  assert.deepEqual(
    priority.factors.filter((factor) => factor.normalized === null).map((factor) => factor.factor),
    ["urgency", "topic_importance", "topic_difficulty", "mastery_need"],
  );
  assert.ok(plan.warnings.some((warning) => warning.code === "NO_DEADLINE"));
});
test("unknown mastery is omitted, not treated as low mastery; known low mastery raises its factor", () => {
  const make = (mastery) =>
    generateWeeklyPlan(
      input({
        topics: [topic(1, { mastery_level: mastery })],
        tasks: [task(1, { topic_id: uid(3, 1) })],
      }),
    );
  const unknown = make(null),
    low = make(1),
    high = make(5);
  assert.equal(
    unknown.tasks[0].initial_priority.factors.find((factor) => factor.factor === "mastery_need")
      .normalized,
    null,
  );
  assert.equal(
    low.tasks[0].initial_priority.factors.find((factor) => factor.factor === "mastery_need")
      .normalized,
    1,
  );
  assert.equal(
    high.tasks[0].initial_priority.factors.find((factor) => factor.factor === "mastery_need")
      .normalized,
    0,
  );
  assert.ok(unknown.warnings.some((warning) => warning.code === "MISSING_MASTERY"));
});
test("priority formula uses exact normalizations and active weights", () => {
  const plan = generateWeeklyPlan(
    input({
      topics: [topic(1, { difficulty: 5, importance: 5, mastery_level: 1 })],
      tasks: [
        task(1, {
          topic_id: uid(3, 1),
          importance: 5,
          estimated_minutes: 120,
          deadline: "2026-11-02",
        }),
      ],
    }),
  );
  const p = plan.tasks[0].initial_priority;
  assert.equal(p.available_weight, 11);
  assert.equal(p.score, 100);
  for (const factor of p.factors) assert.equal(factor.normalized, 1);
  const ordinary = generateWeeklyPlan(input({ tasks: [task(1)] })).tasks[0].initial_priority;
  assert.equal(ordinary.score, 30.357143);
});
test("importance, topic difficulty/importance, mastery and workload change priority explainably", () => {
  const score = (patch, topicPatch = {}) =>
    generateWeeklyPlan(
      input({
        topics: [topic(1, { mastery_level: 3, ...topicPatch })],
        tasks: [task(1, { topic_id: uid(3, 1), ...patch })],
      }),
    ).tasks[0].initial_priority.score;
  assert.ok(score({ importance: 5 }) > score({ importance: 1 }));
  assert.ok(score({}, { difficulty: 5 }) > score({}, { difficulty: 1 }));
  assert.ok(score({}, { importance: 5 }) > score({}, { importance: 1 }));
  assert.ok(score({}, { mastery_level: 1 }) > score({}, { mastery_level: 5 }));
  assert.ok(score({ estimated_minutes: 600 }) > score({ estimated_minutes: 60 }));
  assert.ok(score({ deadline: "2026-11-02" }) > score({ deadline: "2026-11-08" }));
});
test("a deadline is inclusive, while linked exam date is exclusive; tighter bound wins", () => {
  const data = input({
    exams: [exam(1, { exam_date: "2026-11-04" })],
    tasks: [
      task(1, { exam_id: uid(4, 1), deadline: "2026-11-08", estimated_minutes: 500 }),
      task(2, { deadline: "2026-11-02", estimated_minutes: 30 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(
    blocks(plan)
      .filter((block) => block.task_id === uid(5, 1))
      .every((block) => block.date < "2026-11-04"),
    true,
  );
  assert.equal(
    blocks(plan)
      .filter((block) => block.task_id === uid(5, 2))
      .every((block) => block.date === "2026-11-02"),
    true,
  );
  assert.ok(plan.warnings.some((warning) => warning.code === "DEADLINE_OVERLOAD"));
});
test("already reached exams and expired deadlines remain unplanned rather than moved late", () => {
  const data = input({
    exams: [exam(1, { exam_date: "2026-11-02" })],
    tasks: [task(1, { exam_id: uid(4, 1) }), task(2, { deadline: "2026-11-01" })],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(blocks(plan).length, 0);
  assert.equal(
    plan.unplanned.every((work) => work.reason === "outside_allowed_dates"),
    true,
  );
  assert.ok(plan.warnings.some((warning) => warning.code === "EXAM_ALREADY_REACHED"));
  assert.ok(plan.warnings.some((warning) => warning.code === "DEADLINE_ALREADY_PASSED"));
});
test("future deadlines outside the horizon are not reported as missed", () => {
  const data = input({ weekly_availability: [], tasks: [task(1, { deadline: "2026-12-01" })] });
  const plan = generateWeeklyPlan(data);
  assert.equal(plan.unplanned[0].reason, "horizon_capacity_shortfall");
  assert.equal(
    plan.warnings.some((warning) => warning.code === "DEADLINE_OVERLOAD"),
    false,
  );
  assert.equal(plan.warnings.find((warning) => warning.code === "UNPLANNED_WORK").severity, "info");
});
test("deadline on final day is protected from undated/future work competing for that capacity", () => {
  const data = input({
    weekly_availability: [weekly(7, 120)],
    tasks: [
      task(1, { importance: 1, deadline: "2026-11-08", estimated_minutes: 120 }),
      task(2, { importance: 5, subject_id: uid(2, 2), estimated_minutes: 600 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(minutesFor(plan, uid(5, 1)), 120);
  assert.equal(minutesFor(plan, uid(5, 2)), 0);
});
test("fairness diversifies daily/weekly subjects when deadlines leave slack", () => {
  const data = input({
    weekly_availability: [1, 2, 3, 4, 5, 6, 7].map((day) => weekly(day, 60)),
    tasks: [
      task(1, { importance: 5, estimated_minutes: 600 }),
      task(2, { importance: 1, subject_id: uid(2, 2), estimated_minutes: 180 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(plan.days[0].blocks[0].subject_id, uid(2, 1));
  assert.equal(plan.days[1].blocks[0].subject_id, uid(2, 2));
  assert.equal(minutesFor(plan, uid(5, 2)), 180);
  assert.ok(blocks(plan).some((block) => block.selection_reason === "subject_balance"));
});
test("slack protection permits only the safe part of a later task before an urgent deadline", () => {
  const data = input({
    weekly_availability: [weekly(1, 60), weekly(2, 60)],
    tasks: [
      task(1, { importance: 1, estimated_minutes: 90, deadline: "2026-11-03" }),
      task(2, { importance: 5, subject_id: uid(2, 2), estimated_minutes: 300 }),
    ],
  });
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(minutesFor(plan, uid(5, 1)), 90);
  assert.equal(minutesFor(plan, uid(5, 2)), 30);
  assert.ok(plan.days[0].blocks.some((block) => block.minutes === 30));
});
test("no tasks yields seven capacity dates, no blocks and balanced zero totals", () => {
  const data = input();
  const plan = generateWeeklyPlan(data);
  assertInvariants(data, plan);
  assert.equal(blocks(plan).length, 0);
  assert.equal(plan.unplanned.length, 0);
  assert.equal(plan.summary.remaining_minutes, 0);
  assert.equal(plan.summary.known_capacity_minutes, 840);
});
test("repeatability includes permuted input collections and deep-frozen input", () => {
  const data = input({
    topics: [topic(1), topic(2, { subject_id: uid(2, 2) })],
    exams: [exam(1), exam(2, { subject_id: uid(2, 2) })],
    tasks: [
      task(1, { topic_id: uid(3, 1) }),
      task(2, { subject_id: uid(2, 2), topic_id: uid(3, 2) }),
    ],
    availability_overrides: [override("2026-11-02", 90), override("2026-11-03", 30)],
  });
  const before = JSON.stringify(data);
  deepFreeze(data);
  const first = generateWeeklyPlan(data);
  assert.equal(JSON.stringify(data), before);
  assert.deepEqual(generateWeeklyPlan(data), first);
  const reordered = { ...data };
  for (const key of [
    "subjects",
    "topics",
    "exams",
    "tasks",
    "weekly_availability",
    "availability_overrides",
  ])
    reordered[key] = [...data[key]].reverse();
  assert.deepEqual(generateWeeklyPlan(reordered), first);
  first.days[0].blocks[0].explanation.push("changed output");
  assert.equal(JSON.stringify(data), before);
});
test("owner isolation rejects mixed data across every collection", () => {
  for (const [collection, row] of [
    ["subjects", subject(1)],
    ["topics", topic(1)],
    ["exams", exam(1)],
    ["tasks", task(1)],
    ["weekly_availability", weekly(1)],
    ["availability_overrides", override("2026-11-02", 60)],
  ]) {
    assert.throws(
      () => generateWeeklyPlan(input({ [collection]: [{ ...row, user_id: uid(1, 2) }] })),
      /usuario de la propuesta/,
    );
  }
});
test("missing/cross-subject parents and duplicate records are rejected instead of silently unlinked", () => {
  assert.throws(
    () => generateWeeklyPlan(input({ tasks: [task(1, { subject_id: uid(2, 99) })] })),
    /asignatura/,
  );
  assert.throws(
    () => generateWeeklyPlan(input({ tasks: [task(1, { topic_id: uid(3, 1) })] })),
    /relación/,
  );
  assert.throws(
    () =>
      generateWeeklyPlan(
        input({
          topics: [topic(1, { subject_id: uid(2, 2) })],
          tasks: [task(1, { topic_id: uid(3, 1) })],
        }),
      ),
    /relación/,
  );
  assert.throws(
    () =>
      generateWeeklyPlan(
        input({
          exams: [exam(1, { subject_id: uid(2, 2) })],
          tasks: [task(1, { exam_id: uid(4, 1) })],
        }),
      ),
    /relación/,
  );
  for (const patch of [
    { subjects: [subject(1), subject(1)] },
    { tasks: [task(1), task(1)] },
    { weekly_availability: [weekly(1), weekly(1)] },
    { availability_overrides: [override("2026-11-02", 0), override("2026-11-02", 60)] },
  ])
    assert.throws(() => generateWeeklyPlan(input(patch)), /duplicado/);
});
test("invalid or absent estimates/ratings/counters never get invented defaults", () => {
  for (const patch of [
    { estimated_minutes: null },
    { estimated_minutes: undefined },
    { estimated_minutes: 0 },
    { estimated_minutes: 1.5 },
    { completed_minutes: -1 },
    { completed_minutes: undefined },
    { importance: undefined },
    { status: "unknown" },
  ])
    assert.throws(() => generateWeeklyPlan(input({ tasks: [task(1, patch)] })));
  for (const max_block_minutes of [0, -1, 1.5, 1441])
    assert.throws(() => generateWeeklyPlan(input({ max_block_minutes })));
  assert.throws(() =>
    generateWeeklyPlan(input({ topics: [topic(1, { mastery_level: undefined })] })),
  );
});
test("unlinked subject exams do not create a false task deadline or use legacy subject dates", () => {
  const data = input({
    subjects: [{ ...subject(1), next_exam_date: "2026-11-02" }],
    exams: [exam(1, { exam_date: "2026-11-02" })],
    tasks: [task(1)],
  });
  const plan = generateWeeklyPlan(data);
  assert.equal(plan.summary.scheduled_minutes, 90);
  assert.equal(plan.tasks[0].constraints.exam_exclusive, null);
  assert.ok(plan.warnings.some((warning) => warning.code === "UNLINKED_EXAM"));
});
test("date boundaries cover leap days, minimum year, maximum horizon and DST independently of timezone", () => {
  for (const start_date of ["2028-02-27", "0001-01-01", "9999-12-25", "2026-03-26", "2026-10-22"]) {
    const data = input({ start_date, tasks: [task(1)] });
    const plan = generateWeeklyPlan(data);
    assertInvariants(data, plan);
    assert.equal(plan.end_date, addCivilDays(start_date, 6));
  }
  assert.throws(() => generateWeeklyPlan(input({ start_date: "9999-12-26" })));
  const minimum = input({
    start_date: "0001-01-01",
    exams: [exam(1, { exam_date: "0001-01-01" })],
    tasks: [task(1, { exam_id: uid(4, 1) })],
  });
  assert.equal(generateWeeklyPlan(minimum).summary.scheduled_minutes, 0);
  const engine = new URL("../src/features/planning/engine/index.ts", import.meta.url).href;
  const fixture = new URL("./support/planning-engine-fixtures.mjs", import.meta.url).href;
  const code =
    "const {generateWeeklyPlan}=await import(" +
    JSON.stringify(engine) +
    ");const {input,task}=await import(" +
    JSON.stringify(fixture) +
    ');console.log(JSON.stringify(["2026-03-26","2026-10-22"].map(start_date=>generateWeeklyPlan(input({start_date,tasks:[task(1)]})))));';
  let expected;
  for (const TZ of ["UTC", "Europe/Madrid", "America/New_York", "Pacific/Kiritimati"]) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
      encoding: "utf8",
      env: { ...process.env, TZ },
    });
    assert.equal(result.status, 0, result.stderr);
    expected ??= result.stdout;
    assert.equal(result.stdout, expected, TZ);
  }
});
test("engine executes with network, React, Supabase and API module imports forbidden", () => {
  const engine = new URL("../src/features/planning/engine/index.ts", import.meta.url).href;
  const fixtures = new URL("./support/planning-engine-fixtures.mjs", import.meta.url).href;
  const script =
    'import {registerHooks} from "node:module";registerHooks({resolve(s,c,n){if(/react|supabase|\\.api|node:(http|https|net)/i.test(s))throw new Error("Forbidden dependency "+s);return n(s,c)}});globalThis.fetch=()=>{throw new Error("Network forbidden")};Math.random=()=>{throw new Error("Random forbidden")};Date.now=()=>{throw new Error("Clock forbidden")};const {generateWeeklyPlan}=await import(' +
    JSON.stringify(engine) +
    ");const {input,task}=await import(" +
    JSON.stringify(fixtures) +
    ");process.stdout.write(String(generateWeeklyPlan(input({tasks:[task(1)]})).summary.scheduled_minutes));";
  // Machine-readable output must stay exact even when the terminal forces colors.
  for (const color of ["0", "1", "3"]) {
    const env = { ...process.env, FORCE_COLOR: color };
    delete env.NO_COLOR;
    delete env.NODE_DISABLE_COLORS;
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      env,
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "90", "FORCE_COLOR=" + color);
  }
});
test("seeded scenarios preserve capacity, workload, deadlines and determinism", () => {
  let seed = 20261026;
  const random = (max) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % max;
  };
  for (let scenario = 0; scenario < 160; scenario++) {
    const week = [1, 2, 3, 4, 5, 6, 7]
      .filter(() => random(4) !== 0)
      .map((day) => weekly(day, random(181)));
    const exams = [
      exam(1, { exam_date: addCivilDays("2026-11-02", random(12) - 2) }),
      exam(2, { subject_id: uid(2, 2), exam_date: addCivilDays("2026-11-02", random(12) - 2) }),
    ];
    const tasks = Array.from({ length: random(18) }, (_, index) => {
      const s = random(2) + 1;
      return task(index + 1, {
        subject_id: uid(2, s),
        exam_id: random(3) === 0 ? uid(4, s) : null,
        estimated_minutes: random(300) + 1,
        completed_minutes: random(120),
        importance: random(5) + 1,
        status: random(7) === 0 ? "completed" : "in_progress",
        deadline: random(3) === 0 ? addCivilDays("2026-11-02", random(12) - 2) : null,
      });
    });
    const data = input({
      weekly_availability: week,
      exams,
      tasks,
      availability_overrides: [override(addCivilDays("2026-11-02", random(7)), random(120))],
      max_block_minutes: random(90) + 1,
    });
    const plan = generateWeeklyPlan(data);
    assertInvariants(data, plan);
    assert.deepEqual(generateWeeklyPlan(data), plan);
  }
});

test("feasible deadline-prefix scenarios complete every due task despite subject preferences", () => {
  let seed = 92026;
  const random = (max) => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return seed % max;
  };
  for (let scenario = 0; scenario < 100; scenario++) {
    const week = [],
      tasks = [];
    let id = 1;
    for (let day = 0; day < 7; day++) {
      const capacity = random(181);
      week.push(weekly(day + 1, capacity));
      let left = capacity;
      while (left > 0) {
        const minutes = Math.min(left, random(90) + 1);
        left -= minutes;
        const due = Math.min(6, day + random(3));
        tasks.push(
          task(id++, {
            subject_id: uid(2, random(2) + 1),
            importance: random(5) + 1,
            estimated_minutes: minutes,
            deadline: addCivilDays("2026-11-02", due),
          }),
        );
      }
    }
    // Later/undated high-importance work must not consume any needed prefix reservation.
    tasks.push(task(id, { subject_id: uid(2, 2), estimated_minutes: 1000, importance: 5 }));
    const data = input({ weekly_availability: week, tasks, max_block_minutes: random(90) + 1 });
    const plan = generateWeeklyPlan(data);
    assertInvariants(data, plan);
    assert.equal(
      plan.unplanned.some((work) => work.task_id !== uid(5, id)),
      false,
      "scenario " + scenario,
    );
  }
});
test("published offline example reproduces its actual capacity and deadline shortfall", () => {
  const file = new URL("../scripts/example-weekly-plan.mjs", import.meta.url);
  const result = spawnSync(process.execPath, [fileURLToPath(file)], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const { input: data, proposal } = JSON.parse(result.stdout);
  const documented = JSON.parse(
    readFileSync(new URL("../docs/examples/weekly-plan-v1.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(documented, JSON.parse(result.stdout));
  assertInvariants(data, proposal);
  assert.deepEqual(proposal.summary, {
    known_capacity_minutes: 210,
    undefined_days: 2,
    remaining_minutes: 270,
    scheduled_minutes: 210,
    unplanned_minutes: 60,
  });
  assert.equal(proposal.unplanned[0].reason, "deadline_capacity_shortfall");
  assert.equal(proposal.days[4].blocks[0].task_id, uid(5, 3));
});
