# Supabase: instalación reproducible y validación de la Fase 1

## Estado final y separación de entornos

**Fase 1 validada en Supabase TEST**, según la confirmación del responsable del proyecto:

- **7 migraciones aplicadas** y **159 comprobaciones SQL superadas tras la séptima**.
- Integración HTTP con dos usuarios reales y casos de aislamiento A/B superados.
- CRUD de asignaturas desde la web, subida de PDFs y persistencia de metadatos verificados.
- Advertencia `Function Search Path Mutable` de `public.set_updated_at` corregida.
- Proyecto Supabase original y `.env.local` original conservados.

No se ha repetido ninguna operación remota durante la preparación de Git. El TEST
existente está validado: **no necesita otra aplicación de estas migraciones**. Tampoco
se repite el script HTTP con las cuentas ya pobladas. Conservar los `VALIDACION`.

Los pasos de instalación siguientes sirven para **otro Supabase nuevo y vacío**,
únicamente cuando su responsable decida instalarlo y haya comprobado el destino.
No son instrucciones para ejecutar ahora sobre TEST ni sobre el proyecto original.
Ver [resultados e incidencias](supabase-test-results.md).

## 1. Código, requisitos y archivos privados

Seguir primero [README](../README.md): Node 24, npm y `npm ci`. npm es el gestor
principal; `package-lock.json` conserva la instalación validada. El `bun.lock`
histórico se mantiene temporalmente hasta comprobar el entorno alojado de Lovable,
y no se utiliza para reproducir esta entrega con npm.

Se necesitan todos los módulos de autenticación, asignaturas, documentos, cliente
Supabase y entradas de planificación, además de las siete migraciones, pruebas,
scripts y guías. No basta con copiar la migración del planificador.

Desde la raíz del repositorio:

```powershell
git branch --show-current
git check-ignore -v .env.local .env.local.txt .env.supabase-test.local
git ls-files -ci --exclude-standard
```

La rama de entrega es `codex/planner-data-foundations`. El último comando debe quedar
vacío. Los archivos privados no se publican, aunque la URL y la clave pública sean
necesarias para ejecutar una instalación propia. Nunca añadir tokens CLI, secret/
service_role, contraseñas, HAR sin sanitizar, exports de usuarios o PDFs personales.

## 2. Qué instala la historia SQL

```text
20260704120000_create_subjects.sql
20260704130000_create_documents_storage.sql
20260704133000_add_document_study_metadata.sql
20260704134500_add_documents_duplicate_lookup_index.sql
20261020120000_create_planner_inputs.sql
20261020130000_grant_existing_feature_access.sql
20261020140000_pin_updated_at_search_path.sql
```

Las cuatro primeras crean asignaturas, documentos, Storage, metadatos e índices.
La quinta añade exámenes, temas, tareas y disponibilidad con FKs compuestas,
restricciones y RLS. La sexta concede explícitamente los permisos DML de las
funcionalidades existentes, necesarios en proyectos sin concesiones automáticas.
La séptima fija el search_path vacío de la función compartida, sin recrear triggers.

El destino debe ser **Supabase con Auth y Storage inicializados**. Se depende de
`auth.users`, `auth.uid()`, `storage.buckets`, `storage.objects`,
`storage.foldername()` y los roles del servicio; no es un instalador para PostgreSQL
vacío. No hay seed de usuarios ni copia de datos privados en el repositorio.

`IF NOT EXISTS` no vuelve idempotente la historia: algunas políticas/constraints
fallan al repetirse y la configuración del bucket puede actualizarse. No renombrar,
editar, compactar ni repetir migraciones aplicadas.

Referencia de permisos: [cambio oficial de Supabase](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically).

## 3. Instalar únicamente en un proyecto nuevo autorizado

1. Crea otro proyecto, separado del original y del TEST validado. Espera a que Auth,
   Database y Storage estén listos. Guarda la contraseña de DB en un gestor privado.
2. Comprueba su Project Reference en Dashboard y que es el nuevo destino. Data API
   debe estar disponible con el esquema `public` expuesto; no desactives RLS.
3. Confirma que no hay tablas de la aplicación ni historial previo. Si los hay,
   detente: este flujo exige un destino vacío. No borres datos para hacerlo encajar.
4. Desde la raíz del repositorio prepara una carpeta CLI aislada. No cambia el enlace
   del repositorio ni necesita arrancar Docker:

```powershell
$ErrorActionPreference = 'Stop'
$repoDir = (Get-Location).Path
npx --yes supabase@latest --version
if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar la version CLI.' }
$cliVersion = Read-Host 'Version exacta mostrada, sin v inicial'
$newTestRef = Read-Host 'Project Reference del NUEVO proyecto vacio autorizado'
$validationDir = Join-Path $env:TEMP ('studyflow-validation-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $validationDir | Out-Null
Set-Location -LiteralPath $validationDir
npx --yes "supabase@$cliVersion" init
if ($LASTEXITCODE -ne 0) { throw 'No se pudo inicializar la carpeta CLI.' }
New-Item -ItemType Directory -Path '.\supabase\migrations' -Force | Out-Null
$migrations = @(Get-ChildItem -LiteralPath (Join-Path $repoDir 'supabase\migrations') -Filter '*.sql' -File)
if ($migrations.Count -ne 7) { throw 'Se esperaban exactamente siete migraciones.' }
foreach ($migration in $migrations) {
    Copy-Item -LiteralPath $migration.FullName -Destination '.\supabase\migrations'
}
npx --yes "supabase@$cliVersion" login
if ($LASTEXITCODE -ne 0) { throw 'El login de CLI ha fallado.' }
npx --yes "supabase@$cliVersion" link --project-ref $newTestRef
if ($LASTEXITCODE -ne 0) { throw 'El enlace ha fallado.' }
$linkedRef = (Get-Content -LiteralPath '.\supabase\.temp\project-ref').Trim()
if ($linkedRef -ne $newTestRef) { throw 'El enlace no coincide con el destino autorizado.' }
npx --yes "supabase@$cliVersion" migration list --linked
if ($LASTEXITCODE -ne 0) { throw 'No se pudo consultar el historial.' }
npx --yes "supabase@$cliVersion" db push --linked --dry-run
if ($LASTEXITCODE -ne 0) { throw 'El dry run ha fallado.' }
```

No pegues contraseñas en comandos o URLs. Introduce la contraseña cuando la CLI la
solicite. La referencia impresa debe coincidir con Dashboard. El listado debe mostrar
las siete versiones locales y ninguna remota; el dry run, las siete en orden. Si hay
cualquier otra versión, tabla o destino inesperado, detenerse sin reparar el historial.

**Aplicación remota separada**, solo después de revisar lo anterior y autorizar ese
nuevo proyecto. No se ejecuta como parte de las comprobaciones locales:

```powershell
if ((Get-Content -LiteralPath '.\supabase\.temp\project-ref').Trim() -ne $newTestRef) {
    throw 'El destino enlazado ha cambiado.'
}
npx --yes "supabase@$cliVersion" db push --linked
if ($LASTEXITCODE -ne 0) { throw 'La aplicacion ha fallado. Guarda el primer error.' }
npx --yes "supabase@$cliVersion" migration list --linked
if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar el historial.' }
npx --yes "supabase@$cliVersion" db push --linked --dry-run
if ($LASTEXITCODE -ne 0) { throw 'No se pudo comprobar el estado final.' }
```

Al terminar deben figurar siete versiones locales/remotas y ninguna pendiente.
La CLI registra en `supabase_migrations.schema_migrations`; SQL Editor o `psql -f`
**no registran automáticamente una migración**. El historial compara versiones,
no checksums. No usar `migration repair`, reset, squash, `--include-all`, seeds
o borrado de historial para forzar la coincidencia. Ante una aplicación manual previa,
conservar los datos y conciliar esquema/historial por separado.

Fuentes: [CLI y configuración](https://supabase.com/docs/guides/local-development/cli/getting-started),
[historial](https://supabase.com/docs/guides/deployment/database-migrations).

## 4. Catálogo y pruebas SQL transaccionales

Para una futura regresión autorizada en TEST, sin volver a desplegar migraciones:

1. Ejecutar completo `supabase/checks/planner_catalog.sql` como `postgres` en SQL Editor.
   Devuelve una sola cuadrícula de nueve secciones con JSON expandible. Deben figurar
   siete tablas con RLS, permisos DML, siete triggers, bucket privado PDF/50 MiB,
   search_path vacío y migración 7 `REGISTRADA`. Las secciones de políticas/FKs
   exigen inspección; contar objetos no demuestra aislamiento.
2. Ejecutar completo `supabase/tests/planner_inputs.sql`, incluido el ROLLBACK final,
   en una conexión/sesión. Es una suite propia, no pgTAP ni `supabase test db`.
   Crea fixtures ficticios y helpers temporales, simula roles/claims y revierte todo.
3. Guardar `PASS_SQL_SIMULADO`, recuentos por rol y permisos temporales. En la ejecución
   final comunicada se superaron **159 comprobaciones** después de la séptima.
   El resumen está antes de ROLLBACK; una celda void vacía no es evidencia suficiente.
4. Usar la consulta separada de limpieza de [incidencias](supabase-test-results.md):
   usuarios y asignaturas ficticios deben quedar a cero. No borrar filas si no es así.
5. Ante un error, guardar el primero y, si la sesión quedó abortada, ejecutar ROLLBACK
   en esa misma sesión. No desactivar RLS ni conceder permisos globales para pasar.

Se prueban los siete triggers y, en las tablas nuevas, CRUD, restricciones, FKs,
suplantación de propietario, aislamiento bidireccional, disponibilidad y cascadas.
No se usan los usuarios reales ni se borran `VALIDACION`; los IDs ficticios son otros.
Los avisos del editor sobre operaciones destructivas o temporales sin RLS no justifican
exponer tablas de prueba ni desactivar controles. Ver el detalle de `pg_temp` en
[incidencias](supabase-test-results.md).

## 5. Integración HTTP con dos usuarios reales

**Ya superada en TEST**, según el responsable, con la salida:

```text
PASS: APIs reales, fechas, disponibilidad y aislamiento A/B.
```

El script ejecuta módulos API reales sobre el SDK con sesiones Auth distintas.
Comprueba altas/lecturas/actualizaciones, fechas, enlaces válidos/inválidos,
disponibilidad cero y aislamiento A/B. No prueba borrados HTTP ni Storage.

Para repetirlo en el futuro, usar dos cuentas nuevas/vacías y confirmadas, nunca las
actuales con fixtures. No eliminar datos para desbloquear el script. Crear localmente
el archivo ignorado `.env.supabase-test.local` con marcadores sustituidos en privado:

```dotenv
PLANNER_TEST_SUPABASE_URL=https://REFERENCIA_TEST.supabase.co
PLANNER_TEST_SUPABASE_PUBLIC_KEY=CLAVE_PUBLICA_TEST
PLANNER_TEST_USER_A_EMAIL=EMAIL_A
PLANNER_TEST_USER_A_PASSWORD="CONTRASENA_A"
PLANNER_TEST_USER_B_EMAIL=EMAIL_B
PLANNER_TEST_USER_B_PASSWORD="CONTRASENA_B"
```

Desde la raíz, solo si se ha autorizado esa futura prueba que crea fixtures:

```powershell
$testRef = Read-Host 'Project Reference del proyecto TEST autorizado'
node --env-file=.env.supabase-test.local scripts/verify-planner-supabase.mjs --confirm-test-project $testRef
if ($LASTEXITCODE -ne 0) { throw 'La integracion ha fallado; conservar datos y primer error.' }
```

El script rechaza el proyecto configurado en `.env.local`, una URL distinta de la
referencia confirmada y claves privilegiadas. Si `.env.local` apunta a TEST, no lo
renombres/sobrescribas para evitar la guarda: conserva el archivo y revisa el contexto.
Sin ese archivo no puede comparar el destino original: comprobarlo manualmente.
No utilizar contraseñas en variables VITE ni compartir sesiones/tokens.

## 6. Regresión web y evidencias

El CRUD web de asignaturas, la subida de PDFs y la persistencia de metadatos ya se
confirmaron. El procedimiento seguro para repetir casos concretos está en
[la guía VS Code](fase-1-validacion-funcional-vscode.md): proceso hijo para TEST,
comprobación del host antes del CRUD y hash del entorno original al salir.

Conservar sin credenciales los resultados SQL/HTTP, versiones y regresión manual.
No publicar emails reales, IDs de usuarios, URLs firmadas, capturas con datos o HAR.
El catálogo no sustituye las pruebas de ejecución; el Dashboard administrativo no
demuestra una descarga con la sesión del estudiante.

Límites vigentes: no hay visor/descarga en la web, limpieza automática de PDFs al
borrar asignaturas, sincronización de `next_exam_date`, paginación ni sesiones
concurrentes de minutos. El motor y su interfaz pertenecen a fases posteriores.
