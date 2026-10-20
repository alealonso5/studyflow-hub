import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Edit3,
  FileCheck2,
  FileText,
  Filter,
  ListChecks,
  Loader2,
  Lock,
  NotebookText,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  XCircle,
  type LucideIcon,
} from "lucide-react";

import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/features/auth/useAuth";
import {
  deleteDocument,
  documentsForType,
  findDuplicateDocuments,
  getDocumentsBySubject,
  replaceDocumentFile,
  updateDocument,
  uploadDocument,
} from "@/features/documents/documents.api";
import { getSubjects } from "@/features/subjects/subjects.api";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

import type { DocumentType, StudyDocument, UpdateDocumentInput } from "@/features/documents/types";

type DocumentsSearch = {
  subjectId?: string;
};

export const Route = createFileRoute("/documentos")({
  validateSearch: (search: Record<string, unknown>): DocumentsSearch => ({
    subjectId: typeof search.subjectId === "string" ? search.subjectId : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Documentos - Academia" },
      {
        name: "description",
        content:
          "Organiza tus documentos por asignatura en carpetas de Apuntes, Ejercicios, Examenes y Tipo test.",
      },
    ],
  }),
  component: Documentos,
});

type FilterKey = "all" | "pdf" | "recent";
type UploadStatus = "pending" | "uploading" | "uploaded" | "replaced" | "skipped" | "error";

interface FolderInfo {
  key: DocumentType;
  name: string;
  description: string;
  uploadLabel: string;
  icon: LucideIcon;
  soon?: boolean;
}

type UploadFormValues = {
  document_type: DocumentType;
  files: File[];
};

type UploadFormErrors = Partial<Record<keyof UploadFormValues | "form", string>>;

type UploadFileState = {
  id: string;
  name: string;
  status: UploadStatus;
  error?: string;
};

type UploadSummary = {
  uploaded: number;
  replaced: number;
  skipped: number;
  failed: number;
  warnings: string[];
} | null;

type UploadJob = {
  file: File;
  index: number;
  replacement?: StudyDocument;
};

type DuplicateMatch = {
  existing: StudyDocument;
  file: File;
  index: number;
};

type PendingDuplicateUpload = {
  document_type: DocumentType;
  duplicates: DuplicateMatch[];
  files: File[];
};

type EditFormValues = {
  title: string;
  document_type: DocumentType;
  difficulty: string;
  professor_importance: string;
  is_exam_relevant: boolean;
  page_count: string;
  exercise_count: string;
  student_notes: string;
};

type EditFormErrors = Partial<Record<keyof EditFormValues | "form", string>>;

const folders: FolderInfo[] = [
  {
    key: "notes",
    name: "Apuntes",
    description: "Teoria, resumenes y esquemas",
    uploadLabel: "Subir apuntes",
    icon: NotebookText,
  },
  {
    key: "exercises",
    name: "Ejercicios",
    description: "Relaciones, hojas y problemas",
    uploadLabel: "Subir ejercicios",
    icon: FileText,
  },
  {
    key: "exam",
    name: "Examenes",
    description: "Parciales, finales y soluciones",
    uploadLabel: "Subir examen",
    icon: FileCheck2,
  },
  {
    key: "test",
    name: "Tipo test",
    description: "Autoevaluacion desde apuntes",
    uploadLabel: "Generar test",
    icon: ListChecks,
    soon: true,
  },
];

const filterChips: { key: FilterKey; label: string }[] = [
  { key: "all", label: "Todos" },
  { key: "pdf", label: "PDF" },
  { key: "recent", label: "Recientes" },
];

const documentTypeLabels: Record<DocumentType, string> = {
  notes: "Apuntes",
  exercises: "Ejercicios",
  exam: "Examen",
  test: "Tipo test",
};

const emptyUploadForm: UploadFormValues = {
  document_type: "notes",
  files: [],
};

function Documentos() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const searchParams = Route.useSearch();
  const { error: authError, loading: authLoading, user } = useAuth();
  const [subjectId, setSubjectId] = useState<string | null>(searchParams.subjectId ?? null);
  const [folder, setFolder] = useState<DocumentType>("notes");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadValues, setUploadValues] = useState<UploadFormValues>(emptyUploadForm);
  const [uploadErrors, setUploadErrors] = useState<UploadFormErrors>({});
  const [uploadFileStates, setUploadFileStates] = useState<UploadFileState[]>([]);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [uploadSummary, setUploadSummary] = useState<UploadSummary>(null);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [pendingDuplicateUpload, setPendingDuplicateUpload] =
    useState<PendingDuplicateUpload | null>(null);
  const [editingDocument, setEditingDocument] = useState<StudyDocument | null>(null);
  const [editValues, setEditValues] = useState<EditFormValues | null>(null);
  const [editErrors, setEditErrors] = useState<EditFormErrors>({});

  const subjectsQuery = useQuery({
    queryKey: ["subjects", user?.id],
    queryFn: () => getSubjects(user!.id),
    enabled: Boolean(isSupabaseConfigured && user?.id),
  });

  const subjects = useMemo(() => subjectsQuery.data ?? [], [subjectsQuery.data]);
  const selectedSubject = subjects.find((subject) => subject.id === subjectId) ?? null;
  const selectedSubjectWasRequested = Boolean(searchParams.subjectId);
  const selectedSubjectNotFound =
    selectedSubjectWasRequested && subjects.length > 0 && !selectedSubject;
  const activeFolder = folders.find((item) => item.key === folder) ?? folders[0];

  const documentsQuery = useQuery({
    queryKey: ["documents", user?.id, selectedSubject?.id],
    queryFn: () => getDocumentsBySubject(user!.id, selectedSubject!.id),
    enabled: Boolean(isSupabaseConfigured && user?.id && selectedSubject?.id),
  });

  const documents = useMemo(() => documentsQuery.data ?? [], [documentsQuery.data]);
  const folderDocuments = documentsForType(documents, folder);
  const visibleDocuments = useMemo(
    () => filterDocuments(folderDocuments, search, filter),
    [filter, folderDocuments, search],
  );

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateDocumentInput }) =>
      updateDocument(id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["documents", user?.id, selectedSubject?.id],
      });
      closeEditDialog();
    },
    onError: (error) => {
      setEditErrors({ form: error.message });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (document: StudyDocument) => deleteDocument(document.id, document.file_path),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["documents", user?.id, selectedSubject?.id],
      });
    },
  });

  useEffect(() => {
    if (searchParams.subjectId) {
      setSubjectId(searchParams.subjectId);
      return;
    }

    if (
      subjects.length > 0 &&
      (!subjectId || !subjects.some((subject) => subject.id === subjectId))
    ) {
      setSubjectId(subjects[0].id);
    }
  }, [searchParams.subjectId, subjectId, subjects]);

  function selectSubject(nextSubjectId: string) {
    setSubjectId(nextSubjectId);
    setFolder("notes");
    setSearch("");
    setFilter("all");
    void navigate({ to: "/documentos", search: { subjectId: nextSubjectId } });
  }

  function clearSelectedSubject() {
    const nextSubjectId = subjects[0]?.id ?? null;
    setSubjectId(nextSubjectId);
    void navigate({
      to: "/documentos",
      search: nextSubjectId ? { subjectId: nextSubjectId } : {},
    });
  }

  function openUploadDialog(documentType = folder) {
    if (documentType === "test") {
      return;
    }

    setUploadValues({ ...emptyUploadForm, document_type: documentType });
    setUploadErrors({});
    setUploadFileStates([]);
    setUploadNotice(null);
    setUploadSummary(null);
    setPendingDuplicateUpload(null);
    setUploadOpen(true);
  }

  function closeUploadDialog() {
    if (isUploadingBatch) {
      return;
    }

    setUploadOpen(false);
    setUploadValues(emptyUploadForm);
    setUploadErrors({});
    setUploadFileStates([]);
    setUploadNotice(null);
    setUploadSummary(null);
    setPendingDuplicateUpload(null);
  }

  function updateUploadField(field: keyof UploadFormValues, value: DocumentType | File[]) {
    if (field === "files" && Array.isArray(value)) {
      const { duplicateNames, files } = dedupeSelectedFiles(value);

      setUploadValues((current) => ({ ...current, files }));
      setUploadFileStates(
        files.map((file, index) => ({
          id: `${file.name}-${file.lastModified}-${file.size}-${index}`,
          name: file.name,
          status: "pending",
        })),
      );
      setUploadNotice(
        duplicateNames.length > 0
          ? `Has seleccionado nombres repetidos en esta subida. Se conservara una copia de: ${duplicateNames.join(", ")}.`
          : null,
      );
      setUploadSummary(null);
      setPendingDuplicateUpload(null);
      setUploadErrors((current) => ({ ...current, files: undefined, form: undefined }));
      return;
    }

    setUploadValues((current) => ({ ...current, [field]: value }));
    setUploadErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
    setUploadSummary(null);
    setPendingDuplicateUpload(null);
  }

  async function handleUploadSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user || !selectedSubject) {
      setUploadErrors({ form: "Inicia sesion y selecciona una asignatura." });
      return;
    }

    const parsed = parseUploadForm(uploadValues);

    if ("errors" in parsed) {
      setUploadErrors(parsed.errors);
      return;
    }

    setUploadErrors({});
    setUploadSummary(null);

    let duplicates: StudyDocument[];

    try {
      duplicates = await findDuplicateDocuments({
        documentType: parsed.document_type,
        fileNames: parsed.files.map((file) => file.name),
        subjectId: selectedSubject.id,
        userId: user.id,
      });
    } catch (error) {
      setUploadErrors({
        form:
          error instanceof Error
            ? error.message
            : "No se pudieron comprobar duplicados antes de subir.",
      });
      return;
    }

    const duplicateMap = documentsByNormalizedFileName(duplicates);
    const duplicateMatches = parsed.files.flatMap((file, index) => {
      const existing = duplicateMap.get(normalizeFileName(file.name));
      return existing ? [{ existing, file, index }] : [];
    });

    if (duplicateMatches.length > 0) {
      setPendingDuplicateUpload({
        document_type: parsed.document_type,
        duplicates: duplicateMatches,
        files: parsed.files,
      });
      return;
    }

    await runUploadJobs(
      parsed.files.map((file, index) => ({ file, index })),
      parsed.document_type,
    );
  }

  async function runUploadJobs(jobs: UploadJob[], documentType: DocumentType, initialSkipped = 0) {
    if (!user || !selectedSubject) {
      setUploadErrors({ form: "Inicia sesion y selecciona una asignatura." });
      return;
    }

    setIsUploadingBatch(true);

    let uploaded = 0;
    let replaced = 0;
    let failed = 0;
    const warnings: string[] = [];

    for (const job of jobs) {
      setUploadFileStates((current) => updateFileStatus(current, job.index, "uploading"));

      try {
        if (job.replacement) {
          const result = await replaceDocumentFile(job.replacement, job.file);
          replaced += 1;
          if (result.oldFileDeleteError) {
            warnings.push(
              `${job.file.name}: reemplazado, pero no se pudo borrar el archivo antiguo.`,
            );
          }
          setUploadFileStates((current) =>
            updateFileStatus(
              current,
              job.index,
              "replaced",
              result.oldFileDeleteError ?? undefined,
            ),
          );
        } else {
          await uploadDocument(user.id, selectedSubject.id, {
            file: job.file,
            document_type: documentType,
          });
          uploaded += 1;
          setUploadFileStates((current) => updateFileStatus(current, job.index, "uploaded"));
        }
      } catch (error) {
        failed += 1;
        setUploadFileStates((current) =>
          updateFileStatus(
            current,
            job.index,
            "error",
            error instanceof Error ? error.message : "No se pudo subir este PDF.",
          ),
        );
      }
    }

    await queryClient.invalidateQueries({
      queryKey: ["documents", user.id, selectedSubject.id],
    });
    setUploadSummary({ uploaded, replaced, skipped: initialSkipped, failed, warnings });
    setIsUploadingBatch(false);
  }

  function cancelDuplicateUpload() {
    setPendingDuplicateUpload(null);
  }

  async function skipDuplicateUpload() {
    if (!pendingDuplicateUpload) {
      return;
    }

    const duplicateIndexes = new Set(pendingDuplicateUpload.duplicates.map((item) => item.index));
    setUploadFileStates((current) =>
      current.map((file, index) =>
        duplicateIndexes.has(index) ? { ...file, status: "skipped", error: undefined } : file,
      ),
    );
    setPendingDuplicateUpload(null);

    await runUploadJobs(
      pendingDuplicateUpload.files
        .map((file, index) => ({ file, index }))
        .filter((job) => !duplicateIndexes.has(job.index)),
      pendingDuplicateUpload.document_type,
      duplicateIndexes.size,
    );
  }

  async function replaceDuplicateUpload() {
    if (!pendingDuplicateUpload) {
      return;
    }

    const duplicateMap = new Map(
      pendingDuplicateUpload.duplicates.map((item) => [item.index, item.existing]),
    );
    setPendingDuplicateUpload(null);

    await runUploadJobs(
      pendingDuplicateUpload.files.map((file, index) => ({
        file,
        index,
        replacement: duplicateMap.get(index),
      })),
      pendingDuplicateUpload.document_type,
    );
  }

  function openEditDialog(document: StudyDocument) {
    setEditingDocument(document);
    setEditValues({
      title: document.title,
      document_type: document.document_type,
      difficulty: document.difficulty === null ? "" : String(document.difficulty),
      professor_importance:
        document.professor_importance === null ? "" : String(document.professor_importance),
      is_exam_relevant: document.is_exam_relevant,
      page_count: document.page_count === null ? "" : String(document.page_count),
      exercise_count: document.exercise_count === null ? "" : String(document.exercise_count),
      student_notes: document.student_notes ?? "",
    });
    setEditErrors({});
  }

  function closeEditDialog() {
    setEditingDocument(null);
    setEditValues(null);
    setEditErrors({});
  }

  function updateEditField(field: keyof EditFormValues, value: string | boolean) {
    setEditValues((current) => (current ? { ...current, [field]: value } : current));
    setEditErrors((current) => ({ ...current, [field]: undefined, form: undefined }));
  }

  function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingDocument || !editValues) {
      return;
    }

    const parsed = parseEditForm(editValues);

    if ("errors" in parsed) {
      setEditErrors(parsed.errors);
      return;
    }

    updateMutation.mutate({ id: editingDocument.id, input: parsed.input });
  }

  function handleDelete(document: StudyDocument) {
    const confirmed = window.confirm(
      `Eliminar "${document.title}"? Se borrara el PDF de Storage y la fila de metadata.`,
    );

    if (confirmed) {
      deleteMutation.mutate(document);
    }
  }

  return (
    <AppLayout>
      <PageHeader
        title="Documentos"
        subtitle="Organiza apuntes, ejercicios, examenes y materiales por asignatura sin perder el contexto."
        action={
          <Button
            className="h-11 rounded-2xl px-5 font-bold shadow-primary"
            disabled={!selectedSubject || folder === "test"}
            onClick={() => openUploadDialog()}
            type="button"
          >
            <Upload className="size-4" />
            Subir PDFs
          </Button>
        }
      />

      {!isSupabaseConfigured ? (
        <ConfigState />
      ) : authError ? (
        <ErrorState message={authError} onRetry={() => window.location.reload()} />
      ) : authLoading ? (
        <LoadingState />
      ) : !user ? (
        <SignedOutState />
      ) : subjectsQuery.isError ? (
        <ErrorState
          message={subjectsQuery.error.message}
          onRetry={() => void subjectsQuery.refetch()}
        />
      ) : subjectsQuery.isLoading ? (
        <LoadingState />
      ) : subjects.length === 0 ? (
        <NoSubjectsState />
      ) : selectedSubjectNotFound ? (
        <MissingSubjectState onBack={clearSelectedSubject} />
      ) : selectedSubject ? (
        <div className="grid grid-cols-12 gap-5">
          <aside className="col-span-12 lg:col-span-3">
            <div className="rounded-3xl border border-border bg-card p-3 shadow-card">
              <div className="px-3 py-2">
                <p className="text-xs font-bold uppercase text-muted-foreground">Asignaturas</p>
                <p className="mt-1 text-sm font-semibold text-foreground">
                  Selecciona una biblioteca
                </p>
              </div>

              <div className="mt-2 space-y-1.5">
                {subjects.map((item) => {
                  const active = item.id === selectedSubject.id;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectSubject(item.id)}
                      className={cn(
                        "group flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition-all duration-200",
                        active
                          ? "bg-accent text-accent-foreground shadow-soft"
                          : "text-muted-foreground hover:bg-muted/70 hover:shadow-soft",
                      )}
                    >
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-2xl text-xs font-bold text-white transition-transform duration-200 group-hover:scale-105"
                        style={{ backgroundColor: item.color }}
                      >
                        {getSubjectCode(item.name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-foreground">
                          {item.name}
                        </span>
                        <span className="mt-1 block text-xs font-medium text-muted-foreground">
                          {item.progress}% progreso
                        </span>
                      </span>
                      <ChevronRight
                        className={cn(
                          "size-4 shrink-0 transition-transform duration-200",
                          active
                            ? "translate-x-0 text-primary"
                            : "text-muted-foreground group-hover:translate-x-0.5",
                        )}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          <section className="col-span-12 space-y-5 lg:col-span-9">
            <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-muted-foreground">
              <span>Documentos</span>
              <ChevronRight className="size-4" />
              <span className="text-foreground">{selectedSubject.name}</span>
              <ChevronRight className="size-4" />
              <span className="text-primary">{activeFolder.name}</span>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {folders.map((item) => {
                const active = item.key === folder;
                const count = documentsForType(documents, item.key).length;

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      if (item.soon) return;
                      setFolder(item.key);
                      setSearch("");
                      setFilter("all");
                    }}
                    disabled={item.soon}
                    className={cn(
                      "card-lift group relative min-h-40 overflow-hidden rounded-3xl border bg-card p-5 text-left shadow-soft transition-all duration-200",
                      active && !item.soon
                        ? "border-primary/25 ring-2 ring-primary/20"
                        : "border-border hover:border-primary/20",
                      item.soon && "cursor-default opacity-90",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="grid size-12 place-items-center rounded-2xl transition-transform duration-200 group-hover:scale-105"
                        style={{
                          backgroundColor: item.soon
                            ? "var(--color-muted)"
                            : withAlpha(selectedSubject.color, "18"),
                          color: item.soon
                            ? "var(--color-muted-foreground)"
                            : selectedSubject.color,
                        }}
                      >
                        <item.icon className="size-5" />
                      </div>

                      {item.soon ? (
                        <Badge className="rounded-full bg-primary-soft text-primary hover:bg-primary-soft">
                          <Lock className="mr-1 size-3" />
                          Pronto
                        </Badge>
                      ) : active ? (
                        <Badge className="rounded-full bg-success-soft text-success hover:bg-success-soft">
                          Activa
                        </Badge>
                      ) : null}
                    </div>

                    <div className="mt-5">
                      <h2 className="text-base font-bold text-foreground">{item.name}</h2>
                      <p className="mt-1 text-sm leading-5 text-muted-foreground">
                        {item.description}
                      </p>
                    </div>

                    <div className="mt-4 flex items-center justify-between text-xs font-semibold text-muted-foreground">
                      <span>{item.soon ? "Coming soon" : `${count} archivos`}</span>
                      {!item.soon ? (
                        <ChevronRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>

            <UploadPanel
              disabled={activeFolder.key === "test"}
              folder={activeFolder}
              onUpload={() => openUploadDialog(activeFolder.key)}
              subjectName={selectedSubject.name}
            />

            <div className="rounded-3xl border border-border bg-card p-5 shadow-card">
              <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className="text-xs font-bold uppercase text-muted-foreground">
                    {activeFolder.name} - {selectedSubject.name}
                  </p>
                  <h2 className="mt-1 text-xl font-bold text-foreground">
                    {visibleDocuments.length} documentos encontrados
                  </h2>
                </div>

                <div className="flex w-full flex-col gap-3 lg:w-auto lg:min-w-[420px]">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Buscar por nombre, etiqueta o tema..."
                      className="h-11 rounded-2xl bg-background pl-10 font-medium shadow-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-muted-foreground">
                      <Filter className="size-3.5" />
                      Filtros
                    </span>
                    {filterChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={() => setFilter(chip.key)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs font-bold transition-colors",
                          filter === chip.key
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5">
                {folder === "test" ? (
                  <TestPlaceholder />
                ) : documentsQuery.isLoading ? (
                  <DocumentsLoadingState />
                ) : documentsQuery.isError ? (
                  <ErrorState
                    message={documentsQuery.error.message}
                    onRetry={() => void documentsQuery.refetch()}
                  />
                ) : visibleDocuments.length === 0 ? (
                  <EmptyFilesState
                    filter={filter}
                    onUpload={() => openUploadDialog(activeFolder.key)}
                    search={search}
                  />
                ) : (
                  <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-background">
                    {visibleDocuments.map((document) => (
                      <DocumentRow
                        document={document}
                        isDeleting={
                          deleteMutation.isPending && deleteMutation.variables?.id === document.id
                        }
                        key={document.id}
                        onDelete={handleDelete}
                        onEdit={openEditDialog}
                      />
                    ))}
                  </div>
                )}
              </div>

              {deleteMutation.isError ? (
                <Alert className="mt-4" variant="destructive">
                  <AlertTriangle className="size-4" />
                  <AlertTitle>No se pudo borrar el documento</AlertTitle>
                  <AlertDescription>{deleteMutation.error.message}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      <UploadDocumentDialog
        errors={uploadErrors}
        fileStates={uploadFileStates}
        isUploading={isUploadingBatch}
        notice={uploadNotice}
        onClose={closeUploadDialog}
        onFieldChange={updateUploadField}
        onSubmit={handleUploadSubmit}
        open={uploadOpen}
        summary={uploadSummary}
        values={uploadValues}
      />

      <DuplicateDocumentsDialog
        pendingUpload={pendingDuplicateUpload}
        onCancel={cancelDuplicateUpload}
        onReplace={replaceDuplicateUpload}
        onSkip={skipDuplicateUpload}
      />

      <EditDocumentDialog
        document={editingDocument}
        errors={editErrors}
        isSaving={updateMutation.isPending}
        onClose={closeEditDialog}
        onFieldChange={updateEditField}
        onSubmit={handleEditSubmit}
        values={editValues}
      />
    </AppLayout>
  );
}

function UploadPanel({
  disabled,
  folder,
  onUpload,
  subjectName,
}: {
  disabled: boolean;
  folder: FolderInfo;
  onUpload: () => void;
  subjectName: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-dashed border-primary/25 bg-card p-5 shadow-soft">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <div className="grid size-14 shrink-0 place-items-center rounded-3xl bg-primary-soft text-primary">
            <Upload className="size-6" />
          </div>
          <div>
            <p className="text-base font-bold text-foreground">Sube material a {folder.name}</p>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Selecciona varios PDFs a la vez. Los detalles como dificultad e importancia se editan
              despues desde cada documento.
            </p>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">{subjectName}</p>
          </div>
        </div>

        <Button
          className="h-11 rounded-2xl bg-background px-5 font-bold"
          disabled={disabled}
          onClick={onUpload}
          type="button"
          variant="outline"
        >
          <Archive className="size-4" />
          {disabled ? "Proximamente" : folder.uploadLabel}
        </Button>
      </div>
    </div>
  );
}

function UploadDocumentDialog({
  errors,
  fileStates,
  isUploading,
  notice,
  onClose,
  onFieldChange,
  onSubmit,
  open,
  summary,
  values,
}: {
  errors: UploadFormErrors;
  fileStates: UploadFileState[];
  isUploading: boolean;
  notice: string | null;
  onClose: () => void;
  onFieldChange: (field: keyof UploadFormValues, value: DocumentType | File[]) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  open: boolean;
  summary: UploadSummary;
  values: UploadFormValues;
}) {
  const uploadingCount = fileStates.filter((file) => file.status === "uploaded").length;

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => (nextOpen ? undefined : onClose())}>
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Subir PDFs</DialogTitle>
          <DialogDescription>
            Elige varios PDFs y se guardaran con titulo automatico a partir del nombre del archivo.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-5" onSubmit={onSubmit}>
          {errors.form ? (
            <Alert variant="destructive">
              <AlertTriangle className="size-4" />
              <AlertTitle>No se pudieron subir los documentos</AlertTitle>
              <AlertDescription>{errors.form}</AlertDescription>
            </Alert>
          ) : null}

          {notice ? (
            <Alert className="rounded-2xl border-warning/20 bg-warning-soft">
              <AlertTriangle className="size-4" />
              <AlertTitle>Archivos repetidos en la seleccion</AlertTitle>
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          ) : null}

          {summary ? (
            <Alert className="rounded-2xl border-primary/20 bg-primary/5">
              <CheckCircle2 className="size-4" />
              <AlertTitle>Subida finalizada</AlertTitle>
              <AlertDescription>
                {summary.uploaded} subidos, {summary.replaced} reemplazados, {summary.skipped}{" "}
                omitidos y {summary.failed} fallidos.
                {summary.warnings.length > 0 ? (
                  <span className="mt-1 block">{summary.warnings.join(" ")}</span>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-2">
            <Label htmlFor="document-type">Categoria</Label>
            <select
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
              disabled={isUploading}
              id="document-type"
              onChange={(event) =>
                onFieldChange("document_type", event.target.value as DocumentType)
              }
              value={values.document_type}
            >
              <option value="notes">Apuntes</option>
              <option value="exercises">Ejercicios</option>
              <option value="exam">Examen</option>
            </select>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="document-files">Archivos PDF</Label>
            <Input
              accept="application/pdf,.pdf"
              disabled={isUploading}
              id="document-files"
              multiple
              onChange={(event) => onFieldChange("files", Array.from(event.target.files ?? []))}
              type="file"
            />
            <FieldError message={errors.files} />
            <p className="text-xs font-medium text-muted-foreground">
              {values.files.length === 0
                ? "Selecciona uno o varios PDFs."
                : `${values.files.length} archivos seleccionados.`}
            </p>
          </div>

          {fileStates.length > 0 ? (
            <div className="rounded-2xl border border-border bg-background p-3">
              <div className="mb-3 flex items-center justify-between gap-3 text-xs font-bold text-muted-foreground">
                <span>Estado por archivo</span>
                {isUploading ? (
                  <span>
                    Subiendo {uploadingCount} de {fileStates.length}
                  </span>
                ) : null}
              </div>
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {fileStates.map((file) => (
                  <FileUploadStatusRow file={file} key={file.id} />
                ))}
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button disabled={isUploading} onClick={onClose} type="button" variant="outline">
              Cerrar
            </Button>
            <Button disabled={isUploading || values.files.length === 0} type="submit">
              {isUploading ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Upload className="size-4" />
              )}
              Subir documentos
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DuplicateDocumentsDialog({
  onCancel,
  onReplace,
  onSkip,
  pendingUpload,
}: {
  onCancel: () => void;
  onReplace: () => void;
  onSkip: () => void;
  pendingUpload: PendingDuplicateUpload | null;
}) {
  const duplicateNames = pendingUpload?.duplicates.map((item) => item.file.name) ?? [];

  return (
    <Dialog
      open={Boolean(pendingUpload)}
      onOpenChange={(nextOpen) => (nextOpen ? undefined : onCancel())}
    >
      <DialogContent className="rounded-3xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Archivos ya existentes</DialogTitle>
          <DialogDescription>
            Algunos PDFs ya estan subidos en esta asignatura y categoria. Puedes omitirlos o
            reemplazar los archivos existentes conservando sus detalles.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-2xl border border-border bg-background p-4">
          <p className="text-sm font-semibold text-foreground">
            Ya existen {duplicateNames.length} archivos con el mismo nombre:
          </p>
          <ul className="mt-3 max-h-48 space-y-2 overflow-y-auto text-sm text-muted-foreground">
            {duplicateNames.map((name) => (
              <li className="truncate rounded-xl bg-card px-3 py-2 font-medium" key={name}>
                {name}
              </li>
            ))}
          </ul>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button onClick={onCancel} type="button" variant="outline">
            Cancelar subida
          </Button>
          <Button onClick={onSkip} type="button" variant="secondary">
            Omitir duplicados
          </Button>
          <Button onClick={onReplace} type="button">
            Reemplazar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FileUploadStatusRow({ file }: { file: UploadFileState }) {
  const statusLabel: Record<UploadStatus, string> = {
    error: "Error",
    pending: "Pendiente",
    replaced: "Reemplazado",
    skipped: "Omitido",
    uploading: "Subiendo",
    uploaded: "Subido",
  };

  return (
    <div className="flex items-start gap-3 rounded-xl bg-card px-3 py-2 text-sm">
      <span className="mt-0.5 shrink-0 text-muted-foreground">
        {file.status === "uploaded" ? (
          <CheckCircle2 className="size-4 text-success" />
        ) : file.status === "replaced" ? (
          <CheckCircle2 className="size-4 text-success" />
        ) : file.status === "skipped" ? (
          <XCircle className="size-4 text-muted-foreground" />
        ) : file.status === "error" ? (
          <XCircle className="size-4 text-destructive" />
        ) : file.status === "uploading" ? (
          <Loader2 className="size-4 animate-spin text-primary" />
        ) : (
          <FileText className="size-4" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-foreground">{file.name}</span>
        <span className="block text-xs font-medium text-muted-foreground">
          {file.error ?? statusLabel[file.status]}
        </span>
      </span>
    </div>
  );
}

function EditDocumentDialog({
  document,
  errors,
  isSaving,
  onClose,
  onFieldChange,
  onSubmit,
  values,
}: {
  document: StudyDocument | null;
  errors: EditFormErrors;
  isSaving: boolean;
  onClose: () => void;
  onFieldChange: (field: keyof EditFormValues, value: string | boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  values: EditFormValues | null;
}) {
  return (
    <Dialog
      open={Boolean(document && values)}
      onOpenChange={(nextOpen) => (nextOpen ? undefined : onClose())}
    >
      <DialogContent className="max-h-[92vh] overflow-y-auto rounded-3xl sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Editar detalles</DialogTitle>
          <DialogDescription>
            Estos datos ayudaran mas adelante a priorizar PDFs en el planificador de estudio.
          </DialogDescription>
        </DialogHeader>

        {values ? (
          <form className="space-y-5" onSubmit={onSubmit}>
            {errors.form ? (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" />
                <AlertTitle>No se pudieron guardar los detalles</AlertTitle>
                <AlertDescription>{errors.form}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-2">
              <Label htmlFor="edit-title">Titulo</Label>
              <Input
                id="edit-title"
                onChange={(event) => onFieldChange("title", event.target.value)}
                value={values.title}
              />
              <FieldError message={errors.title} />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="edit-type">Tipo</Label>
                <select
                  className="h-10 rounded-md border border-input bg-background px-3 text-sm font-medium text-foreground shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  id="edit-type"
                  onChange={(event) =>
                    onFieldChange("document_type", event.target.value as DocumentType)
                  }
                  value={values.document_type}
                >
                  <option value="notes">Apuntes</option>
                  <option value="exercises">Ejercicios</option>
                  <option value="exam">Examen</option>
                </select>
              </div>

              <div className="grid gap-2">
                <Label htmlFor="edit-difficulty">Dificultad</Label>
                <Input
                  id="edit-difficulty"
                  max={5}
                  min={1}
                  onChange={(event) => onFieldChange("difficulty", event.target.value)}
                  type="number"
                  value={values.difficulty}
                />
                <FieldError message={errors.difficulty} />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="edit-importance">Importancia profesor</Label>
                <Input
                  id="edit-importance"
                  max={5}
                  min={1}
                  onChange={(event) => onFieldChange("professor_importance", event.target.value)}
                  type="number"
                  value={values.professor_importance}
                />
                <FieldError message={errors.professor_importance} />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="edit-pages">Paginas</Label>
                <Input
                  id="edit-pages"
                  min={1}
                  onChange={(event) => onFieldChange("page_count", event.target.value)}
                  type="number"
                  value={values.page_count}
                />
                <FieldError message={errors.page_count} />
              </div>

              <div className="grid gap-2">
                <Label htmlFor="edit-exercises">Ejercicios</Label>
                <Input
                  id="edit-exercises"
                  min={0}
                  onChange={(event) => onFieldChange("exercise_count", event.target.value)}
                  type="number"
                  value={values.exercise_count}
                />
                <FieldError message={errors.exercise_count} />
              </div>
            </div>

            <label className="flex items-center gap-3 rounded-2xl border border-border bg-background px-4 py-3 text-sm font-semibold text-foreground">
              <input
                checked={values.is_exam_relevant}
                className="size-4"
                onChange={(event) => onFieldChange("is_exam_relevant", event.target.checked)}
                type="checkbox"
              />
              Importante para examen
            </label>

            <div className="grid gap-2">
              <Label htmlFor="edit-notes">Notas internas</Label>
              <textarea
                className="min-h-24 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm outline-none focus-visible:ring-1 focus-visible:ring-ring"
                id="edit-notes"
                onChange={(event) => onFieldChange("student_notes", event.target.value)}
                placeholder="El profesor dijo que esto entra seguro..."
                value={values.student_notes}
              />
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button disabled={isSaving} onClick={onClose} type="button" variant="outline">
                Cancelar
              </Button>
              <Button disabled={isSaving} type="submit">
                {isSaving ? <Loader2 className="size-4 animate-spin" /> : null}
                Guardar detalles
              </Button>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function DocumentRow({
  document,
  isDeleting,
  onDelete,
  onEdit,
}: {
  document: StudyDocument;
  isDeleting: boolean;
  onDelete: (document: StudyDocument) => void;
  onEdit: (document: StudyDocument) => void;
}) {
  const hasDetails =
    document.difficulty ||
    document.professor_importance ||
    document.is_exam_relevant ||
    document.page_count ||
    document.exercise_count !== null ||
    document.student_notes;

  return (
    <div className="group flex w-full items-center gap-4 px-4 py-4 text-left transition-colors hover:bg-muted/70">
      <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary transition-transform duration-200 group-hover:scale-105">
        <FileText className="size-5" />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
          <p className="truncate text-sm font-bold text-foreground">{document.title}</p>
          <Badge variant="outline" className="w-fit rounded-full bg-card text-[10px] uppercase">
            {documentTypeLabels[document.document_type]}
          </Badge>
          {document.is_exam_relevant ? (
            <Badge className="w-fit rounded-full bg-destructive-soft text-destructive hover:bg-destructive-soft">
              Importante
            </Badge>
          ) : null}
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="size-3.5" />
            {formatDate(document.uploaded_at)}
          </span>
          <span>PDF</span>
          <span>{formatFileSize(document.file_size)}</span>
          {document.page_count ? <span>{document.page_count} paginas</span> : null}
          {document.difficulty ? <span>Dificultad {document.difficulty}/5</span> : null}
          {document.professor_importance ? (
            <span>Importancia profesor {document.professor_importance}/5</span>
          ) : null}
          {document.exercise_count !== null ? (
            <span>{document.exercise_count} ejercicios</span>
          ) : null}
          {!hasDetails ? <span>Sin detalles anadidos</span> : null}
        </div>
        <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
          {document.file_name}
        </p>
        {document.student_notes ? (
          <p className="mt-2 line-clamp-2 text-xs font-medium text-muted-foreground">
            {document.student_notes}
          </p>
        ) : null}
      </div>

      <div className="flex shrink-0 gap-1">
        <Button
          aria-label={`Editar ${document.title}`}
          onClick={() => onEdit(document)}
          size="icon"
          type="button"
          variant="ghost"
        >
          <Edit3 className="size-4" />
        </Button>
        <Button
          aria-label={`Borrar ${document.title}`}
          disabled={isDeleting}
          onClick={() => onDelete(document)}
          size="icon"
          type="button"
          variant="ghost"
        >
          {isDeleting ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
        </Button>
      </div>
    </div>
  );
}

function ConfigState() {
  return (
    <Alert className="rounded-3xl border-primary/20 bg-primary/5">
      <AlertTriangle className="size-4" />
      <AlertTitle>Supabase no esta configurado</AlertTitle>
      <AlertDescription>
        Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local y reinicia Vite.
      </AlertDescription>
    </Alert>
  );
}

function SignedOutState() {
  return (
    <Card className="rounded-3xl border-dashed border-border bg-card/80 shadow-card">
      <CardContent className="flex min-h-[320px] flex-col items-center justify-center p-8 text-center">
        <div className="grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary">
          <BookOpen className="size-8" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-foreground">
          Inicia sesion para gestionar tus documentos
        </h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Tus PDFs se guardan por usuario y asignatura en Supabase Storage.
        </p>
        <Button asChild className="mt-6 rounded-xl">
          <Link to="/login">Iniciar sesion</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function NoSubjectsState() {
  return (
    <Card className="rounded-3xl border-dashed border-border bg-card/80 shadow-card">
      <CardContent className="flex min-h-[320px] flex-col items-center justify-center p-8 text-center">
        <div className="grid size-16 place-items-center rounded-3xl bg-success-soft text-success">
          <BookOpen className="size-8" />
        </div>
        <h2 className="mt-5 text-xl font-bold text-foreground">
          Primero crea una asignatura para subir documentos
        </h2>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          Cada PDF debe estar asociado a una asignatura real de tu usuario.
        </p>
        <Button asChild className="mt-6 rounded-xl">
          <Link to="/asignaturas">
            <Plus className="size-4" />
            Crear asignatura
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

function MissingSubjectState({ onBack }: { onBack: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="size-4" />
      <AlertTitle>Asignatura no encontrada</AlertTitle>
      <AlertDescription className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>La asignatura seleccionada no existe o no pertenece a tu usuario.</span>
        <Button onClick={onBack} size="sm" type="button" variant="outline">
          Ver mis asignaturas
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert variant="destructive">
      <AlertTriangle className="size-4" />
      <AlertTitle>No se pudieron cargar los documentos</AlertTitle>
      <AlertDescription className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <span>{message}</span>
        <Button onClick={onRetry} size="sm" type="button" variant="outline">
          <RefreshCw className="size-3.5" />
          Reintentar
        </Button>
      </AlertDescription>
    </Alert>
  );
}

function LoadingState() {
  return (
    <div className="grid grid-cols-12 gap-5">
      <aside className="col-span-12 lg:col-span-3">
        <div className="rounded-3xl border border-border bg-card p-4 shadow-card">
          <div className="h-4 w-28 animate-pulse rounded-full bg-muted" />
          <div className="mt-5 space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div className="flex items-center gap-3" key={index}>
                <div className="size-10 animate-pulse rounded-2xl bg-muted" />
                <div className="h-4 flex-1 animate-pulse rounded-full bg-muted" />
              </div>
            ))}
          </div>
        </div>
      </aside>
      <section className="col-span-12 space-y-5 lg:col-span-9">
        <DocumentsLoadingState />
      </section>
    </div>
  );
}

function DocumentsLoadingState() {
  return (
    <div className="space-y-3 rounded-3xl border border-border bg-card p-5 shadow-card">
      {Array.from({ length: 3 }).map((_, index) => (
        <div className="flex items-center gap-3" key={index}>
          <div className="size-11 animate-pulse rounded-2xl bg-muted" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-4 w-2/3 animate-pulse rounded-full bg-muted" />
            <div className="h-3 w-1/2 animate-pulse rounded-full bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

function EmptyFilesState({
  filter,
  onUpload,
  search,
}: {
  filter: FilterKey;
  onUpload: () => void;
  search: string;
}) {
  const hasFilters = search.trim().length > 0 || filter !== "all";

  return (
    <div className="rounded-3xl border border-dashed border-border bg-background px-6 py-12 text-center">
      <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-muted text-muted-foreground">
        <BookOpen className="size-7" />
      </div>
      <h3 className="mt-5 text-lg font-bold text-foreground">
        {hasFilters ? "No hay documentos con esos filtros" : "Esta carpeta esta lista para empezar"}
      </h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        {hasFilters
          ? "Prueba otra busqueda o cambia los chips de filtro para ver mas materiales."
          : "Sube PDFs en lote y edita sus detalles despues si hace falta."}
      </p>
      {!hasFilters ? (
        <Button
          className="mt-6 rounded-2xl font-bold shadow-primary"
          onClick={onUpload}
          type="button"
        >
          <Upload className="size-4" />
          Subir PDFs
        </Button>
      ) : null}
    </div>
  );
}

function TestPlaceholder() {
  return (
    <div className="relative overflow-hidden rounded-3xl border border-dashed border-primary/30 bg-background p-10 text-center">
      <div className="mx-auto grid size-16 place-items-center rounded-3xl bg-primary-soft text-primary">
        <ListChecks className="size-8" />
      </div>
      <h3 className="mt-5 text-xl font-bold text-foreground">Tipo test llega muy pronto</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
        Genera tests autoevaluables a partir de tus apuntes y practica con preguntas tipo examen.
        Esta funcion seguira marcada como futura hasta que conectemos logica real.
      </p>
      <Button className="mt-6 rounded-2xl font-bold shadow-primary" disabled>
        <Sparkles className="size-4" />
        Proximamente
      </Button>
    </div>
  );
}

function FieldError({ message }: { message?: string }) {
  if (!message) {
    return null;
  }

  return <p className="text-xs font-medium text-destructive">{message}</p>;
}

function parseUploadForm(
  values: UploadFormValues,
): { document_type: DocumentType; files: File[] } | { errors: UploadFormErrors } {
  const errors: UploadFormErrors = {};

  if (values.files.length === 0) {
    errors.files = "Selecciona al menos un PDF.";
  }

  const invalidFile = values.files.find((file) => !isPdf(file));

  if (invalidFile) {
    errors.files = `${invalidFile.name} no es un PDF valido.`;
  }

  if (values.document_type === "test") {
    errors.document_type = "Tipo test todavia esta desactivado.";
  }

  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  return {
    document_type: values.document_type,
    files: values.files,
  };
}

function parseEditForm(
  values: EditFormValues,
): { input: UpdateDocumentInput } | { errors: EditFormErrors } {
  const errors: EditFormErrors = {};
  const title = values.title.trim();
  const difficulty = values.difficulty.trim() === "" ? null : Number(values.difficulty);
  const professorImportance =
    values.professor_importance.trim() === "" ? null : Number(values.professor_importance);
  const pageCount = values.page_count.trim() === "" ? null : Number(values.page_count);
  const exerciseCount = values.exercise_count.trim() === "" ? null : Number(values.exercise_count);

  if (!title) {
    errors.title = "El titulo es obligatorio.";
  }

  if (values.document_type === "test") {
    errors.document_type = "Tipo test todavia esta desactivado.";
  }

  if (difficulty !== null && (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 5)) {
    errors.difficulty = "La dificultad debe estar entre 1 y 5.";
  }

  if (
    professorImportance !== null &&
    (!Number.isInteger(professorImportance) || professorImportance < 1 || professorImportance > 5)
  ) {
    errors.professor_importance = "La importancia debe estar entre 1 y 5.";
  }

  if (pageCount !== null && (!Number.isInteger(pageCount) || pageCount <= 0)) {
    errors.page_count = "Las paginas deben ser un numero mayor que 0.";
  }

  if (exerciseCount !== null && (!Number.isInteger(exerciseCount) || exerciseCount < 0)) {
    errors.exercise_count = "Los ejercicios no pueden ser negativos.";
  }

  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  return {
    input: {
      title,
      document_type: values.document_type,
      difficulty,
      professor_importance: professorImportance,
      is_exam_relevant: values.is_exam_relevant,
      page_count: pageCount,
      exercise_count: exerciseCount,
      student_notes: values.student_notes.trim() || null,
    },
  };
}

function updateFileStatus(
  files: UploadFileState[],
  index: number,
  status: UploadStatus,
  error?: string,
) {
  return files.map((file, currentIndex) =>
    currentIndex === index ? { ...file, status, error } : file,
  );
}

function dedupeSelectedFiles(files: File[]) {
  const seen = new Set<string>();
  const duplicateNames: string[] = [];
  const uniqueFiles: File[] = [];

  for (const file of files) {
    const normalized = normalizeFileName(file.name);

    if (seen.has(normalized)) {
      duplicateNames.push(file.name);
      continue;
    }

    seen.add(normalized);
    uniqueFiles.push(file);
  }

  return {
    duplicateNames,
    files: uniqueFiles,
  };
}

function documentsByNormalizedFileName(documents: StudyDocument[]) {
  return new Map(documents.map((document) => [normalizeFileName(document.file_name), document]));
}

function normalizeFileName(fileName: string) {
  return fileName.trim().toLowerCase();
}

function filterDocuments(documents: StudyDocument[], search: string, filter: FilterKey) {
  const normalizedSearch = search.trim().toLowerCase();

  return documents.filter((document) => {
    const matchesSearch =
      normalizedSearch.length === 0 ||
      document.title.toLowerCase().includes(normalizedSearch) ||
      document.file_name.toLowerCase().includes(normalizedSearch);

    const matchesFilter =
      filter === "all" ||
      filter === "pdf" ||
      (filter === "recent" && isRecent(document.uploaded_at));

    return matchesSearch && matchesFilter;
  });
}

function isPdf(file: File) {
  return file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
}

function isRecent(value: string) {
  const uploadedAt = new Date(value).getTime();
  const sevenDays = 7 * 24 * 60 * 60 * 1000;

  return Date.now() - uploadedAt <= sevenDays;
}

function getSubjectCode(name: string) {
  const words = name
    .split(/\s+/)
    .map((word) => word[0])
    .filter(Boolean);

  return words.slice(0, 2).join("").toUpperCase() || "AS";
}

function withAlpha(hexColor: string, alpha: string) {
  return /^#[0-9a-fA-F]{6}$/.test(hexColor) ? `${hexColor}${alpha}` : "var(--color-primary-soft)";
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

function formatFileSize(value: number | null) {
  if (!value) {
    return "Tamano sin definir";
  }

  if (value < 1024 * 1024) {
    return `${Math.round(value / 1024)} KB`;
  }

  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
