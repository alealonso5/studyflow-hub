// Run explicitly: node tests/support/planner-browser-fixture.mjs
// Local UI fixture only: real components/APIs, simulated Auth/DB. No remote client.
process.env.VITE_SUPABASE_URL = "";
process.env.VITE_SUPABASE_ANON_KEY = "";
const { createServer } = await import("vite");
const fake = `
import {createPlannerMemoryClient} from "/tests/support/planner-memory-client.mjs";
const key="studyflow-planner-tasks-ui-check-v1";
const user="10000000-0000-4000-8000-000000000001";
const subject="20000000-0000-4000-8000-000000000001";
function read(){
  if(typeof localStorage==="undefined") return {study_tasks:[],exams:[],subject_topics:[]};
  return JSON.parse(localStorage.getItem(key)||"null")||{
    study_tasks:[],
    exams:[{id:"40000000-0000-4000-8000-000000000001",user_id:user,subject_id:subject,name:"Parcial de prueba",exam_date:"2026-12-01",description:null},{id:"40000000-0000-4000-8000-000000000002",user_id:"otro",subject_id:subject,name:"NO MOSTRAR EXAMEN",exam_date:"2026-12-01"}],
    subject_topics:[{id:"30000000-0000-4000-8000-000000000001",user_id:user,subject_id:subject,title:"Tema de prueba",position:0,difficulty:3,importance:3,mastery_level:null},{id:"30000000-0000-4000-8000-000000000002",user_id:user,subject_id:"otra",title:"NO MOSTRAR TEMA",position:0}]
  };
}
const client=createPlannerMemoryClient({read,write(db){if(typeof localStorage!=="undefined")localStorage.setItem(key,JSON.stringify(db))},delay:150});
export const isSupabaseConfigured=true;
export function getSupabaseClient(){return client;}
`;
const entry = `
import React from "react";
import {createRoot} from "react-dom/client";
import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
import {SubjectPlannerDialog} from "/src/features/subjects/components/SubjectPlannerDialog.tsx";
import "/src/styles.css";
const user="10000000-0000-4000-8000-000000000001";
const subject={id:"20000000-0000-4000-8000-000000000001",user_id:user,name:"Prueba local · cliente simulado",color:"#2563eb",difficulty:3,progress:20,estimated_hours:2,next_exam_date:null};
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById("root")).render(React.createElement(QueryClientProvider,{client},React.createElement(SubjectPlannerDialog,{userId:user,subject,onClose:()=>{}})));
`;
const server = await createServer({
  server: { host: "127.0.0.1", port: 5191, strictPort: true },
  plugins: [
    {
      name: "isolated-planner-browser-fixture",
      enforce: "pre",
      resolveId(id) {
        if (id === "virtual:planner-test-entry") return "\0planner-test-entry";
      },
      load(id) {
        if (id === "\0planner-test-entry") return entry;
        if (id.replaceAll("\\", "/").endsWith("/src/lib/supabase/client.ts")) return fake;
      },
      configureServer(vite) {
        vite.middlewares.use(async (req, res, next) => {
          if (req.url === "/favicon.ico") {
            res.statusCode = 204;
            res.end();
            return;
          }
          if (req.url?.split("?")[0] !== "/__planner_fixture") return next();
          try {
            const html = await vite.transformIndexHtml(
              "/__planner_fixture",
              '<html lang="es"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prueba local aislada</title></head><body><div id="root"></div><script type="module">import "virtual:planner-test-entry";</script></body></html>',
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
  "SIMULATED ONLY: http://127.0.0.1:5191/__planner_fixture — no Supabase. Ctrl+C to stop.",
);
