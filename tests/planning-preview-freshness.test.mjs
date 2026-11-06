import "./support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import {
  previewDatabase,
  previewUserA,
  previewUserB,
  snapshotFromDatabase,
} from "./support/planning-preview-fixtures.mjs";
import { uid } from "./support/planning-engine-fixtures.mjs";
import { setSupabaseTestClient } from "./support/supabase-client.stub.mjs";
import { createPlannerMemoryClient } from "./support/planner-memory-client.mjs";
const {
  createPreviewFreshness,
  observePlanningChanges,
  observePlanningPresence,
  isPreviewStale,
  PreviewChangedDuringGenerationError,
} = await import("../src/features/planning/preview/preview-freshness.ts");
const { requestPlanningPreview } = await import("../src/features/planning/preview/preview-data.ts");
function tracking() {
  let revision = 0;
  const tracker = createPreviewFreshness((value) => (revision = value));
  return {
    tracker,
    get revision() {
      return revision;
    },
    stale(result, date = "2026-11-02") {
      return isPreviewStale("2026-11-02", date, result.revision, revision);
    },
  };
}
function presence(tracker) {
  const win = new EventTarget(),
    doc = new EventTarget();
  doc.visibilityState = "visible";
  const stop = observePlanningPresence(win, doc, tracker.markPossibleExternalChange);
  return {
    win,
    doc,
    stop,
    focus() {
      win.dispatchEvent(new Event("focus"));
    },
    visible(value) {
      doc.visibilityState = value;
      doc.dispatchEvent(new Event("visibilitychange"));
    },
  };
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
};
const sourceRows = (snapshot) => {
  const subject = snapshot.subjects[0].id;
  return [
    [["subjects", previewUserA], snapshot.subjects],
    [["exams", previewUserA], snapshot.exams],
    [
      ["subject-topics", previewUserA, subject],
      snapshot.topics.filter((t) => t.subject_id === subject),
    ],
    [
      ["study-tasks", previewUserA, subject],
      snapshot.tasks.filter((t) => t.subject_id === subject),
    ],
    [["study-availability", previewUserA], snapshot.weekly],
    [["availability-overrides", previewUserA, "2026-11-01", "2026-11-30"], snapshot.overrides],
  ];
};
test("new generation and regeneration without changes publish a current proposal", async () => {
  const state = tracking();
  const first = await state.tracker.generate(async () => ({ version: 1 }));
  const next = await state.tracker.generate(async () => ({ version: 2 }));
  assert.equal(state.stale(first), false);
  assert.equal(state.stale(next), false);
});
test("focus and visible events during generation do not invalidate the newly read result", async () => {
  const state = tracking(),
    events = presence(state.tracker),
    read = deferred();
  try {
    const pending = state.tracker.generate(() => read.promise);
    events.focus();
    events.visible("hidden");
    events.visible("visible");
    events.focus();
    read.resolve({ complete: true });
    assert.equal(state.stale(await pending), false);
    assert.equal(state.revision, 0);
  } finally {
    events.stop();
  }
});
test("focus after publication still warns of possible external changes, until explicit regeneration", async () => {
  const state = tracking(),
    events = presence(state.tracker);
  try {
    const first = await state.tracker.generate(async () => 1);
    events.focus();
    assert.equal(state.stale(first), true);
    const next = await state.tracker.generate(async () => 2);
    assert.equal(state.stale(next), false);
    events.visible("hidden");
    assert.equal(state.stale(next), false);
    events.visible("visible");
    assert.equal(state.stale(next), true);
  } finally {
    events.stop();
  }
});
test("changing the selected date marks the previous proposal without changing its source revision", async () => {
  const state = tracking(),
    result = await state.tracker.generate(async () => 1);
  assert.equal(state.stale(result, "2026-11-03"), true);
  assert.equal(state.stale(result, "2026-11-02"), false);
});
test("real source changes during reads trigger a fresh complete attempt rather than a blanket revision reset", async () => {
  const state = tracking();
  let reads = 0;
  const result = await state.tracker.generate(async () => {
    reads++;
    if (reads === 1) state.tracker.markSourceChanged();
    return { dataVersion: reads };
  });
  assert.equal(reads, 2);
  assert.equal(result.preview.dataVersion, 2);
  assert.equal(state.stale(result), false);
  state.tracker.markSourceChanged();
  assert.equal(state.stale(result), true);
});
test("continuous changes reject generation after three attempts instead of claiming an inconsistent plan is current", async () => {
  const state = tracking();
  let reads = 0;
  await assert.rejects(
    state.tracker.generate(async () => {
      reads++;
      state.tracker.markSourceChanged();
      return reads;
    }),
    PreviewChangedDuringGenerationError,
  );
  assert.equal(reads, 3);
  const valid = await state.tracker.generate(async () => 4);
  assert.equal(state.stale(valid), false);
});
test("query failures are not automatically retried and do not leave presence detection suspended", async () => {
  const state = tracking();
  let reads = 0;
  await assert.rejects(
    state.tracker.generate(async () => {
      reads++;
      throw new Error("offline fixture");
    }),
    /offline/,
  );
  assert.equal(reads, 1);
  state.tracker.markPossibleExternalChange();
  assert.equal(state.revision, 1);
});
test("successful unchanged refreshes across all six source families do not mark a generated snapshot stale", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking();
  const client = new QueryClient({
    defaultOptions: { queries: { structuralSharing: false, gcTime: Infinity } },
  });
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    const result = await state.tracker.generate(async () => snapshot);
    // Includes FIRST arrivals after generation, not just an already-populated cache.
    for (const [queryKey, data] of sourceRows(snapshot)) {
      await client.fetchQuery({
        queryKey,
        queryFn: async () => structuredClone(data),
        staleTime: 0,
      });
      await client.fetchQuery({
        queryKey,
        queryFn: async () => structuredClone(data),
        staleTime: 0,
      });
    }
    assert.equal(state.stale(result), false);
    assert.equal(state.revision, 0);
  } finally {
    stop();
    client.clear();
  }
});
test("a delayed cache refresh catching up to the snapshot is not a new change", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  const key = ["study-availability", previewUserA];
  client.setQueryData(
    key,
    snapshot.weekly.map((row) => ({ ...row, available_minutes: 0 })),
  );
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    const result = await state.tracker.generate(async () => snapshot);
    client.setQueryData(key, structuredClone(snapshot.weekly));
    assert.equal(state.stale(result), false);
  } finally {
    stop();
    client.clear();
  }
});
test("different source rows mark the proposal potentially stale for every source family", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    for (const [key, rows] of sourceRows(snapshot)) {
      const result = await state.tracker.generate(async () => snapshot);
      const changed = structuredClone(rows);
      if (key[0] === "subjects") changed[0].name += " changed";
      if (key[0] === "exams") changed[0].exam_date = "2026-11-05";
      if (key[0] === "subject-topics") changed[0].difficulty = 5;
      if (key[0] === "study-tasks") changed[0].completed_minutes = 60;
      if (key[0] === "study-availability") changed[0].available_minutes = 95;
      if (key[0] === "availability-overrides") changed[0].available_minutes = 15;
      client.setQueryData(key, changed);
      assert.equal(state.stale(result), true, key[0]);
    }
  } finally {
    stop();
    client.clear();
  }
});
test("explicit invalidations remain change signals even when cached payload is unchanged", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  for (const [key, rows] of sourceRows(snapshot)) client.setQueryData(key, rows);
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    for (const [key] of sourceRows(snapshot)) {
      const result = await state.tracker.generate(async () => snapshot);
      await client.invalidateQueries({ queryKey: key });
      assert.equal(state.stale(result), true, key[0]);
    }
  } finally {
    stop();
    client.clear();
  }
});
test("regeneration after changed tasks and availability re-reads the actual APIs and clears only the old warning", async () => {
  let db = previewDatabase(),
    snapshot = null,
    changeDuringRead = false;
  const state = tracking(),
    client = new QueryClient(),
    calls = [];
  const key = ["study-tasks", previewUserA, uid(2, 1)];
  client.setQueryData(
    key,
    structuredClone(
      db.study_tasks.filter((t) => t.user_id === previewUserA && t.subject_id === uid(2, 1)),
    ),
  );
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  setSupabaseTestClient(
    createPlannerMemoryClient({
      read: () => structuredClone(db),
      write() {
        throw new Error("Unexpected write");
      },
      onCall(call) {
        calls.push(call);
        if (changeDuringRead && call.table === "study_tasks") {
          changeDuringRead = false;
          db.study_tasks[0].completed_minutes = 60;
          client.setQueryData(
            key,
            db.study_tasks
              .filter((t) => t.user_id === previewUserA && t.subject_id === uid(2, 1))
              .map((t) => ({ ...t })),
          );
        }
      },
    }),
  );
  try {
    const read = () => requestPlanningPreview(client, previewUserA, "2026-11-02");
    let result = await state.tracker.generate(read);
    snapshot = result.preview.snapshot;
    db.study_availability[0].available_minutes = 95;
    await client.invalidateQueries({ queryKey: key });
    assert.equal(state.stale(result), true);
    snapshot = null;
    changeDuringRead = true;
    result = await state.tracker.generate(read);
    snapshot = result.preview.snapshot;
    assert.equal(state.stale(result), false);
    assert.equal(snapshot.tasks.find((t) => t.id === uid(5, 1)).completed_minutes, 60);
    assert.equal(snapshot.weekly.find((w) => w.iso_weekday === 1).available_minutes, 95);
    assert.equal(result.preview.proposal.summary.remaining_minutes, 240);
    assert.ok(calls.filter((c) => c.table === "subjects").length >= 6); // initial + two complete attempts
    assert.ok(calls.every((c) => c.operation === "select"));
  } finally {
    stop();
    client.clear();
  }
});
test("availability month queries compare only the captured seven-day intersection", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    const result = await state.tracker.generate(async () => snapshot);
    const outside = {
      ...snapshot.overrides[0],
      id: uid(7, 99),
      availability_date: "2026-11-25",
      available_minutes: 90,
    };
    client.setQueryData(
      ["availability-overrides", previewUserA, "2026-11-01", "2026-11-30"],
      [outside, ...snapshot.overrides],
    );
    client.setQueryData(
      ["availability-overrides", previewUserA, "2026-11-04", "2026-11-10"],
      snapshot.overrides,
    );
    assert.equal(state.stale(result), false);
    client.setQueryData(["availability-overrides", previewUserA, "2026-11-01", "2026-11-30"], []);
    assert.equal(state.stale(result), true);
  } finally {
    stop();
    client.clear();
  }
});
test("equivalent row ordering and object key ordering are not data changes", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    const result = await state.tracker.generate(async () => snapshot);
    client.setQueryData(
      ["subjects", previewUserA],
      [...snapshot.subjects]
        .reverse()
        .map((row) => Object.fromEntries(Object.entries(row).reverse())),
    );
    assert.equal(state.stale(result), false);
  } finally {
    stop();
    client.clear();
  }
});
test("unchanged successful reads never erase an external-focus warning", async () => {
  const snapshot = snapshotFromDatabase(),
    state = tracking(),
    client = new QueryClient();
  const stop = observePlanningChanges(
    client,
    previewUserA,
    state.tracker.markSourceChanged,
    () => snapshot,
  );
  try {
    const result = await state.tracker.generate(async () => snapshot);
    state.tracker.markPossibleExternalChange();
    client.setQueryData(["study-availability", previewUserA], snapshot.weekly);
    assert.equal(state.stale(result), true);
  } finally {
    stop();
    client.clear();
  }
});
test("separate users keep separate revision boundaries while the old user's request finishes", async () => {
  const a = tracking(),
    b = tracking(),
    pendingA = deferred(),
    client = new QueryClient();
  const stop = observePlanningChanges(client, previewUserB, b.tracker.markSourceChanged);
  try {
    const old = a.tracker.generate(() => pendingA.promise);
    const current = await b.tracker.generate(async () => ({ userId: previewUserB }));
    client.setQueryData(["study-tasks", previewUserA, uid(2, 1)], []);
    a.tracker.markSourceChanged();
    pendingA.resolve({ userId: previewUserA });
    await old;
    assert.equal(current.preview.userId, previewUserB);
    assert.equal(b.stale(current), false);
  } finally {
    stop();
    client.clear();
  }
});
test("presence listeners unsubscribe and hidden-page events do not report an external return", () => {
  const state = tracking(),
    events = presence(state.tracker);
  events.visible("hidden");
  assert.equal(state.revision, 0);
  events.stop();
  events.visible("visible");
  events.focus();
  assert.equal(state.revision, 0);
});
