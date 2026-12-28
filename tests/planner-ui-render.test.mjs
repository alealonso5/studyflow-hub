// Render the real TSX components using the existing Vite config. No HTTP/DB requests.
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let server, ExamsManager, TopicsManager, TasksManager, TaskForm, PlanDetail, PlanListItem;
const previousUrl = process.env.VITE_SUPABASE_URL;
const previousKey = process.env.VITE_SUPABASE_ANON_KEY;
const userId = "10000000-0000-4000-8000-000000000001";
const subjectId = "20000000-0000-4000-8000-000000000001";

before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  const { createServer } = await import("vite");
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    logLevel: "error",
  });
  ({ ExamsManager } = await server.ssrLoadModule("/src/features/exams/ExamsManager.tsx"));
  ({ TopicsManager } = await server.ssrLoadModule(
    "/src/features/subject-topics/TopicsManager.tsx",
  ));
  ({ TasksManager } = await server.ssrLoadModule("/src/features/study-tasks/TasksManager.tsx"));
  ({ TaskForm } = await server.ssrLoadModule("/src/features/study-tasks/TaskForm.tsx"));
  ({ PlanDetail, PlanListItem } = await server.ssrLoadModule(
    "/src/features/planning/preview/MyStudyPlans.tsx",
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
  const queryKey =
    kind === "exams"
      ? ["exams", userId]
      : kind === "tasks"
        ? ["study-tasks", userId, subjectId]
        : ["subject-topics", userId, subjectId];
  if (kind === "tasks") {
    client.setQueryData(["exams", userId], []);
    client.setQueryData(["subject-topics", userId, subjectId], []);
  }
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
          subjectName: "Asignatura de prueba",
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

test("real task UI shows independent estimate/completed/remaining values and escaped titles", () => {
  const task = {
    id: "task1",
    subject_id: subjectId,
    user_id: userId,
    title: "<script>repaso</script>",
    estimated_minutes: 90,
    completed_minutes: 35,
    importance: 4,
    deadline: null,
    topic_id: null,
    exam_id: null,
    status: "in_progress",
    created_at: "2026-10-20",
  };
  const html = render(TasksManager, "tasks", {
    data: [
      task,
      { ...task, id: "other-user", user_id: "other", title: "PRIVATE_USER" },
      { ...task, id: "other-subject", subject_id: "other", title: "PRIVATE_SUBJECT" },
    ],
  });
  for (const text of [
    "90 min",
    "35 min",
    "55 min",
    "En progreso",
    "Sin tema",
    "Sin examen",
    "Sin fecha",
    "Importancia:",
    "&lt;script&gt;repaso&lt;/script&gt;",
  ])
    assert.ok(html.includes(text), text);
  assert.match(html, /aria-valuenow="39"/);
  assert.ok(!html.includes("PRIVATE_USER") && !html.includes("PRIVATE_SUBJECT"));
});

test("real task UI renders terminal states and overtime with zero remaining without fabricating work", () => {
  for (const [status, completed] of [
    ["completed", 35],
    ["cancelled", 35],
    ["in_progress", 120],
  ]) {
    const html = render(TasksManager, "tasks", {
      data: [
        {
          id: "t",
          subject_id: subjectId,
          user_id: userId,
          title: "Repaso",
          estimated_minutes: 90,
          completed_minutes: completed,
          importance: 3,
          deadline: null,
          topic_id: null,
          exam_id: null,
          status,
          created_at: "2026-10-20",
        },
      ],
    });
    assert.ok(html.includes(`${completed} min`));
    assert.match(html, /Pendientes<\/dt><dd[^>]*>0 min/);
    if (completed > 90) assert.match(html, /Has superado la estimación/);
  }
});

test("real task manager distinguishes empty/loading/error states and locks writes", () => {
  assert.match(render(TasksManager, "tasks", { data: [] }), /Todavía no hay tareas/);
  assert.match(render(TasksManager, "tasks"), /Cargando datos/);
  const error = render(TasksManager, "tasks", { error: "TEST connection failure" });
  assert.match(error, /TEST connection failure/);
  assert.match(error, /Reintentar/);
  assert.ok(!error.includes("Todavía no hay tareas"));
  assert.match(
    render(TasksManager, "tasks", { data: [], busy: true }),
    /disabled[^>]*><svg[\s\S]*Nueva tarea/,
  );
});

function renderTaskForm(overrides = {}) {
  return renderToStaticMarkup(
    createElement(TaskForm, {
      values: {
        title: "Repaso",
        estimated_minutes: "90",
        completed_minutes: "35",
        importance: "3",
        deadline: "",
        topic_id: "",
        exam_id: "",
        status: "in_progress",
      },
      errors: {},
      editing: false,
      disabled: false,
      saving: false,
      subjectName: "Asignatura",
      topics: [],
      exams: [],
      topicsReady: true,
      examsReady: true,
      advanced: false,
      onAdvancedChange() {},
      onChange() {},
      onSubmit() {},
      onCancel() {},
      ...overrides,
    }),
  );
}

test("real simple task form keeps optional fields collapsed and editing exposes cumulative minutes", () => {
  const simple = renderTaskForm();
  assert.match(simple, /Título/);
  assert.match(simple, /Duración estimada/);
  assert.ok(!simple.includes('id="task-completed_minutes"'));
  const edit = renderTaskForm({ editing: true, advanced: true });
  assert.match(edit, /id="task-completed_minutes"[^>]*value="35"/);
  assert.match(edit, /Total acumulado registrado manualmente/);
  assert.match(edit, /Tema \(opcional\)/);
  assert.match(edit, /Examen \(opcional\)/);
});

test("real task form exposes field errors accessibly and pending form controls are disabled", () => {
  const html = renderTaskForm({ errors: { title: "Título obligatorio" }, disabled: true });
  assert.match(html, /aria-invalid="true"/);
  assert.match(html, /aria-describedby="task-title-error"/);
  assert.match(html, /id="task-title-error" role="alert"/);
  assert.match(html, /<fieldset disabled/);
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

test("plan detail offers acceptance only for drafts and hides editing after acceptance", () => {
  const detail = {
    plan: {
      id: "30000000-0000-4000-8000-000000000001",
      user_id: userId,
      start_date: "2026-11-02",
      end_date: "2026-11-08",
      status: "draft",
    },
    blocks: [
      {
        id: "40000000-0000-4000-8000-000000000001",
        task_id: "50000000-0000-4000-8000-000000000001",
        subject_id: subjectId,
        block_date: "2026-11-02",
        position: 1,
        minutes: 30,
        task_title: "Repaso",
        subject_name: "Asignatura de prueba",
      },
    ],
    is_stale: false,
  };
  const renderPlan = (planDetail) =>
    renderToStaticMarkup(
      createElement(PlanDetail, {
        detail: planDetail,
        onBack() {},
        onSaved() {},
        async onReload() {
          return planDetail;
        },
        onDirtyChange() {},
      }),
    );
  const draftHtml = renderPlan(detail);
  assert.match(draftHtml, /Aceptar planificación/);
  assert.match(draftHtml, /Editar planificación/);
  const acceptedHtml = renderPlan({
    ...detail,
    plan: { ...detail.plan, status: "accepted" },
  });
  assert.doesNotMatch(acceptedHtml, /Aceptar planificación/);
  assert.doesNotMatch(acceptedHtml, /Editar planificación/);
  assert.match(acceptedHtml, /Cancelar planificación/);
  assert.match(acceptedHtml, /Aceptado/);
  const cancelledHtml = renderPlan({
    ...detail,
    plan: { ...detail.plan, status: "cancelled" },
  });
  assert.doesNotMatch(cancelledHtml, /Aceptar planificación/);
  assert.doesNotMatch(cancelledHtml, /Cancelar planificación/);
  assert.doesNotMatch(cancelledHtml, /Editar planificación/);
  assert.match(cancelledHtml, /Cancelado/);
});

test("plan list item exposes its open state and cancelled status", () => {
  const html = renderToStaticMarkup(
    createElement(PlanListItem, {
      plan: {
        id: "30000000-0000-4000-8000-000000000001",
        start_date: "2026-11-02",
        end_date: "2026-11-08",
        status: "cancelled",
      },
      selected: true,
      onSelect() {},
    }),
  );
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /Cancelado/);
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
