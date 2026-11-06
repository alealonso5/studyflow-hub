# Vigencia de las propuestas del planificador

## Causa del aviso inmediato

La vista guardaba la revisión existente al pulsar Generar/Regenerar. Los eventos
`focus`, `visibilitychange` y cualquier respuesta satisfactoria de una consulta
de origen incrementaban esa revisión, incluso durante la lectura de la propuesta
o cuando los datos de la respuesta eran idénticos. Al publicar el resultado, la
revisión capturada al inicio ya podía diferir de la actual.

## Comportamiento corregido

- Cada espacio de trabajo mantiene su propio estado de vigencia. La clave React
  por usuario se conserva: cambiar de cuenta o salir desmonta la propuesta anterior.
- La fecha de la propuesta se sigue comparando con la fecha seleccionada.
- Las invalidaciones explícitas de tareas, exámenes, temas, asignaturas,
  disponibilidad semanal y excepciones siguen siendo señales de cambio.
- Las respuestas de esas consultas se comparan con el snapshot generado,
  respetando el filtro por asignatura y la intersección de fechas de las
  excepciones. El orden de filas y de propiedades no genera cambios artificiales.
  Una primera respuesta tardía que contiene los mismos datos tampoco invalida
  una propuesta recién obtenida.
- Recuperar el foco o volver a una pestaña visible después de generar sigue
  marcando la propuesta como potencialmente desactualizada. Una respuesta
  idéntica posterior no borra esa advertencia.
- Los eventos de presencia durante la generación no invalidan por sí solos el
  resultado de la lectura en curso. Si se detecta un cambio de datos de origen
  durante esa lectura, se repite la lectura completa antes de publicar.
- La referencia de revisión se captura al completar una lectura estable.
  Hay un máximo de tres intentos ante cambios concurrentes. Si no se estabiliza,
  se muestra un error para que el usuario vuelva a generar. Los errores de
  consulta no se reintentan automáticamente.
- No se utilizan temporizadores para ocultar advertencias ni se desactiva su
  condición de representación.

Esta detección es una precaución de interfaz, no una transacción de base de datos,
ni una suscripción en tiempo real. No demuestra la ausencia de cambios remotos.
La verificación del backend de persistencia sigue siendo independiente.

## Comprobaciones locales (2026-11-04)

```powershell
node --test tests/*.test.mjs
npx tsc --noEmit
npm run lint
npm run build
```

Resultados obtenidos:

- Suite completa: **213 pruebas superadas**, incluidas 17 regresiones nuevas
  de vigencia. Se comprueban los seis orígenes de datos, regeneración, fecha,
  foco/visibilidad, lecturas idénticas, cambios durante la carga, errores y
  separación de revisiones entre usuarios.
- TypeScript y build: correctos. El build se ejecutó con las variables públicas
  de Supabase vacías únicamente en el proceso, sin editar archivos de entorno.
- ESLint de los dos archivos de producción modificados: correcto.
- ESLint completo en la revisión inicial de vigencia: **14 errores de formato
  anteriores a esa corrección y 6 advertencias**. La comparación posterior con
  main confirmó que los errores pertenecían a los cambios locales actuales,
  mientras que las advertencias de Fast Refresh sí estaban en main.
  Los errores estaban en
  `src/features/planning/persistence/persistence.api.ts`,
  `src/features/planning/persistence/types.ts`,
  `src/features/planning/persistence/validation.ts` y
  `src/features/planning/preview/preview-data.ts`.
  En aquella revisión se conservaron intactos. El cierre posterior aplicó solo
  formato a esos cuatro archivos y obtuvo **0 errores ESLint, 6 advertencias**,
  213 pruebas superadas, TypeScript y build correctos. Véase el
  [informe de preparación e inventario](planning-integration-readiness.md).

## Evidencia remota y alcance de esta vista

El responsable comunica la validación de persistencia en TEST: ocho migraciones
registradas, 163 comprobaciones SQL nuevas y 159 históricas superadas, HTTP con
dos usuarios nuevos, RLS y guardado/edición/aceptación con PASS, y cinco casos de
concurrencia satisfactorios. El progreso de la tarea de prueba se restauró a cero;
`.env.local` sigue apuntando al original y la octava no se aplicó allí.
**Son resultados comunicados por el responsable, no pruebas remotas de Codex.**
El detalle y las instrucciones de futuras regresiones se conservan en la
[guía de validación de TEST](planning-persistence-v1-test-validation.md).

La propuesta temporal y su aviso de vigencia no invocan ese backend. Las pruebas
locales de esta guía no se presentan como validación visual con usuarios reales.

## Comprobación en navegador, con datos ficticios

Se utilizó el banco local aislado existente, añadiendo controles de foco y
refresco de consultas. No se conectó con Supabase ni se ejecutaron RPC.

```powershell
$env:PLANNING_PREVIEW_FIXTURE_PORT = '5194'
node tests/support/planning-preview-browser-fixture.mjs
```

Abrir `http://127.0.0.1:5194/__planning_preview_fixture`, desplegar los controles
del banco y elegir el 02/11/2026 como fecha de inicio.

Comprobado en el navegador:

1. Generar y regenerar, pulsando Simular foco durante la carga: sin aviso al
   terminar.
2. Refrescar consultas sin cambiar datos: sin aviso.
3. Cambiar tarea de A: aparece el aviso; regenerar lo retira y muestra
   240 minutos pendientes.
4. Simular foco después de publicar: aparece el aviso.
5. Editar el lunes a 95 minutos en disponibilidad: aparece el aviso; regenerar
   lo retira y utiliza la capacidad nueva (215 minutos en la semana ficticia).
6. Cambiar la fecha inicial: aparece el aviso.
7. Cambiar a B durante una generación: desaparece la propuesta de A; al generar,
   B muestra Tarea privada de B. Sin sesión retira la propuesta.

Detener el banco con Ctrl+C. Estas pruebas no sustituyen una validación con
usuarios y datos reales en Supabase TEST.

## Alcance

Durante las tareas locales de Codex se conservan el diseño, `generateWeeklyPlan()`,
los datos de origen y el backend de persistencia. Codex no ha editado migraciones,
RPC ni `.env.local`, ni ha ejecutado operaciones remotas, commits, push o merge.
Los resultados remotos comunicados por el responsable se registran por separado.
