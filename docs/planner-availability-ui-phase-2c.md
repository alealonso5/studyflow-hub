# Fase 2C: disponibilidad semanal y excepciones

## Estado y alcance

Implementación en `codex/planner-availability-ui`, comprobada antes de editar.
El único cambio previo era `docs/historial-chat-studyflow-hub-2026-10-22.md`,
sin seguimiento: se conserva intacto. Según el responsable, las fases 1, 2A y 2B
ya están integradas en `main`. Esta entrega no hace commit, push ni merge.

Se reutilizan `study_availability`, `availability_overrides`, sus APIs, esquemas
Zod y RLS de Fase 1. No se añaden tablas, migraciones, dependencias ni credenciales.
No se ejecuta ninguna operación contra Supabase remoto. La validación remota
anterior de Fase 1 (siete migraciones, 159 comprobaciones SQL e integración HTTP A/B)
no demuestra por sí sola el funcionamiento de esta nueva interfaz.

## Dónde está y cómo se utiliza

En **Plan de estudio**, antes de las semanas de demostración, aparece una tarjeta
**Tu disponibilidad**. No se cambia la navegación, el calendario ni las tarjetas
de asignaturas. La tarjeta utiliza los colores, radios, espaciados y componentes
shadcn/ui existentes. Las semanas inferiores conservan su comportamiento previo;
un texto aclara que todavía no se generan desde esta disponibilidad.

La configuración solo se monta para un usuario autenticado. Sin configuración de
Supabase, mientras se comprueba Auth, con error de sesión o sin usuario, aparecen
los estados correspondientes, sin formularios que puedan guardar datos.

### Semana habitual

- Siete días en orden ISO: lunes 1 a domingo 7.
- Cada día muestra **Sin definir**, una duración guardada o **0 min · Sin estudio**.
- Pulsa Configurar/Editar, introduce minutos enteros y guarda **ese día**.
  Se admiten de 0 a 1440; 60 min equivalen a una hora. El total se presenta en horas
  y minutos, conservando precisión de minutos.
- No se asignan valores iniciales ficticios: un día nuevo abre el campo vacío.
  Vacío no se convierte en cero; debe indicarse una duración expresamente.
- Se edita un día cada vez, sin guardado masivo ni cambios a otros días. Cancelar
  descarta el borrador. Cambiar de pestaña conserva lo escrito; recargar lo descarta
  si aún no se guardó.
- **Total semanal guardado** suma solo los días configurados y muestra cuántos hay
  definidos de siete. No incluye excepciones ni cambios del formulario sin guardar.
- La papelera de un día configurado permite **Dejar sin definir**, con confirmación.
  Elimina solo esa fila semanal; sus excepciones se conservan. Para indicar un día
  sin estudio hay que guardar 0, no eliminar la configuración.

### Excepciones

- Se consultan por mes, incluidas fechas anteriores y futuras; el mes inicial es
  el actual. Un mes incompleto o inválido no lanza una consulta.
- Nueva excepción: fecha civil y minutos enteros 0–1440. No hay duración predeterminada.
- **Guardar crea o sustituye la duración de esa fecha**, como avisa el formulario.
  La API usa upsert sobre `user_id,availability_date`; no suma ni duplica registros.
  Elegir una fecha ya configurada sustituye su valor al guardar, sin un segundo diálogo.
- Editar desde la lista recupera la duración existente. Su fecha se muestra de solo
  lectura: para cambiarla, crea otra excepción y elimina la anterior explícitamente.
- Si guardas una excepción de otro mes, la lista cambia a ese mes para mostrarla.
- Eliminar requiere confirmación. Desaparece únicamente la excepción y vuelve a
  aplicarse la semana habitual; si el día no se configuró, vuelve a **Sin definir**.
- Errores de escritura conservan el formulario; se reintenta con Guardar tras
  corregir la causa. Los rechazos de borrado mantienen abierta la confirmación.

### Disponibilidad efectiva de siete días

Debajo de las pestañas hay una consulta de siete días consecutivos desde una fecha
inicial editable, inclusiva. No genera sesiones, propuestas de plan ni distribuye tareas.

Cada tarjeta muestra fecha, minutos/horas y origen:

1. Excepción de esa fecha, incluido cero.
2. Semana habitual del día ISO, incluido cero.
3. Sin definir: no se asumen horas libres.

El total suma únicamente los minutos definidos e indica el número de días sin
definir. Si falla la carga semanal o la de excepciones, no se calcula un resultado
parcial que pudiera ignorar una excepción. La fecha inicial se establece al montar
el panel; se puede cambiar y no se guarda como preferencia.

## Helpers y compatibilidad

`getEffectiveAvailabilityForDate(date, weekly, overrides)` devuelve:

```ts
{ date: "2026-11-05", iso_weekday: 4, source: "override", available_minutes: 0 }
{ date: "2026-11-06", iso_weekday: 5, source: "undefined", available_minutes: null }
```

`source` es `weekly`, `override` o la cadena `undefined`. Los datos de entrada
deben pertenecer a un solo usuario; las pantallas los filtran por su propietario
antes de llamar al helper. Las restricciones únicas de la base de datos garantizan
un registro por día/fecha y usuario.

`getSevenDayAvailability(startDate, weekly, overrides)` devuelve siete resoluciones.
Es independiente de React, de la red y del reloj; no usa IA ni modifica los argumentos.
Reutiliza el resolver y el helper ISO existentes. Las duraciones utilizadas se
validan con los esquemas Zod existentes.

`addCivilDays` suma días de calendario con aritmética UTC, sin convertirlos en
medianoches locales ni usar el tiempo transcurrido entre ellas. Se conservan fechas
civiles `YYYY-MM-DD`; funciona en cambios de horario, años bisiestos y cambios de año.
La fecha inicial máxima para siete días es 9999-12-25; se rechazan desbordamientos
del intervalo de años 0001–9999 y desplazamientos fraccionarios.

El helper anterior `getAvailableMinutesForDate` conserva su contrato numérico:
sigue devolviendo 0 cuando falta configuración, para no romper consumidores y
pruebas de Fase 1. Ahora delega en el resolver rico. **El futuro motor debe usar el
resolver rico o el horizonte de siete días**, que distinguen null de un cero explícito.
No debe inferir disponibilidad definida del resultado numérico antiguo.

## Consultas, persistencia y aislamiento

- Semana: `["study-availability", userId]`.
- Excepciones: `["availability-overrides", userId, startDate, endDate]`.
- Mutaciones: `["availability-settings", userId]`.
- Guardar/eliminar un día invalida la semana del usuario, incluida la vista efectiva.
- Guardar/eliminar una excepción invalida todos los rangos de excepciones de ese
  usuario, tanto el mes como la vista de siete días. No invalida otros usuarios.
- Las mutaciones esperan la recarga; se bloquean acciones incompatibles y cambio
  de pestaña mientras terminan. No hay actualizaciones optimistas.
- El panel se identifica con la clave del usuario: cambiar de cuenta desmonta sus
  borradores anteriores. Todas las lecturas/API llevan filtro de propietario; las
  listas también filtran los registros antes de presentarlos.
- La protección real de PostgreSQL sigue siendo RLS. La separación de caché y las
  simulaciones locales no son una prueba remota de seguridad.

No se modifica Auth, el cliente Supabase, las otras APIs, las migraciones, Storage
ni `.env.local`. No hay claves privilegiadas en el código nuevo.

## Pruebas realizadas y límites de la evidencia

Comandos desde la raíz con Node 24 y dependencias instaladas mediante npm:

```powershell
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
node --check scripts/verify-planner-supabase.mjs
npm run build
```

Resultados: **94/94 pruebas superadas**: las 66 previas, 18 de lógica/APIs de
disponibilidad y 10 de renderizado de los componentes nuevos. TypeScript,
comprobación sintáctica y build cliente/SSR correctos. ESLint: 0 errores y los
6 avisos previos de Fast Refresh. Build conserva avisos sobre chunk principal >500 kB,
`vite-tsconfig-paths` y omisión de Nitro fuera de Lovable.

Cobertura nueva:

- ISO lunes/domingo; 0 y 1440 minutos; vacío, fracciones y valores fuera de rango.
- Fechas civiles, excepciones de cero, prioridad, null para días no definidos.
- Siete días inclusivos, determinismo, no mutación, años 0001/9999 y bisiestos.
- Cambios de horario de marzo/octubre-noviembre de 2026 en procesos con zonas UTC,
  Europe/Madrid, America/New_York y Pacific/Kiritimati.
- Upsert de semana y excepciones mediante las APIs reales con cliente en memoria,
  edición, unicidad simulada, borrado y restauración del valor semanal o null.
- Lectura posterior simulada, filtros de propietario/rango y separación de caché.
- Rechazos de escritura/borrado que conservan lo almacenado; lecturas fallidas.
- Renderizado real de semana/excepciones/vista efectiva, cero frente a no definido,
  totales, vacíos, errores con reintento y bloqueo de acciones. Auth cargando/error
  no monta formularios.

Los dos conjuntos de renderizado desactivan los sockets y HMR de sus servidores
Vite de pruebas: se evita la colisión del puerto de recarga al ejecutarlos en paralelo.
No se cambia la configuración de Vite de la aplicación.

**No se han comprobado interacciones en navegador ni diseño visual en esta sesión:**
el navegador de pruebas no está disponible. Tampoco se ha ejecutado login, CRUD
o RLS remoto. Las pruebas de fases anteriores siguen pasando y todas las rutas
compilan, pero esto no sustituye la regresión funcional con Supabase TEST.

Se ha preparado un banco local optativo para repetir interacciones sin Supabase:

```powershell
node tests/support/availability-browser-fixture.mjs
```

Abre `http://127.0.0.1:5192/__availability_fixture` en tu navegador. Monta los
componentes y APIs reales con un cliente en memoria/localStorage; permite cambiar
entre A/B simulados y provocar errores de lectura/escritura. No autentica cuentas
reales ni demuestra RLS. Se comprobó que el servidor arranca; queda pendiente
interactuar con él. Ctrl+C lo detiene. Usa otro puerto/origen distinto del TEST real;
no introduzcas ahí credenciales. Si el puerto está ocupado, el arranque se detiene.
El banco no se importa desde las rutas de producción.

## Validación de Fase 2C en localhost contra Supabase TEST desde VS Code

### Preparar el destino seguro

1. Abre el proyecto en VS Code → Terminal → Nueva terminal PowerShell.
   Ejecuta `git branch --show-current` y `git status --short`: rama
   `codex/planner-availability-ui`. Conserva el historial y los cambios; no hagas
   commit todavía. Si te faltan dependencias, utiliza Node 24 y npm según el README.
2. Sigue las secciones **1, 2 y 3** de
   [la guía funcional segura](fase-1-validacion-funcional-vscode.md).
   Captura el hash original de `.env.local` y abre un proceso hijo con
   `powershell -NoProfile`. Copia el bloque que pide referencia, URL y clave pública
   de TEST, rechaza el host del proyecto original y establece variables VITE solo
   para ese proceso antes de ejecutar:
   `npm run dev -- --host 127.0.0.1 --port 5174 --strictPort`.
   No edites `.env.local`, no uses `setx` ni claves secret/service_role.
3. Abre `http://127.0.0.1:5174/login` en un perfil privado dedicado a TEST.
   Inicia sesión con A confirmado de TEST. En F12 → Red comprueba que login y
   consultas van a `REFERENCIA_TEST.supabase.co`. Detente si aparece otro destino.
   No ejecutes migraciones: las siete existentes ya contienen lo necesario.
4. Usa cuentas TEST nuevas sin disponibilidad si quieres comprobar el vacío inicial.
   Si A ya tiene configuración, apunta sus valores antes de editar y consérvalos
   o restáuralos al terminar; no la sustituyas por una plantilla de prueba.
   Los registros `VALIDACION` de fases anteriores se conservan.

### Semana y excepciones

5. Abre **Plan de estudio → Tu disponibilidad → Semana habitual**. Sin filas, los
   siete días deben mostrar Sin definir; no deben aparecer valores positivos ni
   guardarse filas al abrir, cambiar de pestaña o recargar.
6. Pulsa Configurar/Editar en **jueves**, introduce **180** y Guardar jueves.
   Comprueba 3 h guardadas y el total semanal. Los demás días deben conservarse.
   Recarga y comprueba persistencia. Prueba dejar el campo vacío, -1, 1.5 o 1441:
   deben rechazarse; no se debe sustituir lo guardado.
7. En otro día disponible para pruebas, guarda **0**. Debe mostrar Sin estudio,
   diferente de los días no configurados. Comprueba también 95 minutos (1 h 35 min)
   y 1440 (24 h), solo si deseas esos valores de prueba; después deja el valor
   previsto. Guardar un día no debe crear filas para los otros seis.
8. En **Excepciones**, selecciona noviembre de 2026 y Nueva excepción.
   Guarda **2026-11-05** con **0** minutos. La lista debe mostrarla. Si esa fecha
   ya tiene datos de A, utiliza otra fecha de prueba o anota antes el valor original.
   No modifiques un registro de validación que debas conservar.
9. En la vista **Tu disponibilidad en siete días**, selecciona fecha inicial
   **2026-11-05**. Ese jueves debe mostrar 0, origen Excepción; el siguiente jueves
   2026-11-12, si lo consultas iniciando otra vista, debe conservar 180/3 h, origen
   Semana habitual. Los otros días sin fila seguirán Sin definir. El total semanal
   habitual no debe bajar al crear la excepción.
10. Edita la excepción desde su lápiz y cambia a **45**. Guarda y recarga: debe
    quedar 45 min y una sola fila para A y esa fecha. Prueba Nueva excepción con la
    misma fecha y **60**: el aviso explica que sustituye el valor; debe seguir
    habiendo una sola fila y ahora 60. No se suman las duraciones.
11. Prueba otra excepción en un día semanal sin definir: debe poder añadir 30 min
    para esa fecha. Una excepción puede añadir o quitar tiempo, no solo reducirlo.
    Comprueba que guardar en otro mes lleva la lista al mes de esa fecha.
12. Elimina únicamente la excepción creada para la prueba: primero cancela la
    confirmación y comprueba que sigue; después confirma el nombre correcto. En
    la vista de siete días debe recuperarse el jueves de **180**. En un día cuya
    semana nunca configuraste, eliminar su excepción debe recuperar **Sin definir**.
    Recarga para comprobar ambos casos.
13. Opcional: en el día semanal nuevo, pulsa Dejar sin definir y confirma. Su fila
    desaparece; el día queda Sin definir, no Sin estudio. Una excepción que aún
    exista para ese día debe seguir vigente. No borres configuración previa de
    tu cuenta sin haber anotado cómo restaurarla.

### Aislamiento, errores y regresión

14. En otro perfil privado inicia sesión con B de TEST. La semana y excepciones
    de A no deben aparecer. Configura un día y la misma fecha de excepción en B:
    ambos usuarios deben conservar valores independientes. Cierra/inicia sesión
    A/B en la misma web y confirma que no reaparecen borradores del otro usuario.
15. Inspecciona en Red las peticiones a `rest/v1/study_availability` y
    `rest/v1/availability_overrides`: destino TEST y filtros por usuario/rango.
    En Table Editor de TEST comprueba `user_id`, `iso_weekday`,
    `availability_date` y `available_minutes`. No publiques cabeceras, tokens
    ni HAR sin sanear. Table Editor administrativo y ausencia en pantalla **no**
    demuestran por sí solos que RLS bloquee peticiones manipuladas. Las pruebas
    HTTP A/B previas son evidencia de Fase 1, no se han repetido aquí.
16. Comprueba teclado (Tab, Enter, flechas en pestañas y Escape en confirmaciones),
    ancho móvil y escritorio, precisión de minutos, campos/acciones legibles y
    scroll. Simula desconexión temporal en las herramientas del navegador:
    una consulta fallida debe mostrar error, no días falsamente libres ni lista
    vacía; una escritura fallida no debe ocultar el error ni afirmar que guardó.
    Restablece la red y reintenta tras comprobar qué llegó a persistir.
17. Regresión: login/logout; CRUD de una asignatura vacía nueva; exámenes, temas,
    tareas y minutos persistidos desde su panel; subida de un PDF de prueba y
    edición de metadatos siguiendo la guía funcional. Conserva VALIDACION.
    Calendario y semanas de demostración deben seguir cargando. No se debe generar
    ningún plan, sesión ni tarea al guardar disponibilidad.
18. Si editaste datos previos, restaura manualmente los valores anotados. Conserva
    evidencia de TEST; no es necesario borrar los datos nuevos para validar.
    Detén Vite con Ctrl+C, escribe `exit` UNA vez para salir del PowerShell hijo
    y compara el hash de `.env.local` en el padre, según la guía funcional.
    Debe coincidir. No hay archivo que restaurar porque no se modificó.
19. Registra resultados y cualquier error antes de preparar commits. No cambies
    RLS, historial de migraciones, configuración remota ni Supabase original.

## Limitaciones y decisiones pendientes

- No hay motor de planificación, reparto de tareas, generación/aceptación de planes,
  replanificación, disponibilidad por franjas horarias ni preferencias guardadas de
  fecha/mes. Solo capacidad total de minutos por día/fecha.
- No hay Realtime ni control de concurrencia por versión. Dos dispositivos del
  mismo usuario pueden sustituir valores; vence el último guardado.
- La lista de excepciones se consulta por mes, sin una lista ilimitada de todas
  las fechas a la vez. La vista efectiva usa su rango propio de siete días.
- Los formularios sin guardar no sobreviven a cerrar sesión, navegar fuera o recargar.
- Persistencia real, aislamiento remoto y revisión visual/manual quedan pendientes.
  El build correcto no demuestra un despliegue en Lovable.
- El helper numérico antiguo mantiene el fallback 0 por compatibilidad; los nuevos
  consumidores deben utilizar las APIs de resolución que devuelven null.

## Archivos de esta entrega

Creados (10):

- `src/features/availability/AvailabilitySettings.tsx`: Auth y composición del panel.
- `src/features/availability/WeeklyAvailability.tsx`: edición/guardado por día y total.
- `src/features/availability/AvailabilityExceptions.tsx`: consulta mensual y gestión de excepciones.
- `src/features/availability/AvailabilityPreview.tsx`: vista de siete días y sus orígenes.
- `src/features/availability/form-inputs.ts`: adaptación a Zod, días ISO, meses y duraciones.
- `src/features/availability/query-options.ts`: claves por usuario/rango y mutaciones.
- `tests/planner-availability-ui.test.mjs`: 18 pruebas de lógica/APIs con cliente simulado.
- `tests/planner-availability-render.test.mjs`: 10 pruebas de renderizado real.
- `tests/support/availability-browser-fixture.mjs`: banco optativo aislado sin Supabase.
- `docs/planner-availability-ui-phase-2c.md`: esta guía.

Modificados (5):

- `src/features/availability/helpers.ts`: resolución rica, aritmética civil y siete días;
  se conserva la firma y resultado numérico del helper previo.
- `src/routes/plan.tsx`: tarjeta de disponibilidad y aclaración del plan de demostración.
- `tests/support/planner-memory-client.mjs`: upserts y rangos para disponibilidad, fallos
  simulables y conservación de los casos anteriores.
- `tests/planner-ui-render.test.mjs`: HMR/sockets desactivados solo en pruebas.
- `README.md`: estado actual, instrucciones y enlace a esta guía.

El historial de chat anterior se conserva sin cambios y sin seguimiento. No forma
parte de los archivos nuevos de esta fase.
