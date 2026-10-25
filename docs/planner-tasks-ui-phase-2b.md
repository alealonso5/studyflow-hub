# Fase 2B: tareas de estudio

## Estado y alcance

Implementación en `codex/planner-tasks-ui`, comprobada al comenzar con Git limpio.
Fase 1 y Fase 2A ya validadas en TEST según el responsable; Fase 2A integrada en
`main`. El resultado previo de siete migraciones, 159 comprobaciones SQL y HTTP
A/B no sustituye la validación remota de esta nueva pantalla, todavía pendiente.

No se han ejecutado operaciones remotas ni migraciones. `.env.local`, las siete
migraciones, las APIs originales, Auth, documentos, dependencias y estilos globales
se conservan. No hay commit, push ni merge de esta entrega.

## Interfaz y decisiones

En **Asignaturas → Planificación de la asignatura → Tareas**:

- Lista, alta, edición y borrado con confirmación. La asignatura viene fijada por
  el panel; no se traslada una tarea a otra asignatura.
- Alta breve: solo título y minutos estimados. En detalles se pueden registrar
  tiempo acumulado, estado, importancia, fecha, tema y examen. Al editar, tiempo
  acumulado y estado aparecen directamente; los demás detalles también se abren.
- Filtros: todos, pendiente, en progreso, completada, cancelada. Guardar vuelve a
  «Todos los estados» para que la tarea recién guardada no desaparezca por el filtro.
- Orden: fecha ascendente, sin fecha al final; importancia descendente con fecha
  como desempate; o creación ascendente. Creación e ID resuelven los empates finales.
- Carga, vacío inicial, filtro sin coincidencias, éxito, validación y error con
  reintento de consultas. Los errores de escritura conservan el formulario para
  corregir/reintentar con **Guardar tarea**. Un rechazo de FK ofrece además
  **Actualizar temas y exámenes**, que recarga esas listas sin guardar el formulario.
- Los formularios sobreviven al cambiar de pestaña, igual que en Fase 2A. Cancelar
  o cerrar descarta lo no guardado; no hay guardado automático.
- Se reutilizan Dialog, Tabs, Select, Collapsible, Progress y los componentes de
  mensajes existentes. Se conservan los tokens de diseño y la navegación global.
  Hay etiquetas, errores asociados, avisos accesibles, teclado y scroll en móvil.

No se crean tareas ficticias en la aplicación. Los datos del banco de pruebas
solo viven en el cliente simulado de `tests/support`.

## Datos, progreso y relaciones

El formulario construye únicamente los campos de `createStudyTaskSchema` y usa
sus restricciones. Al editar se elimina `subject_id` del payload de actualización;
`user_id` procede del contexto autenticado existente y lo añade la API.

| Campo         | Comportamiento                                                 |
| ------------- | -------------------------------------------------------------- |
| Título        | Obligatorio, se recortan espacios                              |
| Estimación    | Entero entre 1 y 2147483647 minutos                            |
| Completados   | Total acumulado entero entre 0 y 2147483647, no incremento     |
| Importancia   | 1–5; valor inicial 3                                           |
| Estado        | `pending`, `in_progress`, `completed`, `cancelled`             |
| Fecha límite  | Fecha civil válida `YYYY-MM-DD` o null, sin conversión horaria |
| Tema y examen | Opcionales, null si se selecciona «Sin tema/examen»            |

`getRemainingTaskMinutes` sigue siendo la única fuente del cálculo pendiente:
90 estimados y 35 completados = 55 pendientes. Completadas/canceladas dan 0
pendientes incluso con 35 completados; no se inventan otros 55 minutos trabajados.
120 completados sobre 90 estimados se permiten y dan 0 pendientes. La barra
compara trabajo registrado y estimación, redondeado y limitado a 100%; no convierte
automáticamente el estado a completada. Una completada con 35/90 muestra 39% de
la estimación registrada y su estado Completada. Reactivar esa tarea recupera 55
pendientes. No se cambia el progreso manual de `subjects`.

Los selectores y la validación previa filtran por usuario y asignatura. Si una
lista falla, se permite guardar una tarea sin vínculos, pero no un vínculo sin
validar. Un vínculo existente que no se puede cargar se conserva en el formulario
como no disponible: nunca se limpia silenciosamente. Debe recargarse o quitarse
explícitamente con «Sin tema/examen» antes de guardar.

La base de datos sigue siendo la autoridad: las FK compuestas comprueban tema,
asignatura y usuario; una carrera con otra pestaña puede provocar rechazo de FK.
La interfaz explica ese rechazo. Borrar un tema/examen utilizado continúa bloqueado;
para permitirlo hay que editar explícitamente sus tareas y desvincularlas primero.
Borrar una tarea no borra temas, exámenes ni asignaturas.

## Consultas, autenticación y límites

- Consulta `getStudyTasks(userId, subjectId)` con clave
  `["study-tasks", userId, subjectId]`; también filtra ambas propiedades al presentar.
- Reutiliza `["exams", userId]` y `["subject-topics", userId, subjectId]` para vínculos.
- Mutaciones con `plannerMutationKey(userId, subjectId)` y recarga de la lista de
  tareas de ese ámbito al terminar. El panel bloquea acciones, cambio de pestaña
  y cierre durante escritura y recarga; no hay actualizaciones optimistas.
- El montaje continúa condicionado a Auth y a una asignatura del usuario en la
  ruta existente. La clave del diálogo cambia con usuario/asignatura y descarta
  estado de edición anterior. No se añade ninguna clave privilegiada.
- Los filtros de cliente y las claves de caché no sustituyen RLS. La prueba local
  verifica esa separación en código; no demuestra aislamiento de PostgreSQL.
- No hay Realtime, edición concurrente con control de versión, temporizador ni
  sesiones. Dos dispositivos del mismo usuario pueden sobrescribir cambios: vence
  el último guardado. Hay que coordinar la edición; no se suman minutos concurrentes.
- No hay planificación automática, disponibilidad, IA, cambios en dashboard o
  calendario. Tampoco visor/descarga de PDF nuevos.

## Comprobaciones locales reales

Desde la raíz del proyecto, con Node 24 y dependencias instaladas con npm:

```powershell
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
node --check scripts/verify-planner-supabase.mjs
npm run build
```

Resultado de esta entrega: **66/66 pruebas superadas** (26 Fase 1, 16 lógica de
Fase 2A, 14 tareas y 10 renderizado). TypeScript y comprobación sintáctica pasan.
ESLint: 0 errores y 6 avisos previos de Fast Refresh en componentes UI compartidos.
Build cliente/SSR correcto; conserva avisos sobre chunk principal >500 kB,
`vite-tsconfig-paths` y omisión del adaptador Nitro fuera de Lovable.

Las nuevas pruebas cubren validación, alta/edición con las APIs reales y cliente
en memoria, lectura posterior, borrado, estados, límites y horas extra, filtros,
orden estable, vínculos inválidos, caché separada por usuario/asignatura y rechazo
de escritura sin alterar lo guardado. El renderizado carga los TSX reales mediante
Vite y comprueba tiempos, campos breves, controles desactivados, errores y vacíos.

Además se probaron interacciones en navegador a 1280×720 y 390×844 con componentes
y APIs reales, pero cliente simulado: alta sin vínculos, edición 90/35/55, selección
de tema/examen propio, recarga, filtro sin coincidencias, fallo de guardado que
conserva formulario, 120/90, completar con 35/90, cancelar/confirmar borrado y rechazo
de borrar un tema vinculado. La recarga conserva solo el almacenamiento local del
fixture; **no demuestra persistencia en Supabase, Auth ni RLS reales**.

Se puede repetir ese banco aislado con:

```powershell
node tests/support/planner-browser-fixture.mjs
```

Abre `http://127.0.0.1:5191/__planner_fixture`, pestaña Tareas. El servidor sustituye
el módulo cliente solo en este proceso, sin escribir `.env.local` ni cargar un
cliente remoto. Guarda fixtures en localStorage de ese origen y usa el título
`ERROR DE PRUEBA` para simular un fallo de escritura. Ctrl+C lo detiene. Este banco
no forma parte de la navegación de la aplicación ni de su build de producción.

La regresión local incluye APIs/exámenes/temario previos y compilación de todas las
rutas. No se ha repetido el login, CRUD de asignaturas o PDF con Supabase real en
esta entrega; esa regresión debe completarse con el siguiente procedimiento.

## Validación manual de Fase 2B en Supabase TEST desde VS Code

1. Abre la carpeta del proyecto en VS Code → Terminal → Nueva terminal PowerShell.
   Ejecuta `git branch --show-current` (debe ser `codex/planner-tasks-ui`) y
   `git status --short`. Conserva estos cambios; no hagas commit todavía.
2. Usa las secciones **1, 2 y 3** de
   [la guía funcional segura](fase-1-validacion-funcional-vscode.md): captura el hash
   original de `.env.local`, abre `powershell -NoProfile` como proceso hijo y copia
   el bloque que solicita referencia/URL/clave pública de TEST, rechaza el host
   original y arranca `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort`.
   No edites `.env.local`, no uses `setx`, service_role ni `supabase db push`.
3. En un perfil privado de navegador abre `http://127.0.0.1:5174/login`, inicia
   sesión con A de TEST y comprueba en F12 → Red que login y `rest/v1/subjects`
   apuntan a `REFERENCIA_TEST.supabase.co`. **Detente si no coinciden**.
4. Crea una asignatura nueva `UI-2B A fecha-hora`, diferente de `VALIDACION`. Pon
   progreso manual 20 y conserva esa cifra. No uses registros anteriores para
   probar borrados. Abre **Planificación de la asignatura → Tareas**.
5. Comprueba el vacío. Pulsa Nueva tarea y prueba guardar sin título o estimación:
   debe mostrar errores. Crea `UI-2B repaso básico` con 90 minutos; no abras detalles.
   Debe mostrar Pendiente, 90 estimados, 0 completados, 90 pendientes, importancia 3,
   sin fecha/tema/examen. Recarga y vuelve al panel: debe conservarse.
6. Edita esa tarea, introduce **35** completados y estado **En progreso**. Guarda,
   comprueba **90 / 35 / 55** y 39% de la estimación; recarga. Editar 35 significa
   establecer el total en 35, nunca añadir otros 35.
7. En Temario crea `UI-2B tema A`; en Exámenes crea `UI-2B parcial A` con fecha.
   Vuelve a Tareas, edita y elige ambos, importancia 5 y una fecha límite. Guarda y
   recarga. Crea otra tarea sencilla sin vínculos para comparar. Crea un tema/examen
   en otra asignatura de A: no deben aparecer en los selectores de esta asignatura.
8. Comprueba filtros pendiente/en progreso/completada/cancelada y todos; cambia fecha
   e importancia entre las dos tareas y revisa los tres órdenes. Las tareas sin fecha
   van al final del orden por fecha. Un filtro sin coincidencias explica cómo cambiarlo.
9. Con la primera tarea, marca Completada conservando 35 minutos: pendientes 0,
   registrados 35. Cambia a Cancelada: mismo resultado. Reactiva En progreso: 55
   pendientes. Registra 120: debe aceptar 120 completados, 0 pendientes y aviso de
   estimación superada; el estado sigue siendo el elegido. Devuelve 35 si lo deseas.
10. Intenta borrar SOLO el tema/examen nuevo que has vinculado. La confirmación debe
    seguir abierta con explicación de FK y el registro debe conservarse. Cancela.
    Edita la tarea, selecciona Sin tema y Sin examen y guarda: solo entonces se
    permite borrar esos padres nuevos, si quieres comprobarlo. No hay limpieza automática.
11. Con otra tarea nueva, abre su papelera y cancela: debe seguir. Repite confirmando
    el nombre: solo esa tarea desaparece y continúa ausente tras recargar. Conserva
    la primera como evidencia. No borres la asignatura entera ni registros VALIDACION.
12. Prueba ancho móvil, teclado (Tab, Enter, flechas y Escape) y scroll del formulario.
    Prueba desconexión temporal con herramientas del navegador: el error de consulta
    no debe presentarse como lista vacía y el fallo de guardar conserva el formulario.
    Restablece la red y usa Guardar de nuevo tras comprobar lo ya persistido.
13. Abre otro perfil de navegador con B de TEST. No debe ver la asignatura/tareas de A;
    crea `UI-2B B fecha-hora` y una tarea propia. Al cerrar/iniciar sesión A/B en la
    misma web no deben reaparecer listas/formularios del otro usuario. No compartas
    perfiles para afirmar que tienes dos sesiones simultáneas.
14. Comprueba las peticiones `rest/v1/study_tasks` en Red: lectura por usuario y
    asignatura; alta/edición/borrado exitosos. En Table Editor de TEST, busca los
    títulos nuevos y comprueba los campos y propietarios. Table Editor administrativo
    **no prueba RLS**; tampoco la ausencia en una pantalla demuestra por sí sola que
    una petición maliciosa esté bloqueada. Las pruebas HTTP A/B de Fase 1 son evidencia
    previa de API/RLS, no una repetición realizada aquí. No compartas cabeceras,
    contraseñas, tokens ni HAR sin sanear.
15. Regresión: crea/edita una asignatura vacía distinta; confirma que exámenes y
    temario siguen guardando; abre documentos y usa un PDF de prueba nuevo si repites
    la subida/metadatos siguiendo la guía funcional. El progreso de la asignatura
    debe seguir en 20. Login/logout y navegación deben funcionar. Dashboard, calendario
    y plan conservan demostración; no deben generar tareas ni sesiones automáticas.
16. Detén Vite con Ctrl+C. Escribe `exit` UNA vez para salir del PowerShell hijo.
    En el padre repite el hash de `.env.local` y compáralo con el inicial, como indica
    la guía funcional. Debe coincidir. Cierra los perfiles dedicados a TEST. No necesitas
    restaurar un archivo: nunca se cambió. Anota los resultados y conserva las evidencias.

No hacen falta nuevas migraciones: el TEST validado con siete ya tiene todos los
campos y políticas. Detente y registra cualquier discrepancia en lugar de cambiar
esquema, RLS, historial de migraciones o el proyecto Supabase original.

## Inventario de esta entrega

Creados:

- `src/features/study-tasks/TasksManager.tsx`: consultas, CRUD, listas y confirmación.
- `src/features/study-tasks/TaskForm.tsx`: formulario y selectores reutilizados en tareas.
- `src/features/study-tasks/form-inputs.ts`: adaptación al Zod existente y relaciones.
- `src/features/study-tasks/presentation.ts`: etiquetas, selección, orden y porcentaje.
- `tests/planner-tasks-ui.test.mjs`: 14 pruebas de lógica/APIs con cliente simulado.
- `tests/support/planner-memory-client.mjs`: doble de cliente compartido de pruebas.
- `tests/support/planner-browser-fixture.mjs`: banco local optativo sin Supabase.
- `docs/planner-tasks-ui-phase-2b.md`: esta guía.

Modificados:

- `src/features/subjects/components/SubjectPlannerDialog.tsx`: tercera pestaña Tareas.
- `src/features/subjects/components/SubjectCard.tsx`: acceso renombrado adaptable al ancho.
- `src/routes/asignaturas.tsx`: texto de ayuda actualizado al nuevo acceso.
- `src/features/planning/query-options.ts`: consulta de tareas por usuario/asignatura.
- `src/features/planning/components/PlanningFeedback.tsx`: texto de confirmación y
  etiqueta de reintento opcionales, preservando valores anteriores para exámenes/temas.
- `tests/planner-ui-render.test.mjs`: cinco casos de renderizado añadidos a los cinco previos.
- `README.md`: estado, instrucciones actuales, pruebas y enlace a esta guía.
- `docs/planner-ui-phase-2a.md`: cierre remoto comunicado y referencia al panel ampliado.
