import { ChevronRight } from "lucide-react";
import type { StudyBlockProposal } from "../engine/index";
import type { PlanningSnapshot } from "./preview-data";
import { formatPlanningDate } from "../civil-dates";
import { displayText, exactPriority, factorLabels, selectionLabels } from "./presentation";

export function BlockExplanation({
  block,
  snapshot,
}: {
  block: StudyBlockProposal;
  snapshot: PlanningSnapshot;
}) {
  const task = snapshot.tasks.find((t) => t.id === block.task_id);
  const topic = snapshot.topics.find((t) => t.id === block.topic_id);
  const exam = snapshot.exams.find((e) => e.id === block.exam_id);
  return (
    <details className="group/why mt-1 border-t border-border/50">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1.5 rounded-md text-xs text-muted-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-3.5 shrink-0 transition-transform group-open/why:rotate-90 motion-reduce:transition-none"
        />
        ¿Por qué esta tarea?
      </summary>
      <div className="space-y-3 pb-3 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
        <p className="font-medium text-foreground">{selectionLabels[block.selection_reason]}</p>
        <dl className="space-y-2">
          <div>
            <dt className="inline font-medium">Puntuación exacta: </dt>
            <dd className="inline">{exactPriority(block.priority.score)}/100</dd>
          </div>
          {topic ? (
            <div>
              <dt className="inline font-medium">Tema: </dt>
              <dd className="inline">{displayText(topic.title)}</dd>
            </div>
          ) : null}
          {task?.deadline ? (
            <div>
              <dt className="inline font-medium">Fecha límite: </dt>
              <dd className="inline">{formatPlanningDate(task.deadline)} (incluida)</dd>
            </div>
          ) : null}
          {exam ? (
            <div>
              <dt className="inline font-medium">Examen: </dt>
              <dd className="inline">{formatPlanningDate(exam.exam_date)} · estudiar antes</dd>
            </div>
          ) : null}
        </dl>
        {task && !task.deadline && !exam ? <p>Sin fecha límite ni examen vinculado.</p> : null}
        <div>
          <p className="mb-1 font-medium text-foreground">Factores de la recomendación</p>
          <ul className="space-y-1">
            {block.priority.factors.map((factor) => (
              <li key={factor.factor}>
                {factorLabels[factor.factor]}:{" "}
                {factor.normalized === null ? "sin datos, no se utiliza" : "utilizado"}
              </li>
            ))}
          </ul>
        </div>
        <details className="rounded-lg bg-muted/50 px-3">
          <summary className="cursor-pointer py-3 font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Explicación completa del motor
          </summary>
          <ul className="space-y-2 pb-3">
            {block.explanation.map((message, index) => (
              <li key={index}>{displayText(message)}</li>
            ))}
          </ul>
        </details>
      </div>
    </details>
  );
}
