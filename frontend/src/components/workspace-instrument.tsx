"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Database,
  FileUp,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  ArtifactState,
  ArtifactType,
  ChatMessage,
  ChatSession,
  CitationRef,
  DocumentItem,
  ResearchArtifact,
  Workspace,
  readingRoomApi,
} from "@/lib/api";
import { ArtifactViewer } from "@/components/artifact-viewer";
import { ChatThread } from "@/components/ai-elements/chat";
import { PromptInput } from "@/components/ai-elements/prompt-input";
import { Suggestion } from "@/components/ai-elements/suggestion";
import { CatalogCard } from "@/components/catalog-card";
import { StudioPanel } from "@/components/studio-panel";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

function accessionFor(index: number): string {
  return `S-${String(index + 1).padStart(4, "0")}`;
}

export function WorkspaceInstrument({ initialWorkspaceId }: { initialWorkspaceId?: string }) {
  const [libraryWidth, setLibraryWidth] = React.useState(280);
  const [studioWidth, setStudioWidth] = React.useState(280);
  const [showLibrary, setShowLibrary] = React.useState(true);
  const [showStudio, setShowStudio] = React.useState(true);
  const resizeRef = React.useRef<{
    side: "library" | "studio";
    startX: number;
    startWidth: number;
  } | null>(null);

  const [workspaces, setWorkspaces] = React.useState<Workspace[]>([]);
  const [workspace, setWorkspace] = React.useState<Workspace | null>(null);
  const [documents, setDocuments] = React.useState<DocumentItem[]>([]);
  const [documentSearch, setDocumentSearch] = React.useState("");
  const [selectedDocIds, setSelectedDocIds] = React.useState<string[]>([]);
  const [sessions, setSessions] = React.useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [artifacts, setArtifacts] = React.useState<ResearchArtifact[]>([]);
  const [activeArtifact, setActiveArtifact] = React.useState<ResearchArtifact | null>(null);
  const [generatingArtifactType, setGeneratingArtifactType] = React.useState<ArtifactType | null>(null);

  const [hoveredCitation, setHoveredCitation] = React.useState<CitationRef | null>(null);
  const [pinnedCitation, setPinnedCitation] = React.useState<CitationRef | null>(null);
  const [openDocId, setOpenDocId] = React.useState<string | null>(null);
  const [specimens, setSpecimens] = React.useState<Record<string, string>>({});
  const [specimenLoadingId, setSpecimenLoadingId] = React.useState<string | null>(null);
  const [quotedExcerpt, setQuotedExcerpt] = React.useState<string | null>(null);

  const [question, setQuestion] = React.useState("");
  const [mode, setMode] = React.useState<"qa" | "compare">("qa");
  const [uploading, setUploading] = React.useState(false);
  const [querying, setQuerying] = React.useState(false);
  const [booting, setBooting] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [workspaceDialogOpen, setWorkspaceDialogOpen] = React.useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = React.useState("");
  const [creatingWorkspace, setCreatingWorkspace] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  function resizePanel(event: React.PointerEvent<HTMLDivElement>) {
    const resize = resizeRef.current;
    if (!resize) return;
    const delta = event.clientX - resize.startX;
    const nextWidth = resize.side === "library"
      ? resize.startWidth + delta
      : resize.startWidth - delta;
    const width = Math.min(480, Math.max(220, nextWidth));
    if (resize.side === "library") setLibraryWidth(width);
    else setStudioWidth(width);
  }

  function finishResize(event: React.PointerEvent<HTMLDivElement>) {
    resizeRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function adjustPanelWidth(side: "library" | "studio", amount: number) {
    const update = side === "library" ? setLibraryWidth : setStudioWidth;
    update((width) => Math.min(480, Math.max(220, width + amount)));
  }

  const loadWorkspaceData = React.useCallback(async (wsId: string) => {
    const [docs, sessList] = await Promise.all([
      readingRoomApi.listDocuments(wsId),
      readingRoomApi.listSessions(wsId),
    ]);
    setDocuments(docs);
    setSessions(sessList);
    setArtifacts([]);
    setActiveArtifact(null);
    setSelectedDocIds([]);
    setHoveredCitation(null);
    setPinnedCitation(null);
    setOpenDocId(null);

    const artifactList = await readingRoomApi.listArtifacts(wsId);
    setArtifacts(artifactList);

    if (sessList.length > 0) {
      setActiveSessionId(sessList[0].id);
      const msgs = await readingRoomApi.listSessionMessages(wsId, sessList[0].id);
      setMessages(msgs);
    } else {
      setActiveSessionId(null);
      setMessages([]);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      setBooting(true);
      setError(null);
      try {
        const wsList = await readingRoomApi.listWorkspaces();
        if (cancelled) return;
        setWorkspaces(wsList);
        const target =
          (initialWorkspaceId && wsList.find((ws) => ws.id === initialWorkspaceId)) || wsList[0];
        setWorkspace(target);
        if (target) {
          await loadWorkspaceData(target.id);
        } else {
          setDocuments([]);
          setSessions([]);
          setMessages([]);
          setArtifacts([]);
          setActiveArtifact(null);
          setActiveSessionId(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "The catalogue could not be opened.");
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    }
    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [initialWorkspaceId, loadWorkspaceData]);

  const hasPendingDocs = documents.some((doc) => doc.status === "pending" || doc.status === "processing");

  React.useEffect(() => {
    if (!workspace || !hasPendingDocs) return;
    const timer = window.setInterval(() => {
      readingRoomApi
        .listDocuments(workspace.id)
        .then(setDocuments)
        .catch((err) => {
          setError(err instanceof Error ? err.message : "Document status could not be refreshed.");
        });
    }, 2000);
    return () => window.clearInterval(timer);
  }, [workspace, hasPendingDocs]);

  const orderedDocuments = React.useMemo(
    () =>
      [...documents].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      ),
    [documents]
  );
  const visibleDocuments = React.useMemo(() => {
    const query = documentSearch.trim().toLocaleLowerCase();
    if (!query) return orderedDocuments;
    return orderedDocuments.filter((doc) =>
      doc.original_filename.toLocaleLowerCase().includes(query)
    );
  }, [documentSearch, orderedDocuments]);

  const accessionMap = React.useMemo(() => {
    const map = new Map<string, string>();
    orderedDocuments.forEach((doc, index) => map.set(doc.id, accessionFor(index)));
    return map;
  }, [orderedDocuments]);

  const latestAssistant = React.useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") return messages[i];
    }
    return null;
  }, [messages]);

  const matchedIndices = React.useMemo(() => {
    if (!latestAssistant || latestAssistant.abstained || latestAssistant.confidence === "low") {
      return [];
    }
    const ids = new Set(latestAssistant.citations.map((citation) => citation.document_id));
    return orderedDocuments
      .map((doc, index) => (ids.has(doc.id) ? index : -1))
      .filter((index) => index >= 0);
  }, [latestAssistant, orderedDocuments]);

  const readyDocsCount = documents.filter((doc) => doc.status === "ready").length;
  const inspected = hoveredCitation || pinnedCitation;

  function pinCitation(citation: CitationRef) {
    setPinnedCitation((current) => (current?.chunk_id === citation.chunk_id ? null : citation));
  }

  async function handleCreateWorkspace() {
    const nextName = newWorkspaceName.trim();
    if (!nextName || creatingWorkspace) return;
    setCreatingWorkspace(true);
    setError(null);
    try {
      const created = await readingRoomApi.createWorkspace(nextName);
      setWorkspaces((prev) => [created, ...prev]);
      setWorkspace(created);
      setWorkspaceDialogOpen(false);
      setNewWorkspaceName("");
      setDocuments([]);
      setSessions([]);
      setMessages([]);
      setArtifacts([]);
      setActiveArtifact(null);
      setActiveSessionId(null);
      try {
        await loadWorkspaceData(created.id);
      } catch (err) {
        setError(
          err instanceof Error
            ? `Workspace created, but its data could not be loaded: ${err.message}`
            : "Workspace created, but its data could not be loaded."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The gathering could not be opened.");
    } finally {
      setCreatingWorkspace(false);
    }
  }

  async function handleUploadFiles(fileList: FileList | null) {
    if (!workspace || !fileList || fileList.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      for (const file of Array.from(fileList)) {
        const uploaded = await readingRoomApi.uploadDocument(workspace.id, file);
        setDocuments((prev) => [uploaded, ...prev]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The specimen could not be accessioned.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleDeleteDocument(doc: DocumentItem) {
    if (!workspace) return;
    try {
      await readingRoomApi.deleteDocument(workspace.id, doc.id);
      setDocuments((prev) => prev.filter((item) => item.id !== doc.id));
      setSelectedDocIds((prev) => prev.filter((id) => id !== doc.id));
      if (openDocId === doc.id) setOpenDocId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The holding could not be removed.");
    }
  }

  async function handlePull(doc: DocumentItem) {
    if (!workspace) return;
    if (openDocId === doc.id) {
      setOpenDocId(null);
      return;
    }
    setOpenDocId(doc.id);
    if (doc.id in specimens) return;
    setSpecimenLoadingId(doc.id);
    try {
      const text = await readingRoomApi.getDocumentSpecimen(workspace.id, doc.id);
      setSpecimens((prev) => ({ ...prev, [doc.id]: text }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The leaf could not be drawn.");
    } finally {
      setSpecimenLoadingId(null);
    }
  }

  async function handleSelectSession(sessionId: string | null) {
    if (!workspace) return;
    setActiveSessionId(sessionId);
    setPinnedCitation(null);
    setHoveredCitation(null);
    if (!sessionId) {
      setMessages([]);
      return;
    }
    try {
      const msgs = await readingRoomApi.listSessionMessages(workspace.id, sessionId);
      setMessages(msgs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The gathering could not be opened.");
    }
  }

  async function runQuery(
    promptText: string,
    queryMode: "qa" | "compare",
    scope: string[] | null = selectedDocIds
  ) {
    if (!workspace || querying || generatingArtifactType) return;
    const inscribed = promptText.trim();
    const quoted = quotedExcerpt?.trim();
    if (!inscribed && !quoted) return;

    const questionText = quoted
      ? inscribed
        ? `Quoted passage: "${quoted}"\n\n${inscribed}`
        : `Quoted passage: "${quoted}"`
      : inscribed;

    setQuerying(true);
    setError(null);
    try {
      const resp = await readingRoomApi.queryWorkspace(
        workspace.id,
        {
          question: questionText,
          sessionId: activeSessionId,
          mode: queryMode,
          documentIds: scope && scope.length > 0 ? scope : null,
        },
      );
      setActiveSessionId(resp.session.id);
      setSessions((prev) =>
        prev.some((session) => session.id === resp.session.id) ? prev : [resp.session, ...prev]
      );
      setMessages((prev) => [...prev, resp.user_message, resp.assistant_message]);
      setQuestion("");
      setQuotedExcerpt(null);
      setPinnedCitation(resp.assistant_message.citations[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The inquiry could not be set.");
    } finally {
      setQuerying(false);
    }
  }

  async function runArtifact(artifactType: ArtifactType) {
    if (!workspace || querying || generatingArtifactType) return;
    setGeneratingArtifactType(artifactType);
    setError(null);
    try {
      const response = await readingRoomApi.createArtifact(workspace.id, {
        artifactType,
        sessionId: activeSessionId,
        documentIds: selectedDocIds.length > 0 ? selectedDocIds : null,
      });
      setActiveSessionId(response.session.id);
      setSessions((previous) =>
        previous.some((session) => session.id === response.session.id)
          ? previous
          : [response.session, ...previous]
      );
      setMessages((previous) => [
        ...previous,
        response.user_message,
        response.assistant_message,
      ]);
      setArtifacts((previous) => [
        response.artifact,
        ...previous.filter((artifact) => artifact.id !== response.artifact.id),
      ]);
      setActiveArtifact(response.artifact);
      setPinnedCitation(response.assistant_message.citations[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The artifact could not be generated.");
    } finally {
      setGeneratingArtifactType(null);
    }
  }

  async function saveArtifactState(artifact: ResearchArtifact, state: ArtifactState) {
    if (!workspace) return;
    const updated = await readingRoomApi.updateArtifactState(workspace.id, artifact.id, state);
    setArtifacts((previous) => previous.map((item) => item.id === updated.id ? updated : item));
    setActiveArtifact((current) => current?.id === updated.id ? updated : current);
  }

  async function deleteArtifact(artifact: ResearchArtifact) {
    if (!workspace) return;
    if (!window.confirm(`Delete "${artifact.title}" and its saved progress?`)) return;
    try {
      await readingRoomApi.deleteArtifact(workspace.id, artifact.id);
      setArtifacts((previous) => previous.filter((item) => item.id !== artifact.id));
      setActiveArtifact((current) => current?.id === artifact.id ? null : current);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The artifact could not be deleted.");
    }
  }

  function widenSearch() {
    setSelectedDocIds([]);
    const lastUser = [...messages].reverse().find((message) => message.role === "user");
    if (!lastUser) return;
    void runQuery(lastUser.content, lastUser.mode, []);
  }

  return (
    <TooltipProvider>
      <div className="research-lab relative flex h-[100dvh] flex-col overflow-hidden bg-background text-foreground">
        <header className="relative z-20 flex min-h-[68px] shrink-0 items-center justify-between gap-3 border-b border-border bg-card/80 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3 sm:gap-5">
            <Link href="/" className="flex shrink-0 flex-col leading-none" aria-label="InferLek Research Lab home">
              <span className="font-serif text-sm font-semibold tracking-tight sm:text-base">InferLek</span>
              <span className="mt-1 text-[8px] font-medium uppercase tracking-[0.16em] text-muted-foreground sm:text-[9px]">
                Research Lab
              </span>
            </Link>
            <div className="hidden h-8 w-px bg-border sm:block" />
            <label className="flex min-w-0 items-center gap-2">
              <span className="hidden text-xs font-medium text-muted-foreground md:block">Workspace</span>
              <select
                aria-label="Active workspace"
                value={workspace?.id || ""}
                disabled={booting || workspaces.length === 0}
                onChange={(event) => {
                  const next = workspaces.find((item) => item.id === event.target.value);
                  if (!next) return;
                  setWorkspace(next);
                  void loadWorkspaceData(next.id);
                }}
                className="max-w-[min(48vw,16rem)] truncate rounded-xl border border-border bg-background px-3 py-2 text-sm font-medium text-foreground transition focus:border-accent disabled:opacity-60"
              >
                {workspaces.length === 0 && <option value="">No workspace yet</option>}
                {workspaces.map((item) => (
                  <option key={item.id} value={item.id} className="bg-card text-foreground">
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                setNewWorkspaceName(`Research ${workspaces.length + 1}`);
                setWorkspaceDialogOpen(true);
              }}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-border px-3 text-xs font-semibold transition hover:border-accent hover:bg-[var(--highlight-wash)]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New workspace</span>
              <span className="sm:hidden">New</span>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {!showLibrary && (
              <button
                type="button"
                onClick={() => setShowLibrary(true)}
                aria-label="Show source library"
                title="Show source library"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border text-muted-foreground transition hover:border-accent hover:text-foreground"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </button>
            )}
            {!showStudio && (
              <button
                type="button"
                onClick={() => setShowStudio(true)}
                aria-label="Show research studio"
                title="Show research studio"
                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border text-muted-foreground transition hover:border-accent hover:text-foreground"
              >
                <PanelRightOpen className="h-4 w-4" />
              </button>
            )}
            <ThemeToggle />
          </div>
        </header>

        {error && (
          <div role="alert" className="relative z-10 flex items-center justify-between gap-3 border-b border-[var(--danger)]/20 bg-[var(--danger)]/10 px-4 py-2.5 text-sm text-foreground sm:px-6">
            <span className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 text-[var(--danger)]" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded-lg p-1 text-muted-foreground transition hover:bg-background hover:text-foreground"
              aria-label="Dismiss error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div
          className={cn(
            "workspace-main-grid workspace-scroll relative z-10 grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[var(--workspace-columns)]",
            !showLibrary && "workspace-without-library",
            !showStudio && "workspace-without-studio",
            !showLibrary && !showStudio && "workspace-chat-only",
          )}
          style={{
            "--workspace-columns": [
              showLibrary ? `${libraryWidth}px 6px` : "",
              "minmax(0, 1fr)",
              showStudio ? `6px ${studioWidth}px` : "",
            ].filter(Boolean).join(" "),
          } as React.CSSProperties}
        >
          {showLibrary && <aside className="workspace-library-panel flex min-h-0 flex-col border-b border-border bg-card/30 xl:border-b-0 xl:border-r">
            <div className="flex items-center justify-between border-b border-border px-4 py-4">
              <div>
                <h2 className="text-sm font-semibold text-foreground">Source library</h2>
                <p className="mt-1 text-xs text-muted-foreground">Documents in this workspace</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[var(--success)]/10 px-2.5 py-1 text-[10px] font-semibold text-[var(--success)]">
                  {readyDocsCount} ready
                </span>
                <button
                  type="button"
                  onClick={() => setShowLibrary(false)}
                  aria-label="Hide source library"
                  title="Hide source library"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-secondary hover:text-foreground"
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 border-b border-border p-3">
              <div className="rounded-xl border border-border bg-card px-3 py-3">
                <p className="text-[11px] font-medium text-muted-foreground">Sources</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                  {documents.length}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-card px-3 py-3">
                <p className="text-[11px] font-medium text-muted-foreground">In latest answer</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                  {matchedIndices.length}
                </p>
              </div>
            </div>

            <div className="space-y-2 border-b border-border p-3">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".pdf,.docx,.pptx,.txt,.md,.markdown,.csv,.xlsx,.png,.jpg,.jpeg,.webp,.tif,.tiff"
                onChange={(event) => handleUploadFiles(event.target.files)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading || !workspace}
                onClick={() => fileInputRef.current?.click()}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-accent px-3 text-sm font-semibold text-accent-foreground shadow-sm shadow-accent/15 transition hover:-translate-y-0.5 hover:shadow-accent/25 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <FileUp className="h-4 w-4" />
                {uploading ? "Uploading sources…" : "Add source documents"}
              </button>
              <label className="flex h-9 items-center gap-2 rounded-xl border border-border bg-background px-3 text-muted-foreground focus-within:border-accent">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <input
                  type="search"
                  value={documentSearch}
                  onChange={(event) => setDocumentSearch(event.target.value)}
                  placeholder="Find a source"
                  aria-label="Search source documents"
                  className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-muted-foreground focus:outline-none"
                />
              </label>
            </div>

            <div className="workspace-scroll flex-1 space-y-2.5 overflow-y-auto p-3">
              {booting ? (
                <div className="space-y-2" aria-label="Loading workspace sources">
                  {[0, 1, 2].map((item) => (
                    <div key={item} className="rounded-2xl border border-border bg-card p-4">
                      <div className="h-3 w-2/3 animate-pulse rounded bg-secondary" />
                      <div className="mt-3 h-2.5 w-1/2 animate-pulse rounded bg-secondary" />
                    </div>
                  ))}
                </div>
              ) : orderedDocuments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center">
                  <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-secondary text-accent">
                    <FileUp className="h-4 w-4" />
                  </span>
                  <p className="mt-3 text-sm font-semibold text-foreground">Start with a source</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    Add research papers, reports, or notes to ground your work in evidence.
                  </p>
                </div>
              ) : visibleDocuments.length === 0 ? (
                <p className="px-2 py-4 text-center text-xs text-muted-foreground">
                  No documents match “{documentSearch}”.
                </p>
              ) : (
                visibleDocuments.map((doc) => (
                  <CatalogCard
                    key={doc.id}
                    doc={doc}
                    sourceLabel={accessionMap.get(doc.id) || "S-0000"}
                    highlighted={inspected?.document_id === doc.id}
                    scoped={selectedDocIds.includes(doc.id)}
                    open={openDocId === doc.id}
                    previewText={specimens[doc.id] ?? null}
                    previewLoading={specimenLoadingId === doc.id}
                    onToggleScope={() =>
                      setSelectedDocIds((prev) =>
                        prev.includes(doc.id) ? prev.filter((id) => id !== doc.id) : [...prev, doc.id]
                      )
                    }
                    onPull={() => void handlePull(doc)}
                    onDelete={() => void handleDeleteDocument(doc)}
                    onSendQuote={setQuotedExcerpt}
                  />
                ))
              )}
            </div>
          </aside>}

          {showLibrary && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize evidence library"
              tabIndex={0}
              onPointerDown={(event) => {
                resizeRef.current = { side: "library", startX: event.clientX, startWidth: libraryWidth };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={resizePanel}
              onPointerUp={finishResize}
              onPointerCancel={finishResize}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") adjustPanelWidth("library", -16);
                if (event.key === "ArrowRight") adjustPanelWidth("library", 16);
              }}
              className="hidden cursor-col-resize items-center justify-center bg-border/30 hover:bg-accent/30 focus:outline-none focus:ring-1 focus:ring-accent xl:flex touch-none"
            />
          )}

          <main className="workspace-chat-panel flex min-h-0 flex-col bg-background">
            <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 md:px-6">
              <div>
                <h2 className="truncate text-sm font-semibold text-foreground">
                  {workspace?.name || "Your research workspace"}
                </h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Ask questions and trace findings back to their sources
                </p>
              </div>
              <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                <Database className="h-3.5 w-3.5 text-accent" />
                {selectedDocIds.length > 0
                  ? `${selectedDocIds.length} source${selectedDocIds.length === 1 ? "" : "s"} selected`
                  : "All workspace sources"}
              </span>
            </div>

            {messages.length === 0 ? (
              <div className="workspace-scroll flex flex-1 items-center overflow-y-auto px-4 py-8 md:px-6">
                <div className="mx-auto w-full max-w-2xl">
                  <span className="inline-flex items-center gap-2 rounded-full border border-accent/20 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent">
                    <Sparkles className="h-3.5 w-3.5" />
                    {workspace ? "Your research, in context" : "A workspace for careful research"}
                  </span>
                  <h3 className="mt-5 text-3xl font-semibold leading-tight tracking-[-0.04em] text-foreground sm:text-4xl">
                    {workspace ? "What would you like to understand?" : "Create a workspace to begin."}
                  </h3>
                  <p className="mt-3 max-w-[58ch] text-sm leading-7 text-muted-foreground sm:text-base">
                    {workspace
                      ? "Add source material to the library, then ask a question or compare documents. Answers are paired with citations so you can inspect the supporting passages."
                      : "Keep source material together, investigate across documents, and build useful outputs from the evidence you collect."}
                  </p>
                  {!workspace && (
                    <button
                      type="button"
                      onClick={() => {
                        setNewWorkspaceName(`Research ${workspaces.length + 1}`);
                        setWorkspaceDialogOpen(true);
                      }}
                      className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition hover:-translate-y-0.5"
                    >
                      <Plus className="h-4 w-4" />
                      Create workspace
                    </button>
                  )}
                  {readyDocsCount > 0 && (
                    <div className="mt-7 flex flex-wrap items-start gap-2">
                      <Suggestion
                        label="How does hybrid retrieval reduce numerical error?"
                        onSelect={(text) => void runQuery(text, mode)}
                      />
                      <Suggestion
                        label="What must the assistant do when evidence is missing?"
                        onSelect={(text) => void runQuery(text, mode)}
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <ChatThread
                messages={messages}
                sourceLabelMap={accessionMap}
                pinnedCitation={pinnedCitation}
                hoveredCitation={hoveredCitation}
                onHoverCitation={setHoveredCitation}
                onPinCitation={pinCitation}
                onWidenSearch={widenSearch}
              />
            )}

            <div className="border-t border-border px-4 py-2 md:px-6">
              <PromptInput
                value={question}
                onChange={setQuestion}
                onSubmit={(event) => {
                  event.preventDefault();
                  void runQuery(question, mode);
                }}
                onAttachClick={() => fileInputRef.current?.click()}
                quotedExcerpt={quotedExcerpt}
                onClearQuote={() => setQuotedExcerpt(null)}
                mode={mode}
                onModeChange={setMode}
                disabled={querying || generatingArtifactType !== null || readyDocsCount === 0}
                loading={querying || generatingArtifactType !== null}
                placeholder={
                  readyDocsCount === 0
                    ? "Add a source document to begin…"
                    : "Ask a question about your sources…"
                }
              />
            </div>
          </main>

          {showStudio && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize artifact studio"
              tabIndex={0}
              onPointerDown={(event) => {
                resizeRef.current = { side: "studio", startX: event.clientX, startWidth: studioWidth };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={resizePanel}
              onPointerUp={finishResize}
              onPointerCancel={finishResize}
              onKeyDown={(event) => {
                if (event.key === "ArrowLeft") adjustPanelWidth("studio", 16);
                if (event.key === "ArrowRight") adjustPanelWidth("studio", -16);
              }}
              className="hidden cursor-col-resize items-center justify-center bg-border/30 hover:bg-accent/30 focus:outline-none focus:ring-1 focus:ring-accent xl:flex touch-none"
            />
          )}
          {showStudio && (
            <StudioPanel
              disabled={querying || generatingArtifactType !== null || readyDocsCount === 0}
              generatingArtifactType={generatingArtifactType}
              artifacts={artifacts}
              sessions={sessions}
              activeSessionId={activeSessionId}
              onSelectSession={(sessionId) => void handleSelectSession(sessionId)}
              onGenerateArtifact={(artifactType) => void runArtifact(artifactType)}
              onOpenArtifact={setActiveArtifact}
              onDeleteArtifact={(artifact) => void deleteArtifact(artifact)}
              onClose={() => setShowStudio(false)}
            />
          )}
        </div>

        {activeArtifact && (
          <ArtifactViewer
            artifact={activeArtifact}
            onClose={() => setActiveArtifact(null)}
            onSaveState={(state) => saveArtifactState(activeArtifact, state)}
          />
        )}

        {workspaceDialogOpen && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !creatingWorkspace) {
                setWorkspaceDialogOpen(false);
              }
            }}
          >
            <form
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-workspace-title"
              onSubmit={(event) => {
                event.preventDefault();
                void handleCreateWorkspace();
              }}
              className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-[var(--shadow-card)]"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-accent">
                    New project
                  </p>
                  <h2 id="create-workspace-title" className="mt-2 text-xl font-semibold tracking-tight">
                    Create a workspace
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    Give this collection of sources a name. You can rename it later.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setWorkspaceDialogOpen(false)}
                  disabled={creatingWorkspace}
                  aria-label="Close dialog"
                  className="rounded-lg p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <label htmlFor="workspace-name" className="mt-5 block text-xs font-medium text-foreground">
                Workspace name
              </label>
              <input
                id="workspace-name"
                autoFocus
                required
                maxLength={100}
                value={newWorkspaceName}
                onChange={(event) => setNewWorkspaceName(event.target.value)}
                placeholder="e.g. Climate policy review"
                className="mt-2 h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-accent focus:outline-none"
              />
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={creatingWorkspace}
                  onClick={() => setWorkspaceDialogOpen(false)}
                  className="h-10 rounded-xl border border-border px-4 text-sm font-medium transition hover:bg-secondary disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newWorkspaceName.trim() || creatingWorkspace}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {creatingWorkspace ? "Creating…" : "Create workspace"}
                  {!creatingWorkspace && <Plus className="h-4 w-4" />}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </TooltipProvider>
  );
}
