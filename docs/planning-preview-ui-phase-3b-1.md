# Fase 3B-1: propuesta semanal en la web

Implementación local en `codex/planning-preview-ui`. Las fases 1, 2A, 2B, 2C y 3A
están integradas en `main`, según la confirmación del responsable. Esta entrega no
crea commits ni publica cambios.

## Qué puede hacer el estudiante

En **Plan de estudio** aparece «Mi plan de estudio», una fecha inicial que comienza
en el día local actual y el botón **Generar mi plan**. No se genera una propuesta
al entrar. **Configurar disponibilidad** despliega el componente existente completo,
con semana habitual, excepciones y su vista efectiva; conserva sus formularios y
guardado independiente.

Al generar se muestran el intervalo realmente calculado, cinco totales del motor,
una barra de cobertura del trabajo pendiente, avisos y siete tarjetas diarias.
Cada bloque conserva orden, duración y prioridad del motor y resuelve asignatura,
tarea y tema a sus nombres. Usa el color válido de la asignatura y permite desplegar
la explicación original. No se muestran UUID. La cobertura indica minutos
propuestos, no minutos estudiados ni avance registrado.

Se distinguen días con bloques, cero minutos, disponibilidad sin definir y tiempo
positivo sin trabajo asignado. El trabajo sin planificar conserva sus minutos y
motivo. Los avisos importantes están visibles; la información complementaria se
despliega sin alterar el mensaje del motor.

## Conexión entre Supabase y el motor

1. `PlanningPreview` obtiene el usuario de `useAuth()`. No hay un campo para introducir
   un identificador de usuario. Durante la comprobación de sesión, sin sesión,
   con error o sin configuración se bloquea la generación.
2. El clic ejecuta una mutación de TanStack Query que coordina **solo lecturas** y
   cálculo en memoria; no es una escritura en Supabase.
3. `requestPlanningPreview()` solicita mediante `fetchQuery()` un snapshot nuevo
   (`staleTime: 0`, sin reintento automático), con clave que incluye usuario y fechas.
4. `loadPlanningSnapshot()` reutiliza las APIs de asignaturas, exámenes, temas,
   tareas, semana y excepciones. Lee todos los registros del propietario, sin
   restringir los padres a una asignatura o a un examen dentro de la semana.
   Solo las excepciones se restringen al intervalo civil inclusivo de siete días.
5. Las APIs conservan el filtro `user_id` y el cliente de sesión existente. RLS sigue
   siendo la protección de servidor. Las lecturas admiten paginación opcional;
   los consumidores anteriores mantienen sus filtros y comportamiento.
6. `collectAllPages()` solicita rangos de 500 filas, con orden estable y desempate
   por ID cuando hace falta. Avanza por el tamaño realmente recibido y continúa
   hasta una página vacía, incluso si el servidor limita cada página a menos filas.
   Detecta IDs repetidos y rechaza esa lectura. Un error en cualquier página o
   cualquiera de las seis fuentes impide mostrar una propuesta parcial.
7. `buildWeeklyPlanInput()` adapta los nombres de las colecciones. `generatePreview()`
   conserva una copia del snapshot y llama al **mismo `generateWeeklyPlan()` de 3A**.
   Zod y la validación de relaciones siguen siendo los del motor.
8. La propuesta y sus etiquetas quedan en memoria de la interfaz. El snapshot de
   consulta y la mutación tienen `gcTime: 0` para retirarse cuando dejan de usarse.
   No se utiliza almacenamiento persistente para el plan.

Las funciones de crear, editar y borrar de las cinco APIs no han cambiado.
No se modifican el algoritmo, las migraciones, AuthProvider, AvailabilitySettings,
`.env.local`, dependencias ni configuración remota.

### Fechas, errores y vigencia

Las fechas viajan como YYYY-MM-DD. Se reutilizan los helpers civiles existentes,
incluidos suma de días y formato con UTC, sin convertir la selección a una fecha
local mediante `new Date("YYYY-MM-DD")`. Se admite hasta 9999-12-25 para que quepan
siete días. La fecha inicial local procede del helper existente.

Al regenerar se retira la propuesta anterior. Un fallo de lectura muestra un mensaje
de conexión/sesión y permite reintentar; una entrada inválida muestra instrucciones
para revisar duraciones, fechas, valoraciones y vínculos, con acceso a Asignaturas
y disponibilidad. No se publican errores técnicos con datos internos.

Un cambio de usuario desmonta el espacio de planificación mediante `key={user.id}`;
la propuesta anterior desaparece y la siguiente cuenta debe generar la suya.
Las consultas también están separadas por usuario.

La propuesta se marca **puede estar desactualizada** cuando cambia la fecha,
se invalida o actualiza alguna query de origen del mismo usuario, o se vuelve a la
ventana/pestaña. Conserva explícitamente las fechas y etiquetas del snapshot anterior
hasta regenerar. Esta detección es conservadora: recuperar el foco puede avisar
aunque los datos sigan iguales. No genera ni modifica silenciosamente bloques.

### Límites de esta fase

- Es una propuesta temporal: no hay aprobación, edición de bloques, aceptación,
  sesiones de estudio, nuevos registros de planes ni actualización de progreso.
- Las seis colecciones se leen mediante peticiones HTTP separadas: **no es un
  snapshot transaccional de PostgreSQL**. La paginación detecta duplicados y Zod
  relaciones inválidas, pero no garantiza detectar todas las ediciones simultáneas.
  Para una comparación exacta, evita editar desde otra pestaña mientras se lee y
  regenera después de los cambios. Una garantía atómica requeriría trabajo posterior.
- No hay suscripción Realtime a cambios remotos. Un cambio desde otro dispositivo,
  mientras esta pestaña sigue enfocada, puede no avisar inmediatamente; regenera
  para releer. Al recuperar el foco se muestra la posible desactualización.
- La vista de disponibilidad conserva su selector independiente y no cambia la
  fecha inicial elegida para la propuesta.
- Dashboard y calendario siguen siendo pantallas con demostración. El perfil fijo
  del layout sigue siendo ficticio; la generación usa la sesión real.
- Un build local correcto no valida despliegue ni sincronización alojada de Lovable.

## Pruebas automatizadas realizadas

Entorno: Node 24.17.0 y npm 11.13.0, sin acceso a Supabase remoto.

| Comprobación               | Resultado                                                                                          |
| -------------------------- | -------------------------------------------------------------------------------------------------- |
| Suite completa             | 149 pruebas superadas: 124 anteriores + 25 nuevas                                                  |
| TypeScript                 | Sin errores                                                                                        |
| ESLint                     | Sin errores; 6 advertencias anteriores de Fast Refresh en componentes compartidos                  |
| Build cliente y servidor   | Correcto; avisos de tamaño del bundle, resolución de paths y adaptador Lovable fuera de su entorno |
| Diff y archivos protegidos | Sin errores de whitespace; motor, SQL, archivos privados y entorno conservados                     |

Las 16 pruebas nuevas del adaptador ejecutan las APIs y el motor reales contra
un cliente en memoria. Cubren >1000 tareas, padres en páginas posteriores, topes
de página menores que el solicitado, errores en cada fuente y en una página
posterior, duplicados, rango de excepciones, cero frente a null, entradas inválidas,
regeneración, nombres retenidos y dos propietarios en un QueryClient.
Todas las llamadas al generar son SELECT y los fixtures se conservan.

Las nueve pruebas nuevas de renderizado ejecutan TSX real mediante Vite, con el
límite del cliente Supabase bloqueado. Comprueban siete días y orden, nombres,
minutos por bloque y día, prioridad, colores, resumen, avisos, pendientes, estados
vacíos, desactualización y puertas de autenticación. El montaje inicial conserva
disponibilidad y no crea una propuesta automáticamente.

Se amplió el cliente simulado compartido para soportar asignaturas y rangos.
Una prueba anterior de errores se adaptó para llamar a cada API con sus argumentos
correctos: antes pasaba un segundo argumento irrelevante también a la API semanal.
Se mantienen sus cuatro comprobaciones de rechazo; no se ha relajado la aserción.

Comandos reproducibles desde la raíz:

```powershell
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
npm run build
git diff --check
```

Comprueba el código de salida de cada comando. En esta entrega el build se ejecutó
con las dos variables públicas VITE vacías únicamente en su proceso, sin escribir
el archivo privado ni usar su destino.

## Revisión interactiva local realizada

Se abrió el componente real en un banco aislado que sustituye exclusivamente el
cliente Supabase y la sesión por fixtures ficticios en memoria. Se comprobaron:

- Montaje sin propuesta automática y fecha local inicial.
- Generación del 02 al 08/11/2026: 270 min pendientes, 210 planificados,
  60 sin planificar, 210 de capacidad conocida y 2 días sin definir.
- Desplegado de explicaciones y avisos informativos.
- Cambio de fecha con teclado y aviso de propuesta antigua.
- Cambio de tarea: tras regenerar, 240 pendientes, 210 planificados y 30 sin planificar.
- Cambio A/B: retirada inmediata del plan anterior, propuesta propia de B y sin tareas de A.
- Error de lectura: mensaje comprensible y ausencia de propuesta parcial; puerta sin sesión.
- Guardado del lunes en disponibilidad (95 min) y aviso de desactualización de la propuesta.
- Escritorio de 1280 px y móvil de 390 px: siete tarjetas y sin desbordamiento horizontal
  en móvil. Sin errores ni advertencias en la consola del banco en la revisión.
- Generar/regenerar realizó cero escrituras simuladas. La escritura simulada posterior
  correspondió exclusivamente al botón de guardar disponibilidad existente.

Para repetir el banco local:

```powershell
node tests/support/planning-preview-browser-fixture.mjs
```

Abre `http://127.0.0.1:5193/__planning_preview_fixture`. Usa fecha 2026-11-02
para los totales de referencia. Sus botones de A/B, fallos y cambios solo afectan
a memoria local; no son controles del producto. Ctrl+C detiene el servidor y
recargar reinicia los fixtures. No son usuarios reales ni una prueba de RLS.

## Validación manual pendiente con dos usuarios reales de TEST

**No se ha ejecutado esta nueva interfaz contra Supabase real en esta entrega.**
Las pruebas previas de Fase 1, incluidas las 159 comprobaciones SQL y HTTP A/B,
no demuestran por sí solas la validación remota de esta pantalla.

### Preparar localhost desde VS Code

1. Abre la raíz del repositorio. En Terminal → Nueva terminal, usa PowerShell.
   Comprueba `git branch --show-current`: debe indicar `codex/planning-preview-ui`.
   Conserva los cambios; no hace falta crear un commit para probar.
2. Si faltan dependencias, con el servidor detenido ejecuta `npm ci` con Node 24.
3. Sigue **solo las secciones 1–3** de la [guía segura de TEST](fase-1-validacion-funcional-vscode.md).
   La mención histórica de otra rama en aquella guía no aplica: continúa en
   `codex/planning-preview-ui`. Ese procedimiento calcula el hash de `.env.local`,
   abre un PowerShell hijo y configura únicamente sus variables para TEST.
   No sobrescribas archivos ni uses `setx`.
4. Arranca desde ese proceso hijo con
   `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort`.
   Si el procedimiento de la guía ya lo ha arrancado, no abras otro servidor.
5. Abre una ventana/perfil dedicado, entra en
   `http://127.0.0.1:5174/login` e inicia sesión con A de TEST.
   Verifica en F12 → Network que Auth y REST apuntan a la referencia de **TEST**
   antes de guardar nada. Nunca compartas tokens ni un HAR sin sanitizar.
6. Abre **Plan de estudio**. Antes de pulsar Generar no debe aparecer una propuesta.
   Las lecturas iniciales de disponibilidad existentes son esperadas.

### Lista funcional y visual

Usa datos propios ya disponibles de A para una primera revisión de solo lectura.
Para casos que necesiten cambios, crea registros nuevos identificados como
`UI-3B1-TEST fecha-hora` mediante las pantallas existentes, **solo en TEST**.
No modifiques ni elimines los registros VALIDACION ni sus relaciones.

- [ ] Generar: aparecen exactamente siete fechas civiles consecutivas desde la seleccionada.
- [ ] Las peticiones de generación usan GET/SELECT, filtro de usuario y solo siete días
      para excepciones. No hay POST/PATCH/DELETE de tareas ni nuevos planes.
- [ ] Los nombres, temas y colores pertenecen a A; no aparecen UUID internos.
- [ ] Por día, los bloques mantienen su orden y la suma de duraciones coincide con
      Planificados. Planificados + Libres = Disponibles cuando la capacidad es conocida.
- [ ] Resumen: Pendiente = Planificado + Sin planificar. La capacidad suma los días
      definidos; el número de días sin definir es correcto.
- [ ] La barra se presenta como cobertura propuesta, no como tiempo estudiado.
- [ ] Una excepción de cero anula la capacidad semanal positiva de esa fecha.
- [ ] Un día sin dato ni excepción queda Sin definir y no recibe bloques.
- [ ] Un día definido con tiempo sobrante pero sin tareas muestra Tiempo disponible.
- [ ] Información y advertencias conservan el mensaje del motor; se pueden desplegar
      explicaciones de cada bloque sin cambiar tareas ni progreso.
- [ ] Cambiar fecha señala la propuesta anterior; regenerar muestra la nueva semana.
- [ ] Cambiar una tarea propia o guardar disponibilidad, volver al plan y regenerar
      incorpora el cambio. Con el plan abierto, guardar disponibilidad lo marca antiguo.
- [ ] Simular desconexión desde DevTools antes de Generar muestra error/reintento,
      sin propuesta parcial. Restablecer conexión permite regenerar.
- [ ] Comprobar los minutos acumulados y estados antes/después: generar no los cambia.
- [ ] Recargar o salir de la pantalla descarta la propuesta; hay que generar de nuevo.
- [ ] Configurar disponibilidad mantiene semana, excepciones, validaciones, guardado,
      vista efectiva y distinción entre cero y sin definir.
- [ ] Escritorio y móvil: tarjetas legibles, controles accesibles con teclado,
      sin scroll horizontal, textos largos ajustados y desplegables utilizables.

No hace falta corromper datos en Supabase para provocar un error de Zod: ese caso
se cubre con fixtures locales y no debe probarse saltándose restricciones remotas.

### Aislamiento con B y finalización

1. Cierra sesión de A e inicia B **en el mismo navegador**. En Plan no debe quedar la
   propuesta de A, ni siquiera mientras se carga B; pulsa Generar de nuevo.
2. Comprueba que asignaturas, tareas y avisos pertenecen a B. Si B no tiene datos,
   debe aparecer la orientación correspondiente, sin rellenar con datos de A o demo.
3. En un perfil distinto puedes comparar A y B a la vez. Si dispones de una cuenta
   TEST vacía, verifica los estados sin asignaturas, sin tareas y sin disponibilidad;
   no vacíes cuentas existentes para conseguirlos.
4. Cierra sesión, detén Vite con Ctrl+C en su terminal y escribe `exit` para salir
   del PowerShell hijo. En el proceso padre comprueba el hash:

   ```powershell
   (Get-FileHash -LiteralPath '.env.local' -Algorithm SHA256).Hash -eq $studyflowOriginalEnvHash
   git status --short
   ```

   El hash debe coincidir. Las variables temporales del proceso hijo desaparecen.
   No se necesitan migraciones, cambios remotos de configuración ni limpieza de datos.

## Inventario de esta entrega

Nuevos:

- `src/features/planning/preview/preview-data.ts`
- `src/features/planning/preview/preview-freshness.ts`
- `src/features/planning/preview/PlanningPreview.tsx`
- `src/features/planning/preview/PlanProposalView.tsx`
- `src/features/planning/preview/PlanDayCard.tsx`
- `src/lib/supabase/pagination.ts`
- `tests/planning-preview.test.mjs`
- `tests/planning-preview-render.test.mjs`
- `tests/support/planning-preview-fixtures.mjs`
- `tests/support/planning-preview-browser-fixture.mjs`
- Esta guía.

Modificados:

- `src/routes/plan.tsx`: sustituye la demostración del plan por la nueva integración.
- `src/features/subjects/subjects.api.ts`
- `src/features/exams/exams.api.ts`
- `src/features/subject-topics/subject-topics.api.ts`
- `src/features/study-tasks/study-tasks.api.ts`
- `src/features/availability/availability.api.ts`: paginación opcional en lecturas.
- `tests/support/planner-memory-client.mjs`: soporte de asignaturas y páginas en fixtures.
- `tests/planner-api.test.mjs`: argumentos correctos para la prueba de errores existente.
- `README.md`: estado, pruebas y enlace a esta guía.

No incluir entornos, historial privado de chat, capturas locales, cachés ni builds en
el futuro commit. No se han ejecutado commit, push, merge ni migraciones.
