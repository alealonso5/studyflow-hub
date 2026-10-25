import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { QueryClient } from "@tanstack/react-query";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import { createPlannerMemoryClient } from "./support/planner-memory-client.mjs";

const {
  getAvailableMinutesForDate,
  getEffectiveAvailabilityForDate,
  getSevenDayAvailability,
  addCivilDays,
} = await import("../src/features/availability/helpers.ts");
const {
  isoDays,
  parseWeeklyAvailabilityForm,
  parseOverrideForm,
  getMonthRange,
  formatAvailableMinutes,
} = await import("../src/features/availability/form-inputs.ts");
const {
  weeklyAvailabilityQueryOptions,
  availabilityOverridesQueryOptions,
  availabilityMutationKey,
} = await import("../src/features/availability/query-options.ts");
const api = await import("../src/features/availability/availability.api.ts");
const user = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002";
const weekly = (day, minutes, extra = {}) => ({
  id: "w" + day,
  user_id: user,
  iso_weekday: day,
  available_minutes: minutes,
  ...extra,
});
const override = (date, minutes, extra = {}) => ({
  id: date,
  user_id: user,
  availability_date: date,
  available_minutes: minutes,
  ...extra,
});
function memory(initial = {}, fail) {
  let db = { study_availability: [], availability_overrides: [], ...initial };
  setSupabaseTestClient(
    createPlannerMemoryClient({
      read: () => structuredClone(db),
      write: (next) => {
        db = next;
      },
      fail,
    }),
  );
  return () => structuredClone(db);
}

test("weekly form follows ISO Monday to Sunday and accepts exact minutes, zero and 1440", () => {
  assert.deepEqual(
    isoDays.map((day) => day.value),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(isoDays[0].label, "Lunes");
  assert.equal(isoDays[6].label, "Domingo");
  for (const day of isoDays)
    for (const value of ["0", "45", "95", "1440"])
      assert.deepEqual(parseWeeklyAvailabilityForm(day.value, value).data, {
        iso_weekday: day.value,
        available_minutes: Number(value),
      });
});
test("blank minutes do not become zero and fractions/invalid ranges fail with Spanish feedback", () => {
  for (const value of ["", " ", "-1", "1441", "1.5", "NaN", "Infinity"]) {
    const result = parseWeeklyAvailabilityForm(1, value);
    assert.equal(result.success, false, value);
    assert.match(result.error.issues[0].message, /minutos enteros entre 0 y 1440/);
    assert.equal(parseOverrideForm("2026-11-05", value).success, false);
  }
});
test("exception form validates civil dates and zero without altering the supplied date", () => {
  assert.deepEqual(parseOverrideForm("2028-02-29", "0").data, {
    availability_date: "2028-02-29",
    available_minutes: 0,
  });
  for (const date of ["", "2026-02-29", "2026-11-05T00:00:00Z", "0000-01-01"])
    assert.equal(parseOverrideForm(date, "60").success, false);
});
test("undefined capacity differs from explicit weekly zero; legacy numeric helper stays compatible", () => {
  assert.deepEqual(getEffectiveAvailabilityForDate("2026-11-05", [], []), {
    date: "2026-11-05",
    iso_weekday: 4,
    source: "undefined",
    available_minutes: null,
  });
  assert.deepEqual(getEffectiveAvailabilityForDate("2026-11-05", [weekly(4, 0)], []), {
    date: "2026-11-05",
    iso_weekday: 4,
    source: "weekly",
    available_minutes: 0,
  });
  assert.equal(getAvailableMinutesForDate("2026-11-05", [], []), 0);
});
test("zero exception overrides a three-hour Thursday without mutating the week", () => {
  const week = Object.freeze([Object.freeze(weekly(4, 180))]);
  const exceptions = Object.freeze([Object.freeze(override("2026-11-05", 0))]);
  assert.deepEqual(getEffectiveAvailabilityForDate("2026-11-05", week, exceptions), {
    date: "2026-11-05",
    iso_weekday: 4,
    source: "override",
    available_minutes: 0,
  });
  assert.equal(
    getEffectiveAvailabilityForDate("2026-11-12", week, exceptions).available_minutes,
    180,
  );
  assert.equal(week[0].available_minutes, 180);
});
test("an exception defines capacity on an undefined day and unrelated exceptions do not apply", () => {
  assert.equal(
    getEffectiveAvailabilityForDate("2026-11-05", [], [override("2026-11-05", 45)])
      .available_minutes,
    45,
  );
  assert.equal(
    getEffectiveAvailabilityForDate("2026-11-06", [], [override("2026-11-05", 45)]).source,
    "undefined",
  );
});
test("seven-day helper includes both boundaries, records origin and remains deterministic", () => {
  const week = [weekly(1, 60), weekly(4, 180)],
    overrides = [override("2026-11-08", 0)];
  const before = JSON.stringify({ week, overrides });
  const days = getSevenDayAvailability("2026-11-02", week, overrides);
  assert.equal(days.length, 7);
  assert.equal(days[0].date, "2026-11-02");
  assert.equal(days[6].date, "2026-11-08");
  assert.deepEqual(
    days.map((day) => day.iso_weekday),
    [1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(days[3].available_minutes, 180);
  assert.equal(days[6].source, "override");
  assert.equal(days[1].available_minutes, null);
  assert.deepEqual(days, getSevenDayAvailability("2026-11-02", week, overrides));
  assert.equal(JSON.stringify({ week, overrides }), before);
});
test("civil date arithmetic handles leap years, year boundaries and early years", () => {
  assert.equal(addCivilDays("2028-02-28", 1), "2028-02-29");
  assert.equal(addCivilDays("2028-02-28", 2), "2028-03-01");
  assert.equal(addCivilDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addCivilDays("0001-01-01", 6), "0001-01-07");
  assert.equal(addCivilDays("2026-11-01", -1), "2026-10-31");
  assert.equal(getSevenDayAvailability("9999-12-25", [], [])[6].date, "9999-12-31");
  assert.throws(() => getSevenDayAvailability("9999-12-26", [], []));
  assert.throws(() => addCivilDays("0001-01-01", -1));
  assert.throws(() => addCivilDays("2026-11-01", 0.5));
});
test("seven-day dates are identical across DST changes and multiple process timezones", () => {
  const helper = new URL("../src/features/availability/helpers.ts", import.meta.url).href;
  const script =
    "const {getSevenDayAvailability}=await import(" +
    JSON.stringify(helper) +
    '); console.log(JSON.stringify(["2026-03-26","2026-10-22","2026-03-06","2026-10-30"].map(start=>getSevenDayAvailability(start,[],[]))));';
  let expected;
  for (const TZ of ["UTC", "Europe/Madrid", "America/New_York", "Pacific/Kiritimati"]) {
    const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      env: { ...process.env, TZ },
    });
    assert.equal(result.status, 0, result.stderr);
    expected ??= result.stdout;
    assert.equal(result.stdout, expected, TZ);
  }
});
test("month ranges support leap February, December rollover and years below 100", () => {
  assert.deepEqual(getMonthRange("2028-02"), { start: "2028-02-01", end: "2028-02-29" });
  assert.deepEqual(getMonthRange("2026-02"), { start: "2026-02-01", end: "2026-02-28" });
  assert.deepEqual(getMonthRange("9999-12"), { start: "9999-12-01", end: "9999-12-31" });
  assert.deepEqual(getMonthRange("0001-01"), { start: "0001-01-01", end: "0001-01-31" });
  for (const month of ["", "0000-01", "2026-13", "2026-1", "2026-01-01"])
    assert.throws(() => getMonthRange(month));
});
test("presentation distinguishes undefined and zero and retains minute precision", () => {
  assert.equal(formatAvailableMinutes(null), "Sin definir");
  assert.equal(formatAvailableMinutes(0), "0 min · Sin estudio");
  assert.equal(formatAvailableMinutes(95), "1 h 35 min");
  assert.equal(formatAvailableMinutes(1440), "24 h");
});
test("query caches isolate user and date ranges; exception invalidation refreshes only that user's ranges", async () => {
  const client = new QueryClient();
  const a = availabilityOverridesQueryOptions(user, "2026-11-01", "2026-11-30"),
    b = availabilityOverridesQueryOptions(user, "2026-11-05", "2026-11-11"),
    c = availabilityOverridesQueryOptions(other, "2026-11-01", "2026-11-30");
  const week = weeklyAvailabilityQueryOptions(user);
  try {
    for (const option of [a, b, c, week]) client.setQueryData(option.queryKey, []);
    await client.invalidateQueries({ queryKey: ["availability-overrides", user] });
    assert.equal(client.getQueryState(a.queryKey).isInvalidated, true);
    assert.equal(client.getQueryState(b.queryKey).isInvalidated, true);
    assert.equal(client.getQueryState(c.queryKey).isInvalidated, false);
    assert.equal(client.getQueryState(week.queryKey).isInvalidated, false);
    assert.equal(weeklyAvailabilityQueryOptions("").enabled, false);
    assert.notDeepEqual(availabilityMutationKey(user), availabilityMutationKey(other));
  } finally {
    client.clear();
  }
});
test("actual APIs persist and edit one weekday without defaults or rewriting other weekdays/users", async () => {
  const state = memory({
    study_availability: [weekly(4, 180), weekly(1, 90, { id: "other", user_id: other })],
  });
  const before = state();
  assert.equal((await api.getStudyAvailability(user)).length, 1);
  assert.deepEqual(state(), before);
  const first = await api.setStudyAvailability(user, parseWeeklyAvailabilityForm(1, "0").data);
  const updated = await api.setStudyAvailability(user, parseWeeklyAvailabilityForm(1, "95").data);
  assert.equal(updated.id, first.id);
  assert.equal(state().study_availability.length, 3);
  const rows = await weeklyAvailabilityQueryOptions(user).queryFn();
  assert.equal(rows.find((row) => row.iso_weekday === 1).available_minutes, 95);
  assert.equal(rows.find((row) => row.iso_weekday === 4).available_minutes, 180);
  assert.equal((await api.getStudyAvailability(other))[0].available_minutes, 90);
});
test("actual exception API upserts one per user/date; editing zero and deletion restore weekly capacity", async () => {
  const state = memory({ study_availability: [weekly(4, 180)] });
  const input = parseOverrideForm("2026-11-05", "60").data;
  const first = await api.setAvailabilityOverride(user, input);
  const updated = await api.setAvailabilityOverride(user, { ...input, available_minutes: 0 });
  await api.setAvailabilityOverride(other, { ...input, available_minutes: 120 });
  assert.equal(updated.id, first.id);
  assert.equal(state().availability_overrides.length, 2);
  const read = () => api.getAvailabilityOverrides(user, "2026-11-01", "2026-11-30");
  assert.equal(
    getEffectiveAvailabilityForDate(
      input.availability_date,
      await api.getStudyAvailability(user),
      await read(),
    ).available_minutes,
    0,
  );
  await api.deleteAvailabilityOverride(user, input.availability_date);
  assert.equal(
    getEffectiveAvailabilityForDate(
      input.availability_date,
      await api.getStudyAvailability(user),
      await read(),
    ).available_minutes,
    180,
  );
  assert.equal((await api.getAvailabilityOverrides(other, "2026-11-01", "2026-11-30")).length, 1);
});
test("deleting exceptions on an undefined weekday restores null, while deleting weekly data preserves exceptions", async () => {
  memory();
  await api.setAvailabilityOverride(user, {
    availability_date: "2026-11-05",
    available_minutes: 45,
  });
  await api.deleteAvailabilityOverride(user, "2026-11-05");
  assert.equal(
    getEffectiveAvailabilityForDate(
      "2026-11-05",
      await api.getStudyAvailability(user),
      await api.getAvailabilityOverrides(user, "2026-11-05", "2026-11-05"),
    ).available_minutes,
    null,
  );
  await api.setStudyAvailability(user, { iso_weekday: 4, available_minutes: 180 });
  await api.setAvailabilityOverride(user, {
    availability_date: "2026-11-05",
    available_minutes: 0,
  });
  await api.deleteStudyAvailability(user, 4);
  assert.equal((await api.getStudyAvailability(user)).length, 0);
  assert.equal(
    (await api.getAvailabilityOverrides(user, "2026-11-05", "2026-11-05"))[0].available_minutes,
    0,
  );
});
test("exception reads are inclusive, ordered and scoped by owner and date interval", async () => {
  memory({
    availability_overrides: [
      override("2026-12-01", 60),
      override("2026-11-30", 90),
      override("2026-11-01", 0),
      override("2026-10-31", 15),
      override("2026-11-05", 45, { user_id: other }),
    ],
  });
  assert.deepEqual(
    (await availabilityOverridesQueryOptions(user, "2026-11-01", "2026-11-30").queryFn()).map(
      (row) => row.availability_date,
    ),
    ["2026-11-01", "2026-11-30"],
  );
  assert.equal((await api.getAvailabilityOverrides(other, "2026-11-01", "2026-11-30")).length, 1);
});
test("failed writes and deletions preserve simulated stored data; failed reads are errors, not empty results", async () => {
  let failed = true;
  const state = memory(
    { study_availability: [weekly(1, 60)], availability_overrides: [override("2026-11-05", 0)] },
    () => (failed ? "Simulated outage" : null),
  );
  const before = state();
  await assert.rejects(
    api.setStudyAvailability(user, { iso_weekday: 1, available_minutes: 120 }),
    /Simulated outage/,
  );
  await assert.rejects(api.deleteAvailabilityOverride(user, "2026-11-05"), /Simulated outage/);
  await assert.rejects(api.getStudyAvailability(user), /Simulated outage/);
  await assert.rejects(
    api.getAvailabilityOverrides(user, "2026-11-01", "2026-11-30"),
    /Simulated outage/,
  );
  assert.deepEqual(state(), before);
  failed = false;
  assert.equal((await api.getStudyAvailability(user))[0].available_minutes, 60);
});
test("invalid API data is rejected before persistence, including privileged fields", async () => {
  const state = memory();
  await assert.rejects(api.setStudyAvailability(user, { iso_weekday: 0, available_minutes: 60 }));
  await assert.rejects(
    api.setStudyAvailability(user, { iso_weekday: 1, available_minutes: 60, user_id: other }),
  );
  await assert.rejects(
    api.setAvailabilityOverride(user, { availability_date: "2026-02-29", available_minutes: 0 }),
  );
  await assert.rejects(api.getAvailabilityOverrides(user, "2026-12-01", "2026-11-01"));
  assert.equal(state().study_availability.length, 0);
  assert.equal(state().availability_overrides.length, 0);
});
