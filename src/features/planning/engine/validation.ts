// Importa Zod, una biblioteca para validar estructuras de datos.
import { z } from "zod";

// Importa las reglas de validación que ya existen en otros módulos.
import { createExamSchema } from "../../exams/validation.ts";
import { createSubjectTopicSchema } from "../../subject-topics/validation.ts";
import { createStudyTaskSchema, studyTaskStatusSchema } from "../../study-tasks/validation.ts";
import {
  setAvailabilityOverrideSchema,
  setStudyAvailabilitySchema,
} from "../../availability/validation.ts";

// Función que permite sumar días a una fecha.
import { addCivilDays } from "../../availability/helpers.ts";

// Reglas generales para validar fechas, minutos, valoraciones y títulos.
import {
  planningDateSchema,
  planningMinutesSchema,
  planningRatingSchema,
  planningTitleSchema,
} from "../validation.ts";

// Tipo de los datos de entrada del planificador.
import type { WeeklyPlanInput } from "./types.ts";

// 1. DEFINIR LOS ESQUEMAS DE VALIDACIÓN

// Todos los registros deben tener un ID y un ID de usuario válidos.
// z.string().uuid() exige que el texto tenga formato UUID.
const identity = { id: z.string().uuid(), user_id: z.string().uuid() };

// Una asignatura debe tener ID, propietario y nombre válido.
const subject = z.object({ ...identity, name: planningTitleSchema });

// Reutiliza las reglas existentes de examen.
// .pick() selecciona los campos necesarios.
// .extend() añade el ID y el usuario.
// .strip() descarta propiedades adicionales.
const exam = createExamSchema
  .pick({ subject_id: true, name: true, exam_date: true })
  .extend(identity)
  .strip();

// Define las propiedades necesarias de un tema.
// Las valoraciones se validan con planningRatingSchema.
// mastery_level puede ser null si todavía no conocemos el dominio.
const topic = createSubjectTopicSchema
  .pick({ subject_id: true, title: true, difficulty: true, importance: true, mastery_level: true })
  .extend({
    ...identity,
    difficulty: planningRatingSchema,
    importance: planningRatingSchema,
    mastery_level: planningRatingSchema.nullable(),
  })
  .strip();

// Define las reglas que debe cumplir una tarea.
// Comprueba relaciones, minutos, importancia, plazo y estado.
const task = createStudyTaskSchema
  .extend({
    ...identity,
    topic_id: z.string().uuid().nullable(),
    exam_id: z.string().uuid().nullable(),
    completed_minutes: planningMinutesSchema,
    importance: planningRatingSchema,
    deadline: planningDateSchema.nullable(),
    status: studyTaskStatusSchema,
  })
  .strip();

// 2. DEFINIR LOS DATOS COMPLETOS DE ENTRADA

// Este esquema representa toda la información que necesita el planificador.
const inputSchema = z
  .object({
    // Identificador del estudiante.
    user_id: z.string().uuid(),

    // Fecha desde la que comenzará la planificación.
    start_date: planningDateSchema,

    // Listas de asignaturas, exámenes, temas y tareas.
    // z.array() indica que esperamos un array de elementos válidos.
    subjects: z.array(subject),
    exams: z.array(exam),
    topics: z.array(topic),
    tasks: z.array(task),

    // Horario semanal del estudiante.
    // También debe incluir el usuario al que pertenece.
    weekly_availability: z.array(
      setStudyAvailabilitySchema.extend({ user_id: z.string().uuid() }).strip(),
    ),

    // Excepciones de disponibilidad para fechas concretas.
    availability_overrides: z.array(
      setAvailabilityOverrideSchema.extend({ user_id: z.string().uuid() }).strip(),
    ),

    // Duración máxima de un bloque de estudio.
    // Debe ser un entero entre 1 y 1440 minutos.
    // Si no se proporciona, se utilizan 60 minutos.
    max_block_minutes: z.number().int().min(1).max(1440).default(60),
  })

  // Rechaza propiedades adicionales en el objeto principal.
  .strict()

  // 3. VALIDACIONES PERSONALIZADAS

  // superRefine permite comprobar relaciones entre varios datos.
  // No basta con validar cada campo por separado.
  .superRefine((input, context) => {
    // Función auxiliar para registrar errores de validación.
    // path indica dónde está el error y message explica el motivo.
    const issue = (path: (string | number)[], message: string) =>
      context.addIssue({ code: z.ZodIssueCode.custom, path, message });

    // COMPROBAR QUE PODEMOS GENERAR SIETE DÍAS

    try {
      // Intenta calcular el séptimo día a partir de la fecha inicial.
      addCivilDays(input.start_date, 6);
    } catch {
      // Si la fecha queda fuera del rango permitido, registra un error.
      issue(
        ["start_date"],
        "La fecha inicial debe permitir siete días dentro de los años 0001–9999.",
      );
    }

    // COMPROBAR USUARIOS Y REGISTROS DUPLICADOS

    // Recorre las seis colecciones de datos.
    for (const collection of [
      "subjects",
      "exams",
      "topics",
      "tasks",
      "weekly_availability",
      "availability_overrides",
    ] as const) {
      // Set almacena valores únicos para detectar duplicados.
      const seen = new Set<string>();

      // Recorre cada elemento de la colección.
      input[collection].forEach((row, index) => {
        // Comprueba que el registro pertenece al usuario del plan.
        if (row.user_id !== input.user_id)
          issue(
            [collection, index, "user_id"],
            "Todos los datos deben pertenecer al usuario de la propuesta.",
          );

        // Obtiene una clave que permita identificar el registro.
        // Para registros normales utiliza el ID.
        // Para disponibilidad semanal utiliza el día.
        // Para excepciones utiliza la fecha.
        const key =
          "id" in row
            ? row.id
            : "iso_weekday" in row
              ? String(row.iso_weekday)
              : row.availability_date;

        // Si ya hemos visto la misma clave, existe un duplicado.
        if (seen.has(key))
          issue([collection, index], "Registro duplicado en los datos de planificación.");

        // Guarda la clave para detectar futuros duplicados.
        seen.add(key);
      });
    }

    // COMPROBAR QUE LAS ASIGNATURAS EXISTEN

    // Crea un conjunto con los identificadores de las asignaturas.
    const subjects = new Set(input.subjects.map((row) => row.id));

    // Recorre exámenes, temas y tareas.
    for (const collection of ["exams", "topics", "tasks"] as const)
      input[collection].forEach((row, index) => {
        // Comprueba que la asignatura referenciada existe.
        if (!subjects.has(row.subject_id))
          issue([collection, index, "subject_id"], "Falta la asignatura referenciada.");
      });

    // COMPROBAR RELACIONES ENTRE TAREAS, TEMAS Y EXÁMENES

    // Crea mapas para buscar temas y exámenes por sus identificadores.
    const topics = new Map(input.topics.map((row) => [row.id, row]));
    const exams = new Map(input.exams.map((row) => [row.id, row]));

    // Recorre todas las tareas.
    input.tasks.forEach((row, index) => {
      // Comprueba las dos relaciones opcionales:
      // topic_id y exam_id.
      for (const [field, parents] of [
        ["topic_id", topics],
        ["exam_id", exams],
      ] as const) {
        // Obtiene el identificador del tema o examen.
        const id = row[field];

        // Si existe un ID, comprueba que el registro referenciado
        // exista y pertenezca a la misma asignatura que la tarea.
        if (id && parents.get(id)?.subject_id !== row.subject_id)
          issue(
            ["tasks", index, field],
            "La relación debe existir y pertenecer a la misma asignatura.",
          );
      }
    });
  });

// 4. FUNCIÓN PRINCIPAL DE VALIDACIÓN

// Recibe los datos del estudiante y devuelve los datos validados y ordenados.
export function validateWeeklyPlanInput(input: WeeklyPlanInput) {
  // Ejecuta todas las validaciones anteriores.
  // Si encuentra algún error, Zod lanza una excepción.
  // Si todo es correcto, devuelve los datos procesados.
  const parsed = inputSchema.parse(input);

  // Función auxiliar para ordenar identificadores alfabéticamente.
  const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

  // Ordena asignaturas, exámenes, temas y tareas por ID.
  // Esto evita que el algoritmo produzca resultados distintos
  // únicamente porque los datos hayan llegado en otro orden.
  for (const key of ["subjects", "exams", "topics", "tasks"] as const)
    parsed[key].sort((a, b) => compare(a.id, b.id));

  // Ordena el horario semanal: lunes, martes, miércoles...
  parsed.weekly_availability.sort((a, b) => a.iso_weekday - b.iso_weekday);

  // Ordena las excepciones de disponibilidad por fecha.
  parsed.availability_overrides.sort((a, b) => compare(a.availability_date, b.availability_date));

  // Devuelve los datos validados y ordenados.
  return parsed;
}
