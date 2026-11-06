# Revisar y validar Fase 3B-2A exclusivamente en Supabase TEST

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

## Cómo usar esta guía tras la validación

Los apartados numerados siguientes son **procedimientos conservados para futuras
regresiones**, no pruebas pendientes ni acciones realizadas por Codex en esta
actualización. La copia local contiene las ocho migraciones, con sus nombres
originales. En el TEST ya validado no hay que volver a aplicar la octava ni
repetir los fixtures existentes. Para otra ejecución HTTP se necesitan dos
cuentas nuevas y vacías, como se explica más adelante.

El historial CLI y el dry-run deben decidir si hay algo pendiente: ocho versiones
registradas y ningún pendiente significa que no corresponde ejecutar db push.
La aplicación condicional del apartado 4 solo sirve para un destino TEST separado
al que aún le falte exactamente la octava, tras revisar su destino y alcance.
Esta actualización es exclusivamente documental: no cambia configuración remota
ni `.env.local`, no ejecuta comandos remotos y no aplica nada al proyecto original.

## 1. Revisar desde VS Code, sin conexión remota

Abre la raíz del repositorio y una terminal PowerShell:

```powershell
git branch --show-current
git status --short
node --version
npm --version
npm ci
node --test tests/*.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
npm run build
git diff --check
```

La rama debe ser codex/planning-persistence-v1. npm ci requiere detener antes el
servidor de este proyecto y reproduce PGlite a partir del lockfile. Esperado:
213 tests; TypeScript y build correctos; ESLint sin errores, seis warnings previos.
Las pruebas no se conectan a Supabase ni requieren Docker o PostgreSQL instalado.

Revisa la [arquitectura y contratos](planning-persistence-v1-phase-3b-2a.md).
En la octava migración comprueba especialmente:

- DML directo revocado y RLS de lectura de planes/bloques.
- RPC con auth.uid(), search_path vacío y helpers privados sin EXECUTE público.
- Contador y triggers en las seis fuentes; ausencia de cambios en las siete
  migraciones históricas.
- Política conservadora de reservas, horizontes y planes aceptados.
- Cascadas y limpieza de referencias, incluido el trigger adicional de bloques.
- Revocación de TRUNCATE heredado en las tablas previas.
- Que el esquema planning_private no exista previamente con otro significado.
- Que no se actualizan ni importan tareas, progreso o disponibilidad.

No crear commits ni subir secretos para completar estas pruebas. Si necesitas
guardar evidencias remotas, evita contraseñas, cabeceras y volcados con información
de personas; no publiques logs o HAR sin revisar.

## 2. Preparar una terminal exclusiva para una futura regresión de TEST

Procedimiento reutilizable, sin ejecución remota durante esta actualización.

1. Abre una terminal nueva en VS Code y llámala StudyFlow TEST DB.
2. En el Dashboard abre el proyecto TEST y apunta su Project Reference. Comprueba
   visualmente que NO es el proyecto original. No cambies ninguna configuración.
3. En Connect copia la URI de **Direct connection** o **Session pooler** de TEST.
   Evita Transaction pooler para estas pruebas con dos sesiones.
4. Necesitas la contraseña de base de datos de TEST (no la clave anon ni tu
   contraseña de estudiante). No hace falta cambiarla. La URI debe tener sus
   caracteres especiales codificados; usa la URI adecuada de Connect.
5. Comprueba que tienes CLI con supabase --version. Si ya usabas npx supabase,
   utiliza ese prefijo en TODOS los comandos de esta guía. No instales la CLI
   globalmente con npm -g. Para psql se necesitan las herramientas de PostgreSQL.
6. Abre un proceso PowerShell hijo y conserva el hash del entorno original:

```powershell
$studyflowOriginalEnvHash = (Get-FileHash -LiteralPath '.env.local' -Algorithm SHA256).Hash
powershell -NoProfile
```

En el hijo, introduce la conexión sin guardarla en un archivo ni escribirla
literalmente en el historial:

```powershell
$studyflowTestRef = Read-Host 'Project Reference de TEST'
if ($studyflowTestRef -notmatch '^[a-z0-9]{10,40}$') { throw 'Referencia no valida.' }
$studyflowTestDbUrl = [System.Net.NetworkCredential]::new('', (Read-Host 'URI PostgreSQL de TEST (con password codificada)' -AsSecureString)).Password
$studyflowTestDbUri = [uri]$studyflowTestDbUrl
$studyflowDbUser = $studyflowTestDbUri.UserInfo.Split(':')[0]
$studyflowDirectMatch = $studyflowTestDbUri.DnsSafeHost -eq "db.$studyflowTestRef.supabase.co"
$studyflowPoolMatch = $studyflowTestDbUri.DnsSafeHost.EndsWith('.pooler.supabase.com') -and $studyflowDbUser -eq "postgres.$studyflowTestRef"
if ($studyflowTestDbUri.Scheme -notin @('postgres', 'postgresql') -or
    (-not $studyflowDirectMatch -and -not $studyflowPoolMatch) -or
    $studyflowTestDbUri.AbsolutePath -ne '/postgres') {
    throw 'La conexion no identifica el PostgreSQL de TEST.'
}
$studyflowOriginalText = Get-Content -LiteralPath '.env.local' -Raw
$studyflowOriginalMatch = [regex]::Match($studyflowOriginalText, '(?m)^\s*VITE_SUPABASE_URL\s*=\s*["'']?([^"''\s#]+)')
if (-not $studyflowOriginalMatch.Success) { throw 'No se puede comprobar el destino original.' }
if (([uri]$studyflowOriginalMatch.Groups[1].Value).DnsSafeHost -eq "$studyflowTestRef.supabase.co") {
    throw 'TEST coincide con el proyecto original configurado. Detente.'
}
Write-Host ('Destino validado: TEST ' + $studyflowTestRef)
```

Este bloque no imprime la contraseña, no escribe .env.local y no enlaza otro
proyecto en .temp. No uses --debug ni transcripciones de terminal con credenciales.
En una instalación nueva sin .env.local, prepara primero un entorno separado
siguiendo el README; no omitas esta identificación de destino a ciegas.

En SQL Editor de TEST puedes consultar:

```sql
select current_setting('server_version') as version,
       current_setting('server_version_num')::int >= 150000 as compatible;
```

Debe indicar PostgreSQL 15 o superior. PGlite local usa PostgreSQL 18.6; eso no
demuestra la versión ni compatibilidad real del servidor TEST.

## 3. Revisar historial y dry-run antes de aplicar nada

Desde el hijo ya validado:

```powershell
supabase migration list --db-url $studyflowTestDbUrl
if ($LASTEXITCODE -ne 0) { throw 'No se pudo revisar el historial de TEST.' }
supabase db push --db-url $studyflowTestDbUrl --dry-run
if ($LASTEXITCODE -ne 0) { throw 'Dry-run fallido. No aplicar.' }
```

En el TEST ya validado, la lista debe mostrar **ocho versiones registradas** y el
dry-run no debe proponer migraciones. En ese caso omite el apartado 4.

Solo en otro TEST al que aún le falte la octava, la lista debe mostrar las siete
versiones antiguas aplicadas y únicamente 20261104120000 pendiente remotamente.
Su dry-run debe proponer exactamente esa octava. No repitas las siete anteriores
ni vuelvas a aplicar la octava sobre el TEST que ya la tiene registrada.

Si difieren los historiales, falta alguna versión, aparece otra migración pendiente
o existen las tablas nuevas sin registro de migración, detente para revisar.
No uses repair, --include-all, db reset, db pull, nombres nuevos para SQL antiguo
ni modificaciones manuales a schema_migrations para forzar una coincidencia.

La aplicación desde SQL Editor no registra automáticamente una migración en
Supabase CLI. No copies la migración al editor para aplicarla y después marques
su historial como aplicada sin una revisión específica.

## 4. Aplicación condicional en otro TEST que todavía no tenga la octava

**Omitir en el TEST ya validado.** Se conserva este procedimiento para una futura
instalación separada, después de la revisión y autorización de ese destino.
Solo si el historial y el dry-run confirman que falta exactamente la octava,
repite el dry-run para comprobar que no cambió el conjunto pendiente y ejecuta:

```powershell
supabase db push --db-url $studyflowTestDbUrl
if ($LASTEXITCODE -ne 0) { throw 'La aplicacion fallo. Revisa TEST antes de continuar.' }
supabase migration list --db-url $studyflowTestDbUrl
supabase db push --db-url $studyflowTestDbUrl --dry-run
```

Debe quedar un historial de ocho versiones, sin pendientes. La CLI registra la
nueva versión; conserva íntegros los siete archivos anteriores. La migración está
envuelta en BEGIN/COMMIT: un fallo SQL revierte su DDL. Si hay un corte de conexión,
consulta el historial y el catálogo antes de reintentar. No la renombres ni vuelvas
a aplicar su contenido manualmente.

El nuevo índice/FK y los triggers pueden requerir locks de tablas mientras se aplica:
usa TEST sin pruebas simultáneas. No se añaden columnas de progreso ni se actualizan
registros existentes. Ninguno de estos comandos cambia Site URL, Auth, Storage o RLS
mediante ajustes del Dashboard.

## 5. Catálogo y pruebas SQL con ROLLBACK

Después de aplicar:

1. Ejecuta completo supabase/checks/planning_persistence_catalog.sql en SQL Editor
   de TEST. Devuelve **una sola celda JSON** con resultado PASS_CATALOG y detalle de
   tablas, RPC y triggers. Es de solo lectura.
2. Ejecuta completo supabase/tests/planning_persistence.sql, como postgres y en una
   sola ejecución. Crea dos identidades ficticias con UUID aleatorios, simula
   authenticated/anon y termina con ROLLBACK. Debe alcanzar la fila
   PASS_PERSISTENCE_SQL_SIMULATED_AUTH con **163** aserciones.
3. Repite supabase/tests/planner_inputs.sql: **159** comprobaciones históricas.
4. No basta con no ver errores. Si el editor no muestra la fila resumen, no des
   la suite por aprobada; utiliza psql para ver la ejecución con parada ante error.
5. Las advertencias sobre tablas TEMP sin RLS y operaciones destructivas corresponden
   a fixtures aislados y transaccionales. No desactives RLS para ocultarlas.

Con psql instalado, desde la terminal cuyo destino ya comprobaste:

```powershell
psql $studyflowTestDbUrl -X -v ON_ERROR_STOP=1 -f supabase/checks/planning_persistence_catalog.sql
if ($LASTEXITCODE -ne 0) { throw 'Catalogo fallido.' }
psql $studyflowTestDbUrl -X -v ON_ERROR_STOP=1 -f supabase/tests/planning_persistence.sql
if ($LASTEXITCODE -ne 0) { throw 'Pruebas de persistencia fallidas.' }
psql $studyflowTestDbUrl -X -v ON_ERROR_STOP=1 -f supabase/tests/planner_inputs.sql
if ($LASTEXITCODE -ne 0) { throw 'Regresion SQL fallida.' }
```

No ejecutes partes sueltas del script transaccional ni sustituyas ROLLBACK por
COMMIT. Se conserva la creación segura de pg_temp real antes de conceder permisos.
La última consulta de resultado está DENTRO de la transacción antes de ROLLBACK,
para no emitir un falso PASS tras errores.

Antes y después del script nuevo puedes comprobar que no quedan sus identidades:

```sql
select count(*) as usuarios_fixture_restantes
from auth.users
where email ~ '^persistence-[0-9a-f-]{36}@example\.invalid$';
```

Si antes era cero, después debe seguir en cero. No elimines cuentas ni registros
para conseguir ese resultado. La cuenta Auth A/B real del siguiente apartado no
usa ese patrón y no se elimina.

## 6. HTTP con dos estudiantes reales, después de aprobar SQL

El script nuevo crea fixtures y los conserva. Requiere **dos cuentas TEST nuevas,
confirmadas y vacías** en Authentication → Users. Utiliza otras cuentas que las
de Fase 1: las que contienen VALIDACION no sirven. No sobrescribas sus ajustes.

Abre otro PowerShell hijo dentro de una terminal exclusiva TEST y pide las variables
mediante Read-Host. No edites .env.supabase-test.local para guardar estas cuentas:

```powershell
$env:PLANNER_TEST_SUPABASE_URL = Read-Host 'Project URL de TEST'
$env:PLANNER_TEST_SUPABASE_PUBLIC_KEY = Read-Host 'Clave PUBLICA publishable/anon de TEST'
$env:PLANNER_TEST_USER_A_EMAIL = Read-Host 'Email de la NUEVA cuenta A de TEST'
$env:PLANNER_TEST_USER_A_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Password A' -AsSecureString)).Password
$env:PLANNER_TEST_USER_B_EMAIL = Read-Host 'Email de la NUEVA cuenta B de TEST'
$env:PLANNER_TEST_USER_B_PASSWORD = [System.Net.NetworkCredential]::new('', (Read-Host 'Password B' -AsSecureString)).Password
$studyflowTestRef = Read-Host 'Project Reference de TEST'
node scripts/verify-planning-persistence-supabase.mjs --confirm-test-project $studyflowTestRef --allow-write-test-fixtures
if ($LASTEXITCODE -ne 0) { throw 'Verificacion HTTP no superada. No conectar aceptacion a la interfaz.' }
```

El script rechaza el host original de .env.local, URLs que no coincidan con TEST,
claves legacy de rol distinto de anon, usuarios iguales o cuentas no vacías. Comprueba
ambas cuentas antes de escribir datos académicos. Las asignaturas creadas se llaman
PERSISTENCE-HTTP-TEST; los planes utilizan la semana civil 04–10/11/2030.
No aplica migraciones, no usa service_role y no borra datos.

Debe emitir PASS HTTP para persistencia, aislamiento A/B, edición, aceptación,
conflictos de revisión concurrentes, solapamiento y cambios de origen. Ejecuta
pares de peticiones reales con Promise.allSettled; se exige una sola revisión
ganadora. En la carrera origen/aceptación se admiten solo dos resultados: aceptación
antes del cambio seguida de is_stale, o rechazo por origen desactualizado.

Cambiar completed_minutes de B a 1 y restaurarlo a 0 es una acción deliberada del
script sobre SU fixture nuevo para probar frescura; no es efecto de guardar o
aceptar. Los datos A se comparan antes/después de aceptar para comprobar que no
cambian. Guarda únicamente el resumen saneado de resultados. Si falla a mitad,
conserva los fixtures y revisa; no los borres para repetirlo a ciegas. Para otra
ejecución se necesitan otras cuentas vacías.

Este PASS verifica Auth y PostgREST reales. El responsable comunica que tanto
HTTP A/B como los cinco casos controlados han pasado. El apartado siguiente
conserva las instrucciones de esperas entre sesiones y Repeatable Read para
regresiones futuras; no es una tarea remota pendiente de esta entrega.

## 7. Concurrencia controlada: dos conexiones PostgreSQL reales

**Resultado comunicado por el responsable: casos A–E completados satisfactoriamente.**
Los resultados están registrados al inicio. Se conserva a continuación el
procedimiento para futuras regresiones, sin presentarlo como ejecución de Codex.
PGlite solo tiene una sesión; Promise.all en memoria no demuestra estos bloqueos.

Hazlo después de la validación HTTP, solo en TEST y usando la cuenta A NUEVA del
script. Aquí «sesión 1» y «sesión 2» son conexiones de base de datos que simulan
la MISMA identidad A para reproducir dos pestañas. El aislamiento entre estudiantes
distintos ya lo prueban el script SQL y el HTTP A/B.

Necesitas dos terminales VS Code con psql conectadas a la URI TEST ya comprobada.
No uses comandos de otra terminal enlazada a un proyecto desconocido. Cada
fragmento BEGIN..COMMIT/ROLLBACK se ejecuta en la conexión indicada; no copies todos
los fragmentos juntos al SQL Editor. Con psql puedes usar \timing para observar
la espera. Nunca prolongues estas pruebas en el proyecto original.

### Preparar un borrador específico y desechable

Identifica en Authentication → Users el UUID de la A NUEVA de la prueba HTTP.
Sustituye UUID_A_NUEVA en este bloque y ejecuta una vez en TEST como postgres.
Para los distintos casos cambia v_start según la lista posterior.

```sql
begin;
select set_config('request.jwt.claim.sub','UUID_A_NUEVA',true);
select set_config('request.jwt.claims','{"sub":"UUID_A_NUEVA","role":"authenticated"}',true);
set local role authenticated;
do $$
declare
  v_start date := date '2030-11-11';
  v_task uuid;
  v_subject uuid;
  v_source jsonb;
  v_plan jsonb;
begin
  select t.id,t.subject_id into strict v_task,v_subject
  from public.study_tasks t join public.subjects s on s.id=t.subject_id and s.user_id=t.user_id
  where t.user_id=auth.uid() and s.name like 'PERSISTENCE-HTTP-TEST A %'
    and t.title='Fixture HTTP de persistencia';
  v_source := public.get_planning_source_snapshot(v_start);
  v_plan := public.save_study_plan_draft(v_start,v_source->>'source_revision',
    jsonb_build_array(jsonb_build_object('task_id',v_task,'subject_id',v_subject,
      'date',v_start,'order',1,'minutes',30)));
  perform set_config('planning.test.new_plan',v_plan->'plan'->>'id',true);
end;
$$;
select current_setting('planning.test.new_plan') as id_borrador,1 as revision;
commit;
```

Este COMMIT guarda SOLO el borrador de prueba recién creado, necesario para que
lo vean ambas conexiones. No es el script SQL de ROLLBACK del apartado 5.
Si falta la fixture exacta, hay más de una o falta capacidad, el bloque falla:
no lo adaptes a una tarea VALIDACION.

Usa una fecha nueva para cada caso: 11/11 para edición, ese mismo borrador para
aceptación después de editar, 18/11 para origen primero, 25/11 para aceptación
primero y 02/12 para Repeatable Read, todas de 2030. Las reservas anteriores del
script HTTP de A dejan presupuesto suficiente para estos bloques de 30 minutos.
Si has repetido pruebas y hay solapamientos/reservas, conserva el estado y revisa
antes de continuar: no cambies fuentes ni borres planes para forzar un PASS.

### Configurar variables psql de ambas conexiones

En cada terminal conectada a TEST, copia el UUID de la A nueva y del borrador.
Sustituye R por la revisión que muestre get_study_plan (inicialmente 1).
Estas variables pertenecen al cliente psql y no son secretos ni configuración remota.

```text
\set test_user 'UUID_A_NUEVA'
\set test_plan 'UUID_BORRADOR_DE_PRUEBA'
\set test_rev R
\timing on
```

Para abrir cada transacción y capturar sus bloques actuales:

```sql
begin;
set local lock_timeout = '25s';
select set_config('request.jwt.claim.sub', :'test_user', true);
select set_config('request.jwt.claims',
  jsonb_build_object('sub', :'test_user', 'role', 'authenticated')::text, true);
set local role authenticated;
select jsonb_agg(jsonb_build_object('id',id,'task_id',task_id,'subject_id',subject_id,
  'date',block_date,'order',position,'minutes',minutes))::text as test_blocks,
  min(task_id::text) as test_task
from public.study_blocks where plan_id=:'test_plan'::uuid
\gset
```

Las líneas que empiezan por \ son comandos psql, no SQL del Dashboard. Si la
consulta no devuelve un bloque de la fixture esperada, ROLLBACK y detente.

### Caso A: dos ediciones de la misma revisión

1. Con el borrador de 11/11 y la misma R en ambas conexiones, abre las dos
   transacciones anteriores.
2. En sesión 1 ejecuta:

```sql
select public.update_study_plan_draft(:'test_plan'::uuid,:test_rev,:'test_blocks'::jsonb);
select pg_sleep(15);
commit;
```

3. Mientras sesión 1 está en pg_sleep, ejecuta en sesión 2:

```sql
select public.update_study_plan_draft(:'test_plan'::uuid,:test_rev,:'test_blocks'::jsonb);
rollback;
```

Debe esperar al COMMIT de sesión 1 y recibir **SF002**. La revisión final debe ser
R+1, no R+2; los bloques permanecen coherentes. Si 25s vence antes, recibirás 55P03:
no es una prueba superada de revisión; confirma ROLLBACK y repite tras revisar.

### Caso B: dos aceptaciones de la misma revisión

Usa ese borrador de 11/11 con su revisión R+1 y transacciones nuevas. No ha cambiado
ningún dato de origen por la edición anterior.

Sesión 1:

```sql
select public.accept_study_plan(:'test_plan'::uuid,:test_rev);
select pg_sleep(15);
commit;
```

Mientras espera, sesión 2:

```sql
select public.accept_study_plan(:'test_plan'::uuid,:test_rev);
rollback;
```

Debe haber una única aceptación y una única subida de revisión. La otra petición
espera y recibe SF002. Una petición posterior con la revisión aceptada recibe SF004.
Compara las tablas de origen antes/después: completed_minutes, estimaciones y estado
de tarea no cambian por aceptar.

### Caso C: cambio de origen confirma primero

Prepara el borrador nuevo de 18/11 y abre las dos transacciones con sus variables
actualizadas. Ambas deben comenzar en READ COMMITTED.

Sesión 1:

```sql
update public.study_tasks set completed_minutes=1
where id=:'test_task'::uuid and user_id=auth.uid();
select pg_sleep(15);
commit;
```

Mientras espera, sesión 2:

```sql
select public.accept_study_plan(:'test_plan'::uuid,:test_rev);
rollback;
```

La aceptación debe esperar y fallar con **SF003**; el plan queda draft. El cambio
de progreso es deliberado de la prueba sobre la fixture, no efecto de aceptar.
Restaura esa fixture a 0 dentro de una transacción nueva con la misma identidad:

```sql
update public.study_tasks set completed_minutes=0
where id=:'test_task'::uuid and user_id=auth.uid();
```

Ese UPDATE requiere abrir/confirmar una transacción con el mismo SET LOCAL de
identidad, como antes; no lo ejecutes fuera de ella suponiendo que se conserva
auth.uid(). Restaurar el valor no restaura el contador: el borrador sigue antiguo.

### Caso D: aceptación confirma primero

Prepara el borrador nuevo de 25/11. Abre ambas transacciones. Sesión 1 acepta,
duerme 15s y confirma; sesión 2 cambia el progreso a 1 y confirma.

Esperado: sesión 2 espera el mutex mientras sesión 1 acepta con progreso 0. Después
del COMMIT del cambio, get_study_plan indica status accepted e is_stale true.
source_snapshot conserva el 0 que fue válido al aceptar. El plan no se reescribe
ni se cambia automáticamente a draft. Restaura después el progreso de esa fixture
a 0 mediante una transacción explícita. No alteres tareas de otros registros.

### Caso E: snapshot antiguo de Repeatable Read

Prepara el borrador de 02/12. En sesión 2 abre una transacción nueva con
BEGIN ISOLATION LEVEL REPEATABLE READ en lugar de BEGIN, establece identidad y
ejecuta el SELECT de bloques/tarea para fijar el snapshot. No aceptes aún.

En sesión 1, con una transacción READ COMMITTED e identidad A, cambia SOLO esa
tarea a completed_minutes=1 y confirma. Ahora acepta en sesión 2.

Esperado: **40001**, sin plan aceptado ni cambios parciales. El UPSERT sobre la
guardia hace una actualización real y no deja validar contra un snapshot anterior
al bloqueo. Ejecuta ROLLBACK en sesión 2. Restaura después el progreso de la fixture
a 0 mediante sesión 1 y una transacción nueva. Releer con READ COMMITTED no hace
aceptable aquel borrador: el contador cambió y debe devolver SF003.

### Qué registrar

Para cada caso anota: fechas/plan de fixture, revisiones antes/después, orden de
COMMIT, SQLSTATE del perdedor, si hubo espera y estado final. No registres la URI,
password, tokens ni datos de cuentas reales. Un error distinto, dos ganadores o
aceptación contra un origen ya confirmado como cambiado bloquea la conexión futura
del botón Aceptar hasta investigar.

Estas pruebas usan claims SQL simulados en una base real; el login/JWT real lo
cubre la verificación HTTP. No sustituyas una por la otra.

## 8. Terminar sin alterar el entorno original

En cada terminal psql, confirma que no queda una transacción abierta; usa ROLLBACK
si fue una prueba fallida y después \q. No dejes locks de prueba vivos.

En los PowerShell hijos escribe exit. En el padre donde guardaste el hash:

```powershell
(Get-FileHash -LiteralPath '.env.local' -Algorithm SHA256).Hash -eq $studyflowOriginalEnvHash
git status --short
```

Debe devolver True. Los fixtures HTTP y borradores de concurrencia se conservan
en TEST para revisar resultados. No hay limpieza automática ni eliminación de
VALIDACION. No crear commit/push/merge hasta una autorización específica.

Referencias oficiales: [CLI db push y dry-run](https://supabase.com/docs/reference/cli/supabase-db-push),
[historial de migraciones](https://supabase.com/docs/reference/cli/supabase-migration-list),
[locks y consistencia PostgreSQL](https://www.postgresql.org/docs/17/applevel-consistency.html),
[volatilidad de funciones](https://www.postgresql.org/docs/17/xfunc-volatility.html).
