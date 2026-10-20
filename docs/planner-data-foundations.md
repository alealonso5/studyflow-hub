# Fase 1: entradas persistentes del planificador

Esta fase prepara datos; no cambia pantallas, navegacion ni autenticacion existente.
No implementa generacion de planes, IA, propuestas, bloques ni aceptacion de cambios.
El horizonte de siete dias se aplicara en el futuro motor, no restringe las fechas que
el estudiante puede guardar ahora.

## Estado de partida y alcance

- Rama: `codex/planner-data-foundations`.
- Al iniciar habia cambios locales y archivos sin seguimiento, incluidos los modulos
  existentes de autenticacion, asignaturas, documentos y las cuatro migraciones previas.
  No se han descartado ni incorporado a un commit automaticamente.
- Se reutilizan `public.subjects`, `auth.users`, `public.set_updated_at()` y el cliente
  Supabase existente. `documents` y Storage no se modifican.
- No se anaden dependencias ni se cambia el gestor de paquetes.
- No se ejecuta ninguna migracion contra Supabase durante la implementacion.
- No usar `git add .`: `.env.local.txt` ya estaba sin seguimiento y contiene configuracion
  del entorno. Revisar y seleccionar expresamente los archivos que deban versionarse.

## Esquema

Todos los registros nuevos tienen `id` UUID, `user_id`, `created_at` y `updated_at`.
Las fechas de creacion/modificacion son `timestamptz` y usan el trigger existente.

| Tabla                    | Datos propios                                                                                                                                   | Reglas                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `exams`                  | `subject_id`, `name`, `exam_date`, `description` opcional                                                                                       | Varios examenes por asignatura; nombre no vacio.                                      |
| `subject_topics`         | `subject_id`, `title`, `position`, `difficulty`, `importance`, `mastery_level` opcional                                                         | Posicion entera desde 0; valoraciones enteras 1-5. Dominio desconocido = `null`.      |
| `study_tasks`            | `subject_id`, `topic_id` y `exam_id` opcionales, `title`, `estimated_minutes`, `completed_minutes`, `importance`, `deadline` opcional, `status` | Estimacion positiva, trabajo completado no negativo, importancia 1-5 y estado valido. |
| `study_availability`     | `iso_weekday`, `available_minutes`                                                                                                              | ISO: lunes 1, domingo 7. Una fila por usuario/dia; 0-1440 minutos enteros.            |
| `availability_overrides` | `availability_date`, `available_minutes`                                                                                                        | Una fila por usuario/fecha; 0-1440 minutos enteros, incluido cero.                    |

`exam_date`, `deadline` y `availability_date` son fechas civiles (`date`), representadas
en TypeScript como `YYYY-MM-DD`. No contienen una hora ni deben convertirse desde la
medianoche local a UTC. Si mas adelante se necesitan horas de examen, se anadiran con
una politica explicita de zona horaria.

`position` no es unico: permite reordenar sin colisiones temporales; las consultas
ordenan por `position` e `id` para resolver empates. Dificultad/importancia por defecto
son 3 y el dominio es desconocido. Las tareas comienzan en `pending` con 0 minutos
completados, salvo que el llamante indique valores validos diferentes.

Los estados son `pending`, `in_progress`, `completed` y `cancelled`. No se implementa
una maquina de transiciones en esta fase. La API permite actualizar el estado y los
minutos acumulados, sin generar sesiones ni incrementar contadores automaticamente.

## Integridad y aislamiento

La nueva migracion anade `UNIQUE (id, user_id)` a `subjects` sin cambiar sus columnas.
Examenes, temas y tareas usan una FK `(subject_id, user_id)` a esa clave: pertenecer al
usuario correcto es una regla de PostgreSQL, incluso si se omite el filtro del cliente.

Las tareas referencian temas y examenes con FKs compuestas
`(topic_id, subject_id, user_id)` y `(exam_id, subject_id, user_id)`. Un tema/examen de
otra asignatura del mismo usuario tambien se rechaza. Si ambos enlaces son `null`, la
tarea sigue siendo valida y su asignatura y propietario siguen comprobados.

Las cinco tablas tienen RLS con politicas separadas de SELECT, INSERT, UPDATE y DELETE
para `authenticated`. `USING` limita filas existentes; `WITH CHECK` impide insertar o
transferir filas a otro usuario. Se revocan permisos iniciales de `PUBLIC`, `anon` y
`authenticated` para no heredar permisos amplios del entorno; despues se conceden
solo SELECT/INSERT/UPDATE/DELETE a `authenticated`, sin TRUNCATE. Un rol privilegiado puede eludir
RLS; las pruebas no deben confundir una conexion como `postgres` con una sesion real.

Los indices cubren usuario, fecha de examen, orden de temas, estado/fecha limite y las
FKs de tareas. Las claves unicas de disponibilidad cubren sus consultas por usuario.

Al borrar una asignatura se eliminan en cascada sus examenes, temas y tareas, como ya
ocurre con las filas de documentos. Al borrar directamente un tema o examen referenciado,
PostgreSQL devuelve una violacion de FK: primero hay que desvincular las tareas
(`topic_id: null` o `exam_id: null`). No se borran tareas implicitamente al borrar un
tema/examen. La limitacion preexistente de limpieza de PDFs de Storage queda fuera de
esta fase.

## Minutos pendientes y disponibilidad efectiva

`getRemainingTaskMinutes(task)` calcula `max(estimated_minutes - completed_minutes, 0)`
para tareas pendientes/en curso y devuelve 0 para tareas completadas/canceladas. No se
guarda una columna de minutos pendientes. Una tarea de 90 minutos con 35 ya completados
aporta 55 minutos; repetir el calculo no resta esos 35 de nuevo ni modifica el registro.
Se admite superar la estimacion para conservar el trabajo real realizado. Una tarea
marcada completada puede haber necesitado menos tiempo del previsto y no aporta trabajo
pendiente; reabrirla vuelve a aplicar la resta sobre su contador conservado.

`completed_minutes` es un total acumulado, no un incremento. Mientras no exista registro
de sesiones, el llamante debe enviar el nuevo total. No usar lecturas/incrementos
concurrentes desde varios clientes: el registro atomico/idempotente de sesiones pertenece
a la fase de seguimiento y debe resolverse antes de introducir ese flujo.

`getAvailableMinutesForDate(date, weekly, overrides)` recibe datos de un unico usuario:
la excepcion de la fecha sustituye al valor semanal, incluso cuando vale cero. Si no hay
ninguna configuracion aplicable devuelve 0. El dia ISO se calcula a partir de la fecha
civil de forma independiente de la zona horaria del proceso. No es un algoritmo de
planificacion ni crea propuestas.

## Modulos de acceso

Se conserva el patron `types.ts` + `*.api.ts` de `src/features`, con consultas explicitas,
filtros por usuario, orden determinista y errores `Supabase: ...`. Los esquemas Zod
reutilizan la dependencia existente y validan entradas antes de enviarlas. Las actualizaciones
no aceptan cambios de propietario, asignatura, ID o timestamps; la DB sigue siendo la
autoridad para comprobar relaciones. Los borrados esperan una fila y fallan si no existe
o no es visible. Las mutaciones individuales no coordinan varias solicitudes como una
transaccion.

- `exams`: `getExams(userId, subjectId?)`, `createExam`, `updateExam`, `deleteExam`.
- `subject-topics`: `getSubjectTopics(userId, subjectId)`, `createSubjectTopic`,
  `updateSubjectTopic`, `deleteSubjectTopic`.
- `study-tasks`: `getStudyTasks(userId, subjectId?)`, `createStudyTask`, `updateStudyTask`,
  `deleteStudyTask`, `getRemainingTaskMinutes`.
- `availability`: `getStudyAvailability`, `setStudyAvailability`, `deleteStudyAvailability`,
  `getAvailabilityOverrides(userId, startDate, endDate)`, `setAvailabilityOverride`,
  `deleteAvailabilityOverride`, `getIsoWeekday`, `getAvailableMinutesForDate`.

En altas se pasa `(userId, input)`, en actualizaciones `(userId, id, input)` y en borrados
`(userId, id)`, salvo disponibilidad, que usa el dia ISO o la fecha. Las funciones `set`
usan upsert sobre las claves unicas. El intervalo de excepciones es inclusivo y rechaza
fechas invertidas. Las consultas de examenes/tareas devuelven todos los registros que
permita la respuesta de Supabase; antes de manejar grandes volumenes habra que anadir
paginacion explicita para no depender del limite de filas del servicio.

## Transicion de next_exam_date

Se ha comprobado su uso actual en:

- La migracion original de `subjects`.
- `src/features/subjects/types.ts` y `subjects.api.ts`.
- El estado, dialogo, validacion y tarjeta de `src/routes/asignaturas.tsx`.

Todo permanece igual. Crear un examen nuevo NO sincroniza automaticamente ese campo.
En esta fase la interfaz sigue leyendo/escribiendo el campo legado y las nuevas APIs
gestionan `exams` separadamente; no deben interpretarse como dos fuentes sincronizadas.

Transicion propuesta para una fase posterior:

1. Preparar una importacion idempotente de fechas existentes a examenes, con un marcador
   de procedencia estable para no duplicarlos. La fecha sola no aporta nombre ni hora;
   mostrar al estudiante que el examen importado requiere revision.
2. Cambiar lectura y formulario juntos para usar `exams`. Derivar el proximo examen con
   la menor fecha futura o de hoy de la asignatura segun la fecha civil del estudiante.
3. Mantener temporalmente el campo antiguo por compatibilidad; si se requiere sincronizarlo,
   hacerlo con una unica regla del servidor, evitando dobles escrituras independientes.
4. Retirarlo solo en otra migracion cuando no queden consumidores y se hayan revisado los datos.

## Estado final de validación

Al cierre de la Fase 1, el responsable del proyecto confirmó:

- **7 migraciones aplicadas en Supabase TEST**, incluida `20261020140000`.
- **159 comprobaciones SQL superadas después de la séptima migración**.
- Integración HTTP con **dos usuarios reales** y casos de aislamiento A/B superados.
- CRUD de asignaturas desde la web, subida de PDFs y persistencia de metadatos verificados.
- Advertencia de `public.set_updated_at` corregida y funcionamiento de triggers validado.
- Proyecto Supabase original y `.env.local` original conservados.

Estos son resultados remotos comunicados por el responsable, no ejecuciones repetidas
por el agente durante la preparación de Git. Los `VALIDACION` quedan conservados.
La suite SQL usa roles/claims simulados y ROLLBACK; la prueba HTTP usa sesiones reales;
la regresión web comprueba los flujos existentes. Son evidencias complementarias.

La historia completa consta de las cuatro migraciones originales, la creación de
entradas del planificador, la concesión explícita de permisos a las funcionalidades
existentes y el endurecimiento del search_path. La sexta concede DML a
`authenticated` en `subjects` y `documents`, y USAGE en `public`. La séptima usa
`ALTER FUNCTION public.set_updated_at() SET search_path = ''`, conservando función,
cuerpo y referencias de los siete triggers. Ninguna migración histórica se reescribe.

En TEST ya no hay que desplegar ni repetir la séptima. Para otra instalación, seguir
[la guía de Supabase](supabase-validation.md). `db push` registra versiones en
`supabase_migrations.schema_migrations`; ejecutar SQL en el editor o con `psql -f`
no registra automáticamente una migración. No usar repair para ocultar diferencias.

## Comprobaciones locales reproducibles

Desde la raíz, con Node 24 y dependencias instaladas mediante `npm ci`:

```powershell
node --test tests/planner-inputs.test.mjs tests/planner-api.test.mjs tests/planner-verification-guard.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
node --check scripts/verify-planner-supabase.mjs
npm run build
```

La batería local consta de **26 pruebas**: 14 de esquemas/helpers, 9 de APIs con cliente
simulado y 3 guardas previas a conexión. No requiere un framework adicional ni contacta
con Supabase. Las seis advertencias conocidas de lint pertenecen a Fast Refresh de
componentes UI existentes. Consultar [resultados e incidencias](supabase-test-results.md)
para distinguir estas comprobaciones de las 159 aserciones SQL y de la prueba HTTP.

npm es el gestor principal elegido para esta entrega. `package-lock.json` coincide
con `package.json`. Se conserva temporalmente el `bun.lock` histórico porque no se ha
verificado la selección de gestor en el entorno alojado de Lovable; no utilizarlo para
reproducir la instalación npm. Ver [README](../README.md).

## Cierre y límites de la fase

Los datos y APIs de entradas están validados para los casos ejecutados. No se afirma
cobertura total ni se extiende ese resultado al proyecto Supabase original.

Siguen fuera de alcance: interfaz de entradas, motor de siete días, propuestas editables,
aceptación explícita, sesiones atómicas, replanificación, paginación y análisis de PDFs.
El dashboard, calendario y plan mantienen su demostración. La web no incorpora todavía
visor ni descarga de PDFs. `next_exam_date` no se sincroniza con `exams` y borrar una
asignatura no limpia los objetos de Storage. No se ha demostrado concurrencia de minutos,
paginación o limpieza automática de PDFs.

La [guía funcional](fase-1-validacion-funcional-vscode.md) conserva el procedimiento para
futuras regresiones aisladas en TEST. No repetir la integración con las cuentas ya
pobladas ni borrar registros `VALIDACION` para permitir otra ejecución.
