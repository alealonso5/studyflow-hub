// Render the real TSX components using the existing Vite config. No HTTP/DB requests.
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let server, ExamsManager, TopicsManager;
const previousUrl = process.env.VITE_SUPABASE_URL;
const previousKey = process.env.VITE_SUPABASE_ANON_KEY;
const userId = "10000000-0000-4000-8000-000000000001";
const subjectId = "20000000-0000-4000-8000-000000000001";

before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  const { createServer } = await import("vite");
  server = await createServer({ server: { middlewareMode: true }, logLevel: "error" });
  ({ ExamsManager } = await server.ssrLoadModule("/src/features/exams/ExamsManager.tsx"));
  ({ TopicsManager } = await server.ssrLoadModule(
    "/src/features/subject-topics/TopicsManager.tsx",
  ));
});

after(async () => {
  if (server) await server.close();
  for (const [key, value] of [
    ["VITE_SUPABASE_URL", previousUrl],
    ["VITE_SUPABASE_ANON_KEY", previousKey],
  ]) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function render(Component, kind, state = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } },
  });
  const queryKey = kind === "exams" ? ["exams", userId] : ["subject-topics", userId, subjectId];
  if (state.data) client.setQueryData(queryKey, state.data);
  if (state.error)
    client
      .getQueryCache()
      .build(client, { queryKey })
      .setState({ status: "error", error: new Error(state.error) });
  try {
    return renderToStaticMarkup(
      createElement(
        QueryClientProvider,
        { client },
        createElement(Component, {
          userId,
          subjectId,
          today: "2026-10-20",
          busy: Boolean(state.busy),
        }),
      ),
    );
  } finally {
    client.clear();
  }
}

test("real exam UI renders ordered upcoming/past records, today status and escaped descriptions", () => {
  const html = render(ExamsManager, "exams", {
    data: [
      {
        id: "later",
        subject_id: subjectId,
        user_id: userId,
        name: "Final",
        exam_date: "2026-11-01",
        description: null,
      },
      {
        id: "past",
        subject_id: subjectId,
        user_id: userId,
        name: "Pasado de prueba",
        exam_date: "2026-10-19",
        description: null,
      },
      {
        id: "today",
        subject_id: subjectId,
        user_id: userId,
        name: "Examen de hoy",
        exam_date: "2026-10-20",
        description: "<script>unsafe</script>",
      },
      {
        id: "other",
        subject_id: subjectId,
        user_id: "other-user",
        name: "PRIVATE_OTHER_USER",
        exam_date: "2026-10-20",
      },
    ],
  });
  assert.ok(html.indexOf("Examen de hoy") < html.indexOf("Final"));
  assert.match(html, /Hoy/);
  assert.match(html, /Pasados/);
  assert.match(html, /&lt;script&gt;unsafe&lt;\/script&gt;/);
  assert.ok(!html.includes("PRIVATE_OTHER_USER"));
  assert.match(html, /Eliminar examen/);
});

test("real topic UI displays independent ratings, unknown mastery and boundary move controls", () => {
  const html = render(TopicsManager, "topics", {
    data: [
      {
        id: "b",
        subject_id: subjectId,
        user_id: userId,
        title: "Segundo tema",
        position: 5,
        difficulty: 4,
        importance: 1,
        mastery_level: 5,
      },
      {
        id: "a",
        subject_id: subjectId,
        user_id: userId,
        title: "Primer tema",
        position: 0,
        difficulty: 2,
        importance: 5,
        mastery_level: null,
      },
    ],
  });
  assert.ok(html.indexOf("Primer tema") < html.indexOf("Segundo tema"));
  assert.match(html, /Sin evaluar/);
  assert.match(html, /Dificultad:/);
  assert.match(html, /Importancia:/);
  assert.match(html, /Dominio:/);
  assert.match(html, /aria-label="Subir tema Primer tema"[^>]*disabled/);
  assert.match(html, /aria-label="Bajar tema Segundo tema"[^>]*disabled/);
});

test("both actual managers provide useful empty states and create actions", () => {
  assert.match(render(ExamsManager, "exams", { data: [] }), /No hay exámenes todavía/);
  assert.match(render(TopicsManager, "topics", { data: [] }), /El temario está vacío/);
  assert.match(render(ExamsManager, "exams", { data: [] }), /Nuevo examen/);
  assert.match(render(TopicsManager, "topics", { data: [] }), /Nuevo tema/);
});

test("actual managers expose loading and errors with retry rather than treating errors as empty lists", () => {
  assert.match(render(ExamsManager, "exams"), /Cargando datos/);
  assert.match(render(TopicsManager, "topics"), /Cargando datos/);
  const html = render(ExamsManager, "exams", { error: "Supabase: permission denied" });
  assert.match(html, /Supabase: permission denied/);
  assert.match(html, /Reintentar/);
  assert.ok(!html.includes("No hay exámenes todavía"));
});

test("pending writes disable create and movement actions in the rendered UI", () => {
  assert.match(
    render(ExamsManager, "exams", { data: [], busy: true }),
    /disabled[^>]*><svg[\s\S]*Nuevo examen/,
  );
  assert.match(
    render(TopicsManager, "topics", { data: [], busy: true }),
    /disabled[^>]*><svg[\s\S]*Nuevo tema/,
  );
});
