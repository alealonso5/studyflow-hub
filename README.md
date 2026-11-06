# StudyFlow Hub

Aplicación de estudio con React 19, TypeScript, TanStack Start/Router, TanStack Query,
Vite, Tailwind CSS y Supabase Auth, PostgreSQL y Storage. El diseño actual se conserva.

## Estado de la Fase 1

Validación completada en **Supabase TEST**, según los resultados confirmados por el
responsable del proyecto al cerrar la fase:

- **7 migraciones aplicadas** y **159 comprobaciones SQL superadas** tras la séptima.
- Integración HTTP con **dos usuarios reales**, incluidos los casos de aislamiento A/B.
- CRUD de asignaturas desde la web, subida de PDFs y persistencia de metadatos verificados.
- Advertencia `Function Search Path Mutable` de `public.set_updated_at` corregida.
- Proyecto Supabase original y `.env.local` original conservados.

Los resultados remotos fueron comunicados por el responsable; no se han repetido
durante la preparación de Git. Los registros `VALIDACION` se conservan en TEST.

La Fase 1 añade datos y APIs de exámenes, temas, tareas y disponibilidad. No incluye
el motor de planificación. La Fase 2A incorpora la interfaz de exámenes y
temario; la Fase 2B añade la gestión de tareas y la Fase 2C incorpora disponibilidad
semanal y excepciones en Plan de estudio.
La Fase 3A incorpora el motor semanal y la Fase 3B-1 lo conecta a Plan de estudio
con datos del usuario autenticado. Dashboard y calendario mantienen demostraciones;
el perfil fijo del layout es ficticio y no representa al usuario autenticado.

## Fase 2A: exámenes y temario

En Asignaturas, cada tarjeta ofrece **Planificación de la asignatura**: un panel con pestañas
para crear, editar y eliminar exámenes y temas, con confirmaciones y validación.
Los temas se ordenan con flechas y permiten valorar dificultad, importancia y dominio
opcional. El progreso de la asignatura continúa siendo manual.

El próximo examen de la tarjeta procede de `exams`. La fecha histórica
`subjects.next_exam_date` se conserva sin sincronización ni importación automática,
pero ya no se muestra como próximo examen ni se edita desde el formulario general.
No se han modificado migraciones ni Supabase remoto para implementar estas pantallas.

La Fase 2A fue validada con Supabase TEST e integrada en `main`, según la confirmación
del responsable. Consulta [decisiones y pruebas de Fase 2A](docs/planner-ui-phase-2a.md).

## Fase 2B: tareas de estudio

La tercera pestaña **Tareas** permite crear, editar y borrar tareas de la asignatura,
registrar minutos acumulados y estado, filtrar y ordenar por fecha límite, importancia
o creación. Tema, examen y fecha son opcionales; para crear bastan título y estimación.
El trabajo pendiente se calcula con el helper existente. Completar/cancelar deja cero
pendientes sin cambiar los minutos registrados; se permite superar la estimación.
El porcentaje compara tiempo registrado con estimado, independientemente del estado.

Se reutilizan las APIs y siete migraciones existentes; no se implementa el algoritmo,
sesiones ni temporizadores. El responsable confirma que Fase 2B ya está integrada en
`main`; las comprobaciones remotas no se han repetido en esta entrega. Consulta la
[guía de validación y archivos de Fase 2B](docs/planner-tasks-ui-phase-2b.md).

## Fase 2C: disponibilidad

En **Plan de estudio → Tu disponibilidad** puedes guardar minutos por día ISO,
incluido cero, y crear, editar o eliminar excepciones por fecha. El total semanal
suma solo días configurados; una fecha sin configuración se muestra **Sin definir**,
diferente de un día con 0 minutos. La vista de siete días da prioridad a las excepciones.

Se reutilizan tablas y APIs, sin nuevas migraciones ni algoritmo de distribución.
La Fase 2C está integrada en `main`, según la confirmación del responsable.
Consulta las 28 pruebas añadidas y el procedimiento de regresión en la
[guía de Fase 2C](docs/planner-availability-ui-phase-2c.md).

## Fase 3A: motor semanal V1

`generateWeeklyPlan()` genera propuestas puras de siete días: capacidad efectiva,
bloques por tarea, prioridad explicada, pendientes y avisos. Respeta plazos y el día
del examen, usa solo minutos pendientes y no inventa disponibilidad ni dominio.
No guarda planes ni cambia tareas. La Fase 3A está integrada en `main`, según el
responsable; la Fase 3B-1 reutiliza el motor sin modificar su algoritmo. Consulta la
[documentación técnica y ejemplo real de Fase 3A](docs/planning-engine-v1-phase-3a.md).

Ejemplo completamente local, sin Supabase:

```powershell
node scripts/example-weekly-plan.mjs
```

## Fase 3B-1: propuesta semanal en la web

En **Plan de estudio**, elige una fecha civil y pulsa **Generar mi plan**. Se leen
tus asignaturas, exámenes, temas, tareas y disponibilidad con paginación y se
ejecuta el motor V1. La propuesta temporal muestra siete días, bloques, minutos,
prioridad, explicaciones, advertencias y trabajo sin planificar. No guarda planes
ni cambia el progreso; al cambiar datos o fechas avisa para regenerar.

Se conserva **Configurar disponibilidad**. No se genera un plan al entrar ni se
usan datos de demostración como sustitutos. La revisión local incluye 25 pruebas
nuevas y navegación con fixtures en escritorio/móvil. La Fase 3B-1 está completada
e integrada en `main`, según la confirmación del responsable. Su
[guía técnica de Fase 3B-1](docs/planning-preview-ui-phase-3b-1.md) conserva el
procedimiento y el alcance de la entrega original.

## Fase 3B-2A: backend de persistencia

En `codex/planning-persistence-v1` se preparan tablas de planes/bloques, RPC
atómicas, revisiones, validación de origen y aceptación explícita. La interfaz
sigue generando propuestas temporales y el motor V1 se conserva.

Según la **evidencia comunicada por el responsable**, la octava migración está
aplicada exclusivamente en **Supabase TEST**, con **ocho migraciones registradas**.
No se ha aplicado al proyecto original y `.env.local` sigue apuntando al original.
La migración añade triggers de versión a las fuentes y revoca TRUNCATE de los roles de aplicación. Guardar
o aceptar no cambia progreso ni disponibilidad. Los planes aceptados reservan
horizontes sin solapamiento y minutos de tarea; la liberación de reservas requiere
otra fase.

El responsable comunica **163 comprobaciones SQL nuevas y 159 históricas superadas**
en TEST, HTTP con dos usuarios nuevos, aislamiento RLS y guardado/edición/aceptación
con resultado PASS. También confirma los cinco casos de concurrencia A–E: conflictos
de revisión en edición y aceptación, rechazo por origen desactualizado, plan
aceptado marcado como desactualizado y serialización `40001` en REPEATABLE READ.
El progreso de la tarea de prueba se restauró a cero. **Codex no ejecutó estas
pruebas remotas**; se distinguen de las comprobaciones locales con PGlite.

Consulta [arquitectura y contratos](docs/planning-persistence-v1-phase-3b-2a.md) y
[resultados comunicados y procedimientos de regresión en TEST](docs/planning-persistence-v1-test-validation.md).
No vuelvas a aplicar la octava al TEST ya validado. No se ha realizado commit,
push ni merge.

## Rediseño UX/UI y corrección de vigencia

La propuesta temporal presenta resumen, agenda de siete días, trabajo sin
planificar y avisos agrupados, conservando el motor. Generar o regenerar con
lecturas estables mantiene la propuesta actualizada; cambios de origen o fecha
y recuperar el foco después de generar conservan la advertencia preventiva.
Cambiar de usuario retira la propuesta anterior. La web todavía no ofrece
acciones de persistencia: validar las RPC no las conecta a la interfaz.

Revisa el [rediseño](docs/planning-preview-ux-refresh.md), la
[vigencia](docs/planning-preview-freshness.md) y el
[inventario definitivo en dos grupos](docs/planning-integration-readiness.md).
Las comprobaciones visuales documentadas usan fixtures locales; la evidencia
remota comunicada corresponde al backend.

## Requisitos y gestor de paquetes

- **Node.js 24**; entorno de referencia: Node `24.17.0` y npm `11.13.0`.
- Git y, opcionalmente, VS Code con PowerShell.
- Un proyecto Supabase propio de pruebas con Auth, Data API y Storage disponibles.

**npm es el gestor principal** y `package-lock.json` es el bloqueo utilizado para
instalar y validar localmente. Usa `npm ci`, sin alternar instalaciones con Bun.
`bun.lock` se conserva temporalmente, sin cambios, porque aún no se ha verificado
la selección de gestor en el entorno alojado de Lovable. Ese lockfile histórico
no incluye Supabase y no debe utilizarse para reproducir esta entrega.
También se conserva `bunfig.toml`. No se ha forzado otro gestor en la configuración
de Lovable; la consolidación definitiva queda pendiente de validar allí instalación,
preview y build, sin publicar ni modificar el backend original.

## Instalación desde cero

En una carpeta nueva, desde PowerShell:

```powershell
git clone https://github.com/alealonso5/studyflow-hub.git
Set-Location .\studyflow-hub
node --version
npm --version
npm ci
if ($LASTEXITCODE -ne 0) { throw 'La instalacion no ha terminado correctamente.' }
```

El clon usa `main`, que contiene hasta Fase 3B-1 según el responsable. La Fase 3B-2A
está en la copia local de `codex/planning-persistence-v1` y aún no se ha publicado. Si ya tienes
la copia de trabajo con cambios locales, ábrela en VS Code y consérvala; no clones
encima ni sustituyas sus archivos. `npm ci` regenera `node_modules` a partir del
lockfile, por lo que conviene detener antes el servidor local de ese proyecto.

### Configurar Supabase sin compartir credenciales

Primero prepara el esquema con [la guía de Supabase](docs/supabase-validation.md).
Las migraciones necesitan un **Supabase inicializado**, no un PostgreSQL vacío.
Las ocho versiones ya están registradas en el TEST validado, según el responsable.
Para una instalación TEST nueva, sigue su guía específica y comprueba historial y
dry-run antes de aplicar SQL o comandos CLI de las guías históricas.
No vuelvas a aplicarlas sobre el TEST ya validado ni sobre el proyecto original.

Solo en una instalación nueva donde aún no exista `.env.local`, crea ese archivo
desde VS Code con estas dos variables, sustituyendo los marcadores por los de tu
proyecto de pruebas:

```dotenv
VITE_SUPABASE_URL=https://REFERENCIA_TEST.supabase.co
VITE_SUPABASE_ANON_KEY=CLAVE_PUBLICA_PUBLISHABLE_O_ANON_TEST
```

`VITE_SUPABASE_ANON_KEY` también admite la clave pública `publishable`; el nombre
de la variable se conserva por compatibilidad. Las variables `VITE_*` llegan al
navegador: **nunca pongas ahí secret/service_role, contraseñas, tokens CLI ni claves
privadas**. La protección de datos depende de Auth, RLS y las políticas de Storage.

Si `.env.local` ya existe, no lo sobrescribas. Para cambiar temporalmente a TEST
utiliza el proceso PowerShell hijo descrito en [la guía funcional](docs/fase-1-validacion-funcional-vscode.md).
Al salir de ese proceso desaparecen las variables temporales y el archivo original
sigue intacto. No uses `setx`.

Comprueba que las configuraciones privadas están ignoradas:

```powershell
git check-ignore -v .env.local .env.local.txt .env.supabase-test.local
git ls-files -ci --exclude-standard
```

El segundo comando debe devolver vacío. No añadas los `.env` a Git ni uses `git add -f`.
No se necesitan credenciales privadas dentro del repositorio para reproducir el código.

### Ejecutar e iniciar sesión

```powershell
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

Abre la dirección que muestre Vite y `/login`. Usa un estudiante confirmado de
**Authentication → Users de tu Supabase TEST**, con email y contraseña propios.
No hay registro de usuarios en la interfaz ni cuentas/contraseñas de ejemplo publicadas.
Comprueba en la pestaña Network del navegador que las solicitudes van a TEST antes
de modificar datos. Sin las variables de Supabase, las pantallas de datos muestran
que falta configuración; abrir la demostración no prueba una conexión real.

El bucket privado `study-documents` admite PDF de hasta 50 MiB. La web permite subir,
editar metadatos y borrar documentos; todavía no ofrece visor ni descarga. Borrar una
asignatura elimina filas dependientes, pero no limpia sus PDFs en Storage: utiliza
asignaturas vacías para probar ese borrado y conserva los registros `VALIDACION`.

## Comprobaciones locales

```powershell
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
node --check scripts/verify-planner-supabase.mjs
npm run build
```

Comprueba el código de salida de cada comando antes de continuar. Las **213 pruebas
locales** incluyen las 26 de Fase 1, 16 de lógica de Fase 2A, 14 de tareas y 10 de
renderizado de fases 2A/2B; se añaden 18 de disponibilidad y 10 de su renderizado
real mediante Vite, más 30 del motor semanal (incluidos 260 escenarios reproducibles)
y 25 de la integración de propuesta semanal (16 de adaptador y 9 de renderizado),
más 32 de persistencia (21 API, 5 SQL y 6 guardas), 15 del rediseño y 17 de vigencia.
Las pruebas SQL de persistencia ejecutan las ocho
migraciones y las suites SQL en PGlite, PostgreSQL en memoria con Auth/Storage
simulados; no llaman a Supabase. PGlite es solo una dependencia de desarrollo.
La integración HTTP es una acción
separada y explícita; conserva sus fixtures y exige cuentas nuevas/vacías para repetirla.

El build local usa la configuración existente `@lovable.dev/vite-tanstack-config`.
Fuera del sandbox de Lovable, el adaptador de despliegue Nitro puede omitirse;
un build local correcto no demuestra que se haya desplegado en Lovable. No añadas
plugins duplicados ni publiques `dist`, `.output`, `.tanstack` o `node_modules`.
Las variables Vite se fijan al compilar; para cambiar de proyecto reinicia el servidor
y recompila si corresponde. No uses un build antiguo para validar otro destino.

## Estructura y documentación

- `src/features/auth`, `subjects`, `documents`: funcionalidades existentes persistentes.
- `src/features/exams`, `subject-topics`, `study-tasks`, `availability`, `planning`: Fase 1.
- `supabase/migrations`: ocho migraciones; aplicadas y registradas en TEST según el responsable,
  con las siete históricas intactas. La octava no se ha aplicado al proyecto original.
- `supabase/checks` y `supabase/tests`: catálogo y pruebas SQL transaccionales con ROLLBACK.
- `tests` y `scripts`: pruebas locales e integración HTTP optativa.
- [Modelo y decisiones de datos](docs/planner-data-foundations.md).
- [Instalación y validación de Supabase](docs/supabase-validation.md).
- [Resultados finales e incidencias resueltas](docs/supabase-test-results.md).
- [Regresión funcional segura desde VS Code](docs/fase-1-validacion-funcional-vscode.md).
- [Preparación de los dos commits](docs/git-commit-plan.md).
- [Interfaz de exámenes y temario: Fase 2A](docs/planner-ui-phase-2a.md).
- [Gestión de tareas y validación: Fase 2B](docs/planner-tasks-ui-phase-2b.md).
- [Disponibilidad semanal, excepciones y validación: Fase 2C](docs/planner-availability-ui-phase-2c.md).
- [Motor semanal, fórmula y ejemplo real: Fase 3A](docs/planning-engine-v1-phase-3a.md).
- [Propuesta semanal en la web y validación A/B: Fase 3B-1](docs/planning-preview-ui-phase-3b-1.md).
- [Persistencia, contratos y garantías: Fase 3B-2A](docs/planning-persistence-v1-phase-3b-2a.md).
- [Revisión y validación de persistencia en TEST](docs/planning-persistence-v1-test-validation.md).

El repositorio reproduce código y esquema; no contiene usuarios, sesiones, documentos
subidos ni copias de los datos remotos. Las instrucciones CLI mantienen el historial
de migraciones: ejecutar SQL en el editor no registra automáticamente una migración.

El proyecto está conectado a Lovable. Conserva el historial publicado: no uses force
push ni reescribas commits ya subidos. Esta preparación no publica en GitHub o Lovable.
