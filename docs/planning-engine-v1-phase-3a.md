# Fase 3A — motor semanal V1

## Estado y límites de esta entrega

Motor puro en `codex/planning-engine-v1`, comprobada tras crear la rama desde la
terminal del responsable. Las fases 1, 2A, 2B y 2C están integradas en main según
su confirmación; no se ha hecho fetch, merge, commit ni push en esta entrega.
El historial del chat que ya estaba sin seguimiento se conserva intacto.

Se revisaron los tipos y las siete migraciones. No hay cambios de esquema,
dependencias nuevas, claves, accesos HTTP ni operaciones contra Supabase.
Tampoco hay cambios de interfaz, dashboard, calendario, Auth o Storage.

El resultado es una **propuesta temporal**, sin persistencia ni aceptación.
No se cambian tareas, minutos completados, disponibilidad ni registros remotos.

## Datos disponibles y límites del modelo

- Las tareas tienen estimación positiva, minutos completados acumulados, importancia
  1–5, estado y fecha límite opcional. Tema/examen son opcionales, con FK compuestas
  por usuario/asignatura. Solo su trabajo pendiente se puede asignar.
- Temas: dificultad e importancia 1–5; dominio 1–5 o null. El dominio null no implica
  que sea bajo. Los valores 3 almacenados por defecto para otras valoraciones no
  permiten distinguir una elección expresa de un valor inicial; el motor utiliza
  los datos guardados, sin inventar otros.
- Exámenes: fecha civil, sin hora. Por ello V1 excluye **todo el día del examen**.
- Disponibilidad: minutos diarios por día ISO y excepciones únicas por usuario/fecha.
  No hay franjas horarias, descansos, tiempos de traslado ni horas exactas.
- No se usan `subjects.next_exam_date`, `subjects.estimated_hours`, el progreso
  porcentual de la asignatura ni metadatos de PDFs como sustitutos de estimaciones,
  fechas o dominio. No se deduce un examen para tareas sin `exam_id`.
- Todas las tareas pueden comenzar desde el inicio del horizonte; no hay fechas
  de liberación, prerrequisitos, costes de cambio ni bloques indivisibles.

## API pública y arquitectura

```ts
import { generateWeeklyPlan } from "@/features/planning/engine";

const proposal = generateWeeklyPlan({
  user_id: authenticatedUserId,
  start_date: "2026-11-02",
  subjects,
  exams,
  topics,
  tasks,
  weekly_availability: weekly,
  availability_overrides: exceptions,
  max_block_minutes: 60, // opcional, 1–1440; valor de política inicial 60
});
```

Acepta snapshots mínimos derivados mediante `Pick` de los tipos existentes.
Los registros completos devueltos por las APIs también son compatibles; los
campos de presentación/timestamps no utilizados se descartan al validar.
El usuario y la fecha inicial son explícitos. No se consulta el reloj.

| Archivo del motor         | Responsabilidad                                              |
| ------------------------- | ------------------------------------------------------------ |
| `types.ts`                | Contratos de entradas, propuesta, bloques, factores y avisos |
| `validation.ts`           | Zod, unicidad, propietario, referencias y orden canónico     |
| `capacity.ts`             | Siete días efectivos y elegibilidad según los plazos         |
| `priority.ts`             | Fórmula y desglose por factores disponibles                  |
| `allocation.ts`           | Reservas de plazos, reparto entre asignaturas y bloques      |
| `explanations.ts`         | Explicaciones y avisos estructurados en español              |
| `generate-weekly-plan.ts` | Orquestación pura y contabilidad de pendientes               |
| `index.ts`                | Entrada pública y tipos exportados                           |

Reutiliza `getRemainingTaskMinutes()`, `getSevenDayAvailability()`, los esquemas de
creación existentes y sus restricciones. No utiliza el helper numérico antiguo
que confunde falta de configuración con cero: la capacidad rica conserva null.

Las importaciones internas explícitas `.ts` permiten ejecutar el motor con Node 24
sin Vite ni un servidor. Es código TypeScript válido para la configuración actual.

### Validación e aislamiento

Se rechaza el conjunto completo con `ZodError` si contiene:

- Usuarios mezclados en cualquiera de las seis colecciones.
- IDs duplicados, dos días semanales iguales o dos excepciones para la misma fecha.
- Asignaturas ausentes o relaciones tema/examen de otra asignatura o inexistentes.
- Estimaciones ausentes, null, no positivas o fraccionarias; contadores inválidos;
  valoraciones/estados inválidos; fechas imposibles; política de bloques inválida.
- Inicio que no permite siete fechas dentro de los años 0001–9999.

Una estimación ausente **no se sustituye** por 30/60 minutos ni por horas de asignatura.
Un snapshot inválido no produce un plan parcial silencioso. El futuro adaptador deberá
capturar los issues de Zod y pedir corregir/cargar los datos.

Los campos nulos válidos, como dominio, tema, examen y fecha límite, sí se aceptan
con factores omitidos y avisos cuando corresponde. Las listas se ordenan por ID
binario, día ISO o fecha; el resultado no depende del orden recibido.

Esta validación es aislamiento de los datos proporcionados, **no autenticación**:
el llamante debe usar el usuario autenticado y cargar datos autorizados. No sustituye
RLS. La futura lectura deberá traer todos los padres referenciados y gestionar
paginación; no se reinterpretan referencias ausentes como vínculos opcionales.

## Restricciones obligatorias

1. Horizonte de siete fechas consecutivas desde `start_date`, ambas puntas incluidas.
2. Capacidad efectiva: excepción primero, luego semana, después null/Sin definir.
   Null y cero no reciben trabajo. Para sumar capacidad conocida, null aporta cero
   minutos asignables, pero conserva su significado y genera aviso.
3. Solo tareas activas con trabajo pendiente positivo. Completadas/canceladas aportan
   cero por el helper; una activa con tiempo real mayor o igual que la estimación
   también queda ignorada. No se vuelve a restar progreso después.
4. Nunca superar capacidad diaria ni pendientes de la tarea. Minutos y bloques
   siempre enteros y positivos.
5. La fecha límite de tarea es **inclusiva**: se puede estudiar en esa fecha civil.
6. El examen vinculado es **exclusivo**: solo fechas anteriores. Si coexisten ambas
   restricciones se aplica la más estricta, sin desplazarlas para encajar trabajo.
7. Una tarea cuyo examen ya llegó o cuyo plazo pasó queda sin planificar. V1 no
   propone trabajo tardío para ocultar un incumplimiento.
8. Se permiten cortes de un minuto si son necesarios para respetar una reserva.
   El máximo de bloque es una política organizativa configurable, no una sesión
   Pomodoro ni una estimación del trabajo.

No existen horas de inicio/fin ni duración de descansos en la propuesta.

## Prioridad: fórmula exacta

En cada asignación se recalcula la puntuación con los pendientes y capacidad aún
libres de ese momento. `initial_priority` conserva el desglose inicial de cada tarea.

Sea `d` el número de días civiles desde la fecha de asignación hasta el último día
permitido por el plazo/examen; para el examen se resta un día. Si no hay ninguna
restricción de fecha, `d = null`.

Sea `C` la suma de capacidad conocida todavía libre entre la fecha actual y el
final del horizonte, limitada además a las fechas permitidas para esa tarea.
No se supone capacidad después del séptimo día.

| Factor                | Normalización [0,1]                             | Peso |
| --------------------- | ----------------------------------------------- | ---: |
| Urgencia              | `1 / (1 + max(0,d))`; ausente si no hay fecha   |    4 |
| Importancia de tarea  | `(importancia - 1) / 4`                         |    2 |
| Importancia de tema   | `(importancia - 1) / 4`; ausente sin tema       |    1 |
| Dificultad de tema    | `(dificultad - 1) / 4`; ausente sin tema        |    1 |
| Necesidad por dominio | `(5 - dominio) / 4`; ausente si null o sin tema |    1 |
| Presión de carga      | `min(1, pendientes / C)`; 1 si C=0              |    2 |

```text
A = conjunto de factores disponibles
P = round(100 × Σ(w[f] × x[f], f∈A) / Σ(w[f], f∈A), 6 decimales)
```

Un factor ausente tiene `normalized: null` y `contribution: null`; su peso se
excluye del denominador. No se le asigna cero, un dominio medio ni una dificultad
inventada. La importancia de tarea y presión siempre están disponibles y evitan
un denominador vacío. El redondeo se aplica antes de comparar puntuaciones.

Ejemplos comprobados:

- Con todos los factores normalizados a 1, peso disponible 11: **100/100**.
- Tarea sin tema/examen/plazo, importancia 3, pendiente 90 y capacidad 840:
  peso disponible 4, puntuación **30.357143/100**.
- Dominio null: se omite. Dominio 1: necesidad 1. Dominio 5: necesidad 0.

Es una heurística inicial versionada, no un modelo pedagógico validado ni una
probabilidad de aprobar. Puntuaciones con distintos factores disponibles pueden
variar por la renormalización; las restricciones de plazo se protegen separadamente.

## Asignación y protección de plazos

Se recorren las siete fechas en orden, asignando bloques mientras haya capacidad.

Antes de elegir, para cada prefijo de días hasta una fecha límite dentro del horizonte:

```text
D[k] = pendientes todavía exigibles cuyo último día permitido está en ese prefijo
C[k] = capacidad conocida libre desde hoy hasta ese día
holgura[k] = max(0, C[k] - D[k])
```

Para trabajo cuyo plazo sea posterior a ese prefijo, esté fuera del horizonte o
no exista, el siguiente bloque no puede consumir más que esa holgura. El bloque
queda limitado por el mínimo de:

- Pendientes de la tarea.
- Capacidad libre del día.
- Máximo de bloque configurado.
- Todas las holguras de plazos anteriores aplicables.

Se protege también el plazo del séptimo día frente a trabajo sin plazo o posterior
al horizonte. Si un prefijo ya está sobrecargado, su holgura es cero y se prioriza
su trabajo pendiente antes de dedicar capacidad a plazos posteriores. Las tareas
que ya vencieron en días anteriores se excluyen de las reservas posteriores porque
esa capacidad ya no puede recuperarlas.

Entre candidatos con un bloque permitido positivo se elige:

1. Asignatura con menos minutos asignados **hoy**.
2. Después, asignatura con menos minutos asignados en **toda la propuesta**.
3. Mayor puntuación P.
4. Plazo efectivo más cercano; sin plazo al final.
5. ID de tarea en orden binario ascendente.

Así se favorece variedad cuando queda holgura, sin gastar reservas necesarias
para plazos anteriores. No es un reparto 50/50 obligatorio ni una cuota rígida por
asignatura: si una sola asignatura necesita toda la capacidad para su examen,
puede utilizarla. El equilibrio es una preferencia posterior a las reservas.

Bajo el modelo V1 (todo el trabajo disponible desde el inicio, divisible, sin
prerrequisitos y con capacidad conocida), la reserva preserva la factibilidad de
los plazos dentro del horizonte cuando todos los prefijos eran factibles al inicio.
Las pruebas incluyen 100 escenarios construidos factibles para verificarlo.
Si ya hay sobrecarga, no se promete completar todas las tareas ni maximizar el
número de tareas terminadas.

Cada bloque incluye el desglose de P y una `selection_reason`:

- `deadline_protection`: la reserva limita o excluye alternativas.
- `subject_balance`: se eligió otra alternativa por menor carga de asignatura.
- `priority`: puntuación/plazo/ID entre alternativas con el mismo nivel de reparto.

Las explicaciones indican pendientes antes del bloque, puntuación, restricciones y
factores omitidos. Ningún bloque cambia la tarea original.

## Resultado y advertencias

`WeeklyPlanProposal` incluye versión, usuario, horizonte, política, siete días,
bloques, contabilidad por tarea, tareas ignoradas, trabajo no planificado y avisos.

Cada día conserva `available_minutes: null | number`, origen, minutos asignados,
minutos libres conocidos o null y sus bloques en orden. No se generan UUID ni fechas
de creación; los IDs de bloque son identificadores locales deterministas derivados
de fecha, orden y tarea, no claves listas para insertar en PostgreSQL.

Cada tarea activa conserva sus pendientes iniciales, asignados, no asignados,
restricciones y prioridad inicial. El trabajo no planificado se clasifica:

- `outside_allowed_dates`: no queda fecha permitida en el horizonte.
- `deadline_capacity_shortfall`: no cabe todo antes del plazo dentro del horizonte.
- `horizon_capacity_shortfall`: queda trabajo para horizontes posteriores o no cabe
  en estos siete días. **No se declara incumplido un plazo futuro fuera del horizonte.**

Los avisos tienen código, severidad, mensaje y referencias opcionales. Incluyen
capacidad sin definir, tema/dominio ausentes, falta de plazo, examen de asignatura
no vinculado, examen/plazo ya alcanzado, sobrecarga global, sobrecarga por prefijo
de plazo y trabajo no planificado. Los déficits de prefijos pueden solaparse:
no deben sumarse para obtener pendientes; se usa `summary.unplanned_minutes`.

En cada propuesta se verifica por pruebas:

```text
asignado[día] <= capacidad conocida[día]
Σ minutos[tarea] <= getRemainingTaskMinutes(tarea)
pendientes iniciales = asignados + no asignados
fecha del bloque <= deadline, si existe
fecha del bloque < fecha del examen vinculado, si existe
```

## Ejemplo ejecutado realmente

El script siguiente es autónomo y usa únicamente datos sintéticos:

```powershell
node scripts/example-weekly-plan.mjs
```

Imprime la entrada y la propuesta completa en JSON. También se conserva su salida
en [examples/weekly-plan-v1.json](examples/weekly-plan-v1.json), generada por ese
mismo motor y contrastada con el ejemplo automatizado.

Entrada resumida, inicio lunes **2026-11-02**:

| Dato                      | Valor                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------ |
| Álgebra: Repasar matrices | 90 estimados − 30 completados = 60 pendientes; importancia 4; examen 2026-11-03      |
| Tema Matrices             | Dificultad 4, importancia 5, dominio null                                            |
| Historia: Preparar ensayo | 150 pendientes; importancia 3; plazo inclusivo 2026-11-05                            |
| Historia: Lectura libre   | 60 pendientes; importancia 3; sin plazo                                              |
| Semana habitual           | Lunes 90, martes 60, miércoles 120, viernes 60, sábado 0; jueves/domingo sin definir |
| Excepción                 | Miércoles 2026-11-04: 0 minutos                                                      |

Propuesta obtenida:

| Fecha      | Capacidad (min) | Bloques y puntuación en el momento de asignación                           |
| ---------- | --------------: | -------------------------------------------------------------------------- |
| 2026-11-02 |              90 | Repasar matrices: 60 min (85.833333/100); Preparar ensayo: 30 min (50/100) |
| 2026-11-03 |              60 | Preparar ensayo: 60 min (54.166667/100)                                    |
| 2026-11-04 |               0 | —                                                                          |
| 2026-11-05 |     Sin definir | —                                                                          |
| 2026-11-06 |              60 | Lectura libre: 60 min (75/100)                                             |
| 2026-11-07 |               0 | —                                                                          |
| 2026-11-08 |     Sin definir | —                                                                          |

Resultado real: **270 pendientes, 210 asignados, 60 sin planificar**, correspondientes
al ensayo. No se mueve ese trabajo al viernes porque su plazo fue el jueves.
El viernes sí admite Lectura libre, que no tiene ese plazo. El miércoles de 120
minutos habituales queda a cero por la excepción. Hay dos días sin definir.

Se emiten avisos de dominio ausente, capacidad sin definir, sobrecarga antes del
plazo y trabajo no planificado, entre otros informativos. Ninguna cuenta real,
credencial ni dato de estudiante forma parte del ejemplo.

## Ejecutar y evaluar las pruebas

Desde la raíz, con Node 24 y npm:

```powershell
node --test tests/planning-engine.test.mjs
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
node --check scripts/example-weekly-plan.mjs
npm run build
```

Resultado de esta entrega: **30 pruebas del motor** y **124 pruebas totales**
superadas, incluidas las 94 de fases anteriores. Dos pruebas recorren además
160 escenarios reproducibles de invariantes y 100 escenarios factibles de plazos:
**260 escenarios**, no 260 tests adicionales en el contador de Node.

Se cubren todos los casos solicitados: varias asignaturas, examen inminente,
plazos simultáneos, insuficiencia, cero/null/excepción, progreso parcial y estados
terminales, tareas largas, sin tema/examen, dominio null, fechas dentro/fuera del
horizonte, conjunto vacío, repetición, permutación, entrada congelada y aislamiento.

Las fechas se prueban en UTC, Europe/Madrid, America/New_York y Pacific/Kiritimati,
incluidos cambios de horario, bisiestos y años extremos. Otra prueba prohíbe imports
de React, Supabase, APIs y módulos de red, además de impedir fetch, Math.random y
Date.now al ejecutar el motor.

TypeScript, build cliente/SSR y comprobación sintáctica pasan. ESLint termina con
0 errores y los 6 avisos previos de Fast Refresh. Se añadió únicamente el salto de
línea final que faltaba en `subjects.api.ts`, sin alterar su código funcional.
Build conserva los avisos previos sobre tamaño del chunk principal,
`vite-tsconfig-paths` y omisión de Nitro fuera de Lovable.

La aplicación aún no importa el motor desde ninguna pantalla: el build es una
regresión de la aplicación, TypeScript verifica el motor y las pruebas lo ejecutan
realmente en Node. No se han repetido pruebas HTTP ni SQL remotas.

## Pendiente para la futura interfaz y aceptación

1. Cargar un snapshot completo autorizado: usuario, tareas y todos sus padres,
   disponibilidad y excepciones que cubran exactamente el horizonte.
2. Mostrar los factores omitidos, capacidad sin definir y trabajo que no cabe,
   sin presentar una propuesta parcial como una planificación completa.
3. Permitir revisar los cortes pequeños de bloques y valorar la política de 60 min.
   No hay validación pedagógica de pesos, duración de bloques o equilibrio.
4. Decidir cómo tratar tareas vencidas: V1 las deja pendientes; una futura opción
   deberá pedir un cambio explícito, sin alterar automáticamente sus plazos.
5. Definir aceptar/rechazar/editar/recalcular, selección de versiones y tratamiento
   de propuestas solapadas. Nada de ello está implementado.
6. Al aceptar, volver a validar progreso, estados, plazos y capacidad actuales:
   los datos pueden cambiar después de generar esta propuesta. No sumar
   nuevamente minutos completados ni contarlos como trabajo realizado.
7. Diseñar transacción, control de concurrencia, validación de propietario y RLS para
   las futuras tablas. No persistir IDs locales de bloque como si fueran UUID.

Posibles datos de una futura `study_plans`: UUID, user_id, rango, versión de motor,
política, estado, snapshot o huella de entradas, avisos y timestamps de servidor.
Posibles datos de `study_blocks`: UUID, plan_id, user_id, task_id, subject_id,
topic_id/exam_id opcionales, fecha civil, orden, minutos, prioridad y explicación.
Habría que definir restricciones, claves compuestas, RLS, atomicidad y política de
solapamiento antes de migrar. **No se crean estas tablas en Fase 3A.**

El algoritmo es voraz y explicable; no optimiza globalmente aprendizaje, cambios
de contexto ni número de tareas completadas. Su coste depende de las tareas y
bloques: aproximadamente O(B × (7N + N log N)). Al asignar al menos un minuto por
iteración y existir como máximo 7×1440 minutos, B está acotado por 10080.
No modela tiempos exactos, pausas, dependencias ni capacidad fuera del horizonte.

## Verificación de cierre — 03/11/2026

Se reprodujo el fallo de aislamiento en Windows: con `FORCE_COLOR=1` o `3`,
`console.log(90)` imprime `\x1B[33m90\x1B[39m`, mientras que con `0` imprime 90
sin color. Era formato de consola, no un resultado distinto del motor.

El subproceso de esa prueba ahora usa `process.stdout.write(String(...))` y se
ejecuta con `FORCE_COLOR` 0, 1 y 3. Se comprueba el texto exacto `90`, sin eliminar
ANSI ni relajar la aserción. Se conservan los mismos bloqueos de imports, fetch,
reloj y aleatoriedad. El resto del motor solo recibe formato de Prettier,
conservando los comentarios existentes y sin cambiar la lógica.

Validación local de cierre: 124/124 pruebas, TypeScript y build correctos; ESLint
sin errores y con los seis avisos previos de Fast Refresh. No se ejecutan pruebas
remotas ni se inicia Fase 3B. El inventario siguiente es una lista explícita del
contenido del commit; no se ha preparado el índice ni creado commits.

La regla `docs/historial-chat-*.md` en `.gitignore` protege las exportaciones privadas
del chat. Su archivo se conserva en disco y no debe añadirse con `git add -f`.
También quedan fuera los `.env`, credenciales, cachés y artefactos de compilación.

## Inventario

Creados (13):

- `src/features/planning/engine/types.ts`
- `src/features/planning/engine/validation.ts`
- `src/features/planning/engine/capacity.ts`
- `src/features/planning/engine/priority.ts`
- `src/features/planning/engine/allocation.ts`
- `src/features/planning/engine/explanations.ts`
- `src/features/planning/engine/generate-weekly-plan.ts`
- `src/features/planning/engine/index.ts`
- `tests/planning-engine.test.mjs`
- `tests/support/planning-engine-fixtures.mjs`
- `scripts/example-weekly-plan.mjs`
- `docs/planning-engine-v1-phase-3a.md`
- `docs/examples/weekly-plan-v1.json`

Modificados (3):

- `.gitignore`: excluye exportaciones privadas del chat.
- `README.md`: estado del motor, pruebas y enlaces.
- `src/features/subjects/subjects.api.ts`: solo salto de línea final para ESLint.

Se conservan las siete migraciones, `.env.local`, interfaces y el historial del
chat previo. No hay persistencia remota, nuevos planes guardados, cambios en el índice de Git ni commits.
