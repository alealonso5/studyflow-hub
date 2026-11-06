import type { PlanningWarning, StudyBlockProposal, WeeklyPlanProposal } from "../engine/index";
import type { PlanningSnapshot } from "./preview-data";

const entities: Record<string, string> = {
  amp: "&",
  AMP: "&",
  lt: "<",
  LT: "<",
  gt: ">",
  GT: ">",
  quot: '"',
  QUOT: '"',
  apos: "'",
  nbsp: "\u00a0",
  ensp: "\u2002",
  emsp: "\u2003",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  euro: "€",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  Ntilde: "Ñ",
  Uuml: "Ü",
};
/** Decode text only. The result must remain a React text node, never HTML. */
export function displayText(value: string): string {
  let result = value;
  for (let pass = 0; pass < 3; pass++) {
    const next = result.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (match, key: string) => {
      if (!key.startsWith("#")) return Object.hasOwn(entities, key) ? entities[key] : match;
      const number = /^#x/i.test(key) ? parseInt(key.slice(2), 16) : parseInt(key.slice(1), 10);
      return Number.isInteger(number) &&
        number > 0 &&
        number <= 0x10ffff &&
        !(number >= 0xd800 && number <= 0xdfff)
        ? String.fromCodePoint(number)
        : "\ufffd";
    });
    if (next === result) break;
    result = next;
  }
  return result;
}
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60),
    rest = minutes % 60;
  return hours ? hours + " h" + (rest ? " " + rest + " min" : "") : minutes + " min";
}
/** Presentation bands only: the engine score and ordering are untouched. */
export function priorityLabel(score: number) {
  if (score >= 70) return { label: "Alta", full: "Prioridad alta", bars: 3 };
  if (score >= 40) return { label: "Media", full: "Prioridad media", bars: 2 };
  return { label: "Baja", full: "Prioridad baja", bars: 1 };
}
export function exactPriority(score: number) {
  return new Intl.NumberFormat("es", { maximumFractionDigits: 6 }).format(score);
}
export const selectionLabels: Record<StudyBlockProposal["selection_reason"], string> = {
  priority: "Prioridad entre alternativas del mismo nivel de reparto.",
  subject_balance: "Equilibrio entre asignaturas sin consumir las reservas de plazos anteriores.",
  deadline_protection: "Protección de los plazos más próximos.",
};
export const factorLabels: Record<
  StudyBlockProposal["priority"]["factors"][number]["factor"],
  string
> = {
  urgency: "Urgencia",
  task_importance: "Importancia de la tarea",
  topic_importance: "Importancia del tema",
  topic_difficulty: "Dificultad del tema",
  mastery_need: "Necesidad de repaso",
  workload_pressure: "Carga pendiente",
};
export type ReviewGroup = {
  key: string;
  title: string;
  description: string;
  severity: "info" | "warning";
  action: "availability" | "tasks";
  warnings: PlanningWarning[];
};
export function groupPlanningWarnings(
  proposal: WeeklyPlanProposal,
  snapshot: PlanningSnapshot,
): ReviewGroup[] {
  const groups = new Map<string, ReviewGroup>();
  const dateRoots = new Set(
    proposal.warnings
      .filter((w) => w.code === "EXAM_ALREADY_REACHED" || w.code === "DEADLINE_ALREADY_PASSED")
      .map((w) => w.task_id)
      .filter(Boolean),
  );
  for (const warning of proposal.warnings) {
    let key: string = warning.code;
    if (
      warning.task_id &&
      dateRoots.has(warning.task_id) &&
      (warning.code === "EXAM_ALREADY_REACHED" ||
        warning.code === "DEADLINE_ALREADY_PASSED" ||
        (warning.code === "UNPLANNED_WORK" &&
          proposal.unplanned.some(
            (w) => w.task_id === warning.task_id && w.reason === "outside_allowed_dates",
          )))
    )
      key = "dates:" + warning.task_id;
    else if (
      warning.code === "DEADLINE_OVERLOAD" ||
      (warning.code === "UNPLANNED_WORK" &&
        proposal.unplanned.some(
          (w) => w.task_id === warning.task_id && w.reason === "deadline_capacity_shortfall",
        ))
    )
      key = "deadline-capacity";
    else if (warning.code === "UNPLANNED_WORK") {
      const reason = proposal.unplanned.find((w) => w.task_id === warning.task_id)?.reason;
      key = "unplanned:" + reason;
    }
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: "Avisos del plan",
        description: "Consulta los detalles antes de decidir.",
        severity: warning.severity,
        action: key === "UNDEFINED_AVAILABILITY" ? "availability" : "tasks",
        warnings: [],
      };
      groups.set(key, group);
    }
    group.warnings.push(warning);
    if (warning.severity === "warning") group.severity = "warning";
  }
  for (const group of groups.values()) {
    const count = group.warnings.length;
    switch (group.key) {
      case "UNDEFINED_AVAILABILITY": {
        const days = new Set(group.warnings.map((w) => w.date).filter(Boolean)).size;
        group.title = "Disponibilidad incompleta";
        group.description =
          days +
          " " +
          (days === 1 ? "día sin tiempo configurado." : "días sin tiempo configurado.");
        break;
      }
      case "HORIZON_OVERLOAD":
        group.title = "Más trabajo que tiempo disponible";
        group.description =
          formatMinutes(proposal.summary.remaining_minutes) +
          " pendientes para " +
          formatMinutes(proposal.summary.known_capacity_minutes) +
          " de capacidad conocida. No anticipa plazos de otras semanas.";
        break;
      case "deadline-capacity": {
        const work = proposal.unplanned.filter((w) => w.reason === "deadline_capacity_shortfall");
        const minutes = work.reduce((sum, w) => sum + w.unplanned_minutes, 0);
        const dates = new Set(
          group.warnings.filter((w) => w.code === "DEADLINE_OVERLOAD").map((w) => w.date),
        ).size;
        group.title = "Poco margen antes de los plazos";
        group.description =
          (minutes
            ? formatMinutes(minutes) + " de trabajo sin hueco antes de su plazo o examen. "
            : "") +
          (dates
            ? dates +
              " " +
              (dates === 1
                ? "fecha con capacidad insuficiente."
                : "fechas con capacidad insuficiente.")
            : "Revisa las fechas de las tareas afectadas.");
        break;
      }
      case "MISSING_TOPIC":
        group.title = "Tareas sin tema vinculado";
        group.description =
          count +
          " " +
          (count === 1 ? "tarea sin datos de tema." : "tareas sin datos de tema.") +
          " No se han supuesto valoraciones.";
        break;
      case "MISSING_MASTERY":
        group.title = "Dominio sin evaluar";
        group.description =
          count +
          " " +
          (count === 1 ? "tema sin evaluar." : "temas sin evaluar.") +
          " No se interpreta como dominio bajo.";
        break;
      case "NO_DEADLINE":
        group.title = "Tareas sin fecha límite";
        group.description =
          "No se ha supuesto un plazo para " + count + " " + (count === 1 ? "tarea." : "tareas.");
        break;
      case "UNLINKED_EXAM":
        group.title = "Exámenes sin vincular a tareas";
        group.description =
          "Hay tareas sin examen vinculado en asignaturas con exámenes. No se deduce su fecha límite.";
        break;
      default:
        if (group.key.startsWith("dates:")) {
          const taskId = group.warnings[0].task_id;
          const task = snapshot.tasks.find((t) => t.id === taskId);
          const exam = group.warnings.some((w) => w.code === "EXAM_ALREADY_REACHED");
          const deadline = group.warnings.some((w) => w.code === "DEADLINE_ALREADY_PASSED");
          const work = proposal.unplanned.find((w) => w.task_id === taskId);
          group.title =
            exam && deadline
              ? "Examen y plazo anteriores al estudio"
              : exam
                ? "Examen alcanzado al iniciar la semana"
                : "Plazo anterior a la semana";
          group.description =
            (task ? displayText(task.title) + ". " : "") +
            (exam && deadline
              ? "El examen ya se había alcanzado y el plazo había vencido al empezar la propuesta. "
              : exam
                ? "El estudio debe realizarse antes del examen, que coincide con el inicio o es anterior. "
                : "El plazo venció antes del inicio de la propuesta. ") +
            (work ? formatMinutes(work.unplanned_minutes) + " sin planificar." : "");
        } else if (group.key.startsWith("unplanned:")) {
          const ids = new Set(group.warnings.map((w) => w.task_id));
          const work = proposal.unplanned.filter((w) => ids.has(w.task_id));
          group.title =
            group.key === "unplanned:outside_allowed_dates"
              ? "Trabajo sin fechas permitidas"
              : "Trabajo fuera de esta semana";
          group.description =
            formatMinutes(work.reduce((sum, w) => sum + w.unplanned_minutes, 0)) +
            (group.key === "unplanned:outside_allowed_dates"
              ? " sin fechas válidas dentro de la propuesta."
              : " quedan fuera de estos siete días. No implica incumplir un plazo posterior.");
        }
    }
  }
  return [...groups.values()];
}
