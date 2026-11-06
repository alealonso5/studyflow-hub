# Rediseño visual de planificación semanal

Entrega del 04/11/2026 en la rama existente codex/planning-persistence-v1.
No se crea una rama ni se hace commit, push o merge. Es una capa de presentación
sobre la propuesta temporal de Fase 3B-1. El responsable comunica que la persistencia
3B-2A ya está validada en Supabase TEST: ocho migraciones registradas, 163
comprobaciones SQL nuevas y 159 históricas, HTTP A/B real, RLS y operaciones de
planes con PASS, y cinco casos de concurrencia superados. Codex no ejecutó esas
pruebas remotas. Los [resultados y procedimientos de regresión](planning-persistence-v1-test-validation.md)
se documentan por separado; esta web aún no invoca las RPC de persistencia.

## Experiencia resultante

- Resumen único y compacto: planificado, pendiente y sin planificar. La cobertura
  se distingue del tiempo realmente estudiado. Las horas se presentan sin redondear
  minutos; los totales exactos también están en etiquetas accesibles.
- Agenda de siete filas por fecha en escritorio, con la fecha a la izquierda y
  bloques de asignatura a la derecha. En móvil se apilan las mismas filas en tarjetas
  verticales. No se inventan horas de inicio, eventos ni datos de ejemplo en el producto.
- Bloques con borde del color de la asignatura, tarea, duración y prioridad visual.
  El orden y los minutos se reciben directamente del motor.
- Días vacíos mucho más bajos; no repiten avisos largos. Disponibilidad, planificado,
  libre y origen de capacidad están bajo «Detalles». Cero y sin definir siguen
  siendo estados distintos.
- Columna «Cosas que revisar» y trabajo sin planificar en pantallas anchas.
  En móvil pasan debajo de la agenda, con un enlace visible desde el resumen para
  llegar directamente a los avisos.
- Explicaciones, puntuación exacta y factores solo al abrir «¿Por qué esta tarea?».
  Dentro se puede consultar la explicación original completa del motor.
- Disponibilidad conserva sus componentes, validación, guardado y estado de formularios.

El diseño usa los colores, tipografía, bordes, sombras e iconos existentes. No
modifica el tema global, el resto de pantallas ni añade dependencias.

## Prioridades: etiquetas de presentación

| Puntuación exacta del motor | Etiqueta |
| --------------------------- | -------- |
| 0 <= puntuación < 40        | Baja     |
| 40 <= puntuación < 70       | Media    |
| 70 <= puntuación <= 100     | Alta     |

Las barras y palabras acompañan al color para no depender solo de él. No se cambia
ningún score, ponderación, regla o desempate. La puntuación con sus seis decimales
permanece disponible dentro de la explicación; los factores ausentes se identifican
como «sin datos, no se utiliza», sin inventar valores.

## Agrupación de avisos

groupPlanningWarnings es una función de presentación. Conserva referencias a los
objetos originales, sin mutar el snapshot ni la propuesta. Cada aviso queda
representado exactamente una vez en los grupos y en la lista completa de detalles.

- UNDEFINED_AVAILABILITY: un grupo con el número real de fechas sin definir.
- EXAM_ALREADY_REACHED y DEADLINE_ALREADY_PASSED: se agrupan únicamente por la misma
  tarea, conservando explícitamente si hay uno o ambos problemas. Se puede añadir
  su UNPLANNED_WORK solo cuando su motivo es outside_allowed_dates.
- DEADLINE_OVERLOAD y UNPLANNED_WORK por deadline_capacity_shortfall: comparten el
  grupo de plazos, manteniendo separadas las fechas de déficit y los minutos reales
  de tareas sin planificar. No se suman déficits de prefijos, que podrían contarse
  dos veces.
- HORIZON_OVERLOAD mantiene su propio grupo: la falta de capacidad semanal no
  demuestra incumplimiento de plazos posteriores.
- Los demás UNPLANNED_WORK se separan por motivo.
- MISSING_TOPIC, MISSING_MASTERY, NO_DEADLINE y UNLINKED_EXAM conservan grupos
  distintos dentro de información adicional.
- Un código futuro desconocido se conserva con un grupo genérico; no se descarta.

Los grupos que contienen avisos importantes se muestran directamente. Los códigos,
mensajes originales, fechas y déficit de cada aviso están en «Detalles del motor».
Los avisos informativos se despliegan por separado. El listado de tareas sin
planificar y sus minutos está visible independientemente de esos desplegables.

La comparación de exámenes/plazos se refiere al inicio de la propuesta, no al día
actual del dispositivo. No se etiqueta como pasado un examen que solo ha quedado
antes de una semana futura sin explicar esa relación.

«Configurar disponibilidad» abre el desplegable existente, desplaza a su posición
y lleva el foco al control, respetando movimiento reducido. «Revisar tareas» es un
enlace real a /asignaturas: allí se abre Planificación de la asignatura → Tareas.
No se presenta como acceso directo a un editor específico que la aplicación aún
no ofrece. Ninguna acción corrige datos automáticamente.

## Texto seguro y accesibilidad

displayText decodifica referencias numéricas Unicode, incluidos `&#x20;` y `&#x45;`,
y entidades nombradas habituales como amp, lt, gt y acentos españoles. Se resuelve
también el doble escape, con un límite de pasadas. Las entidades desconocidas se
conservan como texto. Se evita consultar propiedades heredadas del diccionario.

El resultado se utiliza exclusivamente como nodo de texto de React: incluso una
cadena que decodifique a una etiqueta HTML continúa escapada. No se usa
dangerouslySetInnerHTML, innerHTML ni un parser que ejecute contenido.

Los desplegables usan details/summary nativos: se manejan con teclado y comienzan
cerrados. Se mantienen el orden de encabezados, las fechas civiles, los nombres
de controles y los estados de carga/error/sesión. La detección de propuestas antiguas
se ha corregido posteriormente para evitar falsos positivos durante la generación,
sin retirar las comprobaciones. Las respuestas idénticas de consultas no invalidan
la propuesta; cambios en sus orígenes o en la fecha sí la marcan como potencialmente
desactualizada. Foco/visibilidad durante la lectura no invalidan por sí solos el
resultado recién obtenido; después de generar siguen avisando de posibles cambios
externos. Cambios de datos durante la lectura obligan a releerlos. El desmontaje
por user.id conserva el aislamiento. Véase la [guía de vigencia](planning-preview-freshness.md).

## Pruebas realizadas

- Validación inicial del rediseño: **196 tests superados**, las 181 pruebas previas
  y 15 nuevas. El cierre posterior, incluida la corrección de vigencia, alcanza
  **213 pruebas superadas** con 17 regresiones adicionales. Las nueve pruebas
  existentes de renderizado se adaptaron a la nueva presentación conservando
  comprobaciones de siete días, orden, nombres, minutos exactos, prioridad,
  avisos, estados y disponibilidad.
- Diez pruebas nuevas de presentación: límites de prioridades, duraciones,
  conservación de avisos, grupos relacionados, causas distintas, déficits no
  sumados, inmutabilidad, entidades seguras y códigos futuros.
- Cinco pruebas nuevas de renderizado real: explicaciones cerradas con datos
  originales, examen pasado y 55 min sin planificar, texto seguro, separación A/B,
  trabajo completado frente a semana a cero.
- TypeScript sin errores; ESLint sin errores y con seis advertencias previas de
  Fast Refresh; build cliente/servidor correcto con avisos de tamaño/configuración.
- La suite completa sigue ejecutando las pruebas locales de persistencia, incluidas
  sus 163 comprobaciones SQL y las 159 históricas en PostgreSQL en memoria. Eso no
  aplica ni valida por sí solo la migración en Supabase TEST. La evidencia remota
  comunicada por el responsable se registra de forma independiente.

### Revisión interactiva con fixtures

Se utilizó exclusivamente el banco local aislado, con cliente y sesión simulados:

- Semana 02–08/11/2026: 210 min planificados, 270 pendientes, 60 sin planificar y
  78% de cobertura, idénticos al resultado del motor.
- Desplegables de recomendaciones mediante clic y teclado, puntuación exacta,
  explicaciones completas y códigos originales de avisos.
- Acción de disponibilidad abre la sección y enfoca su control. Editar el lunes,
  cerrar/abrir y guardar conserva el formulario. El guardado de 95 min marca la
  propuesta como antigua; al regenerar aparecen 215 min planificados y 55 sin planificar.
- Cambio A→B durante una generación pendiente: no reaparece la propuesta de A y B
  obtiene únicamente su tarea.
- Error de lectura sin propuesta parcial, recuperación mediante reintento y puerta
  de inicio de sesión al salir.
- Sin asignaturas, sin tareas, sin disponibilidad, semana a cero, trabajo terminado,
  examen ya alcanzado y nombres largos con entidades.
- Escritorio 1280×1000 y móvil 390×844. En móvil el ancho de contenido fue igual
  al disponible (375 px, descontada la barra), también con títulos largos.
- Siete días presentes. En la medición de escritorio, los días vacíos ocuparon unos
  69 px y los días con bloques 179 px. Sin errores ni avisos en consola del banco.
- Generar, regenerar y cambiar presentación no produjeron escrituras. La única
  escritura simulada registrada fue el guardado deliberado de disponibilidad.
  **Cero RPC de persistencia**.

Se guardaron capturas de la vista visible de escritorio y móvil. La API de captura
de página completa falló en este entorno; se capturaron además la agenda de siete
días de escritorio y el inicio de la agenda móvil mediante el navegador visible.
Son capturas con fixtures, no datos ni sesiones reales de Supabase.

Codex no realizó pruebas remotas ni aplicó migraciones en esta revisión visual.
El responsable confirma por separado la aplicación exclusiva de la octava en TEST,
HTTP real y los cinco casos de concurrencia superados. Eso no implica que se haya
validado una interfaz de guardar, editar o aceptar: esas acciones aún no existen
en la web. `.env.local` sigue apuntando al proyecto original y la octava no se ha
aplicado allí, según la misma comunicación.

## Cómo comprobarlo desde VS Code sin Supabase

Con Node 24 y las dependencias ya instaladas, abre la raíz y una terminal PowerShell.
No hace falta tocar ningún archivo .env. Para aislar la variable del puerto:

```powershell
powershell -NoProfile
$env:PLANNING_PREVIEW_FIXTURE_PORT = '5194'
node tests/support/planning-preview-browser-fixture.mjs
```

Abre http://127.0.0.1:5194/__planning_preview_fixture. No es la web conectada a tu
base de datos: usa solo memoria y bloquea cualquier RPC de persistencia.
El puerto estricto evita reutilizar silenciosamente el servidor que tengas en 5193.

1. Antes de generar comprueba que no aparece una propuesta.
2. Selecciona 02/11/2026 y pulsa Generar mi plan. Comprueba los totales de referencia.
3. Abre «¿Por qué esta tarea?», disponibilidad y los detalles de avisos.
4. Desde el desplegable «Banco local aislado» cambia escenarios y usuarios; cada
   escenario necesita volver a generar. Verifica la señal de propuesta antigua.
5. Prueba las acciones de disponibilidad. Su guardado en este banco solo cambia memoria.
6. Reduce el ancho o usa las herramientas de dispositivos del navegador. Comprueba
   títulos largos y navegación por teclado.
7. Genera y regenera sin cambios: no debe aparecer el aviso de desactualización.
   Usa Simular foco durante la carga: el resultado nuevo debe seguir actualizado.
   Después de generar, Simular foco sí debe avisar. Refrescar consultas con datos
   idénticos no debe crear ni borrar una advertencia. Cambia tarea, disponibilidad
   o fecha: debe avisar; regenerar con lectura correcta debe retirar el aviso.
8. Ctrl+C detiene el banco; exit vuelve al PowerShell padre. Recargar la página
   reinicia todos sus fixtures. No hay limpieza remota ni archivos con credenciales.

Para una regresión con la web real, sigue las secciones 1–3 de la
[guía de configuración temporal de TEST](fase-1-validacion-funcional-vscode.md),
manteniendo la rama actual codex/planning-persistence-v1. Desde el proceso hijo
que apunta a TEST, abre /login y después /plan en el servidor npm run dev.
Comprueba el host de las peticiones antes de guardar disponibilidad.
Este rediseño no depende de las RPC de la octava migración y no hay botones de
guardar, editar o aceptar planes. En TEST la octava ya está registrada, según el
responsable: no vuelvas a aplicarla para probar esta vista.

## Inventario de rediseño UX/UI y corrección de vigencia

Nuevos:

- src/features/planning/preview/presentation.ts
- src/features/planning/preview/PlanSummary.tsx
- src/features/planning/preview/PlanReview.tsx
- src/features/planning/preview/BlockExplanation.tsx
- tests/planning-preview-presentation.test.mjs
- docs/planning-preview-ux-refresh.md
- docs/planning-preview-freshness.md
- tests/planning-preview-freshness.test.mjs

Modificados:

- src/features/planning/preview/PlanningPreview.tsx
- src/features/planning/preview/PlanProposalView.tsx
- src/features/planning/preview/PlanDayCard.tsx
- tests/planning-preview-render.test.mjs
- tests/support/planning-preview-browser-fixture.mjs
- src/features/planning/preview/preview-freshness.ts
- src/features/planning/preview/preview-data.ts

Son 15 archivos en el grupo UX/UI y vigencia. preview-data.ts conserva comentarios
locales y recibió únicamente un salto final en el cierre de formato, sin cambios
funcionales. preview-freshness.ts contiene la corrección de vigencia ya validada.
No se cambian APIs, reglas de cálculo, tema global ni rutas. El
[inventario definitivo en dos grupos](planning-integration-readiness.md) incluye
por separado el backend y la documentación común.

## Conservación del backend y alcance de la actualización documental

Los siguientes 16 archivos ya estaban en la copia de trabajo al empezar el
rediseño. Este listado registra su procedencia; los tres módulos TypeScript solo
recibieron posteriormente el formato documentado, y las guías se actualizan con
la evidencia comunicada por el responsable:

- README.md
- package.json
- package-lock.json
- docs/planning-persistence-v1-phase-3b-2a.md
- docs/planning-persistence-v1-test-validation.md
- scripts/verify-planning-persistence-supabase.mjs
- src/features/planning/persistence/persistence.api.ts
- src/features/planning/persistence/types.ts
- src/features/planning/persistence/validation.ts
- supabase/migrations/20261104120000_create_planning_persistence.sql
- supabase/checks/planning_persistence_catalog.sql
- supabase/tests/planning_persistence.sql
- tests/planning-persistence-api.test.mjs
- tests/planning-persistence-guard.test.mjs
- tests/planning-persistence-sql.test.mjs
- tests/support/persistence-database.mjs

La comprobación de hashes en cada tarea distingue las ediciones realizadas de
los cambios previos. Esta última actualización solo modifica Markdown: conserva
motor, ocho migraciones, RPC, RLS, disponibilidad, autenticación, entornos privados
y exportación privada del chat. Los resultados iniciales del rediseño se mantienen
como antecedente; el cierre actual registra 213 pruebas y la evidencia remota
atribuida al responsable, sin convertir las pruebas visuales locales en pruebas
con usuarios reales.
