import { useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { CalendarDays, ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { addCivilDays } from "../../availability/helpers";
import { formatPlanningDate } from "../civil-dates";
import { getStudyPlan, listStudyPlans } from "../persistence/persistence.api";
import type { ListStudyPlansInput, StudyPlanDetail, StudyPlan } from "../persistence/types";
import { PlanningEmpty, PlanningError } from "../components/PlanningFeedback";

const pageSize = 25;

function statusLabel(status: "draft" | "accepted") {
  return status === "accepted" ? "Aceptado" : "Borrador";
}

export function PlanDetail({ detail, onBack }: { detail: StudyPlanDetail; onBack: () => void }) {
  const { plan, blocks } = detail;
  const days = Array.from({ length: 7 }, (_, index) => addCivilDays(plan.start_date, index));
  return (
    <div className="space-y-4" aria-label="Detalle del plan guardado">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-medium uppercase tracking-widest text-muted-foreground">
            {statusLabel(plan.status)}
          </p>
          <h3 className="mt-1 text-base font-semibold">Semana de estudio</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            Del {formatPlanningDate(plan.start_date)} al {formatPlanningDate(plan.end_date)}
          </p>
          {detail.is_stale ? (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">
              Los datos de origen cambiaron desde que se guardó este plan.
            </p>
          ) : null}
        </div>
        <Button type="button" variant="outline" size="sm" className="rounded-xl" onClick={onBack}>
          Volver a Mis planes
        </Button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card">
        {days.map((date) => {
          const dayBlocks = blocks
            .filter((block) => block.block_date === date)
            .sort((left, right) => left.position - right.position);
          const weekday = new Intl.DateTimeFormat("es", {
            weekday: "long",
            timeZone: "UTC",
          }).format(new Date(`${date}T00:00:00Z`));
          return (
            <article
              key={date}
              className="border-b border-border/70 last:border-0 md:grid md:grid-cols-[145px_minmax(0,1fr)]"
              aria-label={`${weekday} ${formatPlanningDate(date)}`}
            >
              <header className="px-4 pt-3 md:border-r md:border-border/50 md:py-4">
                <h4 className="text-sm font-semibold capitalize">{weekday}</h4>
                <p className="text-xs text-muted-foreground">{formatPlanningDate(date)}</p>
              </header>
              <div className="space-y-2 px-4 pb-3 pt-2 md:py-3">
                {dayBlocks.length ? (
                  dayBlocks.map((block) => (
                    <div
                      key={block.id}
                      className="rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
                            {block.subject_name}
                          </p>
                          <p className="mt-0.5 text-sm font-medium [overflow-wrap:anywhere]">
                            {block.task_title}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold tabular-nums">
                          {block.minutes} min
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="py-1 text-xs text-muted-foreground">Sin bloques guardados.</p>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

export function PlansListState({
  loading,
  error,
  empty,
  onRetry,
}: {
  loading: boolean;
  error: Error | null;
  empty: boolean;
  onRetry: () => void;
}) {
  if (loading)
    return (
      <p role="status" className="flex items-center gap-2 py-5 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
        Cargando tus planes…
      </p>
    );
  if (error)
    return (
      <PlanningError
        message={error.message || "No se pudo cargar el listado de planes."}
        onRetry={onRetry}
        retryLabel="Volver a cargar"
      />
    );
  if (empty) return <PlanningEmpty>Todavía no has guardado ningún plan.</PlanningEmpty>;
  return null;
}

export function PlanListItem({
  plan,
  selected,
  onSelect,
}: {
  plan: Pick<StudyPlan, "id" | "start_date" | "end_date" | "status">;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={
        "flex min-h-16 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " +
        (selected ? "border-primary/50 bg-primary/5" : "border-border/70 bg-card hover:bg-muted/40")
      }
    >
      <span className="flex min-w-0 items-center gap-3">
        <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="min-w-0">
          <span className="block text-xs font-semibold">Semana de estudio</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">
            {formatPlanningDate(plan.start_date)} – {formatPlanningDate(plan.end_date)}
          </span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <span
          className={
            "rounded-full px-2 py-1 text-[10px] font-semibold " +
            (plan.status === "accepted"
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
              : "bg-muted text-muted-foreground")
          }
        >
          {statusLabel(plan.status)}
        </span>
        <ChevronDown
          className={
            "size-3.5 text-muted-foreground transition-transform " + (selected ? "-rotate-90" : "")
          }
          aria-hidden
        />
      </span>
    </button>
  );
}

export function MyStudyPlans({ userId }: { userId: string }) {
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const plans = useInfiniteQuery({
    queryKey: ["study-plans", userId],
    queryFn: ({ pageParam }) =>
      listStudyPlans({ cursor: pageParam as ListStudyPlansInput["cursor"], limit: pageSize }),
    initialPageParam: undefined as ListStudyPlansInput["cursor"],
    getNextPageParam: (page) => page.next_cursor ?? undefined,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
  const detail = useQuery({
    queryKey: ["study-plan-detail", userId, selectedPlanId],
    queryFn: () => getStudyPlan(selectedPlanId as string),
    enabled: selectedPlanId !== null,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  const planRows = plans.data?.pages.flatMap((page) => page.plans) ?? [];

  return (
    <section
      className="space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-soft sm:p-5"
      aria-labelledby="my-study-plans-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="my-study-plans-title" className="text-base font-semibold">
            Mis planes
          </h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Consulta tus borradores y planificaciones guardadas.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 rounded-xl"
          disabled={plans.isFetching}
          onClick={() => void plans.refetch()}
        >
          {plans.isFetching ? (
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
          Actualizar
        </Button>
      </div>

      {plans.isPending || plans.isError || planRows.length === 0 ? (
        <PlansListState
          loading={plans.isPending}
          error={plans.isError ? plans.error : null}
          empty={!plans.isPending && !plans.isError && planRows.length === 0}
          onRetry={() => void plans.refetch()}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(240px,0.8fr)_minmax(0,1.2fr)]">
          <div className="space-y-2" aria-label="Planificaciones guardadas">
            {planRows.map((plan) => (
              <PlanListItem
                key={plan.id}
                plan={plan}
                selected={selectedPlanId === plan.id}
                onSelect={() => setSelectedPlanId(plan.id)}
              />
            ))}
            {plans.hasNextPage ? (
              <Button
                type="button"
                variant="ghost"
                className="min-h-9 w-full rounded-xl text-xs"
                disabled={plans.isFetchingNextPage}
                onClick={() => void plans.fetchNextPage()}
              >
                {plans.isFetchingNextPage ? (
                  <Loader2
                    className="size-3.5 animate-spin motion-reduce:animate-none"
                    aria-hidden
                  />
                ) : null}
                Cargar más planes
              </Button>
            ) : null}
          </div>

          {selectedPlanId ? (
            detail.isPending ? (
              <p
                role="status"
                className="flex items-center gap-2 rounded-xl bg-muted/30 p-5 text-sm text-muted-foreground"
              >
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden />
                Cargando el plan…
              </p>
            ) : detail.isError ? (
              <PlanningError
                message={detail.error.message || "No se pudo cargar este plan."}
                onRetry={() => void detail.refetch()}
                retryLabel="Volver a cargar"
              />
            ) : detail.data ? (
              <PlanDetail detail={detail.data} onBack={() => setSelectedPlanId(null)} />
            ) : null
          ) : (
            <PlanningEmpty>
              Selecciona un plan para consultar sus siete días y bloques.
            </PlanningEmpty>
          )}
        </div>
      )}
    </section>
  );
}
