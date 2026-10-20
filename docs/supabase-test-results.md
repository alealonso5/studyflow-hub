# Fase 1: resultados finales e incidencias resueltas

## Evidencias de cierre

El responsable del proyecto confirmó el cierre satisfactorio en **Supabase TEST**:

- **7 migraciones aplicadas**, incluida `20261020140000_pin_updated_at_search_path.sql`.
- **159 comprobaciones SQL superadas después de la séptima migración**.
- Integración HTTP con **dos usuarios reales** y casos de aislamiento A/B superados.
- CRUD de asignaturas desde la web, subida de PDFs y persistencia de metadatos verificados.
- Advertencia de `public.set_updated_at` corregida y triggers validados tras el cambio.
- Proyecto Supabase original y `.env.local` original conservados.

El catálogo previo también confirmó siete tablas con RLS y bucket privado PDF/50 MiB.
Los resultados remotos son **comunicados por el responsable**, no nuevas ejecuciones
del agente durante la preparación de Git. No se han aplicado migraciones, borrado
datos ni cambiado configuración remota en esa preparación.

La suite SQL ofrece evidencia con roles/claims simulados; HTTP añade sesiones reales;
la regresión web añade los flujos existentes. No deben confundirse sus alcances ni
afirmar cobertura total. Se conservan las filas `VALIDACION` y no se repite el script
HTTP con las cuentas que ya tienen fixtures.

Las secciones siguientes explican las incidencias resueltas y cómo interpretar las
pruebas. Para otra instalación nueva consultar [la guía Supabase](supabase-validation.md);
para futuras regresiones web, [la guía VS Code](fase-1-validacion-funcional-vscode.md).
No hay que repetir la aplicación de la séptima en el TEST ya validado.

## planner_catalog.sql: todos los resultados en una cuadrícula

El SQL Editor mostró únicamente el último SELECT del archivo anterior. Eso no implica
que las consultas intermedias fallasen; sí impide verificarlas con esa única salida.

El archivo ahora tiene un único SELECT de informe, con nueve filas y columnas
`seccion`, `estado`, `esperado`, `detalle`. La última columna contiene JSON expandible
con las definiciones de políticas, restricciones, triggers y función, además de RLS,
permisos, bucket e historial. Ejecutar **el archivo entero** en TEST como `postgres`.

- `OK` solo indica que se cumple una comprobación de catálogo; no prueba aislamiento.
- `INSPECCIONAR` exige revisar definiciones, no se sustituye por contar políticas/FKs.
- Antes de aplicar la séptima migración es normal que `set_updated_at: search_path`
  indique `PENDIENTE_O_REVISAR` y la migración 7 indique `PENDIENTE`.
- Las seis versiones base deben seguir presentes. La migración nueva no debe marcarse
  como aplicada manualmente. La lista de versiones no verifica checksums de archivos.

Se conserva la transacción de solo lectura y su `ROLLBACK`.

## planner_inputs.sql: inicialización y permisos temporales

Se han incorporado ambos cambios necesarios:

1. Crear `TEMP TABLE planner_test_results ... ON COMMIT DROP` al principio. Materializa
   el namespace `pg_temp_N` de la conexión antes de crear funciones en `pg_temp`.
2. Obtener su nombre desde `pg_catalog.pg_namespace`, filtrando por el OID de
   `pg_catalog.pg_my_temp_schema()`, y usar `format('%I', ...)` en los GRANT dinámicos.
   No se trata `pg_temp` como un nombre literal de esquema.

`pg_my_temp_schema()` devuelve el esquema de la **sesión**, no uno diferente para cada
`SET LOCAL ROLE`. Por eso sirve para las comprobaciones como `authenticated` y `anon`
siempre que se ejecute todo en una misma conexión/transacción. No copiar partes del
script a sesiones distintas ni utilizar un endpoint de peticiones HTTP para ejecutarlo.

Solo se concede USAGE del namespace, SELECT/INSERT en el registro de resultados y
EXECUTE sobre tres helpers. No se concede CREATE explícitamente, no se modifica un esquema público,
no se crean roles y se revoca EXECUTE de PUBLIC sobre esos helpers. Los identificadores
se extraen del catálogo de la sesión y se citan con `%I`, no de texto aportado por usuarios.

Los helpers son **SECURITY INVOKER**, con `search_path` vacío y referencias temporales
cualificadas. No ejecutan las consultas de prueba con privilegios de `postgres`.
El registro captura `current_user`; el script comprueba USAGE, que
`authenticated` no sea superusuario ni tenga BYPASSRLS y que `anon` no conserve las
claims del último usuario. Esas concesiones se revierten junto con el resto al hacer
ROLLBACK. No son permisos permanentes para la aplicación.

Hay un matiz adicional de PostgreSQL: el privilegio TEMP de la base puede proporcionar
CREATE efectivo sobre el temporal de la sesión, aunque el GRANT del script solo diga
USAGE. Por eso **no** se exige `has_schema_privilege(..., 'CREATE') = false`: sería
una aserción falsa en instalaciones con TEMP heredado. El resumen muestra ambos
permisos efectivos y el privilegio TEMP para inspección, sin conceder/revocar derechos
de base de datos. Esto no otorga privilegios de administrador a los helpers.

La tabla temporal no necesita exponerse a la Data API ni recibir políticas de usuario.
El aviso genérico de tabla sin RLS no justifica habilitar acceso público ni cambiar la
configuración de Security Advisor. El SQL Editor también puede advertir sobre DELETE,
TRUNCATE o DDL: el archivo contiene pruebas negativas y operaciones sobre fixtures
transaccionales. Ejecutarlo solo en TEST y revisar el archivo; no desactivar avisos.

## Resultado explícito y limpieza

Cada aserción superada se registra en la tabla temporal. El último SELECT devuelve:

- `resultado = PASS_SQL_SIMULADO`.
- `aserciones_superadas` mayor que cero.
- `aserciones_por_rol`, con entradas `authenticated` y `anon` (también administrador).
- `permisos_temporales`, que distingue USAGE, CREATE efectivo y TEMP preexistente.
- `alcance`: roles/claims simulados, sin login ni HTTP.
- `limpieza`: recuerda ejecutar el ROLLBACK que le sigue.

La ejecución final comunicada tras la séptima superó **159 comprobaciones SQL**.
Este número describe esa ejecución, no es un umbral fijo si se amplía la suite. Guarda
el resultado junto a la versión del archivo ejecutado. Los helpers siguen devolviendo
`void`; sus celdas vacías intermedias ya no son el resumen final.

El SELECT está **antes del ROLLBACK**, dentro de la transacción. Si una aserción falla,
la transacción aborta y no puede emitir ese PASS. No se pone un PASS estático después
del ROLLBACK: algunos editores podrían continuar tras un error y mostrarlo falsamente.
Ese PASS tampoco demuestra por sí mismo que se ejecutó la siguiente instrucción.

Después de ejecutar todo, usa una consulta nueva, como administrador de TEST:

```sql
select
  (select count(*) from auth.users where id in (
    '10000000-0000-4000-8000-000000000001'::uuid,
    '10000000-0000-4000-8000-000000000002'::uuid
  )) as usuarios_ficticios_restantes,
  (select count(*) from public.subjects where user_id in (
    '10000000-0000-4000-8000-000000000001'::uuid,
    '10000000-0000-4000-8000-000000000002'::uuid
  )) as asignaturas_ficticias_restantes;
```

Ambos resultados deben ser 0. No borres filas si no lo son: detente y diagnostica la
transacción o una colisión de IDs. Si queda una transacción abortada, usa `ROLLBACK;`
en esa sesión. No ejecutar solo la selección hasta el PASS omitiendo el ROLLBACK final.

## Cobertura adicional y límites

Se añadió lectura/UPDATE/DELETE B→A mientras aún existen las filas de A. Antes la
segunda identidad solo comprobaba que sobreviviesen sus propias filas tras borrar A.
Ahora también se comprueban metadatos y funcionamiento de los siete triggers con un
`search_path` de llamada restringido. Las FKs se prueban en inserciones y actualizaciones;
la ejecución final de esta suite en TEST fue comunicada como superada.

La comprobación HTTP tenía otro posible falso positivo: un rechazo genérico de la API
podía ocultar un error distinto al de integridad esperado. El script de APIs exige ahora
también SQLSTATE `23503` mediante el SDK para enlaces inválidos y comprueba que los
enlaces originales de la tarea no hayan cambiado.

La integración con usuarios reales y los flujos web/PDF indicados en el cierre ya
fueron confirmados. El script HTTP no cubre borrados ni Storage; la comprobación de
subida/metadatos fue manual. No se ha demostrado aislamiento completo de Storage,
visualización/descarga desde la web, paginación, incrementos concurrentes de minutos,
sincronización de `next_exam_date` o limpieza automática de PDFs.

## Security Advisor: migración independiente aplicada

Archivo: `20261020140000_pin_updated_at_search_path.sql`.

```sql
alter function public.set_updated_at() set search_path = '';
```

La función histórica solo asigna `NEW.updated_at := now()`. El builtin de pg_catalog
se sigue resolviendo con search_path vacío. ALTER mantiene OID, cuerpo, firma,
propietario, ACL, modo de seguridad y los triggers dependientes. No se usa DROP,
no se recrean triggers ni se convierte en SECURITY DEFINER.

Las seis migraciones previas permanecen intactas. **La séptima ya se aplicó en TEST**:
el responsable confirmó 159 comprobaciones SQL tras el cambio, los triggers en
funcionamiento y la advertencia solucionada. No volver a desplegarla en ese proyecto.
El procedimiento para otra instalación vacía está en [la guía Supabase](supabase-validation.md).

Fuentes: [PostgreSQL: esquema temporal de sesión](https://www.postgresql.org/docs/17/functions-info.html),
[ALTER FUNCTION](https://www.postgresql.org/docs/17/sql-alterfunction.html),
[recomendación oficial del linter de Supabase](https://github.com/supabase/splinter/blob/main/docs/0011_function_search_path_mutable.md),
[comprobación de permisos temporales en PostgreSQL 17](https://github.com/postgres/postgres/blob/REL_17_STABLE/src/backend/catalog/aclchk.c).

## Procedimiento conservado para una futura repetición HTTP

Este procedimiento ya se completó satisfactoriamente. No repetirlo con las cuentas
actuales ni borrar sus fixtures. Solo para una futura prueba autorizada con cuentas
nuevas/vacías:

1. Conserva por separado el catálogo, PASS SQL y consulta de limpieza. La integración
   HTTP se acredita con la salida de su script, no con las aserciones SQL.
2. En Authentication → Users de TEST crea A y B con emails distintos y confirmados.
   Deben ser cuentas nuevas/vacías; los usuarios ficticios del SQL no sirven para login.
   No cambies la configuración global de confirmación y no reutilices cuentas con datos.
3. Desde PowerShell abre el repositorio y comprueba Node 24 y los archivos ignorados:

   ```powershell
   Set-Location (git rev-parse --show-toplevel)
   node --version
   git check-ignore -v .env.local .env.local.txt .env.supabase-test.local
   notepad .env.supabase-test.local
   ```

4. Guarda estas variables locales, sustituyendo los textos por los del proyecto TEST:

   ```dotenv
   PLANNER_TEST_SUPABASE_URL=https://REFERENCIA_TEST.supabase.co
   PLANNER_TEST_SUPABASE_PUBLIC_KEY=CLAVE_PUBLISHABLE_O_ANON_TEST
   PLANNER_TEST_USER_A_EMAIL=EMAIL_A
   PLANNER_TEST_USER_A_PASSWORD="CONTRASENA_A"
   PLANNER_TEST_USER_B_EMAIL=EMAIL_B
   PLANNER_TEST_USER_B_PASSWORD="CONTRASENA_B"
   ```

   No uses service_role/secret, contraseña de base de datos o token CLI como clave.
   Comprueba que el archivo no termina en `.txt` y no compartas su contenido.

5. Ejecuta, introduciendo solo la referencia pública de TEST cuando se solicite:

   ```powershell
   $testRef = Read-Host 'Project Reference de TEST, distinto del proyecto actual'
   node --env-file=.env.supabase-test.local scripts/verify-planner-supabase.mjs --confirm-test-project $testRef
   ```

   El script rechaza el proyecto de `.env.local`, una referencia/URL distinta y claves
   privilegiadas. Crea fixtures y los conserva; no borra registros, aplica migraciones
   ni cambia configuración remota. Si encuentra filas previas en esas cuentas, se
   detiene para no sobrescribir disponibilidad. Si falla, guarda el primer error y
   conserva las filas; no borres datos para forzar otro intento.

6. Solo si termina en `PASS: APIs reales, fechas, disponibilidad y aislamiento A/B`,
   registra que pasaron esos casos HTTP concretos con ambas identidades. El script
   prueba las cinco APIs, altas/lecturas/actualizaciones, rechazo de propietarios y
   relaciones inválidas, disponibilidad cero y cálculo pendiente. No cubre borrados
   reales ni Storage: los primeros están en SQL con rollback; PDFs y navegador tienen
   su regresión manual aparte en la guía general.

Si no se ha ejecutado ese paso, el resultado correcto es **integración con dos
usuarios reales pendiente**, aunque el SQL termine sin errores.

## Comprobaciones locales de preparación

Consultar también [plan de commits](git-commit-plan.md). Las pruebas locales se
ejecutan sin credenciales remotas y no se repite la integración HTTP en esta preparación.

- Instalación `npm ci --no-audit --no-fund` completada: 466 paquetes instalados.
  El intento offline aislado no pudo completarse por caché insuficiente (ENOTCACHED).
  Falló la creación del segundo directorio aislado y npm ci se ejecutó en la raíz:
  regeneró node_modules. Los hashes de fuentes previas a los ajustes autorizados,
  lockfiles y archivos privados permiten verificar su conservación.
- El código usa la configuración Lovable/TanStack existente. La selección de gestor,
  preview y despliegue dentro del entorno alojado de Lovable no se han verificado.
  Por eso se conserva bun.lock temporalmente y npm es el gestor local principal.
- 26 pruebas Node aprobadas, 0 fallos; TypeScript y sintaxis del script correctos.
- Lint: salida 0, 0 errores y las seis advertencias preexistentes de Fast Refresh.
- Build npm: salida 0, cliente y servidor compilados con valores de entorno ficticios.
  Advierte sobre un chunk mayor de 500 kB y resolución de rutas TypeScript; fuera
  del sandbox se omite Nitro. No se ha cambiado configuración para ocultar avisos.
- Arranque local con Vite y la configuración existente: seis rutas devuelven HTTP
  200 sin error SSR (`/`, `/login`, `/asignaturas`, `/documentos`, `/calendario`, `/plan`).
  Supabase se desconfiguró solo en ese proceso; el saludo usa el nombre ficticio Demo.
  El servidor se cerró al terminar. No es una prueba de hidratación o interacción
  de navegador ni de login, CRUD o Storage remotos.
- Estas comprobaciones no prueban SQL, HTTP remoto ni el despliegue alojado de Lovable.
- Revisión de 127 archivos candidatos, incluidos los lockfiles: sin patrones de
  secretos ni coincidencias con los valores privados de los archivos de entorno.
  Solo aparecen emails de ejemplo y fixtures ficticios. Se eliminaron las rutas
  personales y se sustituyó el perfil fijo por información claramente ficticia.
  Esta revisión no audita todos los commits históricos ni garantiza detectar
  cualquier formato de secreto.
- Se comprobaron formato, enlaces locales de Markdown y sintaxis de los bloques
  PowerShell sin ejecutar las instrucciones remotas. Las siete migraciones, ambos
  lockfiles, package.json y los tres archivos privados de entorno conservan su hash.
- El staging autorizado falló al crear `.git/index.lock`; el índice sigue vacío.
  Las listas exactas de 30 y 33 archivos y los pasos desde VS Code están en el
  plan de commits. No se ejecutó git commit ni git push.
- No se han ejecutado migraciones ni operaciones contra Supabase en esta preparación.
  Las siete migraciones y los tres archivos de entorno privados se conservan.
