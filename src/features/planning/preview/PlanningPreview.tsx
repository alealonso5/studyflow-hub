import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, Loader2, Settings2, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { useAuth } from "../../auth/useAuth";
import { AvailabilitySettings } from "../../availability/AvailabilitySettings";
import { PlanningError, PlanningField, PlanningLoading } from "../components/PlanningFeedback";
import { useLocalToday } from "../use-local-today";
import { PlanProposalView } from "./PlanProposalView";
import { isPreviewStale, observePlanningChanges } from "./preview-freshness";
import {
  planningPreviewError,
  previewRange,
  requestPlanningPreview,
  type GeneratedPlanningPreview,
} from "./preview-data";

const subtitle = "Una propuesta de siete días calculada con tus tareas, plazos y disponibilidad.";
export function PlanningPreview() {
  const { user, loading, error } = useAuth();
  if (isSupabaseConfigured && !loading && !error && user)
    return <PlanningWorkspace key={user.id} userId={user.id} />;
  return (
    <>
      <PageHeader title="Mi plan de estudio" subtitle={subtitle} />
      {!isSupabaseConfigured ? (
        <PlanningError message="Configura la conexión de Supabase para generar tu propuesta con tus propios datos." />
      ) : loading ? (
        <PlanningLoading />
      ) : error ? (
        <PlanningError
          message="No se pudo comprobar tu sesión. Vuelve a iniciar sesión antes de generar."
          onRetry={() => window.location.reload()}
        />
      ) : (
        <div className="space-y-4 rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
          <h2 className="font-semibold">Inicia sesión para generar tu plan</h2>
          <p className="text-sm text-muted-foreground">
            Utilizaremos únicamente las asignaturas, tareas y disponibilidad de tu cuenta.
          </p>
          <Button asChild className="rounded-xl">
            <a href="/login">Iniciar sesión</a>
          </Button>
        </div>
      )}
    </>
  );
}
export function PlanningWorkspace({ userId }: { userId: string }) {
  const client = useQueryClient();
  const today = useLocalToday();
  const [startDate, setStartDate] = useState(today);
  const [revision, setRevision] = useState(0);
  const revisionRef = useRef(0);
  const [result, setResult] = useState<{
    preview: GeneratedPlanningPreview;
    revision: number;
  } | null>(null);
  let validDate = true;
  try {
    previewRange(startDate);
  } catch {
    validDate = false;
  }
  useEffect(() => {
    const mark = () => {
      revisionRef.current += 1;
      setRevision(revisionRef.current);
    };
    const unsubscribe = observePlanningChanges(client, userId, mark);
    const visible = () => {
      if (document.visibilityState === "visible") mark();
    };
    window.addEventListener("focus", mark);
    document.addEventListener("visibilitychange", visible);
    return () => {
      unsubscribe();
      window.removeEventListener("focus", mark);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [client, userId]);
  const generation = useMutation({
    mutationKey: ["planning-preview-generation", userId],
    gcTime: 0,
    mutationFn: ({ date }: { date: string; revision: number }) =>
      requestPlanningPreview(client, userId, date),
    onMutate: () => setResult(null),
    onSuccess: (preview, variables) => setResult({ preview, revision: variables.revision }),
    retry: false,
  });
  function generate() {
    if (!validDate || generation.isPending) return;
    generation.mutate({ date: startDate, revision: revisionRef.current });
  }
  const failure = generation.isError ? planningPreviewError(generation.error) : null;
  const stale = Boolean(
    result &&
    isPreviewStale(result.preview.snapshot.startDate, startDate, result.revision, revision),
  );
  return (
    <div className="space-y-6">
      <PageHeader title="Mi plan de estudio" subtitle={subtitle} />
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          generate();
        }}
        className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-card p-5 shadow-card ring-1 ring-border sm:p-6"
      >
        <PlanningField
          id="planning-start-date"
          label="Fecha de inicio"
          error={
            !validDate
              ? "Elige una fecha civil válida que permita mostrar siete días (hasta el 25/12/9999)."
              : undefined
          }
          hint="Inicialmente hoy, según la fecha local de tu dispositivo."
        >
          <Input
            id="planning-start-date"
            type="date"
            min="0001-01-01"
            max="9999-12-25"
            value={startDate}
            disabled={generation.isPending}
            onChange={(event) => setStartDate(event.target.value)}
            aria-invalid={!validDate}
            aria-describedby={
              "planning-start-date-hint" + (!validDate ? " planning-start-date-error" : "")
            }
          />
        </PlanningField>
        <Button
          type="submit"
          className="rounded-xl shadow-primary"
          disabled={!validDate || generation.isPending}
        >
          {generation.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}Generar mi
          plan
        </Button>
      </form>
      <Collapsible className="rounded-3xl border border-border bg-card/60 p-4 sm:p-5">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="h-auto max-w-full justify-start whitespace-normal text-left"
          >
            <Settings2 className="shrink-0" />
            Configurar disponibilidad
            <ChevronDown className="shrink-0" />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent forceMount className="pt-4 data-[state=closed]:hidden">
          <AvailabilitySettings />
        </CollapsibleContent>
      </Collapsible>
      {generation.isPending ? (
        <div className="rounded-3xl bg-card p-6 shadow-card ring-1 ring-border">
          <PlanningLoading />
          <p className="text-sm text-muted-foreground">
            Leyendo tus asignaturas, exámenes, temas, tareas y disponibilidad. La propuesta se
            generará cuando estén todos los datos.
          </p>
        </div>
      ) : null}
      {failure ? (
        <div className="space-y-3">
          <PlanningError
            message={failure.message}
            onRetry={generate}
            retryLabel="Volver a generar"
          />
          {failure.kind === "validation" ? (
            <p className="text-sm text-muted-foreground">
              <a href="/asignaturas" className="font-semibold text-primary underline">
                Revisar asignaturas y tareas
              </a>
              . También puedes corregir los días y excepciones en Configurar disponibilidad.
            </p>
          ) : null}
        </div>
      ) : null}
      {result ? (
        <PlanProposalView
          preview={result.preview}
          stale={stale}
          busy={generation.isPending}
          onRegenerate={generate}
        />
      ) : !generation.isPending && !failure ? (
        <div className="flex gap-3 rounded-3xl border border-dashed border-border bg-muted/20 p-6">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">Tu próxima semana empieza aquí</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Elige la fecha y pulsa Generar mi plan. La propuesta será temporal y no cambiará tus
              tareas ni su progreso.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
