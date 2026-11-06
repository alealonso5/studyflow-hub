// Isolated visual harness only. No remote Auth, Supabase or persistence RPCs.
process.env.VITE_SUPABASE_URL = "";
process.env.VITE_SUPABASE_ANON_KEY = "";
const { createServer } = await import("vite");
const fake =
  '\nimport {createPlannerMemoryClient} from "/tests/support/planner-memory-client.mjs";\nimport {previewDatabase} from "/tests/support/planning-preview-fixtures.mjs";\nconst state=globalThis.__planningPreviewFixture={db:previewDatabase(),reads:0,writes:0,unexpectedRpc:0,fail:false};\nconst client=createPlannerMemoryClient({\n read:()=>structuredClone(state.db),\n write(db){state.writes++;state.db=db;},\n onCall({operation}){if(operation==="select")state.reads++;},\n fail({operation}){return state.fail&&operation==="select"?"Fallo simulado de lectura":null;},\n pageLimit:500,delay:350,\n});\nclient.rpc=()=>{state.unexpectedRpc++;throw new Error("Persistence RPC forbidden in visual fixture");};\nexport const isSupabaseConfigured=true;\nexport function getSupabaseClient(){return client;}\n';
const entry =
  '\nimport React,{useState} from "react";\nimport {createRoot} from "react-dom/client";\nimport {QueryClient,QueryClientProvider} from "@tanstack/react-query";\nimport {AuthContext} from "/src/features/auth/auth.context.ts";\nimport {PlanningPreview} from "/src/features/planning/preview/PlanningPreview.tsx";\nimport {previewDatabase,previewUserA,previewUserB} from "/tests/support/planning-preview-fixtures.mjs";\nimport {uid} from "/tests/support/planning-engine-fixtures.mjs";\nimport "/src/styles.css";\nconst client=new QueryClient({defaultOptions:{queries:{retry:false}}});\nfunction App(){\n const [user,setUser]=useState(previewUserA),[tick,setTick]=useState(0),[scenario,setScenario]=useState("normal");\n const state=globalThis.__planningPreviewFixture;\n const refresh=()=>setTick(tick+1);\n const button=(text,action)=>React.createElement("button",{className:"rounded-lg border bg-background p-2 text-xs",onClick:()=>{action();refresh();}},text);\n function chooseScenario(value){\n  const db=previewDatabase();\n  if(value==="subjects")for(const key of Object.keys(db))db[key]=db[key].filter(row=>row.user_id!==previewUserA);\n  if(value==="tasks")db.study_tasks=db.study_tasks.filter(row=>row.user_id!==previewUserA);\n  if(value==="availability"){db.study_availability=db.study_availability.filter(row=>row.user_id!==previewUserA);db.availability_overrides=[];}\n  if(value==="done")for(const task of db.study_tasks.filter(t=>t.user_id===previewUserA))task.status="completed";\n  if(value==="zero"){db.study_availability=db.study_availability.filter(row=>row.user_id!==previewUserA).concat(Array.from({length:7},(_,i)=>({id:uid(6,100+i),user_id:previewUserA,iso_weekday:i+1,available_minutes:0})));db.availability_overrides=[];}\n  if(value==="past"){db.exams[0].exam_date="2026-11-01";db.study_tasks[0].estimated_minutes=85;}\n  if(value==="text"){db.subjects[0].name="&#x45;spañol &amp; literatura";db.study_tasks[0].title="Repasar&#x20;un tema con un título muy largo para comprobar la lectura sin desbordamientos";}\n  state.db=db;state.fail=false;setScenario(value);void client.invalidateQueries();refresh();\n }\n const auth={user:user?{id:user}:null,session:null,loading:false,error:null,signIn:async()=>{},signOut:async()=>setUser(null)};\n return React.createElement(QueryClientProvider,{client},\n  React.createElement(AuthContext.Provider,{value:auth},\n   React.createElement("main",{className:"mx-auto max-w-7xl space-y-5 p-4 sm:p-8"},\n    React.createElement("details",{className:"rounded-xl border border-dashed px-3 text-xs text-muted-foreground"},\n     React.createElement("summary",{className:"cursor-pointer py-3"},"Banco local aislado · datos ficticios · sin Supabase"),\n     React.createElement("p",{className:"pb-3"},"Fixtures: 02–08/11/2026. Estos controles solo afectan a memoria local."),\n     React.createElement("div",{className:"flex flex-wrap items-center gap-2 pb-3"},\n      button("Usuario A",()=>setUser(previewUserA)),button("Usuario B",()=>setUser(previewUserB)),button("Sin sesión",()=>setUser(null)),\n      button("Fallo de lectura",()=>{state.fail=true;}),button("Recuperar lectura",()=>{state.fail=false;}),\n      button("Cambiar tarea de A",()=>{state.db.study_tasks[0].completed_minutes=60;client.setQueryData(["study-tasks",previewUserA,"fixture"],state.db.study_tasks);}),\n      button("Restablecer fixtures",()=>chooseScenario("normal")),button("Actualizar contadores",()=>{}),button("Simular foco",()=>window.dispatchEvent(new Event("focus"))),button("Refrescar consultas",()=>{void client.refetchQueries();}),\n      React.createElement("label",null,"Escenario ",React.createElement("select",{className:"rounded border bg-background p-2",value:scenario,onChange:e=>chooseScenario(e.target.value)},\n       ...[["normal","Normal"],["subjects","Sin asignaturas"],["tasks","Sin tareas"],["availability","Sin disponibilidad"],["done","Completado"],["zero","Semana a cero"],["past","Examen pasado"],["text","Entidades y texto largo"]].map(([value,label])=>React.createElement("option",{key:value,value},label))))),\n     React.createElement("p",{className:"pb-3",role:"status"},"Lecturas simuladas: "+state.reads+" · Escrituras simuladas: "+state.writes+" · RPC de persistencia: "+state.unexpectedRpc)),\n    React.createElement(PlanningPreview))));\n}\ncreateRoot(document.getElementById("root")).render(React.createElement(App));\n';
const port = Number(process.env.PLANNING_PREVIEW_FIXTURE_PORT ?? 5193);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Invalid fixture port");
const server = await createServer({
  server: { host: "127.0.0.1", port, strictPort: true },
  plugins: [
    {
      name: "isolated-planning-preview-browser",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:planning-preview-test-entry")
          return "\u0000planning-preview-test-entry";
      },
      load(id) {
        if (id === "\u0000planning-preview-test-entry") return entry;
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
  "SIMULATED ONLY: http://127.0.0.1:" +
    port +
    "/__planning_preview_fixture — no Supabase. Ctrl+C to stop.",
);
