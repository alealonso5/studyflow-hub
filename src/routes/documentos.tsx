import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  NotebookText,
  FileCheck2,
  ListChecks,
  Lock,
  FileText,
  Upload,
  ChevronRight,
  Sparkles,
} from "lucide-react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { cn } from "@/lib/utils";
import { subjectColorMap } from "@/lib/subject-colors";
import { subjects } from "@/lib/mock-data";

export const Route = createFileRoute("/documentos")({
  head: () => ({
    meta: [
      { title: "Documentos · Academia" },
      { name: "description", content: "Organiza tus documentos por asignatura en carpetas de Apuntes, Exámenes y Tipo test." },
    ],
  }),
  component: Documentos,
});

type FolderKey = "apuntes" | "examenes" | "test";

const folders: {
  key: FolderKey;
  name: string;
  icon: typeof NotebookText;
  count: number;
  soon?: boolean;
}[] = [
  { key: "apuntes", name: "Apuntes", icon: NotebookText, count: 12 },
  { key: "examenes", name: "Exámenes", icon: FileCheck2, count: 4 },
  { key: "test", name: "Tipo test", icon: ListChecks, count: 0, soon: true },
];

const mockFiles: Record<Exclude<FolderKey, "test">, { name: string; when: string }[]> = {
  apuntes: [
    { name: "Tema 1 — Introducción.pdf", when: "Hace 2 horas" },
    { name: "Tema 2 — Conceptos clave.docx", when: "Ayer" },
    { name: "Resumen general.pdf", when: "12 Oct" },
  ],
  examenes: [
    { name: "Parcial 2023.pdf", when: "5 Oct" },
    { name: "Examen final 2022.pdf", when: "1 Oct" },
  ],
};

function Documentos() {
  const [subjectId, setSubjectId] = useState(subjects[0].id);
  const [folder, setFolder] = useState<FolderKey>("apuntes");

  const subject = subjects.find((s) => s.id === subjectId)!;
  const c = subjectColorMap[subject.color];

  return (
    <AppLayout>
      <PageHeader
        title="Documentos"
        subtitle="Carpetas por asignatura: Apuntes, Exámenes y Tipo test."
        action={
          <button className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-primary transition-transform hover:scale-[1.03] active:scale-95">
            <Upload className="size-4" /> Subir
          </button>
        }
      />

      <div className="grid grid-cols-12 gap-5">
        {/* Subject picker */}
        <aside className="col-span-12 lg:col-span-3">
          <div className="rounded-3xl bg-card p-3 shadow-soft ring-1 ring-border">
            <p className="px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Asignaturas
            </p>
            <div className="space-y-1">
              {subjects.map((s) => {
                const sc = subjectColorMap[s.color];
                const active = s.id === subjectId;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      setSubjectId(s.id);
                      setFolder("apuntes");
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition-colors",
                      active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted",
                    )}
                  >
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg text-xs font-bold", sc.soft, sc.text)}>
                      {s.code}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-foreground">{s.name}</span>
                    {active ? <ChevronRight className="size-4 shrink-0" /> : null}
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* Folders + files */}
        <section className="col-span-12 space-y-5 lg:col-span-9">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {folders.map((f) => {
              const active = f.key === folder;
              return (
                <button
                  key={f.key}
                  onClick={() => !f.soon && setFolder(f.key)}
                  disabled={f.soon}
                  className={cn(
                    "card-lift relative flex flex-col items-start gap-3 rounded-2xl bg-card p-5 text-left shadow-soft ring-1 transition-all",
                    active && !f.soon ? "ring-2 ring-primary" : "ring-border",
                    f.soon && "cursor-default opacity-90",
                  )}
                >
                  <div
                    className={cn(
                      "grid size-11 place-items-center rounded-xl",
                      f.soon ? "bg-muted text-muted-foreground" : cn(c.soft, c.text),
                    )}
                  >
                    <f.icon className="size-5" />
                  </div>
                  <div className="flex w-full items-center justify-between">
                    <p className={cn("text-sm font-semibold", f.soon ? "text-muted-foreground" : "text-foreground")}>
                      {f.name}
                    </p>
                    {f.soon ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary">
                        <Lock className="size-2.5" /> Pronto
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {f.soon ? "Tests autoevaluables" : `${f.count} archivos`}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Content */}
          {folder === "test" ? (
            <TestPlaceholder />
          ) : (
            <div className="rounded-3xl bg-card p-5 shadow-card ring-1 ring-border">
              <h3 className="mb-4 text-sm font-semibold text-foreground">
                {folders.find((f) => f.key === folder)?.name} · {subject.name}
              </h3>
              <div className="divide-y divide-border">
                {mockFiles[folder].map((file) => (
                  <div key={file.name} className="flex items-center gap-3 py-3 transition-colors hover:bg-muted/50">
                    <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                      <FileText className="size-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                      <p className="text-xs text-muted-foreground">{file.when}</p>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </AppLayout>
  );
}

function TestPlaceholder() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-dashed border-primary/30 bg-card p-10 text-center shadow-card">
      <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary-soft text-primary">
        <ListChecks className="size-8" />
      </div>
      <h3 className="mt-5 text-xl font-bold tracking-tight text-foreground">Tipo test llega muy pronto</h3>
      <p className="mx-auto mt-2 max-w-md text-pretty text-sm text-muted-foreground">
        Genera tests autoevaluables a partir de tus apuntes y practica con preguntas tipo examen. Estamos puliendo
        esta función para ti.
      </p>
      <button className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-primary transition-transform hover:scale-[1.03] active:scale-95">
        <Sparkles className="size-4" /> Próximamente
      </button>
      <div className="pointer-events-none absolute -bottom-16 left-1/2 size-56 -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
    </div>
  );
}
