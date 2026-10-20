// Opt-in integration check. Never run this against the application's current project.
// Uses two manually created, confirmed, otherwise empty TEST accounts; leaves fixtures.
import "../tests/support/planner-api-loader.mjs";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { setSupabaseTestClient } from "../tests/support/supabase-client.stub.mjs";

const tables = [
  "exams",
  "subject_topics",
  "study_tasks",
  "study_availability",
  "availability_overrides",
];

function required(name) {
  if (!process.env[name]) throw new Error(`Falta ${name}. Consulta docs/supabase-validation.md.`);
  return process.env[name];
}

function checked(result, stage) {
  if (result.error) throw new Error(`${stage}: ${result.error.code ?? "error de Supabase"}`);
  return result.data;
}

async function main() {
  const confirmation = process.argv.indexOf("--confirm-test-project");
  const ref = confirmation === -1 ? "" : process.argv[confirmation + 1];
  if (!ref || !/^[a-z0-9]+$/.test(ref)) {
    throw new Error(
      "Indica --confirm-test-project REFERENCIA_DEL_PROYECTO_DE_PRUEBAS. No se ha conectado.",
    );
  }
  const url = new URL(required("PLANNER_TEST_SUPABASE_URL"));
  if (url.protocol !== "https:" || url.hostname !== `${ref}.supabase.co` || url.pathname !== "/") {
    throw new Error("La URL no coincide con la referencia confirmada de Supabase de pruebas.");
  }
  // Refuse the configured application project, even if someone confirms it by mistake.
  if (existsSync(".env.local")) {
    const current = readFileSync(".env.local", "utf8").match(
      /^\s*VITE_SUPABASE_URL\s*=\s*["']?([^\s"'#]+)/m,
    )?.[1];
    if (current && new URL(current).hostname === url.hostname) {
      throw new Error("El proyecto coincide con .env.local. Usa un proyecto de pruebas separado.");
    }
  }
  const key = required("PLANNER_TEST_SUPABASE_PUBLIC_KEY");
  if (!key.startsWith("sb_publishable_")) {
    let role;
    try {
      role = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role;
    } catch {
      /* invalid key */
    }
    if (role !== "anon")
      throw new Error("Utiliza una clave publishable/anon, nunca secret/service_role.");
  }
  const credentials = ["A", "B"].map((user) => ({
    email: required(`PLANNER_TEST_USER_${user}_EMAIL`),
    password: required(`PLANNER_TEST_USER_${user}_PASSWORD`),
  }));
  if (credentials[0].email.toLowerCase() === credentials[1].email.toLowerCase()) {
    throw new Error("A y B deben ser dos cuentas distintas.");
  }
  const clients = credentials.map(() =>
    createClient(url.href, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    }),
  );
  const users = [];
  for (let index = 0; index < clients.length; index += 1) {
    const data = checked(
      await clients[index].auth.signInWithPassword(credentials[index]),
      `Login ${index === 0 ? "A" : "B"}`,
    );
    users.push(data.user);
  }
  assert.notEqual(users[0].id, users[1].id);
  // Avoid overwriting weekly settings or fixtures left by an earlier interrupted run.
  for (const client of clients) {
    for (const table of ["subjects", "documents", ...tables]) {
      const data = checked(await client.from(table).select("id").limit(1), `Preparacion ${table}`);
      if (data.length)
        throw new Error("Usa dos cuentas de pruebas nuevas y vacias; no se ha borrado nada.");
    }
  }

  const subjects = await import("../src/features/subjects/subjects.api.ts");
  const exams = await import("../src/features/exams/exams.api.ts");
  const topics = await import("../src/features/subject-topics/subject-topics.api.ts");
  const tasks = await import("../src/features/study-tasks/study-tasks.api.ts");
  const availability = await import("../src/features/availability/availability.api.ts");
  const { getRemainingTaskMinutes } = await import("../src/features/study-tasks/helpers.ts");
  const { getAvailableMinutesForDate } = await import("../src/features/availability/helpers.ts");
  const runId = new Date().toISOString();
  const fixtures = [];
  for (let index = 0; index < clients.length; index += 1) {
    setSupabaseTestClient(clients[index]);
    const userId = users[index].id;
    const subject = await subjects.createSubject(userId, {
      name: `VALIDACION ${index === 0 ? "A" : "B"} ${runId}`,
      color: "#2563eb",
      difficulty: 3,
      progress: 0,
      next_exam_date: "2026-10-25",
      estimated_hours: null,
    });
    const exam = await exams.createExam(userId, {
      subject_id: subject.id,
      name: "Parcial",
      exam_date: "2026-10-22",
    });
    await exams.createExam(userId, {
      subject_id: subject.id,
      name: "Final",
      exam_date: "2026-11-15",
    });
    const topic = await topics.createSubjectTopic(userId, {
      subject_id: subject.id,
      title: "Tema de prueba",
    });
    const task = await tasks.createStudyTask(userId, {
      subject_id: subject.id,
      title: "Tarea sin tema",
      estimated_minutes: 90,
      completed_minutes: 35,
      status: "in_progress",
    });
    assert.equal(task.topic_id, null);
    assert.equal(task.exam_id, null);
    assert.equal(getRemainingTaskMinutes(task), 55);
    const linked = await tasks.updateStudyTask(userId, task.id, {
      topic_id: topic.id,
      exam_id: exam.id,
    });
    assert.equal(linked.topic_id, topic.id);
    await exams.updateExam(userId, exam.id, { description: "API validada" });
    await topics.updateSubjectTopic(userId, topic.id, { mastery_level: 2 });
    await availability.setStudyAvailability(userId, { iso_weekday: 1, available_minutes: 120 });
    await availability.setAvailabilityOverride(userId, {
      availability_date: "2026-10-19",
      available_minutes: 60,
    });
    await availability.setAvailabilityOverride(userId, {
      availability_date: "2026-10-19",
      available_minutes: 0,
    });
    const weekly = await availability.getStudyAvailability(userId);
    const overrides = await availability.getAvailabilityOverrides(
      userId,
      "2026-10-19",
      "2026-10-25",
    );
    assert.equal(overrides.length, 1);
    assert.equal(getAvailableMinutesForDate("2026-10-19", weekly, overrides), 0);
    assert.equal(getAvailableMinutesForDate("2026-10-26", weekly, overrides), 120);
    assert.equal((await exams.getExams(userId, subject.id)).length, 2);
    assert.equal((await topics.getSubjectTopics(userId, subject.id)).length, 1);
    assert.equal((await tasks.getStudyTasks(userId, subject.id)).length, 1);
    assert.equal((await subjects.getSubjects(userId))[0].next_exam_date, "2026-10-25");
    fixtures.push({ subject, exam, topic, task });
  }

  // Same-owner, wrong-subject links must fail as well as cross-owner links.
  setSupabaseTestClient(clients[0]);
  const secondSubject = await subjects.createSubject(users[0].id, {
    name: `VALIDACION A segunda ${runId}`,
    color: "#2563eb",
    difficulty: 3,
    progress: 0,
    next_exam_date: null,
    estimated_hours: null,
  });
  const secondTopic = await topics.createSubjectTopic(users[0].id, {
    subject_id: secondSubject.id,
    title: "Otro tema",
  });
  const secondExam = await exams.createExam(users[0].id, {
    subject_id: secondSubject.id,
    name: "Otro examen",
    exam_date: "2026-12-01",
  });
  for (const patch of [
    { topic_id: secondTopic.id },
    { exam_id: secondExam.id },
    { topic_id: fixtures[1].topic.id },
    { exam_id: fixtures[1].exam.id },
  ]) {
    await assert.rejects(
      tasks.updateStudyTask(users[0].id, fixtures[0].task.id, patch),
      /Supabase:/,
    );
    // The API wraps the message, so also verify the exact DB error with the SDK.
    // A timeout/permission error must not masquerade as successful FK validation.
    const result = await clients[0]
      .from("study_tasks")
      .update(patch)
      .eq("id", fixtures[0].task.id)
      .eq("user_id", users[0].id)
      .select("id");
    assert.equal(result.error?.code, "23503", "La relacion invalida debe fallar por FK");
  }
  const unchangedTask = (await tasks.getStudyTasks(users[0].id, fixtures[0].subject.id)).find(
    (task) => task.id === fixtures[0].task.id,
  );
  assert.equal(unchangedTask?.topic_id, fixtures[0].topic.id);
  assert.equal(unchangedTask?.exam_id, fixtures[0].exam.id);

  // Exercise the actual APIs and direct SDK calls in BOTH directions.
  for (let index = 0; index < clients.length; index += 1) {
    const client = clients[index];
    const own = users[index].id;
    const other = users[1 - index].id;
    const otherFixture = fixtures[1 - index];
    setSupabaseTestClient(client);
    assert.deepEqual(await exams.getExams(other), []);
    assert.deepEqual(await topics.getSubjectTopics(other, otherFixture.subject.id), []);
    assert.deepEqual(await tasks.getStudyTasks(other), []);
    assert.deepEqual(await availability.getStudyAvailability(other), []);
    assert.deepEqual(
      await availability.getAvailabilityOverrides(other, "2026-10-19", "2026-10-25"),
      [],
    );
    await assert.rejects(
      exams.updateExam(other, otherFixture.exam.id, { name: "No autorizado" }),
      /Supabase:/,
    );
    await assert.rejects(
      tasks.updateStudyTask(other, otherFixture.task.id, { title: "No autorizado" }),
      /Supabase:/,
    );
    for (const table of tables) {
      const rows = checked(await client.from(table).select("id,user_id"), `Lectura ${table}`);
      assert.ok(rows.length > 0 && rows.every((row) => row.user_id === own));
      const modified = checked(
        await client
          .from(table)
          .update({ updated_at: "2000-01-01T00:00:00Z" })
          .eq("user_id", other)
          .select("id"),
        `Aislamiento ${table}`,
      );
      assert.equal(modified.length, 0);
    }
    for (const [table, values] of [
      [
        "exams",
        { subject_id: otherFixture.subject.id, name: "Prohibido", exam_date: "2026-10-22" },
      ],
      ["subject_topics", { subject_id: otherFixture.subject.id, title: "Prohibido" }],
      [
        "study_tasks",
        { subject_id: otherFixture.subject.id, title: "Prohibido", estimated_minutes: 30 },
      ],
      ["study_availability", { iso_weekday: 2, available_minutes: 30 }],
      ["availability_overrides", { availability_date: "2026-10-20", available_minutes: 30 }],
    ]) {
      const result = await client.from(table).insert({ ...values, user_id: other });
      assert.equal(result.error?.code, "42501", `WITH CHECK: ${table}`);
    }
  }
  console.log(
    "PASS: APIs reales, fechas, disponibilidad y aislamiento A/B. No se han borrado registros.",
  );
  console.log(
    "Los datos VALIDACION quedan en las cuentas de pruebas para inspeccion. Este script no prueba Storage ni los borrados; usa la suite SQL para estos ultimos.",
  );
}

try {
  await main();
} catch (error) {
  console.error(`FAIL: ${error.message}`);
  console.error(
    "No se ha ejecutado ninguna limpieza. Si hay datos parciales, conservalos para diagnosticar y usa cuentas nuevas para otra ejecucion.",
  );
  process.exitCode = 1;
}
