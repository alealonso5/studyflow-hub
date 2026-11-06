# Fase 3B-2A: persistencia de planificación

## Validación en Supabase TEST comunicada por el responsable

**Fuente: resultados comunicados por el responsable del proyecto al cerrar la
Fase 3B-2A. Codex no ha ejecutado estas pruebas remotas ni ha consultado TEST para
verificarlas durante esta actualización documental.** Se distinguen de las
comprobaciones locales ejecutadas previamente por Codex.

| Comprobación comunicada                  | Resultado                                         |
| ---------------------------------------- | ------------------------------------------------- |
| Octava migración                         | Aplicada exclusivamente en Supabase TEST          |
| Historial de TEST                        | Ocho migraciones registradas correctamente        |
| SQL nuevo de persistencia                | 163 comprobaciones superadas                      |
| Regresión SQL histórica                  | 159 comprobaciones superadas                      |
| HTTP real con dos usuarios nuevos        | PASS                                              |
| Aislamiento RLS entre usuarios           | PASS                                              |
| Guardado, edición y aceptación de planes | PASS                                              |
| Progreso de la tarea de prueba           | Restaurado a cero                                 |
| Entorno local                            | `.env.local` sigue apuntando al proyecto original |
| Proyecto Supabase original               | No se le ha aplicado la octava migración          |

Los cinco casos de concurrencia se comunicaron como completados satisfactoriamente:

| Caso                                    | Resultado comunicado                      |
| --------------------------------------- | ----------------------------------------- |
| A: dos ediciones simultáneas            | Conflicto de revisión                     |
| B: dos aceptaciones simultáneas         | Conflicto de revisión                     |
| C: cambio de tarea antes de aceptar     | Rechazo por origen desactualizado         |
| D: aceptación antes de cambiar la tarea | Plan aceptado marcado como desactualizado |
| E: REPEATABLE READ                      | Error de serialización `40001`            |

No se publican identificadores de cuentas, credenciales, datos personales ni
cadenas de conexión. Estos resultados corresponden a TEST; no constituyen una
aplicación en el proyecto original ni una integración de persistencia en la web.

## Arquitectura definida antes de implementar

Rama: `codex/planning-persistence-v1`. Alcance exclusivo de backend. Las siete
migraciones históricas y el motor V1 se conservan. La octava se preparó inicialmente
sin aplicación remota; el responsable confirma ahora su aplicación exclusiva en TEST.

- `study_plans`: propietario derivado de auth.uid(), horizonte inclusivo de siete
  días, motor weekly-v1, política, estado draft/accepted, revisión, versión de
  origen y copia de los datos de origen tomada por PostgreSQL.
- `study_blocks`: UUID persistente independiente del ID temporal del motor,
  FK compuestas para plan, propietario, tarea y asignatura. Los nombres se guardan
  desde las tablas autorizadas para conservar el contexto si se elimina el origen.
- Las referencias a tarea/asignatura pasan a NULL al eliminar el origen. El bloque
  histórico permanece con sus etiquetas. El borrador queda desactualizado y no
  puede editarse ni aceptarse; un plan aceptado conserva su distribución.
- Solo SELECT directo con RLS. Todas las escrituras de planificación pasan por
  RPC con auth.uid(), privilegios mínimos y search_path vacío.
- Un contador privado por propietario cambia mediante triggers de las seis fuentes.
  Las RPC y los triggers comparten la misma fila de bloqueo. Así se incluyen
  inserciones, borrados, cambios de progreso y excepciones, también desde las APIs
  existentes. No se depende de una huella elegida por el navegador.
- Una RPC nueva entrega el input completo del motor y su versión en una lectura
  protegida. La futura interfaz deberá generar desde ese contrato para guardar;
  la propuesta temporal actual no cambia en esta fase.
- Guardar/editar reemplaza el conjunto de bloques en una transacción, valida
  capacidad, trabajo pendiente, propiedad y fechas; cualquier fallo revierte todo.
- Se exige revisión esperada en edición y aceptación. Los borradores desactualizados
  se rechazan; se necesita generar otro borrador desde un snapshot nuevo.
- Aceptar revalida todo y reserva el horizonte completo. No se permiten horizontes
  aceptados solapados del mismo propietario. También se evita reservar dos veces
  los minutos de una tarea contando todos sus bloques aceptados.
- Esa reserva de minutos es conservadora: no hay liberación automática por fechas
  ni por progreso, ni cancelación de planes aceptados en esta fase. Una futura fase
  debe definir explícitamente cómo liberar reservas; no se infiere trabajo realizado.
- Ninguna operación modifica tareas, estimaciones, estados o disponibilidad.
- Este backend no añade botones de persistencia. El rediseño de la propuesta
  temporal se documenta por separado en la guía UX/UI.

Las pruebas locales ejecutan SQL real con PGlite (PostgreSQL en memoria), además
de las APIs TypeScript. PGlite no reproduce PostgREST, Auth remoto ni dos sesiones
PostgreSQL simultáneas. Las pruebas SQL transaccionales A/B y el procedimiento de
concurrencia real se conservan para regresiones; los resultados remotos comunicados
por el responsable se registran arriba de forma independiente.

Referencias de diseño: [consistencia con bloqueos de PostgreSQL](https://www.postgresql.org/docs/17/applevel-consistency.html),
[volatilidad y snapshots](https://www.postgresql.org/docs/17/xfunc-volatility.html),
[RPC y privilegios en Supabase](https://supabase.com/docs/guides/database/functions).

## Implementación final y garantías

La migración es `20261104120000_create_planning_persistence.sql`.
El responsable confirma que se aplicó exclusivamente en Supabase TEST, con las
ocho versiones registradas; no se aplicó al proyecto original. La migración no
crea datos académicos ni importa propuestas anteriores. Las tablas nuevas tienen RLS de lectura por propietario. Se revocan
escrituras directas incluso a `authenticated`; solo las seis RPC públicas
pueden guardar/editar/aceptar. Los helpers están en un esquema sin USAGE público,
con EXECUTE revocado y search_path vacío. El propietario de las funciones es el
rol que aplica la migración: usar el flujo CLI de administración documentado.

Los permisos de TRUNCATE de los roles de aplicación se revocan en las siete tablas
anteriores. Este permiso puede venir de los valores por defecto y elude RLS y
triggers de fila; el CRUD de las pantallas existentes no lo necesita.

### Tablas y borrados

`study_plans` tiene PK UUID, FK a Auth con cascada de cuenta, UNIQUE(id,user_id),
fecha inicial 0001-01-01..9999-12-25, final = inicial + 6, versión weekly-v1, política
exacta del motor, estado draft/accepted, revisión entera creciente y source_revision
bigint. Guarda source_snapshot construido por PostgreSQL y accepted_at coherente
con el estado. Los índices cubren propietario/creación y horizontes aceptados.

`study_blocks` tiene UUID de PostgreSQL, FK compuesta (plan_id,user_id), FK
(task_id,subject_id,user_id), FK (subject_id,user_id), fecha, posición única por
plan/día, duración, nombres/color copiados desde las tablas del propietario,
explicación, prioridad opcional, motivo y origen proposed/manual. La migración añade
la clave compuesta necesaria a study_tasks sin cambiar sus filas ni APIs.

Borrar tarea/asignatura conserva el bloque histórico y sus etiquetas; las referencias
se anulan. Una restricción impide task_id sin subject_id. Un trigger del bloque limpia
también task_id cuando la cascada de asignatura anula subject_id, independientemente
del orden de las acciones referenciales. Esta situación se detectó y corrigió con una
prueba que borra directamente una asignatura con bloques aceptados.

Eliminar una cuenta elimina sus planes y bloques. El contador privado NO tiene FK
a Auth: conserva una tumba técnica UUID/revisión para no reintroducir una versión
antigua si se reutilizara el UUID y para no interferir con cascadas de Auth.
No contiene emails, contraseñas ni nombres. Su mantenimiento administrativo futuro
no debe reiniciar contadores de cuentas activas.

### Transacción, frescura y concurrencia

El estado privado `planning_private.source_versions` se bloquea mediante un UPSERT
que hace una actualización real, incluso si no cambia el valor del contador.
Todas las escrituras por fila de asignaturas, exámenes, temas, tareas, semana y
excepciones adquieren esa misma fila antes de modificar el origen e incrementan
el contador en la misma transacción. Esto incluye inserciones que una lista de
locks sobre filas existentes no detectaría. No se inventa una huella desde JS.

Las RPC de snapshot, guardado, edición y aceptación son VOLATILE: tras adquirir
el bloqueo consultan con una sentencia nueva. El UPSERT evita usar silenciosamente
un snapshot antiguo de Repeatable Read; PostgreSQL puede devolver 40001.
El orden normal es guardia del propietario y después fila del plan. Dos operaciones
de planificación del mismo usuario se serializan hasta el COMMIT/ROLLBACK; usuarios
distintos usan filas distintas.

En READ COMMITTED, la comprobación de aceptación observa el estado de origen que
ha confirmado el escritor anterior. Los escritores siguientes esperan y, al
confirmar después de la aceptación, marcan el plan aceptado como desactualizado.
Aceptación válida en su punto de serialización no significa bloquear para siempre
el progreso futuro del estudiante.

La edición exige la revisión del plan que se abrió. Un éxito incrementa la revisión;
el siguiente escritor con la revisión anterior recibe SF002 y no toca nada.
Aceptar también incrementa revisión. Un plan aceptado no vuelve a draft ni permite
ediciones mediante estas RPC.

Puede haber deadlocks con una eliminación concurrente que ya haya bloqueado una
fila de origen y posteriormente espere la guardia, mientras guardar necesita la FK
de esa fila. PostgreSQL aborta una transacción: no hay confirmación parcial. La API
distingue 40P01/40001/55P03/57014 como concurrencia. No se reintentan escrituras
silenciosamente; la futura UI deberá releer antes de reintentar.

### Reglas verificadas en PostgreSQL

- Campos permitidos, formato JSON, UUID, enteros, máximos y tamaño del payload:
  hasta 10080 bloques, 8 MiB de JSON y 20 líneas de explicación de 2000 caracteres.
- Tarea existente del mismo propietario y asignatura; nunca una relación ajena.
- Siete fechas civiles; deadline inclusivo y examen vinculado exclusivo.
- Tareas pendientes/en progreso y minutos restantes positivos.
- Capacidad diaria por excepción preferente sobre semana. Null no equivale a cero
  ni permite asignar bloques. Se suma el conjunto completo, no bloque por bloque.
- Suma por tarea más todas sus reservas aceptadas <= trabajo pendiente actual.
- Posiciones únicas por día, IDs existentes del mismo borrador para conservarlos.
  Los bloques nuevos omiten ID; no pueden apropiarse de un UUID existente.
- Estado, revisión y versión de origen antes de editar o aceptar.
- En aceptación: al menos un bloque y ningún horizonte aceptado solapado.
- Cualquier error revierte cabecera, sustitución de bloques, revisión y estado.
- Guardar, consultar y aceptar no escriben en tareas, progreso ni disponibilidad.

### Límites deliberados

Las reservas de tareas son globales y conservadoras, también para planes con fechas
pasadas. No se liberan porque haya pasado el día ni se deduce qué bloques se
realizaron a partir de completed_minutes. Cancelación, archivo y liberación explícita
requieren otra fase. Esto puede rechazar propuestas factibles de la semana siguiente;
es una restricción conocida, no una aceptación que duplique trabajo.

El motor V1 no conoce esas reservas. Su input sigue representando el trabajo
pendiente original. La futura interfaz debe explicar un error reservation_conflict
y permitir revisar los bloques; no debe reducir estimaciones/progreso para evitarlo.

Cambios de origen posteriores a aceptar conservan la distribución aceptada, pero
is_stale pasa a true. Las únicas modificaciones automáticas en bloques aceptados
son la limpieza de referencias eliminadas y updated_at; duración/fecha/posición
no cambian por ello. No se actualiza automáticamente la propuesta.

El contador es por usuario: incluso cambios fuera de los siete días, nombres o
valores restaurados invalidan borradores. Es conservador. Realtime, refresco
automático y rebase de borradores antiguos no están implementados.

Los metadatos iniciales de recomendación son texto/puntuación enviados por el cliente
y validados en tamaño/tipo. No se certifica criptográficamente que los produzca el
motor. La seguridad se basa en validar la viabilidad actual, no en confiar en esas
explicaciones. Al editar geometría/tarea/asignatura se borran prioridad y motivo y
se sustituye la explicación por una nota de edición manual. Para bloques sin
cambios se conserva la explicación guardada; no se acepta su sustitución arbitraria.

Las garantías protegen a usuarios autenticados de la aplicación. Un administrador
que desactive triggers, cambie funciones, use TRUNCATE administrativo o escriba como
propietario del esquema está fuera del contrato. No existen RPC de borrado,
cancelación, liberación o cambio de propietario en esta fase.

## Contratos para la futura interfaz

Archivo de entrada: `src/features/planning/persistence/persistence.api.ts`.
Ninguna de sus seis operaciones recibe user_id para autorización. La base lo
obtiene mediante auth.uid().

| Función TypeScript                                       | RPC                          | Contrato                                                                                 |
| -------------------------------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------- |
| getPlanningSourceSnapshot(startDate, maxBlockMinutes=60) | get_planning_source_snapshot | Devuelve {input,source_revision}; input completo para WeeklyPlanInput                    |
| saveStudyPlanDraft(input)                                | save_study_plan_draft        | {start_date,source_revision,max_block_minutes?,blocks}; crea UUID y revisión 1           |
| listStudyPlans(options?)                                 | list_study_plans             | {status?,cursor?,limit?}; página de 1..100, cursor (created_at,id) descendente           |
| getStudyPlan(planId)                                     | get_study_plan               | Un resultado coherente con plan, todos sus bloques, revisión actual de origen e is_stale |
| updateStudyPlanDraft(input)                              | update_study_plan_draft      | {plan_id,expected_revision,blocks}; reemplazo completo y atómico                         |
| acceptStudyPlan(input)                                   | accept_study_plan            | {plan_id,expected_revision}; revalida, acepta e incrementa revisión                      |

source_revision viaja como string decimal para evitar pérdida de precisión de bigint
en JavaScript. revision del plan es un entero PostgreSQL. Las respuestas se validan
con Zod; un formato de servidor inesperado se rechaza en vez de presentar datos
parciales.

Cada bloque editable usa {id?,task_id,subject_id,date,order,minutes}. Para un bloque
nuevo se omite id; para conservarlo se usa el UUID devuelto por PostgreSQL. Los
bloques omitidos se eliminan del borrador; una lista vacía guarda un borrador vacío
pero no permite aceptarlo. Se admiten posiciones con huecos siempre que sean únicas.

Los campos opcionales explanation/priority_score/selection_reason se conservan del
motor al crear. En ediciones manda la política del servidor descrita arriba. Las
etiquetas de respuesta task_title/subject_name/subject_color provienen de tablas
autorizadas, no de campos editables. task_id y subject_id de respuestas son nullables
por borrados de origen; el editor debe bloquear aceptación si is_stale es true.

Flujo previsto, sin implementarlo todavía en la pantalla:

```ts
const snapshot = await getPlanningSourceSnapshot(startDate);
const proposal = generateWeeklyPlan(snapshot.input); // mismo motor V1
const input = draftInputFromProposal(snapshot, proposal);
const saved = await saveStudyPlanDraft(input);
// Más adelante, solo por una acción explícita del estudiante:
await acceptStudyPlan({
  plan_id: saved.plan.id,
  expected_revision: saved.plan.revision,
});
```

draftInputFromProposal solo adapta una propuesta YA generada; no calcula, no hace
peticiones, no guarda y elimina todos los IDs temporales del motor. No se debe
obtener un token nuevo para adjuntarlo a una propuesta vieja: siempre generar a
partir del input de esa misma llamada de snapshot.

La pantalla temporal de 3B-1 sigue usando su adaptador anterior y NO se conecta a
estas operaciones. No posee source_revision autoritativa y no hay botones nuevos.
La siguiente fase deberá adoptar explícitamente el flujo anterior.

La UI futura deberá separar caché por usuario, desmontar estado al cambiar sesión,
invalidar lista/detalle tras éxito y respetar la nueva revisión. No debe habilitar
aceptación para planes aceptados, desactualizados o vacíos. En conflictos debe
recargar y pedir una decisión al estudiante. Si se pierde la respuesta de una
escritura, consultar antes de reintentar: guardar borrador no tiene clave de
idempotencia y podría producir borradores duplicados. No aceptar automáticamente
el último borrador.

### Errores estables

| SQLSTATE                      | kind TypeScript      | Acción futura                                 |
| ----------------------------- | -------------------- | --------------------------------------------- |
| 42501                         | permission           | Revisar sesión/referencias accesibles         |
| SF001 / 22xxx / restricciones | validation           | Corregir los datos                            |
| SF002                         | revision_conflict    | Releer plan; no sobrescribir                  |
| SF003                         | stale_source         | Obtener snapshot y generar otro borrador      |
| SF004                         | immutable_plan       | Mostrar plan aceptado sin edición             |
| SF005                         | overlap              | Revisar el horizonte ya reservado             |
| SF006                         | reservation_conflict | Revisar presupuesto pendiente y reservas      |
| SF007                         | not_found            | No distinguir inexistente de plan ajeno       |
| 40001 / 40P01 / 55P03 / 57014 | concurrency          | Releer antes de reintentar                    |
| Sin código de respuesta       | network              | Comprobar si la escritura llegó a confirmarse |

Se muestran mensajes españoles sin UUID ni detalles internos. Las causas quedan
disponibles para depuración, pero no deben enviarse a registros públicos ni a la UI.
No hay reintentos automáticos de escritura dentro de esta API.

## Resultados locales

Entorno: Node 24.17.0, npm 11.13.0 y PGlite 0.5.15 (PostgreSQL 18.6 en WASM).
Se añadió PGlite solo a devDependencies, bloqueado con npm; no se importa en la web.

- Validación inicial del backend: **181 tests Node superados**, 149 anteriores y
  32 nuevos (21 API, 5 SQL, 6 guardas). El cierre conjunto con UX/UI y vigencia
  alcanza **213 pruebas superadas**: se añaden 15 de rediseño y 17 de vigencia.
- La prueba SQL nueva ejecuta **163 comprobaciones** de catálogo, privilegios,
  RLS A/B simulado, reglas de negocio, frescura, atomicidad, historial y cascadas.
- Las **159 comprobaciones SQL históricas** también pasan después de la octava
  migración. Ambas suites revierten fixtures con ROLLBACK.
- Las ocho migraciones reales se instalan desde cero en el PostgreSQL local en memoria.
- TypeScript sin errores; ESLint sin errores y con seis advertencias anteriores
  de Fast Refresh en componentes compartidos; build de cliente/servidor correcto.
- El build conserva los avisos de tamaño y configuración existentes. Se ejecuta con
  variables VITE vacías solo en su proceso, sin escribir entornos privados.

PGlite ejecuta SQL/RLS/triggers de PostgreSQL reales, con esquemas Auth/Storage mínimos
simulados. No verifica firmas JWT, login, PostgREST ni la configuración real de TEST.
Solo dispone de una sesión: las pruebas de revisión secuenciales NO demuestran
bloqueo concurrente entre sesiones. Las garantías de bloqueo están implementadas
en SQL. Su validación remota comunicada por el responsable está registrada al
inicio; no se atribuye a PGlite ni a una ejecución remota de Codex.

### Estado antes de conectar la aceptación a la web

El responsable confirma que la migración, las suites SQL, HTTP A/B y los cinco
casos de concurrencia en TEST han superado la validación descrita arriba.
La [guía de validación](planning-persistence-v1-test-validation.md) conserva
los procedimientos para futuras regresiones y distingue resultados de instrucciones.

La interfaz sigue mostrando propuestas temporales y no invoca estas RPC de
persistencia. Conectar guardar, editar y aceptar a la web corresponde a otra
fase. Tampoco se ha aplicado esta migración al proyecto original.

## Archivos de la entrega

Nuevos:

- supabase/migrations/20261104120000_create_planning_persistence.sql
- supabase/checks/planning_persistence_catalog.sql
- supabase/tests/planning_persistence.sql
- src/features/planning/persistence/types.ts
- src/features/planning/persistence/validation.ts
- src/features/planning/persistence/persistence.api.ts
- tests/support/persistence-database.mjs
- tests/planning-persistence-api.test.mjs
- tests/planning-persistence-sql.test.mjs
- tests/planning-persistence-guard.test.mjs
- scripts/verify-planning-persistence-supabase.mjs
- Esta guía.
- docs/planning-persistence-v1-test-validation.md

Modificados: README.md, package.json y package-lock.json. bun.lock se conserva,
npm sigue siendo el gestor principal. El alcance del backend no modifica componentes, rutas,
adaptadores 3B-1 ni motor. Los cambios UX/UI y de vigencia ya existentes se conservan
por separado, junto con las correcciones de formato. Las ocho migraciones locales,
secretos e historial privado permanecen intactos en esta actualización documental.
El [inventario definitivo](planning-integration-readiness.md) separa ambos grupos.
No se ejecutan git add, commit, push ni merge.

La [guía de revisión y validación en TEST](planning-persistence-v1-test-validation.md)
incluye los pasos de CLI, SQL, HTTP y concurrencia entre sesiones.
