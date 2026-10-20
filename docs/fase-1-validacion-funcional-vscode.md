# Validación funcional de Fase 1 desde VS Code

## Estado final y alcance

El responsable confirmó el cierre satisfactorio en **Supabase TEST**: **7 migraciones
aplicadas**, **159 comprobaciones SQL superadas tras la séptima**, integración HTTP
con **dos usuarios reales** y aislamiento A/B, CRUD de asignaturas desde la web,
subida de PDFs y persistencia de metadatos. La advertencia de `set_updated_at` está
corregida y se conservaron el Supabase original y `.env.local` original.

Son resultados comunicados por el responsable; el agente no los ha repetido durante
la preparación de Git. La guía conserva el procedimiento para **futuras regresiones
autorizadas en TEST**, no exige repetirlo para cerrar esta fase. No volver a ejecutar
el script HTTP con las cuentas ya pobladas ni aplicar otra vez las migraciones.
**No editar ni eliminar las filas VALIDACION** ni sus temas, exámenes o tareas.

Para una instalación nueva sin entorno original, seguir primero [README](../README.md).
Las secciones 1–7 siguientes suponen una copia existente con `.env.local` original
y un TEST distinto, para proteger ese archivo sin sobrescribirlo. No se modifican
RLS, Auth ni configuración remota para hacer la regresión.

## 1. Abrir el proyecto y aislar la terminal

1. En VS Code, Archivo → Abrir carpeta →
   la carpeta raíz del repositorio `studyflow-hub`.
2. Terminal → Nueva terminal; selecciona PowerShell y renómbrala `StudyFlow TEST`.
   Si ya tienes una web local funcionando, detenla con Ctrl+C en su terminal para no
   confundir pestañas. No cierres procesos de otros proyectos.
3. Ejecuta estas líneas en la nueva terminal. El hash permite comprobar luego que
   `.env.local` no cambió; no imprime su contenido ni crea copias con credenciales.

   ```powershell
   Set-Location (git rev-parse --show-toplevel)
   git branch --show-current
   node --version
   $studyflowOriginalEnvHash = (Get-FileHash -LiteralPath '.env.local' -Algorithm SHA256).Hash
   powershell -NoProfile
   ```

   La rama esperada es `codex/planner-data-foundations`. Usa Node 24, como en las
   pruebas anteriores. `powershell -NoProfile` abre un **proceso hijo** dentro de la
   terminal: las variables que pongas allí desaparecen al salir con `exit`.
   No escribas las credenciales reales como comandos ni edites `.env.local`.

## 2. Apuntar solo ese proceso a TEST

En el PowerShell hijo, copia el bloque completo. Pedirá la referencia, URL y clave
pública de **TEST**. Puedes consultar la misma URL/clave pública del archivo local
`.env.supabase-test.local` que usaste para la integración; no copies sus contraseñas
a las variables VITE. Solo utiliza `publishable` o la antigua clave `anon`.

```powershell
$studyflowTestRef = Read-Host 'Project Reference de Supabase TEST'
$studyflowTestUrl = Read-Host 'Project URL de TEST (https://REFERENCIA.supabase.co)'
$studyflowTestUri = [uri]$studyflowTestUrl
if ($studyflowTestUri.Scheme -ne 'https' -or $studyflowTestUri.DnsSafeHost -ne "$studyflowTestRef.supabase.co") {
    throw 'La URL no coincide con TEST. No inicies la web.'
}
$studyflowOriginalText = Get-Content -LiteralPath '.env.local' -Raw
$studyflowOriginalMatch = [regex]::Match($studyflowOriginalText, '(?m)^\s*VITE_SUPABASE_URL\s*=\s*["'']?([^"''\s#]+)')
if (-not $studyflowOriginalMatch.Success) {
    throw 'No se puede identificar el proyecto original. Detente y revisa la configuracion.'
}
if (([uri]$studyflowOriginalMatch.Groups[1].Value).DnsSafeHost -eq $studyflowTestUri.DnsSafeHost) {
    throw 'TEST coincide con el proyecto de .env.local. Detente.'
}
$studyflowPublicKey = Read-Host 'Misma clave PUBLICA publishable/anon de TEST usada en la integracion'
if (-not $studyflowPublicKey.StartsWith('sb_publishable_')) {
    try {
        $studyflowKeyParts = $studyflowPublicKey.Split('.')
        if ($studyflowKeyParts.Length -ne 3) { throw 'Formato de clave no valido' }
        $studyflowPayload = $studyflowKeyParts[1].Replace('-', '+').Replace('_', '/')
        $studyflowPayload = $studyflowPayload.PadRight([int]([Math]::Ceiling($studyflowPayload.Length / 4.0) * 4), '=')
        $studyflowKeyClaims = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($studyflowPayload)) | ConvertFrom-Json
        if ($studyflowKeyClaims.role -ne 'anon') { throw 'La clave no es anon' }
    } catch {
        throw 'Utiliza la clave publica de TEST; nunca secret/service_role, un token CLI o una contrasena.'
    }
}
$env:VITE_SUPABASE_URL = $studyflowTestUrl
$env:VITE_SUPABASE_ANON_KEY = $studyflowPublicKey
Write-Host ('Destino temporal: ' + $studyflowTestUri.DnsSafeHost)
npm run dev -- --host 127.0.0.1 --port 5174 --strictPort
```

No continuar si aparece un error. El bloque lee `.env.local` para rechazar el destino
original, pero no lo escribe. Las variables ya presentes al arrancar Vite prevalecen
sobre `.env.local`; el paquete de Lovable instalado usa `loadEnv` de Vite para VITE\_\*.
Se comprobó localmente esa prioridad con valores ficticios, sin servidor ni red.
Fuente: [prioridad de variables en Vite](https://vite.dev/guide/env-and-mode).

Usa `npm run dev`, no `preview`: un build antiguo conserva sus variables de compilación.
Si 5174 está ocupado, `--strictPort` debe detener el arranque; no abras otra web por
error. Elige un puerto libre si hace falta y usa exactamente la URL que muestre Vite.
No cambies Site URL, redirects de Auth, RLS ni configuración remota para este login
por email y contraseña con usuarios ya confirmados.

## 3. Iniciar sesión y comprobar el destino efectivo

1. Abre una ventana de incógnito/perfil de navegador dedicada a TEST y la dirección
   impresa por Vite, normalmente `http://127.0.0.1:5174/login`.
2. Antes de crear datos, abre F12 → Network/Red y limpia la lista visual de peticiones.
3. Inicia sesión con A o B de TEST. No uses la cuenta administradora de Supabase ni
   credenciales de tu aplicación original. Debe llevarte a Asignaturas.
4. Inspecciona la URL de la petición de login (`auth/v1/token`) y de carga de
   asignaturas (`rest/v1/subjects`): el host debe ser `REFERENCIA_TEST.supabase.co`.
   Si aparece otro destino, detén Vite y no hagas operaciones de datos. No compartas
   cabeceras Authorization, tokens, contraseñas o archivos HAR sin sanitizar.
5. Ver las asignaturas `VALIDACION` del usuario es coherente con el script anterior:
   déjalas intactas. Recarga la página y confirma que continúa la sesión.

No basta con que la web se abra: comprueba el destino de las peticiones antes del CRUD.

## 4. Crear, editar y borrar una asignatura vacía

1. En Asignaturas, pulsa Nueva asignatura.
2. Crea **`UI-TEST VACIA fecha-hora`** con dificultad 3, progreso 10 y horas 2.
   Puedes dejar la fecha de examen vacía. Es un registro nuevo, diferente de VALIDACION.
3. Confirma que aparece; recarga para verificar persistencia.
4. Pulsa el lápiz de ESA tarjeta. Cambia el nombre a **`UI-TEST VACIA EDITADA fecha-hora`**,
   progreso a 25 y horas a 3. Guarda y recarga: deben mantenerse.
5. Opcional: intenta guardar un nombre vacío o dificultad 6. Debe haber validación;
   cancela sin alterar otros registros.
6. Pulsa la papelera de ESA tarjeta vacía, revisa el nombre en la confirmación y acepta.
   Debe desaparecer y seguir ausente tras recargar. Si prefieres comprobarlo en el
   Dashboard, usa Table Editor → `subjects` del proyecto TEST y busca el nombre exacto.

Esta asignatura no debe tener temas, exámenes, tareas ni documentos. No utilices una
asignatura VALIDACION para probar el borrado: eliminarla borraría sus relaciones por
cascada. La operación manual de esta sección afecta solo al registro recién creado.

## 5. Subir y comprobar un PDF sin confundirlo con un visor implementado

1. Crea otra asignatura llamada **`UI-TEST BIBLIOTECA fecha-hora`** y consérvala al terminar.
2. Prepara un PDF real pequeño, por ejemplo una página y menos de 1 MiB, sin información
   personal, con nombre **`ui-test-studyflow-fecha-hora.pdf`**. No renombres un TXT a PDF.
3. Desde su tarjeta pulsa Ver documentos. Selecciona la asignatura y carpeta Apuntes;
   usa Subir PDFs → selecciona el archivo → Subir documentos.
4. Comprueba el estado de subida, título, nombre y tamaño. Recarga y verifica que sigue.
5. Edita solo ese documento: título **`UI-TEST PDF EDITADO fecha-hora`**, dificultad 3 y
   una nota de prueba. Guarda y recarga para verificar metadatos persistentes.
6. En otra pestaña abre Supabase Dashboard y confirma que el proyecto es TEST:
   - Table Editor → `documents`: busca el nombre de archivo único. Su `user_id` debe
     ser el de tu usuario TEST y `subject_id` el de la biblioteca recién creada.
   - Copia/consulta `file_path`: el código genera
     `USER_ID/SUBJECT_ID/DOCUMENT_ID/NOMBRE_SEGURO.pdf`.
   - Storage → bucket `study-documents`: localiza ese mismo objeto. Comprueba nombre,
     tamaño y que el bucket sigue privado. No cambies permisos ni lo hagas público.
   - Si el Dashboard ofrece Preview/Download, ábrelo o descárgalo y compáralo con el
     PDF local. Es una comprobación administrativa de Storage, no una descarga desde
     la sesión de estudiante ni una prueba adicional de RLS.

**Estado del código:** `DocumentRow` solo ofrece editar y borrar. No hay visor, botón
de descarga ni generación de URL firmada en la aplicación. Por tanto, anota
«visualización/descarga en web: no implementada»; no es una regresión de esta fase.
Un PDF privado tampoco debe obtenerse con una URL pública permanente.

Conserva esta biblioteca y su PDF como evidencia; no hace falta borrarlos para cerrar
la validación. Si decides comprobar además el borrado documental, usa exclusivamente
este PDF creado para la prueba, desde su papelera en la web, y comprueba que desaparecen
su fila y su objeto antes de eliminar una asignatura. No es un paso obligatorio:
borrar una asignatura por sí solo aún no limpia sus archivos de Storage.

## 6. Comprobar regresión y cerrar la prueba

- Asignaturas: alta, edición, borrado de la vacía y persistencia tras recargar.
- Documentos: carpeta correcta, subida, edición de metadatos, búsqueda por nombre/título
  y filtro Recientes. Tipo test sigue desactivado; no intentar habilitarlo.
- Opcionalmente, otro perfil de navegador con B: A y B deben ver solo sus asignaturas
  y bibliotecas. No compartir la misma sesión para simular dos usuarios.
- Navegación: Dashboard, Asignaturas, Documentos, Calendario y Plan siguen cargando.
  Dashboard/calendario/plan mantienen sus datos de ejemplo; no esperar que reflejen
  las nuevas asignaturas o que guarden tareas. Sus botones pendientes no se implementan aquí.
- Cierra sesión. Asignaturas y Documentos deben pedir iniciar sesión; el dashboard
  público puede seguir mostrando su demostración. No todas las rutas son privadas.

Anota fecha, usuario TEST, nombres/IDs de los dos registros UI y resultado de cada
comprobación, sin credenciales. Conserva los VALIDACION y la evidencia nueva de biblioteca.

## 7. Restaurar el entorno original

1. Cierra sesión y las ventanas de incógnito/perfil TEST.
2. En la terminal hija de Vite pulsa Ctrl+C. Si PowerShell pregunta por terminar el
   proceso por lotes de npm, confirma. Espera a recuperar el prompt.
3. Escribe `exit` **una vez** para volver al PowerShell padre. Las variables TEST y
   la clave en memoria pertenecían al hijo; no se guardaron en VS Code, el sistema
   o `.env.local`. No uses `setx` para este procedimiento.
4. En el padre ejecuta:

   ```powershell
   ((Get-FileHash -LiteralPath '.env.local' -Algorithm SHA256).Hash -eq $studyflowOriginalEnvHash)
   git check-ignore -v .env.local .env.local.txt .env.supabase-test.local
   git status --short
   ```

   El resultado del hash debe ser `True`. Si no lo es, no copies ni restaures archivos
   a ciegas: detente y revisa qué cambió. No se necesita sobrescribir el original ni
   restaurarlo desde backup porque este procedimiento nunca lo modifica.

5. No queda un servidor TEST que necesites mantener. Cuando quieras volver al destino
   original, arranca desde tu terminal habitual con su configuración original. Si esa
   terminal ya tenía variables VITE definidas antes de la prueba, conserva su estado;
   un archivo `.env.local` no prevalece sobre variables de proceso preexistentes.

Si accidentalmente cerraste también el padre, abre una terminal nueva; las variables
del hijo igualmente desaparecen, pero se pierde el hash en memoria. Los `.env` locales
continúan ignorados. No hagas commit de claves ni de copias de esos archivos.

## 8. Séptima migración: aplicada y validada en TEST

La migración `supabase/migrations/20261020140000_pin_updated_at_search_path.sql`
ya está aplicada en TEST. No repetir su despliegue ni editar las seis anteriores.
Solo fija `search_path = ''` en la función existente: conserva OID, cuerpo,
firma, propietario, ACL, modo SECURITY INVOKER y dependencias de los siete triggers.

Después de esa aplicación, el responsable confirmó **159 comprobaciones SQL
superadas**, funcionamiento de los triggers y desaparición de la advertencia
`Function Search Path Mutable` de `public.set_updated_at`.

La carpeta CLI aislada y su historial se conservan como evidencia local, fuera de Git.
Para instalar las siete versiones en **otro proyecto nuevo y autorizado**, seguir
[la guía Supabase](supabase-validation.md). No usar SQL Editor para simular el registro
de una migración ni recurrir a repair, reset o modificación de su historial.

## 9. Comprobación posterior para futuras regresiones autorizadas

No es necesario volver a ejecutar estas acciones para cerrar la Fase 1 actual.
Si se autoriza una regresión posterior exclusivamente en TEST:

1. Ejecutar completo `supabase/checks/planner_catalog.sql`: search_path debe indicar
   OK, migración 7 REGISTRADA y mantenerse las siete tablas/triggers y RLS.
2. Si se autoriza repetir la suite, ejecutar completo `supabase/tests/planner_inputs.sql`
   como postgres, incluido ROLLBACK. Esperar `PASS_SQL_SIMULADO` y recuentos por rol.
   La ejecución final comunicada registró 159 comprobaciones; el número puede cambiar
   si se amplía el archivo. Esta suite prueba que los triggers asignan updated_at
   sobre fixtures y no usa los estudiantes reales ni elimina VALIDACION.
3. Comprobar por separado los dos ceros de limpieza mediante la consulta de
   [resultados e incidencias](supabase-test-results.md). No borrar filas para forzar
   el resultado. Ante un error, conservar el primero y diagnosticar la sesión.
4. Para inspeccionar solo la función y sus referencias se puede usar esta consulta
   de lectura en SQL Editor de TEST:

```sql
select p.oid, p.prosecdef as security_definer, p.proconfig,
  pg_catalog.pg_get_functiondef(p.oid) as definition
from pg_catalog.pg_proc p
where p.oid = pg_catalog.to_regprocedure('public.set_updated_at()');

select c.relname as table_name, t.tgname, t.tgenabled,
  pg_catalog.pg_get_triggerdef(t.oid) as definition
from pg_catalog.pg_trigger t
join pg_catalog.pg_class c on c.oid = t.tgrelid
join pg_catalog.pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and not t.tgisinternal
  and t.tgfoid = pg_catalog.to_regprocedure('public.set_updated_at()')
order by c.relname, t.tgname;
```

Ejecutar cada SELECT por separado si el editor solo muestra el último resultado.
El catálogo prueba configuración; la suite SQL prueba efectos sobre fixtures; la web
prueba el flujo funcional. Ninguna comprobación administrativa sustituye una sesión
de estudiante para demostrar aislamiento de Storage.

## Evidencia local y límites de la preparación de Git

Se han revisado las fuentes, anonimizado el perfil fijo de demostración y conservado
el diseño. npm es el gestor principal para instalar y verificar localmente; ambos
lockfiles se mantienen hasta comprobar la selección de gestor en el entorno alojado
de Lovable. Consultar [README](../README.md) y [plan de commits](git-commit-plan.md).

No se conectó el agente con Supabase durante esta preparación ni se tocó el archivo
de entorno original. Las ejecuciones SQL/HTTP/web remotas descritas como completadas
proceden del resultado confirmado por el responsable. Las 26 pruebas Node y el build
local no amplían por sí solos la cobertura remota. El detalle de checks locales figura
en [resultados](supabase-test-results.md).
