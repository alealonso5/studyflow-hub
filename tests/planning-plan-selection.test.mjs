import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const { planSelectionAfterClick } =
  await import("../src/features/planning/preview/plan-selection.ts");

test("plan panel opens, closes on repeat click and switches between plans", () => {
  assert.equal(
    planSelectionAfterClick(null, "draft", false, () => false),
    "draft",
  );
  assert.equal(
    planSelectionAfterClick("draft", "draft", false, () => false),
    null,
  );
  assert.equal(
    planSelectionAfterClick("accepted", "cancelled", false, () => false),
    "cancelled",
  );
});

test("unsaved edits require confirmation before closing or switching plans", () => {
  let confirmations = 0;
  const confirmDiscard = () => {
    confirmations++;
    return false;
  };
  assert.equal(planSelectionAfterClick("draft", "draft", true, confirmDiscard), "draft");
  assert.equal(planSelectionAfterClick("draft", "other", true, confirmDiscard), "draft");
  assert.equal(confirmations, 2);
  assert.equal(
    planSelectionAfterClick("draft", "other", true, () => true),
    "other",
  );
  assert.equal(
    planSelectionAfterClick("draft", "draft", true, () => true),
    null,
  );
});
