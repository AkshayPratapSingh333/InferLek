export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api/v1";

export interface Workspace {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  document_count: number;
  storage_bytes: number;
  created_at: string;
  updated_at: string;
}

export interface HealthStatus {
  status: "ok" | "degraded";
  app: string;
  database: "connected" | "error";
  vector_db: string;
  pinecone_configured: boolean;
  pinecone_index: string;
  gemini_configured: boolean;
  ingestion_mode: "inline" | "celery";
}

export interface DocumentItem {
  id: string;
  workspace_id: string;
  version_id: string;
  original_filename: string;
  mime_type: string;
  file_type: string;
  file_size_bytes: number;
  status: "pending" | "processing" | "ready" | "failed";
  error_message: string | null;
  page_count: number;
  chunk_count: number;
  ocr_used: boolean;
  created_at: string;
  updated_at: string;
}

export interface DocumentChunkItem {
  id: string;
  document_id: string;
  chunk_index: number;
  page_number: number | null;
  slide_number: number | null;
  heading: string | null;
  section_path: string | null;
  block_type: string;
  extraction_method: string;
  content: string;
}

export interface CitationRef {
  citation_id: string;
  chunk_id: string;
  document_id: string;
  document_name: string;
  page_number: number | null;
  slide_number: number | null;
  heading: string | null;
  section_path: string | null;
  extraction_method: string;
  excerpt: string;
  score: number;
}

export interface ClaimItem {
  text: string;
  citation_ids: string[];
  supported: boolean;
}

export interface ContradictionItem {
  topic: string;
  perspectives: string[];
  citation_ids: string[];
}

export interface VerificationSummary {
  cited_count: number;
  resolved_citations: number;
  dropped_invalid_citations: string[];
  claim_count: number;
  supported_claim_count: number;
  citation_coverage: number;
  top_retrieval_score: number;
  evidence_sufficient: boolean;
}

export interface ChatMessage {
  id: string;
  session_id: string;
  role: "user" | "assistant";
  content: string;
  mode: "qa" | "compare";
  confidence: string | null;
  abstained: boolean;
  abstention_reason: string | null;
  citations: CitationRef[];
  claims: ClaimItem[];
  contradictions: ContradictionItem[];
  verification: VerificationSummary;
  model_used: string | null;
  latency_ms: number | null;
  created_at: string;
}

export interface ChatSession {
  id: string;
  workspace_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface QueryResponse {
  session: ChatSession;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

export type ArtifactType =
  | "mindmap"
  | "quiz"
  | "flashcards"
  | "slides"
  | "report"
  | "infographic"
  | "readme";

export interface MindMapPayload {
  title: string;
  nodes: {
    id: string;
    label: string;
    detail: string;
    parent_id: string | null;
    citation_ids: string[];
  }[];
}

export interface QuizPayload {
  title: string;
  questions: {
    id: string;
    question: string;
    options: string[];
    correct_answer_index: number;
    explanation: string;
    citation_ids: string[];
  }[];
}

export interface FlashcardsPayload {
  title: string;
  cards: {
    id: string;
    front: string;
    back: string;
    citation_ids: string[];
  }[];
}

export interface SlidesPayload {
  title: string;
  slides: {
    title: string;
    bullets: string[];
    speaker_notes: string;
    citation_ids: string[];
  }[];
}

export interface ReportPayload {
  title: string;
  abstract: string;
  sections: {
    heading: string;
    body: string;
    citation_ids: string[];
  }[];
}

export interface InfographicPayload {
  title: string;
  subtitle: string;
  metrics: {
    label: string;
    value: string;
    detail: string;
    citation_ids: string[];
  }[];
}

export interface ReadmePayload {
  title: string;
  summary: string;
  mermaid: string;
  citation_ids: string[];
}

export type ArtifactPayload =
  | MindMapPayload
  | QuizPayload
  | FlashcardsPayload
  | SlidesPayload
  | ReportPayload
  | InfographicPayload
  | ReadmePayload;

export interface ArtifactState {
  answers?: Record<string, number>;
  checked?: boolean;
  flashcardIndex?: number;
  revealed?: boolean;
  reviewedCardIds?: string[];
  slideIndex?: number;
}

interface ArtifactBase<T extends ArtifactType, P extends ArtifactPayload> {
  id: string;
  workspace_id: string;
  session_id: string | null;
  artifact_type: T;
  title: string;
  payload: P;
  citations: CitationRef[];
  source_document_ids: string[];
  state: ArtifactState;
  model_used: string | null;
  latency_ms: number | null;
  created_at: string;
  updated_at: string;
}

export type ResearchArtifact =
  | ArtifactBase<"mindmap", MindMapPayload>
  | ArtifactBase<"quiz", QuizPayload>
  | ArtifactBase<"flashcards", FlashcardsPayload>
  | ArtifactBase<"slides", SlidesPayload>
  | ArtifactBase<"report", ReportPayload>
  | ArtifactBase<"infographic", InfographicPayload>
  | ArtifactBase<"readme", ReadmePayload>;

export interface GenerateArtifactResponse {
  artifact: ResearchArtifact;
  session: ChatSession;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

async function tryFetch<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = 15_000
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers,
      signal: options.signal ?? controller.signal,
    });
    if (!res.ok) {
      let detail = `Request failed (${res.status})`;
      try {
        const err = await res.json();
        detail = err.detail || detail;
      } catch {
        // ignore
      }
      throw new Error(detail);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Check the backend logs and database availability.`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export const readingRoomApi = {
  async health(): Promise<HealthStatus> {
    return tryFetch<HealthStatus>("/health", {}, 5_000);
  },

  async listWorkspaces(): Promise<Workspace[]> {
    return tryFetch<Workspace[]>("/workspaces");
  },

  async createWorkspace(name: string): Promise<Workspace> {
    return tryFetch<Workspace>("/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, description: "" }),
    });
  },

  async listDocuments(workspaceId: string): Promise<DocumentItem[]> {
    return tryFetch<DocumentItem[]>(`/workspaces/${workspaceId}/documents`);
  },

  async getDocumentSpecimen(
    workspaceId: string,
    documentId: string
  ): Promise<string> {
    const chunks = await tryFetch<DocumentChunkItem[]>(
      `/workspaces/${workspaceId}/documents/${documentId}/chunks`
    );
    return chunks
      .slice(0, 4)
      .map((chunk) => chunk.content)
      .join("\n\n");
  },

  async uploadDocument(
    workspaceId: string,
    file: File
  ): Promise<DocumentItem> {
    const formData = new FormData();
    formData.append("file", file);
    return tryFetch<DocumentItem>(`/workspaces/${workspaceId}/documents`, {
      method: "POST",
      body: formData,
    }, 120_000);
  },

  async deleteDocument(workspaceId: string, documentId: string): Promise<void> {
    await tryFetch(`/workspaces/${workspaceId}/documents/${documentId}`, { method: "DELETE" });
  },

  async listSessions(workspaceId: string): Promise<ChatSession[]> {
    return tryFetch<ChatSession[]>(`/workspaces/${workspaceId}/sessions`);
  },

  async listSessionMessages(
    workspaceId: string,
    sessionId: string
  ): Promise<ChatMessage[]> {
    return tryFetch<ChatMessage[]>(
      `/workspaces/${workspaceId}/sessions/${sessionId}/messages`
    );
  },

  async queryWorkspace(
    workspaceId: string,
    params: {
      question: string;
      sessionId: string | null;
      mode: "qa" | "compare";
      documentIds: string[] | null;
    },
  ): Promise<QueryResponse> {
    return tryFetch<QueryResponse>(`/workspaces/${workspaceId}/query`, {
      method: "POST",
      body: JSON.stringify({
        question: params.question,
        session_id: params.sessionId,
        mode: params.mode,
        document_ids: params.documentIds,
      }),
    }, 120_000);
  },

  async listArtifacts(workspaceId: string): Promise<ResearchArtifact[]> {
    return tryFetch<ResearchArtifact[]>(`/workspaces/${workspaceId}/artifacts`);
  },

  async createArtifact(
    workspaceId: string,
    params: {
      artifactType: ArtifactType;
      sessionId: string | null;
      documentIds: string[] | null;
      question?: string;
    },
  ): Promise<GenerateArtifactResponse> {
    return tryFetch<GenerateArtifactResponse>(`/workspaces/${workspaceId}/artifacts`, {
      method: "POST",
      body: JSON.stringify({
        artifact_type: params.artifactType,
        session_id: params.sessionId,
        document_ids: params.documentIds,
        question: params.question,
      }),
    }, 120_000);
  },

  async updateArtifactState(
    workspaceId: string,
    artifactId: string,
    state: ArtifactState,
  ): Promise<ResearchArtifact> {
    return tryFetch<ResearchArtifact>(`/workspaces/${workspaceId}/artifacts/${artifactId}`, {
      method: "PATCH",
      body: JSON.stringify({ state }),
    });
  },

  async deleteArtifact(workspaceId: string, artifactId: string): Promise<void> {
    await tryFetch(`/workspaces/${workspaceId}/artifacts/${artifactId}`, { method: "DELETE" });
  },

  async exportSlidesPptx(workspaceId: string, artifactId: string): Promise<Blob> {
    const response = await fetch(
      `${API_BASE_URL}/workspaces/${workspaceId}/artifacts/${artifactId}/export.pptx`
    );
    if (!response.ok) {
      let detail = `Request failed (${response.status})`;
      try {
        const error = await response.json();
        detail = error.detail || detail;
      } catch {
        // The response may not contain JSON.
      }
      throw new Error(detail);
    }
    return response.blob();
  },
};

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}
