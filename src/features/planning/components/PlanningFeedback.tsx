import { Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

export function PlanningError({
  message,
  onRetry,
  retryLabel = "Reintentar",
}: {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <Alert variant="destructive" role="alert" className="rounded-2xl">
      <AlertTitle>No se pudo completar la operación</AlertTitle>
      <AlertDescription className="space-y-2 break-words">
        <p>{message}</p>
        {onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw />
            {retryLabel}
          </Button>
        ) : null}
      </AlertDescription>
    </Alert>
  );
}

export function PlanningLoading() {
  return (
    <p role="status" className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      Cargando datos…
    </p>
  );
}

export function PlanningEmpty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl border border-dashed border-border bg-muted/30 p-6 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export function PlanningNotice({ message }: { message: string }) {
  return (
    <p role="status" aria-live="polite" className="text-sm font-medium text-success">
      {message}
    </p>
  );
}

export function PlanningField({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function ConfirmPlanningDelete({
  name,
  busy,
  error,
  onCancel,
  onConfirm,
  description,
}: {
  name: string | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  description?: string;
}) {
  return (
    <AlertDialog
      open={name !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onCancel();
      }}
    >
      <AlertDialogContent className="w-[calc(100%-2rem)] rounded-3xl">
        <AlertDialogHeader>
          <AlertDialogTitle>¿Eliminar este registro?</AlertDialogTitle>
          <AlertDialogDescription className="break-words">
            Se eliminará «{name}». Esta acción no se puede deshacer.{" "}
            {description ??
              "Si lo utilizan tareas, la base de datos impedirá el borrado; no se eliminarán ni desvincularán tareas automáticamente."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {error ? <PlanningError message={error} /> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={busy} onClick={onConfirm}>
            {busy ? <Loader2 className="animate-spin" /> : null}Eliminar
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
