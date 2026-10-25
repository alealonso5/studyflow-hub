# Fase 2A: interfaz de exámenes y temario

## Alcance y estado

Rama `codex/planner-ui`, comprobada antes de comenzar, inicialmente sin cambios
locales. Se reutilizan las APIs y esquemas Zod validados en la Fase 1, TanStack Query
y los componentes existentes de shadcn/ui. No se añaden dependencias, rutas nuevas,
SQL, claves privilegiadas ni configuración remota. No se modifica `.env.local`.

La Fase 1 mantiene su validación comunicada: siete migraciones en TEST, 159
comprobaciones SQL y HTTP A/B superados. Eso no prueba por sí solo esta interfaz
nueva. Posteriormente, el responsable confirmó que la Fase 2A fue validada con
Supabase TEST e integrada en `main`; esa validación remota no se repitió durante
la implementación de Fase 2B.

La Fase 2B amplía el panel a tres pestañas y cambia su acceso a **Planificación de
la asignatura**. Las referencias a dos pestañas y al botón «Exámenes y temario»
de esta guía describen la entrega original de Fase 2A. Para el estado actual,
consulta [la guía de Fase 2B](planner-tasks-ui-phase-2b.md).

## Interfaz y decisiones

Cada tarjeta de Asignaturas tiene un botón **Exámenes y temario**. Abre un diálogo
con dos pestañas. Se eligió este patrón para conservar navegación y tarjetas y
evitar formularios extensos dentro de la cuadrícula. Cada pestaña permite abrir un
solo formulario breve, sin otro diálogo de edición anidado. El formulario conserva
lo escrito al cambiar de pestaña; cerrar el panel o cancelar descarta lo no guardado.

- **Exámenes:** alta, edición de nombre/fecha/descripción, borrado confirmado,
  listas de próximos/hoy y pasados. Cada sección se ordena por fecha ascendente e
  ID en empates. La descripción es opcional y puede vaciarse.
- **Temario:** alta, edición de nombre, dificultad e importancia 1–5, dominio
  opcional 1–5 o «Sin evaluar», borrado confirmado y orden con subir/bajar.
- Hay estados de carga, error con reintento, vacío y mensajes de guardado/borrado.
  Durante las escrituras y su recarga se bloquean acciones incompatibles, cambio
  de pestaña y cierre del panel. Los rechazos de FK conservan el registro, mantienen
  abierta la confirmación y explican la dependencia sin ocultar el detalle de Supabase.
- Las etiquetas explican dificultad = esfuerzo, importancia = peso académico y
  dominio = comprensión actual. No se convierten en porcentajes de progreso.
- La composición utiliza los tokens, radios, colores, tipografía y espaciados
  existentes. Hay ancho adaptado al móvil, scroll vertical y acciones con etiquetas
  accesibles para teclado y lector de pantalla.

No se introduce información ficticia en las nuevas funcionalidades de producción.
Los fixtures utilizados por las pruebas viven solo en el entorno de pruebas.

## Fechas y compatibilidad

La tarjeta calcula su próximo examen como la menor fecha de `exams` de esa asignatura
que sea hoy o posterior, según el día civil local del estudiante. Hoy no se considera
pasado. La fecha se representa sin conversión de zona horaria; el día actual se
actualiza al pasar medianoche o recuperar foco.

`subjects.next_exam_date` permanece en el esquema, tipos y payload histórico:

1. No se borra, migra, importa ni sincroniza automáticamente.
2. Las tarjetas ya no lo usan, tampoco como fallback si la consulta nueva falla.
3. Se retira su entrada del formulario general y se explica la conservación del
   dato legado. Al editar una asignatura se conserva su valor anterior; una nueva
   asignatura comienza con ese campo a null.
4. Crear, editar o borrar exámenes no escribe en `subjects`. Una asignatura con solo
   fecha legada y ningún examen nuevo muestra «Sin exámenes próximos». El estudiante
   puede crear explícitamente ese examen en la pestaña nueva.

No se modifica dashboard/calendario/plan, que todavía tienen sus datos de ejemplo.
La transición definitiva del campo legado requerirá una fase y migración propias.

## Consultas, mutaciones y orden

- Exámenes comparten una consulta por usuario `['exams', userId]` entre tarjetas y
  panel. Se evita una consulta por tarjeta y se invalida al guardar o borrar.
- Temario usa `['subject-topics', userId, subjectId]`. Las mutaciones se identifican
  también por usuario/asignatura y se recargan tanto tras éxito como tras fallo.
- El panel se monta únicamente para una asignatura de la lista del usuario actual
  y su estado se identifica por usuario y asignatura. No reutiliza formularios
  al cambiar de cuenta. Las APIs mantienen sus filtros y RLS sigue siendo la autoridad.
- El orden respeta posición/ID existentes. Mover un tema normaliza empates y huecos
  a posiciones consecutivas y escribe únicamente las posiciones que cambian.
  Los nuevos temas se añaden tras la posición máxima; borrar no obliga a renumerar.
- La API de Fase 1 ofrece actualizaciones individuales: **reordenar no es una
  transacción atómica**. Se realizan escrituras secuenciales, sin actualización
  optimista de la lista. Si falla una, se detienen las siguientes y se vuelve a
  consultar el orden guardado. No se promete coordinación entre dos pestañas/clientes
  simultáneos; una ordenación atómica/concurrente necesitaría otra API/migración.

Las consultas conservan los límites de respuesta de las APIs de Fase 1; no se
añade paginación en esta fase. Debe resolverse antes de manejar grandes volúmenes.
No se desvinculan tareas automáticamente para permitir un borrado.

## Archivos

Modificados:

- `src/routes/asignaturas.tsx`: conexión del panel, consulta de fechas y transición
  del formulario legado. Se reduce su tamaño extrayendo la tarjeta existente.
- `README.md`: estado y pruebas de Fase 2A.

Creados:

- `src/features/subjects/components/SubjectCard.tsx`
- `src/features/subjects/components/SubjectPlannerDialog.tsx`
- `src/features/exams/ExamsManager.tsx`
- `src/features/exams/presentation.ts`
- `src/features/subject-topics/TopicsManager.tsx`
- `src/features/subject-topics/ordering.ts`
- `src/features/planning/components/PlanningFeedback.tsx`
- `src/features/planning/civil-dates.ts`
- `src/features/planning/use-local-today.ts`
- `src/features/planning/query-options.ts`
- `src/features/planning/form-inputs.ts`
- `tests/planner-ui.test.mjs`
- `tests/planner-ui-render.test.mjs`
- Este documento, `docs/planner-ui-phase-2a.md`.

## Pruebas locales

Con Node 24 y dependencias npm ya instaladas:

```powershell
node --test tests/planner-inputs.test.mjs tests/planner-api.test.mjs tests/planner-verification-guard.test.mjs tests/planner-ui.test.mjs tests/planner-ui-render.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
npm run build
```

La batería tiene 47 casos: 26 anteriores, 16 nuevos de validación/presentación/
orden/caché y 5 de componentes TSX reales mediante Vite y renderizado servidor.
No se ejecuta el script de integración remoto ni se usan credenciales para esos casos.
Los tests de caché no son pruebas de RLS; renderizar componentes no prueba por sí
solo la interacción de un navegador o persistencia en PostgreSQL.

También se comprobaron en un navegador los componentes reales con un cliente
simulado aislado en un servidor temporal: formulario obligatorio, alta/edición de
exámenes, fecha pasada, temas, selectores, orden, confirmación/cancelación, borrado
sin vínculos y error de FK simulado. La recarga conservó los fixtures del cliente
simulado. Se inspeccionó escritorio y viewport 390×844; no hubo operaciones Supabase.
Ese cliente no está en las fuentes de producción ni se conserva un modo demo en
la aplicación. Las capturas están en `.tanstack/tmp`, ignoradas por Git.

Resultados reales de la entrega local:

| Comprobación                    | Resultado                                                  |
| ------------------------------- | ---------------------------------------------------------- |
| Pruebas Node y componentes      | 47 aprobadas, 0 fallos                                     |
| TypeScript                      | Salida 0                                                   |
| ESLint                          | Salida 0; seis advertencias previas de Fast Refresh        |
| Build npm                       | Salida 0; cliente y servidor compilados                    |
| Interacción visual              | Componentes reales, cliente simulado; escritorio y 390×844 |
| Supabase TEST real, interfaz 2A | Pendiente; no ejecutado por el agente                      |

El build usa valores de entorno ficticios solo en el proceso. Mantiene avisos de
chunk superior a 500 kB y resolución de rutas TypeScript; fuera del sandbox Lovable
se omite Nitro. No se han cambiado configuración, dependencias o diseño global
para ocultarlos. Autenticación, asignaturas y documentos siguen compilando.
El servidor temporal de comprobación se cerró y no se incluyó en el repositorio.

## Cómo revisar en localhost contra TEST

Estos pasos son para una prueba posterior elegida por el responsable. El agente
no ha iniciado sesión en Supabase ni creado/editado/borrado registros remotos.

1. En VS Code abre la raíz y una terminal PowerShell. Comprueba:

   ```powershell
   git branch --show-current
   node --version
   ```

   Deben verse `codex/planner-ui` y Node 24. No hace falta reinstalar si las
   dependencias ya están disponibles; si es una copia nueva, seguir README.

2. Protege el `.env.local` original y selecciona TEST con el **proceso PowerShell
   hijo de las secciones 1 y 2 de la guía funcional de Fase 1**:
   [procedimiento](fase-1-validacion-funcional-vscode.md). Esa guía menciona la rama
   histórica de Fase 1; para esta prueba mantén `codex/planner-ui`. El bloque de
   conexión rechaza que TEST coincida con el proyecto de `.env.local` y pide solo
   URL/clave pública; no escribe archivos ni cambia configuración remota.
3. Inicia `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort` dentro del hijo
   (el bloque enlazado ya lo hace). No uses preview de un build antiguo.
4. Abre una ventana de incógnito en `http://127.0.0.1:5174/login`, accede con un
   estudiante confirmado de TEST y comprueba en Network el host de Auth y REST.
   Si no coincide con TEST, detén el servidor sin modificar datos.
5. Crea una asignatura **nueva**, por ejemplo `UI-2A TEST fecha-hora`. No uses las
   asignaturas `VALIDACION` para estas pruebas.
6. Pulsa **Exámenes y temario**. En Exámenes crea uno con fecha futura, otro con
   fecha pasada y opcionalmente uno para hoy. Comprueba secciones, edición de fecha,
   descripción y nombre; la tarjeta debe mostrar la menor fecha de hoy/futura.
   Intenta guardar sin nombre/fecha. Cancela un borrado y confirma que conserva
   el registro; elimina solo un examen nuevo de esta prueba que no tenga tareas.
7. En Temario crea tres temas, cambia dificultad/importancia/dominio por separado
   y vuelve a dejar un dominio «Sin evaluar». Usa subir/bajar, cierra el panel,
   recarga y comprueba orden y valores. El porcentaje de progreso de la asignatura
   debe permanecer igual. Edita/borrar con confirmación únicamente registros nuevos.
8. En otro perfil de navegador con el usuario B comprueba que no aparecen los datos
   de A. Cierra sesión y verifica que no se mantiene abierto el panel anterior.
   No crees ni desvincules tareas para forzar borrados. Los rechazos de registros
   con vínculos se pueden inspeccionar sin modificarlos solo si se autoriza ese caso;
   el comportamiento de error ya tiene una comprobación local simulada.
9. Comprueba edición general de asignaturas y navegación a sus documentos. No subas
   PDFs personales, elimines asignaturas con documentos o alteres los VALIDACION.
10. Detén Vite con Ctrl+C y sal una vez del hijo con `exit`. Compara el hash del
    `.env.local` como indica la guía: debe coincidir. No copies/restaures el archivo
    ni ejecutes migraciones: TEST ya tiene las siete necesarias.

Si falla una llamada, conserva el registro y su primer error. No cambies RLS,
permisos o claves para ocultarlo. La validación remota de Fase 2A se registrará
cuando se ejecuten estos pasos; no se da por demostrada en esta entrega local.
