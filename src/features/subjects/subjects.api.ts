// Importa la función que nos permite conectarnos a Supabase.
import { getSupabaseClient } from "@/lib/supabase/client";
import type { ReadPage } from "@/lib/supabase/pagination";

// Importa los tipos de datos de las asignaturas.
// "import type" solo importa tipos de TypeScript, no código ejecutable.
import type { CreateSubjectInput, Subject, UpdateSubjectInput } from "./types";

// Columnas de la tabla "subjects" que queremos recuperar de Supabase.
const subjectColumns =
  "id,user_id,name,color,difficulty,progress,next_exam_date,estimated_hours,created_at,updated_at";

// Añade el prefijo "Supabase:" a los mensajes de error.
function toErrorMessage(message: string) {
  return `Supabase: ${message}`;
}

// READ: obtiene todas las asignaturas de un usuario.
// userId: identificador del usuario.
// Promise<Subject[]>: devuelve una lista de asignaturas de forma asíncrona.
export async function getSubjects(userId: string, page?: ReadPage): Promise<Subject[]> {
  const supabase = getSupabaseClient();

  let query = supabase
    .from("subjects") // Selecciona la tabla "subjects".
    .select(subjectColumns) // Recupera únicamente las columnas indicadas.
    .eq("user_id", userId) // Filtra las asignaturas por usuario.
    .order("created_at", { ascending: false }); // Más recientes primero.

  if (page) query = query.order("id").range(page.from, page.to);
  const { data, error } = await query;

  // Si Supabase devuelve un error, detenemos la operación.
  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  // Devuelve las asignaturas o una lista vacía si no hay datos.
  return (data ?? []) as Subject[];
}

// CREATE: crea una nueva asignatura en Supabase.
// input contiene los datos de la asignatura (nombre, color, dificultad...).
export async function createSubject(userId: string, input: CreateSubjectInput): Promise<Subject> {
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from("subjects")
    .insert({ ...input, user_id: userId }) // Inserta los datos y el ID del propietario.
    .select(subjectColumns) // Recupera los datos de la asignatura creada.
    .single(); // Esperamos un único registro, no una lista.

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  // Devuelve la asignatura recién creada.
  return data as Subject;
}

// UPDATE: modifica una asignatura existente.
// subjectId identifica la asignatura; input contiene los cambios.
export async function updateSubject(
  subjectId: string,
  input: UpdateSubjectInput,
): Promise<Subject> {
  const supabase = getSupabaseClient();

  const { data, error } = await supabase
    .from("subjects")
    .update(input) // Actualiza únicamente los campos recibidos.
    .eq("id", subjectId) // Modifica la asignatura con ese ID.
    .select(subjectColumns) // Recupera el registro actualizado.
    .single();

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }

  return data as Subject;
}

// DELETE: elimina una asignatura utilizando su identificador.
// Promise<void>: no devuelve ningún dato cuando termina correctamente.
export async function deleteSubject(subjectId: string): Promise<void> {
  const supabase = getSupabaseClient();

  // Elimina de "subjects" la fila cuyo ID coincide.
  const { error } = await supabase.from("subjects").delete().eq("id", subjectId);

  if (error) {
    throw new Error(toErrorMessage(error.message));
  }
}
