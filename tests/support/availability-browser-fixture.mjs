// Local availability UI only: no remote Auth/DB. Run explicitly with Node.
process.env.VITE_SUPABASE_URL = "";
process.env.VITE_SUPABASE_ANON_KEY = "";
const { createServer } = await import("vite");
const fake =
  '\nimport {createPlannerMemoryClient} from "/tests/support/planner-memory-client.mjs";\nconst key="studyflow-availability-ui-check-v1";\nfunction read(){\n if(typeof localStorage==="undefined")return {study_availability:[],availability_overrides:[]};\n return JSON.parse(localStorage.getItem(key)||"null")||{study_availability:[],availability_overrides:[]};\n}\nconst client=createPlannerMemoryClient({read,write(db){if(typeof localStorage!=="undefined")localStorage.setItem(key,JSON.stringify(db))},delay:150,\nfail({operation}){if(typeof localStorage==="undefined")return null;const failure=localStorage.getItem(key+"-failure");return (failure==="read"&&operation==="select")||(failure==="write"&&operation!=="select")?"Fallo simulado de "+(operation==="select"?"lectura":"escritura"):null;}});\nexport const isSupabaseConfigured=true;\nexport function getSupabaseClient(){return client;}\n';
const entry =
  '\nimport React,{useState} from "react";\nimport {createRoot} from "react-dom/client";\nimport {QueryClient,QueryClientProvider} from "@tanstack/react-query";\nimport {AvailabilityPanel} from "/src/features/availability/AvailabilitySettings.tsx";\nimport "/src/styles.css";\nconst client=new QueryClient({defaultOptions:{queries:{retry:false}}});\nconst a="10000000-0000-4000-8000-000000000001", b="10000000-0000-4000-8000-000000000002";\nfunction App(){\n const [user,setUser]=useState(a);\n function failure(kind){localStorage.setItem("studyflow-availability-ui-check-v1-failure",kind);void client.invalidateQueries();}\n return React.createElement(QueryClientProvider,{client},React.createElement("main",{className:"mx-auto max-w-5xl space-y-4 p-4 sm:p-6"},\n React.createElement("h1",{className:"text-xl font-bold"},"Prueba local · disponibilidad simulada"),\n React.createElement("p",{className:"text-sm"},"Este banco no usa Supabase ni autentica usuarios reales."),\n React.createElement("div",{className:"flex flex-wrap gap-2"},\n React.createElement("label",null,"Usuario simulado ",React.createElement("select",{value:user,onChange:event=>setUser(event.target.value)},React.createElement("option",{value:a},"A"),React.createElement("option",{value:b},"B"))),\n React.createElement("button",{onClick:()=>failure("read")},"Simular fallo de lectura"),\n React.createElement("button",{onClick:()=>failure("write")},"Simular fallo de escritura"),\n React.createElement("button",{onClick:()=>failure("")},"Restablecer conexión simulada")),\n React.createElement("div",{className:"rounded-3xl bg-card p-5 shadow-card ring-1 ring-border sm:p-6"},React.createElement(AvailabilityPanel,{key:user,userId:user}))));\n}\ncreateRoot(document.getElementById("root")).render(React.createElement(App));\n';
const server = await createServer({
  server: { host: "127.0.0.1", port: 5192, strictPort: true },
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
          if (req.url?.split("?")[0] !== "/__availability_fixture") return next();
          try {
            const html = await vite.transformIndexHtml(
              "/__availability_fixture",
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
  "SIMULATED ONLY: http://127.0.0.1:5192/__availability_fixture — no Supabase. Ctrl+C to stop.",
);
