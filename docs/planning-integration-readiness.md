# Preparación de integración: persistencia y rediseño del planificador

Revisión local del 04/11/2026. Rama: `codex/planning-persistence-v1`.
No se han creado commits ni se ha publicado o integrado la rama.
Esta actualización documental registra la evidencia remota comunicada por el
responsable, separada de la última validación local ejecutada por Codex.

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

## Origen de los errores de ESLint

Se ejecutó `npm run lint` antes de modificar archivos: **14 errores** de
`prettier/prettier` y **6 advertencias** de
`react-refresh/only-export-components`.

La referencia local `main` y `HEAD` apuntan al mismo commit
`b0d8ec8` (integración de la propuesta semanal). La comparación se realizó sin
checkout, fetch ni cambios de rama: se leyó el contenido mediante
`git show main:<ruta>` y se evaluó con ESLint. Las configuraciones
`eslint.config.js` y `.prettierrc` son iguales a las de main, ignorando CRLF/LF.
La evaluación de los 149 archivos JS/TS/TSX aplicables de main produjo
**0 errores y 6 advertencias**.

Por tanto, los 14 errores eran anteriores a la corrección de vigencia, pero
**pertenecen a los cambios locales actuales y no estaban en main**. No puede
atribuirse cada edición a una persona o momento exacto al no estar en commits.
Los tres archivos de persistencia son nuevos y aún no tienen seguimiento.
`preview-data.ts` ya existía en main; los cambios locales añaden comentarios y
habían eliminado el salto de línea final.

Las posiciones siguientes son las comunicadas por ESLint antes de corregir:

| Archivo relativo a la raíz                             | Línea:columna | Problema                                            |
| ------------------------------------------------------ | ------------- | --------------------------------------------------- |
| `src/features/planning/persistence/persistence.api.ts` | 277:2         | Falta salto de línea final                          |
| `src/features/planning/persistence/types.ts`           | 52:17         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 53:17         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 54:24         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 55:19         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 56:21         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 57:14         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 58:27         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 59:16         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 60:18         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 61:14         | Espacio final sobrante                              |
| `src/features/planning/persistence/types.ts`           | 62:18         | Espacio final sobrante y falta salto de línea final |
| `src/features/planning/persistence/validation.ts`      | 213:13        | Falta salto de línea final                          |
| `src/features/planning/preview/preview-data.ts`        | 156:2         | Falta salto de línea final CRLF                     |

Se aplicó exclusivamente:

```powershell
npx prettier --write src/features/planning/persistence/persistence.api.ts src/features/planning/persistence/types.ts src/features/planning/persistence/validation.ts src/features/planning/preview/preview-data.ts
```

En tres archivos solo se añadió el salto final; en `types.ts` también se
retiraron once espacios finales. El escáner de TypeScript confirmó que todos
los tokens de código y comentarios son idénticos antes y después. No se cambió
la lógica, los contratos, los mensajes ni los comentarios existentes.

Las seis advertencias se reproducen en main y se mantienen sin cambios:

| Archivo                                 | Línea:columna |
| --------------------------------------- | ------------- |
| `src/components/ui/badge.tsx`           | 32:17         |
| `src/components/ui/button.tsx`          | 49:18         |
| `src/components/ui/form.tsx`            | 163:3         |
| `src/components/ui/navigation-menu.tsx` | 111:3         |
| `src/components/ui/sidebar.tsx`         | 743:3         |
| `src/components/ui/toggle.tsx`          | 42:18         |

## Última validación local ejecutada por Codex

| Comprobación                                             | Resultado real                                   |
| -------------------------------------------------------- | ------------------------------------------------ |
| `node --test tests/*.test.mjs`                           | 213 superadas; 0 fallos, omitidas o canceladas   |
| `npx tsc --noEmit`                                       | Correcto, salida 0                               |
| `npm run lint`                                           | 0 errores, 6 advertencias; salida 0              |
| `npm run build`                                          | Cliente y SSR correctos, salida 0                |
| Comparación de tokens/comentarios de los cuatro archivos | Idénticos                                        |
| `git diff --check`                                       | Sin errores de espacios                          |
| Estado de Git                                            | Misma rama, sin archivos preparados en el índice |

Las 17 regresiones de vigencia siguen pasando junto al resto de la suite.
Cubren generación y regeneración sin cambios, cambios en los seis orígenes,
fecha inicial, foco/visibilidad durante y después de la lectura, caché idéntica,
relectura ante cambios concurrentes, errores y separación entre usuarios.
La generación real del adaptador se prueba con APIs sustituidas por clientes
locales. El procedimiento y la comprobación anterior en navegador se conservan
en [Vigencia de propuestas](planning-preview-freshness.md). En aquel cierre de
formato no se repitió la navegación ni se conectó con Supabase. La actualización
actual de documentación tampoco repite pruebas remotas ni funcionales.

El build se ejecutó con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` vacías
solo en el proceso hijo, sin editar archivos de entorno. Se mantienen avisos
de herramientas sobre `vite-tsconfig-paths`, contexto Lovable ausente y un chunk
de cliente de más de 500 kB; no impiden compilar.

## Inventario definitivo de archivos frente a main

`M`: modificado con seguimiento. `??`: nuevo sin seguimiento. Son **32 archivos**,
divididos en dos grupos sin duplicados. Ninguno está preparado en el índice.
Este inventario abarca toda la entrega local existente, no solo la actualización
documental. Las correcciones de formato anteriores se incluyen en sus módulos.

### 1. Backend de persistencia: 17 archivos

README e informe de integración son documentación común; se asignan a este grupo
para que cada archivo aparezca exactamente una vez.

| Estado | Ruta                                                                 | Alcance                                                      |
| ------ | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| M      | `README.md`                                                          | Estado global, resultados comunicados y ejecución            |
| M      | `package.json`                                                       | Dependencia de desarrollo PGlite                             |
| M      | `package-lock.json`                                                  | Lockfile npm                                                 |
| ??     | `src/features/planning/persistence/persistence.api.ts`               | API de persistencia; formato final corregido anteriormente   |
| ??     | `src/features/planning/persistence/types.ts`                         | Tipos; formato corregido anteriormente                       |
| ??     | `src/features/planning/persistence/validation.ts`                    | Validación; formato corregido anteriormente                  |
| ??     | `supabase/migrations/20261104120000_create_planning_persistence.sql` | Octava migración, aplicada solo en TEST según el responsable |
| ??     | `supabase/checks/planning_persistence_catalog.sql`                   | Catálogo                                                     |
| ??     | `supabase/tests/planning_persistence.sql`                            | Pruebas SQL nuevas                                           |
| ??     | `tests/planning-persistence-api.test.mjs`                            | Pruebas locales API                                          |
| ??     | `tests/planning-persistence-guard.test.mjs`                          | Guardas                                                      |
| ??     | `tests/planning-persistence-sql.test.mjs`                            | Ejecución SQL local                                          |
| ??     | `tests/support/persistence-database.mjs`                             | PostgreSQL local en memoria                                  |
| ??     | `scripts/verify-planning-persistence-supabase.mjs`                   | Verificador HTTP; PASS comunicado por el responsable         |
| ??     | `docs/planning-persistence-v1-phase-3b-2a.md`                        | Arquitectura y evidencia comunicada                          |
| ??     | `docs/planning-persistence-v1-test-validation.md`                    | Resultados TEST y procedimientos de regresión                |
| ??     | `docs/planning-integration-readiness.md`                             | Informe común e inventario definitivo                        |

### 2. Rediseño UX/UI y corrección de vigencia: 15 archivos

| Estado | Ruta                                                 | Alcance                                                       |
| ------ | ---------------------------------------------------- | ------------------------------------------------------------- |
| M      | `src/features/planning/preview/PlanDayCard.tsx`      | Agenda por día                                                |
| M      | `src/features/planning/preview/PlanProposalView.tsx` | Composición de la propuesta                                   |
| M      | `src/features/planning/preview/PlanningPreview.tsx`  | Vista, generación y coordinación de vigencia                  |
| ??     | `src/features/planning/preview/BlockExplanation.tsx` | Explicaciones                                                 |
| ??     | `src/features/planning/preview/PlanReview.tsx`       | Avisos agrupados                                              |
| ??     | `src/features/planning/preview/PlanSummary.tsx`      | Resumen                                                       |
| ??     | `src/features/planning/preview/presentation.ts`      | Helpers de presentación                                       |
| M      | `src/features/planning/preview/preview-freshness.ts` | Corrección de vigencia                                        |
| M      | `src/features/planning/preview/preview-data.ts`      | Comentarios locales conservados y salto final; lógica intacta |
| M      | `tests/planning-preview-render.test.mjs`             | Renderizado                                                   |
| ??     | `tests/planning-preview-presentation.test.mjs`       | Presentación                                                  |
| ??     | `tests/planning-preview-freshness.test.mjs`          | 17 regresiones de vigencia                                    |
| M      | `tests/support/planning-preview-browser-fixture.mjs` | Banco local aislado                                           |
| ??     | `docs/planning-preview-ux-refresh.md`                | Diseño, validación visual local y alcance remoto              |
| ??     | `docs/planning-preview-freshness.md`                 | Vigencia, resultados locales y procedimientos                 |

## Alcance de la actualización documental

En este cierre solo se actualizan seis archivos Markdown existentes: README,
arquitectura de persistencia, guía de TEST, informe de integración, guía UX/UI y
guía de vigencia. Los resultados remotos se atribuyen al responsable; no se
presentan como ejecuciones de Codex ni como nuevas pruebas visuales reales.

Se conservan todos los cambios locales y archivos sin seguimiento. Motor, código
funcional, ocho migraciones, RPC, políticas RLS, `.env.local` y archivos privados
no se modifican. No se publican credenciales, datos personales ni cadenas de
conexión. Los archivos privados y las carpetas generadas ignoradas no forman
parte de este inventario.

## Estado de preparación

La última validación local ejecutada por Codex obtuvo **213 pruebas superadas,
TypeScript correcto, 0 errores ESLint con 6 advertencias históricas y build
correcto**. Este resultado previo se conserva como evidencia local; no se ha
repetido la suite funcional durante la actualización exclusivamente documental.

El responsable confirma la aplicación exclusiva de la octava en TEST, ocho
migraciones registradas, SQL 163 + 159, HTTP real A/B, RLS, guardado/edición/
aceptación y los cinco casos de concurrencia con resultado satisfactorio.
También confirma el progreso de prueba restaurado a cero, `.env.local` apuntando
al proyecto original y ninguna aplicación de la octava a ese proyecto.

Los procedimientos CLI, SQL, HTTP y concurrencia se conservan en la
[guía de regresión de TEST](planning-persistence-v1-test-validation.md). En el
TEST ya validado no se vuelve a aplicar la migración. La interfaz todavía usa
propuestas temporales; conectar las acciones de persistencia requiere otra fase.

No se han realizado operaciones remotas ni git add, commit, push o merge en
esta actualización.
