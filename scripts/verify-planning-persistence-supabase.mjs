// Explicit opt-in HTTP verification. NEVER applies migrations or deletes fixtures.
// Requires reviewed migration 8 and TWO NEW, confirmed, completely empty TEST accounts.
// Concurrent HTTP requests exercise real PostgREST/DB RPCs; deterministic lock-hold
// tests still require the two SQL sessions documented in the phase guide.
import "../tests/support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { setSupabaseTestClient } from "../tests/support/supabase-client.stub.mjs";

export function validatePersistenceTestTarget(args, env, originalUrl) {
  const index = args.indexOf("--confirm-test-project");
  const ref = index < 0 ? "" : args[index + 1];
  if (!ref || !/^[a-z0-9]{10,40}$/.test(ref) || !args.includes("--allow-write-test-fixtures"))
    throw new Error("Confirma TEST y autoriza expresamente crear fixtures. No se ha conectado.");
  const url = new URL(env.PLANNER_TEST_SUPABASE_URL ?? "");
  if (
    url.protocol !== "https:" ||
    url.hostname !== ref + ".supabase.co" ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    url.port
  )
    throw new Error("La URL no coincide exactamente con TEST.");
  if (originalUrl && new URL(originalUrl).hostname === url.hostname)
    throw new Error("Se rechaza el proyecto configurado en .env.local.");
  const key = env.PLANNER_TEST_SUPABASE_PUBLIC_KEY ?? "";
  if (!key.startsWith("sb_publishable_")) {
    let claims;
    try {
      claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString());
    } catch {
      /* invalid */
    }
    if (claims?.role !== "anon" || claims?.ref !== ref)
      throw new Error("Utiliza la clave pública publishable/anon de TEST.");
  }
  const accounts = ["A", "B"].map((letter) => ({
    email: env["PLANNER_TEST_USER_" + letter + "_EMAIL"] ?? "",
    password: env["PLANNER_TEST_USER_" + letter + "_PASSWORD"] ?? "",
  }));
  if (
    accounts.some((a) => !a.email || !a.password) ||
    accounts[0].email.toLowerCase() === accounts[1].email.toLowerCase()
  )
    throw new Error("Se necesitan dos cuentas nuevas y distintas de TEST.");
  return { url: url.href, key, accounts };
}
function originalProjectUrl() {
  if (!existsSync(".env.local")) return undefined;
  const match = readFileSync(".env.local", "utf8").match(
    /^\s*VITE_SUPABASE_URL\s*=\s*["']?([^\s"'#]+)/m,
  );
  if (!match) throw new Error("No se ha podido comprobar el destino original. Detente.");
  return match[1];
}
function checked(response, stage) {
  if (response.error)
    throw new Error(stage + " [" + (response.error.code ?? "request_error") + "]");
  return response.data;
}
async function rejectsKind(action, kind) {
  await assert.rejects(action, (error) => error.kind === kind);
}
const asDraftBlocks = (detail) =>
  detail.blocks.map((b) => ({
    id: b.id,
    task_id: b.task_id,
    subject_id: b.subject_id,
    date: b.block_date,
    order: b.position,
    minutes: b.minutes,
  }));
export async function runPersistenceHttpCheck(args = process.argv.slice(2), env = process.env) {
  const target = validatePersistenceTestTarget(args, env, originalProjectUrl());
  const clients = target.accounts.map(() =>
    createClient(target.url, target.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
  );
  try {
    const users = [];
    for (let i = 0; i < 2; i++)
      users.push(
        checked(await clients[i].auth.signInWithPassword(target.accounts[i]), "Login").user,
      );
    assert.notEqual(users[0].id, users[1].id);
    // Preflight both accounts BEFORE ANY academic fixture write; preserves VALIDACION.
    for (let i = 0; i < 2; i++) {
      for (const table of [
        "subjects",
        "exams",
        "subject_topics",
        "study_tasks",
        "study_availability",
        "availability_overrides",
        "study_plans",
        "study_blocks",
      ]) {
        const response = await clients[i]
          .from(table)
          .select("id", { count: "exact", head: true })
          .eq("user_id", users[i].id);
        checked(response, "Comprobar cuenta vacía");
        if (response.count !== 0)
          throw new Error(
            "A y B deben estar completamente vacías. Conserva VALIDACION y usa cuentas nuevas.",
          );
      }
    }
    const api = await import("../src/features/planning/persistence/persistence.api.ts");
    const { generateWeeklyPlan } = await import("../src/features/planning/engine/index.ts");
    // Fixed civil Monday; test-only planned dates, never studied progress.
    const start = "2030-11-04";
    const tasks = [];
    for (let i = 0; i < 2; i++) {
      const client = clients[i],
        user = users[i];
      const subject = checked(
        await client
          .from("subjects")
          .insert({
            user_id: user.id,
            name: "PERSISTENCE-HTTP-TEST " + (i ? "B" : "A") + " " + Date.now(),
          })
          .select("id")
          .single(),
        "Crear asignatura",
      );
      const task = checked(
        await client
          .from("study_tasks")
          .insert({
            user_id: user.id,
            subject_id: subject.id,
            title: "Fixture HTTP de persistencia",
            estimated_minutes: 300,
            completed_minutes: 0,
          })
          .select("id")
          .single(),
        "Crear tarea",
      );
      tasks.push(task);
      checked(
        await client.from("study_availability").insert({
          user_id: user.id,
          iso_weekday: 1,
          available_minutes: 120,
        }),
        "Crear disponibilidad",
      );
    }
    setSupabaseTestClient(clients[0]);
    const sourceA = await api.getPlanningSourceSnapshot(start);
    const inputA = api.draftInputFromProposal(sourceA, generateWeeklyPlan(sourceA.input));
    let a = await api.saveStudyPlanDraft(inputA);
    const overlap = await api.saveStudyPlanDraft(inputA);
    assert.deepEqual(await api.getStudyPlan(a.plan.id), a);
    assert.equal(
      a.blocks.reduce((sum, b) => sum + b.minutes, 0),
      120,
    );

    setSupabaseTestClient(clients[1]);
    const sourceB = await api.getPlanningSourceSnapshot(start);
    const inputB = api.draftInputFromProposal(sourceB, generateWeeklyPlan(sourceB.input));
    const b = await api.saveStudyPlanDraft(inputB);
    await rejectsKind(api.getStudyPlan(a.plan.id), "not_found");
    await rejectsKind(api.saveStudyPlanDraft({ ...inputB, blocks: inputA.blocks }), "permission");
    assert.equal((await api.listStudyPlans()).plans.length, 1);
    const hidden = checked(
      await clients[1].from("study_plans").select("id").eq("id", a.plan.id),
      "RLS A/B",
    );
    assert.equal(hidden.length, 0);
    const denied = await clients[1]
      .from("study_plans")
      .update({ status: "accepted" })
      .eq("id", b.plan.id);
    assert.ok(denied.error);

    setSupabaseTestClient(clients[0]);
    await rejectsKind(api.getStudyPlan(b.plan.id), "not_found");
    const edits = await Promise.allSettled(
      [0, 1].map(() =>
        api.updateStudyPlanDraft({
          plan_id: a.plan.id,
          expected_revision: a.plan.revision,
          blocks: asDraftBlocks(a),
        }),
      ),
    );
    assert.equal(edits.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      edits.filter((r) => r.status === "rejected" && r.reason.kind === "revision_conflict").length,
      1,
    );
    a = edits.find((r) => r.status === "fulfilled").value;
    const accepts = await Promise.allSettled(
      [0, 1].map(() =>
        api.acceptStudyPlan({
          plan_id: a.plan.id,
          expected_revision: a.plan.revision,
        }),
      ),
    );
    assert.equal(accepts.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(
      accepts.filter((r) => r.status === "rejected" && r.reason.kind === "revision_conflict")
        .length,
      1,
    );
    a = accepts.find((r) => r.status === "fulfilled").value;
    assert.equal(a.plan.status, "accepted");
    await rejectsKind(
      api.updateStudyPlanDraft({
        plan_id: a.plan.id,
        expected_revision: a.plan.revision,
        blocks: [],
      }),
      "immutable_plan",
    );
    await rejectsKind(
      api.acceptStudyPlan({ plan_id: overlap.plan.id, expected_revision: 1 }),
      "overlap",
    );
    assert.deepEqual(await api.getPlanningSourceSnapshot(start), sourceA);

    setSupabaseTestClient(clients[1]);
    checked(
      await clients[1]
        .from("study_tasks")
        .update({ completed_minutes: 1 })
        .eq("user_id", users[1].id)
        .eq("id", tasks[1].id),
      "Cambiar SOLO fixture B",
    );
    await rejectsKind(
      api.acceptStudyPlan({ plan_id: b.plan.id, expected_revision: 1 }),
      "stale_source",
    );
    checked(
      await clients[1]
        .from("study_tasks")
        .update({ completed_minutes: 0 })
        .eq("user_id", users[1].id)
        .eq("id", tasks[1].id),
      "Restaurar SOLO fixture B",
    );
    const freshB = await api.getPlanningSourceSnapshot(start);
    const raceB = await api.saveStudyPlanDraft(
      api.draftInputFromProposal(freshB, generateWeeklyPlan(freshB.input)),
    );
    const race = await Promise.allSettled([
      api.acceptStudyPlan({ plan_id: raceB.plan.id, expected_revision: 1 }),
      clients[1]
        .from("study_tasks")
        .update({ completed_minutes: 1 })
        .eq("user_id", users[1].id)
        .eq("id", tasks[1].id)
        .then((result) => checked(result, "Carrera de fixture B")),
    ]);
    assert.equal(race[1].status, "fulfilled");
    if (race[0].status === "fulfilled") {
      const current = await api.getStudyPlan(raceB.plan.id);
      assert.equal(current.plan.status, "accepted");
      assert.equal(current.is_stale, true);
      assert.equal(
        current.plan.source_snapshot.tasks.find((t) => t.id === tasks[1].id).completed_minutes,
        0,
      );
    } else assert.equal(race[0].reason.kind, "stale_source");
    checked(
      await clients[1]
        .from("study_tasks")
        .update({ completed_minutes: 0 })
        .eq("user_id", users[1].id)
        .eq("id", tasks[1].id),
      "Restaurar fixture B tras carrera",
    );
    console.log(
      "PASS HTTP: persistencia, RLS A/B, revisiones concurrentes, aceptación y frescura.",
    );
    console.log(
      "Se conservan los fixtures PERSISTENCE-HTTP-TEST. No se han ejecutado migraciones ni borrados.",
    );
    console.log(
      "Los tiempos exactos de bloqueo y Repeatable Read requieren las pruebas de dos sesiones SQL de la guía.",
    );
  } finally {
    for (const client of clients) await client.auth.signOut();
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  runPersistenceHttpCheck().catch((error) => {
    // Never dump response objects, credentials, headers or connection strings.
    console.error("FAIL: " + (error.kind ?? error.code ?? error.message ?? "comprobación local"));
    process.exitCode = 1;
  });
