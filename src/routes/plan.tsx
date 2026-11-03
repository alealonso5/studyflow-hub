import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/layout/AppLayout";
import { PlanningPreview } from "@/features/planning/preview/PlanningPreview";

export const Route = createFileRoute("/plan")({
  head: () => ({
    meta: [
      { title: "Mi plan de estudio · Academia" },
      {
        name: "description",
        content: "Genera una propuesta de siete días con tus tareas, plazos y disponibilidad.",
      },
    ],
  }),
  component: Plan,
});
function Plan() {
  return (
    <AppLayout>
      <PlanningPreview />
    </AppLayout>
  );
}
