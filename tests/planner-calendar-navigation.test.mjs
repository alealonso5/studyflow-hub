import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const calendar = await import("../src/features/calendar/calendar-month.ts");

test("calendar month navigation crosses years in both directions", () => {
  const december = new Date(2026, 11, 1);
  assert.deepEqual(calendar.shiftCalendarMonth(december, 1), new Date(2027, 0, 1));
  assert.deepEqual(calendar.shiftCalendarMonth(december, -1), new Date(2026, 10, 1));
  assert.deepEqual(calendar.calendarMonthStart(new Date(2027, 3, 18)), new Date(2027, 3, 1));
});

test("month grid includes the correct weekdays and leap-year day count", () => {
  const februaryLeap = calendar.calendarMonthCells(2028, 1);
  const februaryCommon = calendar.calendarMonthCells(2027, 1);
  assert.equal(februaryLeap.filter((day) => day !== null).length, 29);
  assert.equal(februaryCommon.filter((day) => day !== null).length, 28);
  assert.equal(februaryLeap[0], null); // 1 February 2028 is Tuesday, Monday-first grid.
  assert.equal(februaryLeap[1], 1);
  assert.equal(februaryLeap.length % 7, 0);
});

test("monthly grid produces five or six complete week rows for responsive sizing", () => {
  assert.equal(calendar.calendarMonthCells(2026, 1).length / 7, 5);
  assert.equal(calendar.calendarMonthCells(2026, 10).length / 7, 6);
});
