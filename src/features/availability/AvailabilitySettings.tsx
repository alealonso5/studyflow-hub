import { Link } from "@tanstack/react-router";
import { useIsMutating } from "@tanstack/react-query";
import { Clock3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "../auth/useAuth";
import { PlanningError, PlanningLoading } from "../planning/components/PlanningFeedback";
import { useLocalToday } from "../planning/use-local-today";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { AvailabilityExceptions } from "./AvailabilityExceptions";
import { AvailabilityPreview } from "./AvailabilityPreview";
import { availabilityMutationKey } from "./query-options";
import { WeeklyAvailability } from "./WeeklyAvailability";

export function AvailabilitySettings() {
  const { user, loading, error } = useAuth();
  return (
    <div className="rounded-3xl bg-card p-5 shadow-card ring-1 ring-border sm:p-6">
      {!isSupabaseConfigured ? (
        <PlanningError message="Configura la conexión de Supabase para gestionar tu disponibilidad." />
      ) : loading ? (
        <PlanningLoading />
      ) : error ? (
        <PlanningError message={error} onRetry={() => window.location.reload()} />
      ) : !user ? (
        <div className="space-y-3">
          <h2 className="font-semibold">Tu disponibilidad</h2>
          <p className="text-sm text-muted-foreground">
            Inicia sesión para configurar y guardar tu semana y sus excepciones.
          </p>
          <Button asChild className="rounded-xl">
            <Link to="/login">Iniciar sesión</Link>
          </Button>
        </div>
      ) : (
        <AvailabilityPanel key={user.id} userId={user.id} />
      )}
    </div>
  );
}

export function AvailabilityPanel({ userId }: { userId: string }) {
  const busy = useIsMutating({ mutationKey: availabilityMutationKey(userId) }) > 0;
  const today = useLocalToday();
  return (
    <section
      className="min-w-0 space-y-5"
      aria-label="Configuración de disponibilidad"
      aria-busy={busy}
    >
      <div>
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Clock3 className="size-5 shrink-0 text-primary" />
          Tu disponibilidad
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Define tu semana y ajusta las fechas que sean diferentes.
        </p>
      </div>
      <Tabs defaultValue="weekly" className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 rounded-xl">
          <TabsTrigger value="weekly" disabled={busy}>
            Semana habitual
          </TabsTrigger>
          <TabsTrigger value="overrides" disabled={busy}>
            Excepciones
          </TabsTrigger>
        </TabsList>
        <TabsContent value="weekly" forceMount className="data-[state=inactive]:hidden">
          <WeeklyAvailability userId={userId} busy={busy} />
        </TabsContent>
        <TabsContent value="overrides" forceMount className="data-[state=inactive]:hidden">
          <AvailabilityExceptions userId={userId} today={today} busy={busy} />
        </TabsContent>
      </Tabs>
      {busy ? (
        <p role="status" className="text-xs text-muted-foreground">
          Guardando y actualizando tu disponibilidad…
        </p>
      ) : null}
      <AvailabilityPreview userId={userId} today={today} busy={busy} />
    </section>
  );
}
