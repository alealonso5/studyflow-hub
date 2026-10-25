// Real TSX via Vite, cache fixtures only. No remote authentication or database.
import assert from "node:assert/strict";
import test, { before, after } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

let server,
  WeeklyAvailability,
  AvailabilityExceptions,
  AvailabilityPreview,
  AvailabilitySettings,
  AuthContext;
const userId = "10000000-0000-4000-8000-000000000001",
  today = "2026-11-02";
const weekKey = ["study-availability", userId],
  monthKey = ["availability-overrides", userId, "2026-11-01", "2026-11-30"],
  previewKey = ["availability-overrides", userId, today, "2026-11-08"];
const originalUrl = process.env.VITE_SUPABASE_URL,
  originalKey = process.env.VITE_SUPABASE_ANON_KEY;
before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_ANON_KEY = "";
  const { createServer } = await import("vite");
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    logLevel: "error",
    plugins: [
      {
        name: "availability-render-client",
        enforce: "pre",
        load(id) {
          if (id.replaceAll("\\", "/").endsWith("/src/lib/supabase/client.ts"))
            return 'export const isSupabaseConfigured=true; export function getSupabaseClient(){throw new Error("No requests allowed in static tests");}';
        },
      },
    ],
  });
  ({ WeeklyAvailability } = await server.ssrLoadModule(
    "/src/features/availability/WeeklyAvailability.tsx",
  ));
  ({ AvailabilityExceptions } = await server.ssrLoadModule(
    "/src/features/availability/AvailabilityExceptions.tsx",
  ));
  ({ AvailabilityPreview } = await server.ssrLoadModule(
    "/src/features/availability/AvailabilityPreview.tsx",
  ));
  ({ AvailabilitySettings } = await server.ssrLoadModule(
    "/src/features/availability/AvailabilitySettings.tsx",
  ));
  ({ AuthContext } = await server.ssrLoadModule("/src/features/auth/auth.context.ts"));
});
after(async () => {
  if (server) await server.close();
  for (const [key, value] of [
    ["VITE_SUPABASE_URL", originalUrl],
    ["VITE_SUPABASE_ANON_KEY", originalKey],
  ])
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
});
function render(Component, states = [], props = {}, auth) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } },
  });
  for (const [queryKey, state] of states) {
    if (state.data) client.setQueryData(queryKey, state.data);
    if (state.error)
      client
        .getQueryCache()
        .build(client, { queryKey })
        .setState({ status: "error", error: new Error(state.error) });
  }
  try {
    let node = createElement(Component, { userId, today, busy: false, ...props });
    if (auth)
      node = createElement(
        AuthContext.Provider,
        {
          value: {
            user: null,
            session: null,
            loading: false,
            error: null,
            signIn() {},
            signOut() {},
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
const weekly = (day, minutes, fields = {}) => ({
  id: "w" + day,
  user_id: userId,
  iso_weekday: day,
  available_minutes: minutes,
  ...fields,
});
const exception = (date, minutes, fields = {}) => ({
  id: date,
  user_id: userId,
  availability_date: date,
  available_minutes: minutes,
  ...fields,
});

test("real weekly UI lists all ISO days as undefined, without editable defaults or automatic inserts", () => {
  const html = render(WeeklyAvailability, [[weekKey, { data: [] }]]);
  for (const day of ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"])
    assert.ok(html.includes(day), day);
  assert.equal((html.match(/Sin definir/g) ?? []).length, 7);
  assert.match(html, /Aún no has configurado tu semana/);
  assert.match(html, /0\/7 días definidos/);
  assert.ok(!html.includes('type="number"'));
});
test("real weekly UI shows exact saved totals and zero while excluding another user", () => {
  const html = render(WeeklyAvailability, [
    [
      weekKey,
      {
        data: [weekly(1, 95), weekly(4, 180), weekly(7, 0), weekly(3, 1440, { user_id: "other" })],
      },
    ],
  ]);
  assert.match(html, /Total semanal guardado: 4 h 35 min/);
  assert.match(html, /3\/7 días definidos/);
  assert.match(html, /0 min · Sin estudio/);
  assert.ok(!html.includes("24 h"));
});
test("weekly loading and errors are distinct from undefined availability", () => {
  assert.match(render(WeeklyAvailability), /Cargando datos/);
  const html = render(WeeklyAvailability, [[weekKey, { error: "TEST weekly outage" }]]);
  assert.match(html, /TEST weekly outage/);
  assert.match(html, /Reintentar/);
  assert.ok(!html.includes("Aún no has configurado") && !html.includes("Total semanal guardado"));
});
test("real exceptions list is ordered by civil date and isolates owner/month including zero", () => {
  const html = render(AvailabilityExceptions, [
    [
      monthKey,
      {
        data: [
          exception("2026-11-30", 95),
          exception("2026-11-05", 0),
          exception("2026-12-01", 1440),
          exception("2026-11-06", 1440, { user_id: "other" }),
        ],
      },
    ],
  ]);
  assert.ok(html.indexOf('dateTime="2026-11-05"') < html.indexOf('dateTime="2026-11-30"'));
  assert.match(html, /0 min · Sin estudio/);
  assert.ok(!html.includes("24 h"));
  assert.match(html, /Eliminar excepción/);
});
test("exceptions show useful empty/loading/error states and no false empty after errors", () => {
  assert.match(
    render(AvailabilityExceptions, [[monthKey, { data: [] }]]),
    /No hay excepciones en este mes/,
  );
  assert.match(render(AvailabilityExceptions), /Cargando datos/);
  const html = render(AvailabilityExceptions, [[monthKey, { error: "TEST exceptions outage" }]]);
  assert.match(html, /TEST exceptions outage/);
  assert.match(html, /Reintentar/);
  assert.ok(!html.includes("No hay excepciones en este mes"));
});
test("seven-day UI displays source, unknown capacity and explicit zero from an exception", () => {
  const html = render(AvailabilityPreview, [
    [weekKey, { data: [weekly(1, 95), weekly(4, 180), weekly(2, 1440, { user_id: "other" })] }],
    [
      previewKey,
      { data: [exception("2026-11-05", 0), exception("2026-11-06", 1440, { user_id: "other" })] },
    ],
  ]);
  assert.match(html, /Total definido en estas fechas: 1 h 35 min/);
  assert.match(html, /5 días sin definir/);
  assert.match(html, /Semana habitual/);
  assert.match(html, /Excepción/);
  assert.match(html, /0 min · Sin estudio/);
  assert.ok(!html.includes("24 h"));
  for (const date of ["2026-11-02", "2026-11-08"])
    assert.ok(html.includes('dateTime="' + date + '"'));
});
test("preview with missing week data stays loading and never treats an unavailable exceptions list as no exceptions", () => {
  assert.match(render(AvailabilityPreview), /Cargando datos/);
  const html = render(AvailabilityPreview, [
    [weekKey, { data: [weekly(4, 180)] }],
    [previewKey, { error: "TEST partial outage" }],
  ]);
  assert.match(html, /TEST partial outage/);
  assert.match(html, /Reintentar/);
  assert.ok(!html.includes("Total definido en estas fechas") && !html.includes("Semana habitual"));
});
test("pending mutations disable weekly and exception write actions", () => {
  assert.match(
    render(WeeklyAvailability, [[weekKey, { data: [] }]], { busy: true }),
    /disabled[^>]*aria-label="Configurar lunes"/,
  );
  const html = render(AvailabilityExceptions, [[monthKey, { data: [] }]], { busy: true });
  assert.match(html, /disabled[^>]*><svg[\s\S]*Nueva excepción/);
});
test("availability settings waits for authentication and never mounts forms while session is loading", () => {
  const html = render(AvailabilitySettings, [], {}, { loading: true });
  assert.match(html, /Cargando datos/);
  assert.ok(!html.includes("Configurar lunes"));
});
test("availability settings surfaces authentication errors without mounting availability forms", () => {
  const html = render(AvailabilitySettings, [], {}, { error: "TEST expired session" });
  assert.match(html, /TEST expired session/);
  assert.match(html, /Reintentar/);
  assert.ok(!html.includes("Configurar lunes"));
});
