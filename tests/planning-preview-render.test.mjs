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
} from "./support/planning-preview-fixtures.mjs";
let server, PlanProposalView, PlanDayCard, PlanningPreview, generatePreview, AuthContext;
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
    const cards = html.match(/<li class="min-w-0[\s\S]*?<\/li>/g) ?? [];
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
      assert.ok(text(card).includes("Prioridad: " + score + "/100"));
      assert.ok(card.includes("Por qué se recomienda"));
      assert.ok(card.includes("border-left-color:" + subject.color));
      if (block.topic_id) assert.ok(card.includes("Tema: Matrices"));
    }
    const plain = text(html);
    assert.ok(plain.includes("Planificados" + day.allocated_minutes + " min"));
    assert.ok(
      plain.includes(
        "Disponibles" +
          (day.available_minutes === null ? "Sin definir" : day.available_minutes + " min"),
      ),
    );
    assert.ok(
      plain.includes(
        "Libres" +
          (day.unallocated_minutes === null ? "Sin definir" : day.unallocated_minutes + " min"),
      ),
    );
  }
});

test("weekly summary displays engine totals and coverage, never completed study progress", () => {
  const html = renderProposal(),
    plain = text(html);
  for (const value of [
    "Estudio pendiente270 min",
    "Planificado210 min",
    "Sin planificar60 min",
    "Capacidad conocida210 min",
    "Días sin definir2",
  ])
    assert.ok(plain.includes(value), value);
  assert.match(html, /78% planificado/);
  assert.match(html, /aria-valuenow="78"/);
  assert.match(html, /no tiempo realmente estudiado/);
  assert.match(html, /Propuesta temporal · No guardada/);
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
  assert.match(exception, /cero minutos/);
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
  assert.match(html, /no ha asignado tareas/);
});

test("warnings retain original important messages and pending work exact minutes and names", () => {
  const preview = generatePreview(snapshotFromDatabase());
  const html = renderProposal(preview);
  for (const warning of preview.proposal.warnings.filter((w) => w.severity === "warning"))
    assert.ok(text(html).includes(warning.message), warning.message);
  assert.match(html, /Advertencias importantes/);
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
  assert.match(html, /disabled[^>]*>Regenerar propuesta/);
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
