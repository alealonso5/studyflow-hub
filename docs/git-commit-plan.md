# Preparación de Git: dos commits, sin publicar

## Estado y alcance

Rama: `codex/planner-data-foundations`. El trabajo previo se conserva junto a la
Fase 1. La autoría exacta de cambios anteriores nunca guardados no se puede deducir
de Git; la separación corresponde al estado observado al iniciar esta fase.

**No se han creado commits ni hecho push.** Git tiene un único índice, no dos zonas
de staging: primero se prepara **solo el primer grupo** para revisarlo y crear su
commit cuando el responsable lo autorice. El segundo queda revisado y definido
por la lista explícita siguiente, pendiente de añadir después del primer commit.
No usar reset, clean, force push ni reescribir historia publicada.

**Límite de esta preparación:** el intento autorizado de git add no pudo crear
`.git/index.lock`, incluso con ejecución elevada desde el entorno del agente.
El índice sigue vacío y su hash no cambió. No había un lock previo que borrar.
Ejecuta el primer bloque de selección desde tu propia terminal de VS Code para
completar el staging; ese bloque no crea ningún commit ni publica cambios.

La separación es organizativa: .gitignore y el perfil ficticio acompañan a la base,
aunque su preparación sea posterior. La entrega completa requiere **ambos commits**
antes de desplegar o reproducir el esquema en un proyecto nuevo.

## Gestor y archivos conservados

npm es el principal para instalación y checks; package-lock.json coincide con
package.json. Se conserva bun.lock sin modificar porque el entorno alojado de
Lovable no se ha validado. No afirmar que el preview/despliegue alojado ha pasado
solo por compilar localmente con el paquete de configuración de Lovable.
Se mantienen también bunfig.toml, .lovable y la configuración TanStack existente.

No se publica ningún .env privado, enlace CLI, cache, node_modules, dist, export
de datos o PDF. Los siete archivos de migración conservan nombres y contenido.
Los registros VALIDACION permanecen exclusivamente en Supabase TEST.

## 1. Base funcional previa (30 archivos)

Incluye layout/rutas/estilos, autenticación, asignaturas, documentos, cliente
Supabase, dependencia/lock npm y cuatro migraciones originales.
La lista ha sido revisada, pero no se pudo dejar en el índice desde este entorno.

Comandos para preparar y revisar el primer grupo, desde la raíz del repositorio:

```powershell
$baseFiles = @(
    '.gitignore'
    '.prettierrc'
    'package.json'
    'package-lock.json'
    'src/components/layout/AppLayout.tsx'
    'src/components/layout/Sidebar.tsx'
    'src/lib/mock-data.ts'
    'src/lib/subject-colors.ts'
    'src/lib/supabase/client.ts'
    'src/routeTree.gen.ts'
    'src/routes/__root.tsx'
    'src/routes/asignaturas.tsx'
    'src/routes/calendario.tsx'
    'src/routes/documentos.tsx'
    'src/routes/index.tsx'
    'src/routes/login.tsx'
    'src/routes/plan.tsx'
    'src/styles.css'
    'src/features/auth/AuthProvider.tsx'
    'src/features/auth/auth.api.ts'
    'src/features/auth/auth.context.ts'
    'src/features/auth/useAuth.ts'
    'src/features/subjects/subjects.api.ts'
    'src/features/subjects/types.ts'
    'src/features/documents/documents.api.ts'
    'src/features/documents/types.ts'
    'supabase/migrations/20260704120000_create_subjects.sql'
    'supabase/migrations/20260704130000_create_documents_storage.sql'
    'supabase/migrations/20260704133000_add_document_study_metadata.sql'
    'supabase/migrations/20260704134500_add_documents_duplicate_lookup_index.sql'
)
if ((git branch --show-current).Trim() -ne 'codex/planner-data-foundations') {
    throw 'Rama incorrecta.'
}
if (@(git diff --cached --name-only).Count -ne 0) {
    throw 'Hay cambios preparados previamente; conservarlos y revisarlos.'
}
git add -- $baseFiles
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la base funcional.' }
$staged = @(git diff --cached --name-only)
if (@(Compare-Object ($baseFiles | Sort-Object) ($staged | Sort-Object)).Count -ne 0) {
    throw 'El indice no coincide con el grupo revisado.'
}
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Revisar el diff preparado.' }
git diff --cached --stat
git diff --cached
```

Tras revisar el contenido y autorizar ese commit:

```powershell
git commit -m "feat: conservar base funcional con autenticacion asignaturas y documentos"
if ($LASTEXITCODE -ne 0) { throw 'El primer commit no se completo.' }
```

## 2. Fase 1 y documentación (33 archivos)

Incluye entradas de planificación, tres migraciones posteriores, checks SQL,
pruebas, script HTTP, cuatro guías actualizadas, README y este procedimiento.
Este grupo se incorpora **después de confirmar que terminó el primer commit**:

```powershell
$phaseFiles = @(
    'README.md'
    'docs/fase-1-validacion-funcional-vscode.md'
    'docs/git-commit-plan.md'
    'docs/planner-data-foundations.md'
    'docs/supabase-test-results.md'
    'docs/supabase-validation.md'
    'scripts/verify-planner-supabase.mjs'
    'src/features/availability/availability.api.ts'
    'src/features/availability/helpers.ts'
    'src/features/availability/types.ts'
    'src/features/availability/validation.ts'
    'src/features/exams/exams.api.ts'
    'src/features/exams/types.ts'
    'src/features/exams/validation.ts'
    'src/features/planning/types.ts'
    'src/features/planning/validation.ts'
    'src/features/study-tasks/helpers.ts'
    'src/features/study-tasks/study-tasks.api.ts'
    'src/features/study-tasks/types.ts'
    'src/features/study-tasks/validation.ts'
    'src/features/subject-topics/subject-topics.api.ts'
    'src/features/subject-topics/types.ts'
    'src/features/subject-topics/validation.ts'
    'supabase/checks/planner_catalog.sql'
    'supabase/migrations/20261020120000_create_planner_inputs.sql'
    'supabase/migrations/20261020130000_grant_existing_feature_access.sql'
    'supabase/migrations/20261020140000_pin_updated_at_search_path.sql'
    'supabase/tests/planner_inputs.sql'
    'tests/planner-api.test.mjs'
    'tests/planner-inputs.test.mjs'
    'tests/planner-verification-guard.test.mjs'
    'tests/support/planner-api-loader.mjs'
    'tests/support/supabase-client.stub.mjs'
)
if (@(git diff --cached --name-only).Count -ne 0) {
    throw 'Hay cambios preparados inesperados; revisarlos antes de continuar.'
}
git add -- $phaseFiles
if ($LASTEXITCODE -ne 0) { throw 'No se pudo preparar la Fase 1.' }
$staged = @(git diff --cached --name-only)
if (@(Compare-Object ($phaseFiles | Sort-Object) ($staged | Sort-Object)).Count -ne 0) {
    throw 'El indice no coincide con la Fase 1 revisada.'
}
git diff --cached --check
if ($LASTEXITCODE -ne 0) { throw 'Revisar el diff preparado.' }
git diff --cached --stat
git diff --cached
```

Solo tras revisar y autorizar el segundo:

```powershell
git commit -m "feat(planner): incorporar fundamentos de datos y validacion de fase 1"
if ($LASTEXITCODE -ne 0) { throw 'El segundo commit no se completo.' }
```

## 3. Revisión final y publicación posterior separada

No está autorizada la publicación en esta preparación. Antes de proponerla:
comprobar rama, destino origin, estado limpio, siete migraciones y exclusión de
privados. Un cambio posterior a esta revisión exige volver a inspeccionar su diff.

```powershell
git status --short --untracked-files=all
git log -2 --oneline
git ls-files supabase/migrations
git check-ignore -v .env.local .env.local.txt .env.supabase-test.local
git ls-files -ci --exclude-standard
git remote -v
```

El último análisis de compatibilidad encontró HEAD, main y main remoto en
`875b9c38bcc9efa418bd1bee066225ae04352c65`, sin divergencia ni conflictos.
Las referencias pueden cambiar. Antes de cualquier push autorizado, actualizar
origin y comprobar que origin/main sigue siendo ancestro de HEAD; si no, detenerse
y revisar la integración conservando todos los datos. No forzar el push ni rebase
de commits publicados. Crear los commits no ejecuta migraciones ni publica la web.
