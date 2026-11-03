// Explicit local-only UI harness. Never imports the real Supabase client.
process.env.VITE_SUPABASE_URL = "";
process.env.VITE_SUPABASE_ANON_KEY = "";
const { createServer } = await import("vite");
const fake = String.raw`
import {createPlannerMemoryClient} from "/tests/support/planner-memory-client.mjs";
import {previewDatabase} from "/tests/support/planning-preview-fixtures.mjs";
const state=globalThis.__planningPreviewFixture={db:previewDatabase(),reads:0,writes:0,fail:false};
const client=createPlannerMemoryClient({
 read:()=>structuredClone(state.db),
 write(db){state.writes++;state.db=db;},
 onCall({operation}){if(operation==="select")state.reads++;},
 fail({operation}){return state.fail&&operation==="select"?"Fallo simulado de lectura":null;},
 pageLimit:500,delay:200,
});
export const isSupabaseConfigured=true;
export function getSupabaseClient(){return client;}
`;
const entry = String.raw`
import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {AuthContext} from "/src/features/auth/auth.context.ts";
import {PlanningPreview} from "/src/features/planning/preview/PlanningPreview.tsx";
import {previewDatabase,previewUserA,previewUserB} from "/tests/support/planning-preview-fixtures.mjs";
import "/src/styles.css";
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
function App(){
 const [user,setUser]=useState(previewUserA),[tick,setTick]=useState(0);
 const state=globalThis.__planningPreviewFixture;
 const refresh=()=>setTick(tick+1);
 const button=(text,action)=>React.createElement("button",{className:"rounded-lg border bg-background p-2 text-xs",onClick:()=>{action();refresh();}},text);
 const auth={user:user?{id:user}:null,session:null,loading:false,error:null,signIn:async()=>{},signOut:async()=>setUser(null)};
 return React.createElement(QueryClientProvider,{client},
  React.createElement(AuthContext.Provider,{value:auth},
   React.createElement("main",{className:"mx-auto max-w-7xl space-y-6 p-4 sm:p-8"},
    React.createElement("aside",{className:"space-y-3 rounded-xl border border-dashed p-3"},
     React.createElement("p",{className:"text-sm font-semibold"},"Banco local aislado · datos ficticios · sin Supabase"),
     React.createElement("p",{className:"text-xs"},"Fixtures: 02–08/11/2026. Los controles siguientes solo afectan a memoria local."),
     React.createElement("div",{className:"flex flex-wrap gap-2"},
      button("Usuario A",()=>setUser(previewUserA)),button("Usuario B",()=>setUser(previewUserB)),button("Sin sesión",()=>setUser(null)),
      button("Fallo de lectura",()=>{state.fail=true;}),
      button("Recuperar lectura",()=>{state.fail=false;}),
      button("Cambiar tarea de A",()=>{state.db.study_tasks[0].completed_minutes=60;client.setQueryData(["study-tasks",previewUserA,"fixture"],state.db.study_tasks);}),
      button("Restablecer fixtures",()=>{state.db=previewDatabase();state.fail=false;void client.invalidateQueries();}),
      button("Actualizar contadores",()=>{})),
     React.createElement("p",{className:"text-xs",role:"status"},"Lecturas simuladas: "+state.reads+" · Escrituras simuladas: "+state.writes)),
    React.createElement(PlanningPreview))));
}
createRoot(document.getElementById("root")).render(React.createElement(App));
`;
const server = await createServer({
  server: { host: "127.0.0.1", port: 5193, strictPort: true },
  plugins: [
    {
      name: "isolated-planning-preview-browser",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:planning-preview-test-entry") return "\0planning-preview-test-entry";
      },
      load(id) {
        if (id === "\0planning-preview-test-entry") return entry;
        if (id.replaceAll("\\", "/").endsWith("/src/lib/supabase/client.ts")) return fake;
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url === "/favicon.ico") {
            res.statusCode = 204;
            res.end();
            return;
          }
          if (req.url?.split("?")[0] !== "/__planning_preview_fixture") return next();
          try {
            const html = await vite.transformIndexHtml(
              "/__planning_preview_fixture",
              '<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Plan semanal · prueba local aislada</title></head><body><div id="root"></div><script type="module">import "virtual:planning-preview-test-entry";</script></body></html>',
            );
            res.setHeader("Content-Type", "text/html");
            res.end(html);
          } catch (error) {
            next(error);
          }
        });
      },
    },
  ],
});
await server.listen();
console.log(
  "SIMULATED ONLY: http://127.0.0.1:5193/__planning_preview_fixture — no Supabase. Ctrl+C to stop.",
);
