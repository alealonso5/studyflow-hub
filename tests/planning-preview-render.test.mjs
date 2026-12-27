// Real TSX through Vite; local fixtures only, no remote Auth or database.
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  snapshotFromDatabase,
  previewDatabase,
  previewUserA,
  previewUserB,
} from "./support/planning-preview-fixtures.mjs";
let server, PlanProposalView, PlanDayCard, PlanningPreview, generatePreview, AuthContext;
let PlanDetail, PlanListItem, PlansListState;
const original = [process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY];
before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  const { createServer } = await import("vite");
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    logLevel: "error",
    plugins: [
      {
        name: "planning-preview-render-client",
        enforce: "pre",
        load(id) {
          if (id.replaceAll("\\", "/").endsWith("/src/lib/supabase/client.ts"))
            return 'export const isSupabaseConfigured=true; export function getSupabaseClient(){throw new Error("No requests allowed in static tests");}';
        },
      },
    ],
  });
  ({ PlanProposalView } = await server.ssrLoadModule(
    "/src/features/planning/preview/PlanProposalView.tsx",
  ));
  ({ PlanDayCard } = await server.ssrLoadModule("/src/features/planning/preview/PlanDayCard.tsx"));
  ({ PlanningPreview } = await server.ssrLoadModule(
    "/src/features/planning/preview/PlanningPreview.tsx",
  ));
  ({ PlanDetail, PlanListItem, PlansListState } = await server.ssrLoadModule(
    "/src/features/planning/preview/MyStudyPlans.tsx",
  ));
  ({ generatePreview } = await server.ssrLoadModule(
    "/src/features/planning/preview/preview-data.ts",
  ));
  ({ AuthContext } = await server.ssrLoadModule("/src/features/auth/auth.context.ts"));
});
after(async () => {
  if (server) await server.close();
  for (const [index, key] of ["VITE_SUPABASE_URL", "VITE_SUPABASE_ANON_KEY"].entries())
    if (original[index] === undefined) delete process.env[key];
    else process.env[key] = original[index];
});
function render(Component, props = {}, auth) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  try {
    let node = createElement(Component, props);
    if (auth)
      node = createElement(
        AuthContext.Provider,
        {
          value: {
            user: null,
            session: null,
            loading: false,
            error: null,
            signIn: async () => {},
            signOut: async () => {},
            ...auth,
          },
        },
        node,
      );
    return renderToStaticMarkup(createElement(QueryClientProvider, { client }, node));
  } finally {
    client.clear();
  }
}
function renderProposal(preview = generatePreview(snapshotFromDatabase()), props = {}) {
  return render(PlanProposalView, {
    preview,
    stale: false,
    busy: false,
    onRegenerate() {},
    onConfigureAvailability() {},
    ...props,
  });
}
const text = (html) => html.replace(/<[^>]+>/g, "");

test("proposal renders exactly seven civil days in engine order, without internal IDs", () => {
  const preview = generatePreview(snapshotFromDatabase());
  const html = renderProposal(preview);
  assert.equal((html.match(/<article /g) ?? []).length, 7);
  let last = -1;
  for (const day of preview.proposal.days) {
    const position = html.indexOf('dateTime="' + day.date + '"');
    assert.ok(position > last);
    last = position;
  }
  assert.match(html, /Lunes/);
  assert.match(html, /Domingo/);
  assert.doesNotMatch(html, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
});

test("daily cards preserve every block's task, subject, topic, order, minutes and priority", () => {
  const preview = generatePreview(snapshotFromDatabase());
  for (const day of preview.proposal.days) {
    const html = render(PlanDayCard, { day, snapshot: preview.snapshot });
    const cards = html.split('data-planning-block="true"').slice(1);
    assert.equal(cards.length, day.blocks.length);
    for (const [index, block] of day.blocks.entries()) {
      const card = cards[index];
      const task = preview.snapshot.tasks.find((row) => row.id === block.task_id);
      const subject = preview.snapshot.subjects.find((row) => row.id === block.subject_id);
      assert.ok(card.includes(task.title));
      assert.ok(card.includes(subject.name));
      assert.ok(card.includes(block.minutes + " min"));
      const score = new Intl.NumberFormat("es", { maximumFractionDigits: 6 }).format(
        block.priority.score,
      );
      assert.ok(text(card).includes("Puntuación exacta: " + score + "/100"));
      assert.match(card, /aria-label="Prioridad (alta|media|baja)"/);
      assert.ok(card.includes("¿Por qué esta tarea?"));
      assert.ok(card.includes("border-left-color:" + subject.color));
      if (block.topic_id) assert.ok(text(card).includes("Tema: Matrices"));
    }
    const plain = text(html);
    assert.ok(plain.includes("Planificados: " + day.allocated_minutes + " min"));
    assert.ok(
      plain.includes(
        "Disponibles: " +
          (day.available_minutes === null ? "Sin definir" : day.available_minutes + " min"),
      ),
    );
    assert.ok(
      plain.includes(
        "Libres: " +
          (day.unallocated_minutes === null ? "Sin definir" : day.unallocated_minutes + " min"),
      ),
    );
  }
});

test("weekly summary displays engine totals and coverage, never completed study progress", () => {
  const html = renderProposal(),
    plain = text(html);
  for (const value of [
    "Trabajo pendiente",
    "Planificado",
    "Sin planificar",
    "Capacidad conocida",
    "2 días sin definir",
  ])
    assert.ok(plain.includes(value), value);
  assert.match(html, /aria-label="210 minutos planificado"/);
  assert.match(html, /aria-label="270 minutos trabajo pendiente"/);
  assert.match(html, /aria-label="60 minutos sin planificar"/);
  assert.match(html, /aria-label="210 minutos de capacidad"/);
  assert.match(plain, /78% de cobertura/);
  assert.match(html, /aria-valuenow="78"/);
  assert.match(html, /Planificado, no estudiado/);
  assert.match(html, /Propuesta · Borrador sin guardar/);
  assert.match(html, /Guardar borrador/);
  assert.doesNotMatch(html, />Aceptar|>Aprobar|>Editar bloque|>Completar/);
});

test("zero exception, unknown day and positive unused time have distinct states", () => {
  const preview = generatePreview(snapshotFromDatabase());
  const exception = render(PlanDayCard, {
    day: preview.proposal.days[2],
    snapshot: preview.snapshot,
  });
  assert.match(exception, /Sin estudio/);
  assert.match(exception, /Disponibilidad de una excepción/);
  assert.match(text(exception), /Disponibles: 0 min/);
  const unknown = render(PlanDayCard, {
    day: preview.proposal.days[3],
    snapshot: preview.snapshot,
  });
  assert.match(unknown, /Sin disponibilidad configurada/);
  assert.match(unknown, /No se ha supuesto tiempo libre/);
  const empty = snapshotFromDatabase();
  empty.tasks = [];
  const free = generatePreview(empty);
  const html = render(PlanDayCard, { day: free.proposal.days[0], snapshot: free.snapshot });
  assert.match(html, /Tiempo disponible/);
  assert.match(html, /Sin estudio programado/);
});

test("warnings retain original important messages and pending work exact minutes and names", () => {
  const preview = generatePreview(snapshotFromDatabase());
  const html = renderProposal(preview);
  for (const warning of preview.proposal.warnings.filter((w) => w.severity === "warning"))
    assert.ok(text(html).includes(warning.message), warning.message);
  assert.match(html, /Cosas que revisar/);
  assert.match(html, /Información adicional/);
  assert.match(html, /Trabajo que queda sin planificar/);
  for (const work of preview.proposal.unplanned) {
    assert.ok(html.includes(work.unplanned_minutes + " min sin planificar"));
    assert.ok(html.includes(preview.snapshot.tasks.find((task) => task.id === work.task_id).title));
  }
});

test("empty subjects, empty tasks and absent availability show guidance without invented data", () => {
  const snapshot = snapshotFromDatabase();
  snapshot.subjects = [];
  snapshot.tasks = [];
  snapshot.exams = [];
  snapshot.topics = [];
  let html = renderProposal(generatePreview(snapshot));
  assert.match(html, /Todavía no tienes asignaturas/);
  snapshot.subjects = snapshotFromDatabase().subjects;
  html = renderProposal(generatePreview(snapshot));
  assert.match(html, /Todavía no tienes tareas de estudio/);
  const noTime = snapshotFromDatabase();
  noTime.weekly = [];
  noTime.overrides = [];
  html = renderProposal(generatePreview(noTime));
  assert.match(html, /No hay minutos disponibles/);
  assert.equal((html.match(/Sin disponibilidad configurada/g) ?? []).length, 7);
});

test("stale proposals remain explicitly labelled with their original dates and can be regenerated", () => {
  const html = renderProposal(undefined, { stale: true, busy: true });
  assert.match(html, /Esta propuesta puede estar desactualizada/);
  assert.match(html, /estas tarjetas conservan el resultado anterior/);
  assert.match(html, /disabled[^>]*>[\s\S]*?Regenerar propuesta/);
  assert.match(html, /dateTime="2026-11-02"/);
});

test("authentication gates loading, anonymous and session errors before mounting generation", () => {
  assert.match(render(PlanningPreview, {}, { loading: true }), /Cargando datos/);
  const anonymous = render(PlanningPreview, {}, {});
  assert.match(anonymous, /Inicia sesión para generar tu plan/);
  assert.match(anonymous, /href="\/login"/);
  assert.doesNotMatch(anonymous, /planning-start-date/);
  const failed = render(PlanningPreview, {}, { error: "private raw session error" });
  assert.match(failed, /No se pudo comprobar tu sesión/);
  assert.doesNotMatch(failed, /private raw session error|planning-start-date/);
});

test("authenticated initial screen preserves availability and never automatically generates a proposal", () => {
  const html = render(PlanningPreview, {}, { user: { id: previewUserA } });
  assert.match(html, /Mi plan de estudio/);
  assert.match(html, /type="date"/);
  assert.match(html, /Generar mi plan/);
  assert.match(html, /Tu próxima semana empieza aquí/);
  assert.match(html, /Configurar disponibilidad/);
  assert.match(html, /Tu disponibilidad/);
  assert.match(html, /Semana habitual/);
  assert.match(html, /Excepciones/);
  assert.match(html, /Cargando datos/);
  assert.doesNotMatch(html, /<article |Propuesta semanal generada/);
});

test("explanations are closed native disclosures with exact priority, factors and original engine reasoning", () => {
  const preview = generatePreview(snapshotFromDatabase());
  const html = render(PlanDayCard, { day: preview.proposal.days[0], snapshot: preview.snapshot });
  assert.match(html, /<details class="group\/why/);
  assert.doesNotMatch(html, /<details[^>]*\sopen(?:=|>)/);
  for (const block of preview.proposal.days[0].blocks) {
    const score = new Intl.NumberFormat("es", { maximumFractionDigits: 6 }).format(
      block.priority.score,
    );
    assert.ok(text(html).includes("Puntuación exacta: " + score + "/100"));
    for (const message of block.explanation) assert.ok(text(html).includes(message));
  }
  assert.match(html, /Factores de la recomendación/);
  assert.match(html, /sin datos, no se utiliza/);
});
test("review groups expose the past-exam task's real remaining work and retain original critical codes", () => {
  const snapshot = snapshotFromDatabase();
  snapshot.exams[0].exam_date = "2026-11-01";
  snapshot.tasks[0].estimated_minutes = 85;
  const preview = generatePreview(snapshot),
    html = renderProposal(preview);
  assert.match(html, /Examen alcanzado al iniciar la semana/);
  assert.match(html, /55 min sin planificar/);
  for (const warning of preview.proposal.warnings) assert.ok(text(html).includes(warning.message));
  assert.equal((html.match(/>EXAM_ALREADY_REACHED<\/code>/g) || []).length, 1);
  assert.match(html, /href="\/asignaturas"/);
  assert.match(html, /href="#planning-review"/);
});
test("encoded labels display as safe React text and never become executable HTML", () => {
  const snapshot = snapshotFromDatabase();
  snapshot.subjects[0].name = "&#x45;spañol &amp; literatura";
  snapshot.tasks[0].title = "Repasar&#x20;&lt;img src=x onerror=alert(1)&gt;";
  const html = renderProposal(generatePreview(snapshot));
  assert.match(html, /Español &amp; literatura/);
  assert.match(html, /Repasar &lt;img/);
  assert.doesNotMatch(html, /&amp;#x20;|&amp;#x45;|<img[ >]|<script[ >]/);
});
test("rendering a new owner's proposal cannot reuse the previous owner's labels", () => {
  const db = previewDatabase();
  const a = renderProposal(generatePreview(snapshotFromDatabase(db, previewUserA)));
  const b = renderProposal(generatePreview(snapshotFromDatabase(db, previewUserB)));
  assert.match(a, /Repasar matrices/);
  assert.doesNotMatch(a, /Tarea privada de B/);
  assert.match(b, /Tarea privada de B/);
  assert.doesNotMatch(b, /Repasar matrices|Preparar ensayo/);
});
test("a completed workload and a zero-capacity week remain distinct without invented blocks", () => {
  const done = snapshotFromDatabase();
  for (const task of done.tasks) task.status = "completed";
  const completed = renderProposal(generatePreview(done));
  assert.match(completed, /Semana sin estudio pendiente/);
  assert.doesNotMatch(completed, /data-planning-block="true"/);
  const zero = snapshotFromDatabase();
  zero.weekly = Array.from({ length: 7 }, (_, index) => ({
    id: "zero" + index,
    user_id: previewUserA,
    iso_weekday: index + 1,
    available_minutes: 0,
  }));
  zero.overrides = [];
  const html = renderProposal(generatePreview(zero));
  assert.match(html, /No hay minutos disponibles/);
  assert.equal((html.match(/Sin estudio<span/g) || []).length, 7);
  assert.doesNotMatch(html, /data-planning-block="true"/);
});

test("saved plan items distinguish drafts and accepted plans and show their date ranges", () => {
  const draft = render(PlanListItem, {
    plan: {
      id: "80000000-0000-4000-8000-000000000001",
      start_date: "2026-11-02",
      end_date: "2026-11-08",
      status: "draft",
    },
    selected: false,
    onSelect() {},
  });
  const accepted = render(PlanListItem, {
    plan: {
      id: "80000000-0000-4000-8000-000000000002",
      start_date: "2026-11-09",
      end_date: "2026-11-15",
      status: "accepted",
    },
    selected: true,
    onSelect() {},
  });
  assert.match(draft, />Borrador</);
  assert.match(accepted, />Aceptado</);
  assert.match(draft, /2 nov 2026/);
  assert.match(accepted, /15 nov 2026/);
  assert.doesNotMatch(draft + accepted, /80000000-0000-4000-8000/);
});

test("saved plan detail preserves seven days, exact block labels and minutes without UUIDs", () => {
  const planId = "80000000-0000-4000-8000-000000000003";
  const firstBlockId = "80000000-0000-4000-8000-000000000004";
  const detail = {
    plan: {
      id: planId,
      user_id: previewUserA,
      start_date: "2026-11-02",
      end_date: "2026-11-08",
      engine_version: "weekly-v1",
      status: "draft",
      revision: 1,
      source_revision: "7",
      source_snapshot: {},
      max_block_minutes: 60,
      policy: { max_block_minutes: 60, deadline_inclusive: true, exam_day_excluded: true },
      created_at: "2026-11-01T10:00:00Z",
      updated_at: "2026-11-01T10:00:00Z",
      accepted_at: null,
    },
    blocks: [
      {
        id: firstBlockId,
        plan_id: planId,
        user_id: previewUserA,
        task_id: null,
        subject_id: null,
        block_date: "2026-11-02",
        position: 1,
        minutes: 45,
        task_title: "Repasar matrices",
        subject_name: "Álgebra",
        subject_color: "#2563eb",
        origin: "proposed",
        priority_score: 80,
        selection_reason: "priority",
        explanation: [],
        created_at: "2026-11-01T10:00:00Z",
        updated_at: "2026-11-01T10:00:00Z",
      },
    ],
    current_source_revision: "7",
    is_stale: false,
  };
  const html = render(PlanDetail, { detail, onBack() {} });
  assert.equal((html.match(/<article /g) ?? []).length, 7);
  assert.match(html, /Repasar matrices/);
  assert.match(html, /Álgebra/);
  assert.match(html, /45 min/);
  assert.doesNotMatch(html, /80000000-0000-4000-8000/);
});

test("saved plan list shows loading, empty and recoverable error states", () => {
  const loading = render(PlansListState, {
    loading: true,
    error: null,
    empty: false,
    onRetry() {},
  });
  const empty = render(PlansListState, {
    loading: false,
    error: null,
    empty: true,
    onRetry() {},
  });
  const failed = render(PlansListState, {
    loading: false,
    error: new Error("No se pudo conectar."),
    empty: false,
    onRetry() {},
  });
  assert.match(loading, /Cargando tus planes/);
  assert.match(empty, /Todavía no has guardado ningún plan/);
  assert.match(failed, /No se pudo conectar/);
  assert.match(failed, /Volver a cargar/);
});
