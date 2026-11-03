// Importa los tipos de datos que necesitamos para generar
// explicaciones y advertencias sobre la planificación.
import type {
  PlannedDay,
  PlanningWarning,
  PriorityBreakdown,
  RecommendationReason,
  UnplannedWork,
  WorkItem,
} from "./types.ts";

// FUNCIÓN 1: explica por qué el algoritmo ha recomendado un bloque de estudio.
export function explainBlock(
  item: WorkItem, // Tarea seleccionada.
  minutes: number, // Minutos asignados al bloque.
  priority: PriorityBreakdown, // Prioridad calculada de la tarea.
  reason: RecommendationReason, // Motivo por el que se ha seleccionado.
): string[] {
  // Creamos un array con las primeras explicaciones.
  const explanation = [
    minutes +
      " minutos de los " +
      item.remaining +
      " pendientes antes de este bloque; no se modifica el progreso guardado.",
    "Puntuación " + priority.score + "/100, normalizada solo sobre los factores disponibles.",
  ];

  // Si existe una fecha límite, la añadimos a las explicaciones.
  // Inclusiva significa que se puede estudiar hasta ese día.
  if (item.constraints.deadline_inclusive)
    explanation.push("Fecha límite inclusiva: " + item.constraints.deadline_inclusive + ".");

  // Si existe un examen, explicamos que hay que estudiar antes de esa fecha.
  // El día del examen queda excluido.
  if (item.constraints.exam_exclusive)
    explanation.push(
      "Debe estudiarse antes del examen del " +
        item.constraints.exam_exclusive +
        "; ese día queda excluido.",
    );

  // Buscamos los factores de prioridad que no se han podido calcular.
  // filter selecciona los factores sin valor.
  // map obtiene el nombre de cada factor.
  const missing = priority.factors
    .filter((factor) => factor.normalized === null)
    .map((factor) => factor.factor);

  // Si faltan datos, añadimos una explicación indicando cuáles.
  if (missing.length)
    explanation.push("Factores omitidos por falta de datos: " + missing.join(", ") + ".");

  // Añadimos la explicación principal según el motivo de selección.
  explanation.push(
    reason === "deadline_protection"
      ? // Caso 1: se han protegido los plazos próximos.
        "La reserva de capacidad protege los plazos más próximos."
      : reason === "subject_balance"
        ? // Caso 2: se ha favorecido el equilibrio entre asignaturas.
          "Se favorece una asignatura con menos minutos asignados hoy o en esta propuesta, sin consumir reservas de plazos anteriores."
        : // Caso 3: la elección corresponde al orden de prioridad.
          "Mayor puntuación entre las alternativas con el mismo nivel de reparto por asignatura; desempate por plazo e ID.",
  );

  // Devuelve el array con todas las explicaciones del bloque.
  return explanation;
}

// FUNCIÓN 2: detecta posibles problemas en los datos del plan.
export function collectInputWarnings(
  items: readonly WorkItem[], // Tareas pendientes.
  days: readonly PlannedDay[], // Siete días de planificación.
  subjectsWithExams: ReadonlySet<string>, // Asignaturas que tienen exámenes.
): PlanningWarning[] {
  // Array donde guardaremos las advertencias.
  const warnings: PlanningWarning[] = [];

  // 1. COMPROBAR DÍAS SIN DISPONIBILIDAD CONFIGURADA

  // Recorremos todos los días de la planificación.
  for (const day of days)
    // Si no conocemos la disponibilidad del día, generamos una advertencia.
    if (day.available_minutes === null)
      warnings.push({
        code: "UNDEFINED_AVAILABILITY",
        severity: "warning",
        date: day.date,
        message: "Disponibilidad sin definir: no se asigna trabajo el " + day.date + ".",
      });

  // 2. COMPROBAR INFORMACIÓN INCOMPLETA DE LAS TAREAS

  // Guarda los temas para los que ya hemos avisado
  // de que falta evaluar el nivel de dominio.
  const seenTopics = new Set<string>();

  // Recorremos cada tarea.
  for (const item of items) {
    // Obtenemos su identificador.
    const task_id = item.task.id;

    // Si la tarea no tiene un tema asociado, avisamos.
    if (!item.topic)
      warnings.push({
        code: "MISSING_TOPIC",
        severity: "info",
        task_id,
        message:
          "La tarea no tiene tema vinculado: no se presuponen dificultad, importancia del tema ni dominio.",
      });
    // Si tiene tema, pero no conocemos el nivel de dominio,
    // generamos un aviso solo si todavía no hemos avisado de ese tema.
    else if (item.topic.mastery_level === null && !seenTopics.has(item.topic.id)) {
      seenTopics.add(item.topic.id);
      warnings.push({
        code: "MISSING_MASTERY",
        severity: "info",
        task_id,
        topic_id: item.topic.id,
        message:
          "Dominio no evaluado; el factor de dominio se omite, no se interpreta como dominio bajo.",
      });
    }

    // Si la tarea no tiene fecha límite ni examen asociado,
    // informamos de que no conocemos ningún plazo.
    if (!item.constraints.deadline_inclusive && !item.constraints.exam_exclusive)
      warnings.push({
        code: "NO_DEADLINE",
        severity: "info",
        task_id,
        message: "Sin fecha límite ni examen vinculado: no se inventa un plazo.",
      });

    // Si la asignatura tiene exámenes, pero esta tarea no está
    // vinculada a ninguno, lo comunicamos.
    if (!item.task.exam_id && subjectsWithExams.has(item.task.subject_id))
      warnings.push({
        code: "UNLINKED_EXAM",
        severity: "info",
        task_id,
        message:
          "La asignatura tiene exámenes, pero la tarea no está vinculada a ninguno; no se deduce una fecha de examen.",
      });

    // Si el examen es hoy o ya ha pasado respecto al inicio del plan,
    // la tarea no podrá programarse antes de ese examen dentro de la semana.
    if (item.constraints.exam_exclusive && item.constraints.exam_exclusive <= days[0].date)
      warnings.push({
        code: "EXAM_ALREADY_REACHED",
        severity: "warning",
        task_id,
        date: item.constraints.exam_exclusive,
        message:
          "El examen ya se ha alcanzado al iniciar el horizonte; esta tarea no puede asignarse en él.",
      });

    // Si la fecha límite ya había vencido antes del comienzo del plan,
    // informamos de que la tarea está fuera de plazo.
    if (item.constraints.deadline_inclusive && item.constraints.deadline_inclusive < days[0].date)
      warnings.push({
        code: "DEADLINE_ALREADY_PASSED",
        severity: "warning",
        task_id,
        date: item.constraints.deadline_inclusive,
        message:
          "El plazo ya venció antes del horizonte; V1 no programa trabajo vencido después del plazo.",
      });
  }

  // 3. COMPROBAR SI HAY DEMASIADO TRABAJO PARA LA SEMANA

  // Suma todos los minutos pendientes de las tareas procesadas.
  const total = items.reduce((sum, item) => sum + item.remaining, 0);

  // Suma los minutos disponibles durante los siete días.
  // Los días sin disponibilidad definida aportan cero.
  const capacity = days.reduce((sum, day) => sum + (day.available_minutes ?? 0), 0);

  // Si el trabajo pendiente supera el tiempo disponible,
  // genera una advertencia de sobrecarga semanal.
  if (total > capacity)
    warnings.push({
      code: "HORIZON_OVERLOAD",
      severity: "warning",
      shortfall_minutes: total - capacity,
      message:
        "El trabajo pendiente supera la capacidad conocida de estos siete días. Esto no demuestra incumplimiento de plazos posteriores al horizonte.",
    });

  // 4. COMPROBAR SI HAY SOBRECARGA ANTES DE LAS FECHAS LÍMITE

  // Acumula la capacidad disponible desde el inicio de la semana.
  let prefixCapacity = 0;

  // Recorre los siete días uno por uno.
  for (let index = 0; index < days.length; index++) {
    // Añade los minutos disponibles del día actual.
    prefixCapacity += days[index].available_minutes ?? 0;

    // Selecciona las tareas cuyos plazos protegidos
    // deben cumplirse como máximo en este día.
    const due = items.filter(
      (item) =>
        item.deadline_within_horizon &&
        item.last_eligible_index >= 0 &&
        item.last_eligible_index <= index,
    );

    // Suma los minutos pendientes de esas tareas.
    const demand = due.reduce((sum, item) => sum + item.remaining, 0);

    // Si hoy vence alguna tarea y la demanda acumulada supera
    // la capacidad acumulada, generamos un aviso.
    if (due.some((item) => item.last_eligible_index === index) && demand > prefixCapacity)
      warnings.push({
        code: "DEADLINE_OVERLOAD",
        severity: "warning",
        date: days[index].date,
        shortfall_minutes: demand - prefixCapacity,
        message:
          "Falta capacidad conocida para completar todo el trabajo con último día permitido hasta " +
          days[index].date +
          ".",
      });
  }

  // Devuelve todas las advertencias encontradas.
  return warnings;
}

// FUNCIÓN 3: explica por qué una tarea ha quedado sin planificar.
export function explainUnplanned(work: UnplannedWork): PlanningWarning {
  // Devuelve una advertencia estructurada.
  return {
    code: "UNPLANNED_WORK",

    // Si el trabajo simplemente queda fuera del horizonte,
    // se considera información.
    // En los otros casos se considera advertencia.
    severity: work.reason === "horizon_capacity_shortfall" ? "info" : "warning",

    // Identificador de la tarea afectada.
    task_id: work.task_id,

    // Minutos que no han podido asignarse.
    shortfall_minutes: work.unplanned_minutes,

    // Selecciona el mensaje según el motivo por el que
    // el trabajo no ha podido planificarse.
    message:
      work.reason === "outside_allowed_dates"
        ? // No hay fechas válidas dentro de la semana.
          "Trabajo sin fechas permitidas dentro del horizonte; no se coloca fuera de sus plazos."
        : work.reason === "deadline_capacity_shortfall"
          ? // No hay suficiente capacidad antes del plazo.
            "Parte del trabajo no cabe antes de su plazo o examen."
          : // Queda trabajo fuera de esta propuesta semanal.
            "Trabajo pendiente fuera de esta propuesta de siete días; no se afirma que su plazo futuro sea inviable.",
  };
}
