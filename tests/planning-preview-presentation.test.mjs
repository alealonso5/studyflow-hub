import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { snapshotFromDatabase } from "./support/planning-preview-fixtures.mjs";
import { deepFreeze, uid } from "./support/planning-engine-fixtures.mjs";
const { generatePreview } = await import("../src/features/planning/preview/preview-data.ts");
const { displayText, formatMinutes, priorityLabel, exactPriority, groupPlanningWarnings } =
  await import("../src/features/planning/preview/presentation.ts");
const preview = () => generatePreview(snapshotFromDatabase());

test("presentation priority boundaries leave the exact engine score untouched", () => {
  for (const [score, label] of [
    [0, "Baja"],
    [39.999999, "Baja"],
    [40, "Media"],
    [69.999999, "Media"],
    [70, "Alta"],
    [100, "Alta"],
  ])
    assert.equal(priorityLabel(score).label, label);
  assert.equal(exactPriority(65.277778), "65,277778");
});
test("duration labels preserve exact minutes rather than rounding hours", () => {
  for (const [minutes, label] of [
    [0, "0 min"],
    [55, "55 min"],
    [60, "1 h"],
    [90, "1 h 30 min"],
    [270, "4 h 30 min"],
  ])
    assert.equal(formatMinutes(minutes), label);
});
test("availability warnings form one group with the actual missing-day count", () => {
  const { proposal, snapshot } = preview(),
    groups = groupPlanningWarnings(proposal, snapshot);
  const availability = groups.filter((g) => g.key === "UNDEFINED_AVAILABILITY");
  assert.equal(availability.length, 1);
  assert.equal(availability[0].warnings.length, 2);
  assert.equal(availability[0].description, "2 días sin tiempo configurado.");
  assert.equal(availability[0].action, "availability");
});
test("all original warnings survive exactly once, including critical messages, without mutating source data", () => {
  const value = deepFreeze(preview()),
    before = JSON.stringify(value);
  const grouped = groupPlanningWarnings(value.proposal, value.snapshot).flatMap((g) => g.warnings);
  assert.equal(grouped.length, value.proposal.warnings.length);
  for (const warning of value.proposal.warnings)
    assert.equal(grouped.filter((w) => w === warning).length, 1);
  assert.equal(JSON.stringify(value), before);
});
test("past exam and deadline consequences combine only for the same task and retain both causes", () => {
  const snapshot = snapshotFromDatabase();
  snapshot.tasks[0].estimated_minutes = 85;
  snapshot.tasks[0].deadline = "2026-10-31";
  snapshot.exams[0].exam_date = "2026-11-01";
  const { proposal } = generatePreview(snapshot),
    groups = groupPlanningWarnings(proposal, snapshot);
  const dates = groups.find((g) => g.key === "dates:" + uid(5, 1));
  assert.deepEqual(
    dates.warnings.map((w) => w.code),
    ["EXAM_ALREADY_REACHED", "DEADLINE_ALREADY_PASSED", "UNPLANNED_WORK"],
  );
  assert.match(dates.description, /55 min sin planificar/);
  assert.match(dates.description, /examen.*plazo/);
  assert.ok(dates.warnings.every((w) => w.task_id === uid(5, 1)));
});
test("global weekly overload never merges with deadline capacity and repeated prefix deficits are not added", () => {
  const { proposal, snapshot } = preview();
  const duplicate = {
    ...proposal.warnings.find((w) => w.code === "DEADLINE_OVERLOAD"),
    date: "2026-11-06",
    shortfall_minutes: 90,
  };
  proposal.warnings.push(duplicate);
  const groups = groupPlanningWarnings(proposal, snapshot);
  const deadline = groups.find((g) => g.key === "deadline-capacity");
  assert.ok(!deadline.warnings.some((w) => w.code === "HORIZON_OVERLOAD"));
  assert.ok(deadline.warnings.includes(duplicate));
  assert.match(deadline.description, /1 h de trabajo sin hueco/);
  assert.match(deadline.description, /2 fechas/);
  assert.doesNotMatch(deadline.description, /150 min|2 h 30 min/);
});
test("missing topic, mastery, deadline and unlinked exam remain semantically separate", () => {
  const { proposal, snapshot } = preview();
  proposal.warnings.push({
    code: "UNLINKED_EXAM",
    severity: "info",
    task_id: uid(5, 1),
    message: "Original unlinked warning",
  });
  const groups = groupPlanningWarnings(proposal, snapshot);
  for (const code of ["MISSING_TOPIC", "MISSING_MASTERY", "NO_DEADLINE", "UNLINKED_EXAM"]) {
    const group = groups.find((g) => g.key === code);
    assert.ok(group);
    assert.ok(group.warnings.every((w) => w.code === code));
  }
});
test("a task with only a past deadline is not described as having a past exam", () => {
  const snapshot = snapshotFromDatabase();
  snapshot.tasks[1].deadline = "2026-11-01";
  const { proposal } = generatePreview(snapshot);
  const group = groupPlanningWarnings(proposal, snapshot).find(
    (g) => g.key === "dates:" + uid(5, 2),
  );
  assert.equal(group.title, "Plazo anterior a la semana");
  assert.doesNotMatch(group.description, /examen/);
});
test("presentation safely decodes numeric and common named entities, including double encoding", () => {
  assert.equal(displayText("&#x45;studio&#x20;&amp;&#32;repaso"), "Estudio & repaso");
  assert.equal(displayText("&amp;#x45;spañol &Ntilde;"), "Español Ñ");
  assert.equal(displayText("&#x110000; &#xD800;"), "\ufffd \ufffd");
  assert.equal(
    displayText("&constructor; &toString; &unknown;"),
    "&constructor; &toString; &unknown;",
  );
  assert.equal(displayText("&lt;img src=x onerror=alert(1)&gt;"), "<img src=x onerror=alert(1)>");
});
test("future warning codes are retained rather than silently discarded", () => {
  const { proposal, snapshot } = preview();
  const warning = {
    code: "FUTURE_ENGINE_WARNING",
    severity: "warning",
    message: "Critical original fixture",
  };
  proposal.warnings.push(warning);
  const groups = groupPlanningWarnings(proposal, snapshot);
  assert.ok(groups.some((g) => g.severity === "warning" && g.warnings.includes(warning)));
});
