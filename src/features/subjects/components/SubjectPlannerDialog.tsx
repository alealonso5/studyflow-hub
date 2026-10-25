import { useIsMutating } from "@tanstack/react-query";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExamsManager } from "@/features/exams/ExamsManager";
import { plannerMutationKey } from "@/features/planning/query-options";
import { useLocalToday } from "@/features/planning/use-local-today";
import { TopicsManager } from "@/features/subject-topics/TopicsManager";
import { TasksManager } from "@/features/study-tasks/TasksManager";
import type { Subject } from "../types";

export function SubjectPlannerDialog({
  userId,
  subject,
  onClose,
}: {
  userId: string;
  subject: Subject;
  onClose: () => void;
}) {
  const busy = useIsMutating({ mutationKey: plannerMutationKey(userId, subject.id) }) > 0;
  const today = useLocalToday();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className="max-h-[92dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-3xl sm:max-w-3xl"
        aria-busy={busy}
      >
        <DialogHeader className="pr-6">
          <DialogTitle className="break-words">{subject.name}</DialogTitle>
          <DialogDescription>
            Planificación de la asignatura: exámenes, temario y tareas. El progreso se registra
            manualmente.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="exams" className="min-w-0 space-y-4">
          <TabsList className="grid w-full grid-cols-3 rounded-xl">
            <TabsTrigger value="exams" disabled={busy}>
              Exámenes
            </TabsTrigger>
            <TabsTrigger value="topics" disabled={busy}>
              Temario
            </TabsTrigger>
            <TabsTrigger value="tasks" disabled={busy}>
              Tareas
            </TabsTrigger>
          </TabsList>
          <TabsContent value="exams" forceMount className="data-[state=inactive]:hidden">
            <ExamsManager userId={userId} subjectId={subject.id} today={today} busy={busy} />
          </TabsContent>
          <TabsContent value="topics" forceMount className="data-[state=inactive]:hidden">
            <TopicsManager userId={userId} subjectId={subject.id} busy={busy} />
          </TabsContent>
          <TabsContent value="tasks" forceMount className="data-[state=inactive]:hidden">
            <TasksManager
              userId={userId}
              subjectId={subject.id}
              subjectName={subject.name}
              busy={busy}
            />
          </TabsContent>
        </Tabs>
        {busy ? (
          <p role="status" className="text-xs text-muted-foreground">
            Guardando y actualizando los datos…
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
