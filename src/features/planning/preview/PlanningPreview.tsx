import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, ChevronDown, Loader2, Settings2, Sparkles } from "lucide-react";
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
import { MyStudyPlans } from "./MyStudyPlans";
import {
  createPreviewFreshness,
  isPreviewStale,
  observePlanningChanges,
  observePlanningPresence,
  PreviewChangedDuringGenerationError,
} from "./preview-freshness";
import {
  planningPreviewError,
  previewRange,
  createSingleFlight,
  requestPersistablePlanningPreview,
  saveGeneratedPreview,
  StalePlanningProposalError,
  type GeneratedPersistablePreview,
  type PlanningSnapshot,
} from "./preview-data";

const subtitle = "Organiza siete días con tus tareas y tu tiempo disponible.";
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
  const [availabilityOpen, setAvailabilityOpen] = useState(false);
  const availabilityRef = useRef<HTMLDivElement>(null);
  function openAvailability() {
    setAvailabilityOpen(true);
    requestAnimationFrame(() => {
      const section = availabilityRef.current;
      section?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
        block: "start",
      });
      section?.querySelector("button")?.focus({ preventScroll: true });
    });
  }
  const [revision, setRevision] = useState(0);
  const snapshotRef = useRef<PlanningSnapshot | null>(null);
  const [freshness] = useState(() => createPreviewFreshness(setRevision));
  const [result, setResult] = useState<{
    preview: GeneratedPersistablePreview;
    revision: number;
  } | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const saveDraft = useMemo(
    () =>
      createSingleFlight((preview: GeneratedPersistablePreview) =>
        saveGeneratedPreview(preview, userId),
      ),
    [userId],
  );
  let validDate = true;
  try {
    previewRange(startDate);
  } catch {
    validDate = false;
  }
  useEffect(() => {
    const unsubscribe = observePlanningChanges(
      client,
      userId,
      freshness.markSourceChanged,
      () => snapshotRef.current,
    );
    const stopPresence = observePlanningPresence(
      window,
      document,
      freshness.markPossibleExternalChange,
    );
    return () => {
      unsubscribe();
      stopPresence();
    };
  }, [client, userId, freshness]);
  const generation = useMutation({
    mutationKey: ["planning-preview-generation", userId],
    gcTime: 0,
    mutationFn: ({ date }: { date: string }) =>
      freshness.generate(() => requestPersistablePlanningPreview(userId, date)),
    onMutate: () => {
      snapshotRef.current = null;
      setResult(null);
      setSaveMessage(null);
      setSaveError(null);
    },
    onSuccess: ({ preview, revision }) => {
      snapshotRef.current = preview.snapshot;
      setResult({ preview, revision });
    },
    retry: false,
  });
  const saving = useMutation({
    mutationKey: ["planning-preview-save", userId],
    gcTime: 0,
    mutationFn: saveDraft,
    onSuccess: () => {
      setSaveError(null);
      setSaveMessage("Borrador guardado. Tu progreso y tus tareas no han cambiado.");
      void client.invalidateQueries({ queryKey: ["study-plans", userId] });
    },
    onError: (error) => {
      setSaveMessage(null);
      setSaveError(
        error instanceof StalePlanningProposalError
          ? error.message
          : error instanceof Error
            ? error.message
            : "No se pudo guardar el borrador. Comprueba tu sesión y conexión.",
      );
    },
    retry: false,
  });
  function generate() {
    if (!validDate || generation.isPending) return;
    generation.mutate({ date: startDate });
  }
  const failure = generation.isError
    ? generation.error instanceof PreviewChangedDuringGenerationError
      ? { kind: "query" as const, message: generation.error.message }
      : planningPreviewError(generation.error)
    : null;
  const stale = Boolean(
    result &&
    isPreviewStale(result.preview.snapshot.startDate, startDate, result.revision, revision),
  );
  return (
    <div className="space-y-4">
      <div className="[&>header]:mb-5">
        <PageHeader title="Mi plan de estudio" subtitle={subtitle} />
      </div>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          generate();
        }}
        className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-soft"
      >
        <PlanningField
          id="planning-start-date"
          label="Fecha de inicio"
          error={
            !validDate
              ? "Elige una fecha civil válida que permita mostrar siete días (hasta el 25/12/9999)."
              : undefined
          }
          hint="Siete días desde esta fecha."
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
          className="min-h-11 rounded-xl shadow-primary"
          disabled={!validDate || generation.isPending}
        >
          {generation.isPending ? (
            <Loader2 className="animate-spin motion-reduce:animate-none" />
          ) : (
            <Sparkles />
          )}
          {generation.isPending ? "Generando…" : "Generar mi plan"}
        </Button>
      </form>
      <Collapsible
        id="planning-availability"
        ref={availabilityRef}
        open={availabilityOpen}
        onOpenChange={setAvailabilityOpen}
        className="scroll-mt-6"
      >
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            className="min-h-10 max-w-full justify-start rounded-xl whitespace-normal text-left text-xs text-muted-foreground"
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
        <div
          role="status"
          aria-live="polite"
          className="space-y-4 rounded-2xl border border-border bg-card p-5"
        >
          <p className="flex items-center gap-2 text-sm font-medium">
            <Loader2
              className="size-4 animate-spin text-primary motion-reduce:animate-none"
              aria-hidden
            />
            Preparando tu semana…
          </p>
          <div aria-hidden className="space-y-3">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="h-12 animate-pulse rounded-xl bg-muted/70 motion-reduce:animate-none"
              />
            ))}
          </div>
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
          busy={generation.isPending || saving.isPending || !validDate}
          onRegenerate={generate}
          onConfigureAvailability={openAvailability}
          onSave={() => {
            if (!stale && !saving.isPending) {
              setSaveMessage(null);
              setSaveError(null);
              saving.mutate(result.preview);
            }
          }}
          saving={saving.isPending}
          saveMessage={saveMessage}
          saveError={saveError}
        />
      ) : !generation.isPending && !failure ? (
        <div className="flex items-start gap-4 rounded-2xl border border-dashed border-border bg-card/60 px-5 py-8">
          <CalendarDays className="mt-0.5 size-5 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">Tu próxima semana empieza aquí</h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
              Elige una fecha y pulsa Generar mi plan. Verás qué estudiar cada día, sin cambiar tus
              tareas ni su progreso.
            </p>
          </div>
        </div>
      ) : null}
      <MyStudyPlans key={userId} userId={userId} />
    </div>
  );
}
