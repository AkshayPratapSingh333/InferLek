"use client";

import * as React from "react";
import type { LucideIcon } from "lucide-react";
import {
  FileSpreadsheet,
  GitBranch,
  HelpCircle,
  Layers,
  LayoutGrid,
  Network,
  Presentation,
  Trash2,
  X,
} from "lucide-react";
import { ArtifactType, ChatSession, ResearchArtifact } from "@/lib/api";
import { cn } from "@/lib/utils";

const STUDIO_TILES: { id: ArtifactType; label: string; subtitle: string; icon: LucideIcon }[] = [
  { id: "mindmap", label: "Mind map", subtitle: "Concept hierarchy & links", icon: Network },
  { id: "quiz", label: "Quiz", subtitle: "Interactive, source-grounded quiz", icon: HelpCircle },
  { id: "flashcards", label: "Flashcards", subtitle: "Review and track progress", icon: Layers },
  { id: "slides", label: "Slide deck", subtitle: "Outline, notes & PPTX export", icon: Presentation },
  { id: "report", label: "Report", subtitle: "Structured report & PDF/Markdown", icon: FileSpreadsheet },
  { id: "infographic", label: "Infographic", subtitle: "Visual, source-cited metrics", icon: LayoutGrid },
  { id: "readme", label: "README diagram", subtitle: "Rendered Mermaid architecture", icon: GitBranch },
];

export function StudioPanel({
  disabled,
  generatingArtifactType,
  artifacts,
  sessions,
  activeSessionId,
  onSelectSession,
  onGenerateArtifact,
  onOpenArtifact,
  onDeleteArtifact,
  onClose,
}: {
  disabled: boolean;
  generatingArtifactType: ArtifactType | null;
  artifacts: ResearchArtifact[];
  sessions: ChatSession[];
  activeSessionId: string | null;
  onSelectSession: (sessionId: string | null) => void;
  onGenerateArtifact: (artifactType: ArtifactType) => void;
  onOpenArtifact: (artifact: ResearchArtifact) => void;
  onDeleteArtifact: (artifact: ResearchArtifact) => void;
  onClose?: () => void;
}) {
  return (
    <aside className="workspace-studio-panel flex min-h-0 flex-col border-t border-border bg-card/60 xl:border-l xl:border-t-0">
      <div className="flex items-center justify-between border-b border-border px-4 py-4">
        <div>
          <span className="text-sm font-semibold text-foreground">Research studio</span>
          <p className="mt-1 text-xs text-muted-foreground">Generate and revisit saved artifacts</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Hide artifact studio"
            title="Hide artifact studio"
            className="rounded-lg p-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="workspace-scroll flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Create</h3>
          <ul className="space-y-1.5">
            {STUDIO_TILES.map((tile) => {
              const Icon = tile.icon;
              const isGenerating = generatingArtifactType === tile.id;
              return (
                <li key={tile.id}>
                  <button
                    type="button"
                    disabled={disabled || generatingArtifactType !== null}
                    onClick={() => onGenerateArtifact(tile.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-border bg-card/70 px-3 py-3 text-left transition hover:border-[var(--border-strong)] hover:bg-secondary/70 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-accent">
                      <Icon className="h-4 w-4" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">
                        {isGenerating ? "Generating…" : tile.label}
                      </span>
                      <span className="mt-0.5 block whitespace-normal text-xs leading-snug text-muted-foreground">
                        {tile.subtitle}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="border-t border-border pt-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Saved artifacts ({artifacts.length})
          </h3>
          {artifacts.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-3 text-xs leading-relaxed text-muted-foreground">
              Generated artifacts are saved to this workspace and its chat history.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {artifacts.map((artifact) => (
                <li key={artifact.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onOpenArtifact(artifact)}
                    className={cn(
                      "min-w-0 flex-1 rounded-xl border border-transparent px-3 py-2.5 text-left transition hover:border-border hover:bg-secondary",
                    )}
                  >
                    <span className="block truncate text-sm font-medium text-foreground">{artifact.title}</span>
                    <span className="mt-0.5 block text-[11px] capitalize text-muted-foreground">
                      {artifact.artifact_type} · {new Date(artifact.created_at).toLocaleDateString()}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteArtifact(artifact)}
                    aria-label={`Delete ${artifact.title}`}
                    title="Delete artifact"
                    className="rounded-lg p-2 text-muted-foreground transition hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-t border-border pt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">Recent sessions</span>
            <button
              type="button"
              onClick={() => onSelectSession(null)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-accent transition hover:bg-accent/10"
            >
              New session
            </button>
          </div>
          {sessions.length === 0 ? (
            <p className="text-xs text-muted-foreground">Your conversations will appear here.</p>
          ) : (
            <div className="space-y-1">
              {sessions.slice(0, 8).map((session) => (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => onSelectSession(session.id)}
                  className={cn(
                    "w-full truncate rounded-lg border px-3 py-2 text-left text-xs transition",
                    activeSessionId === session.id
                      ? "border-accent/30 bg-[var(--highlight-wash)] text-foreground"
                      : "border-transparent text-muted-foreground hover:border-border hover:bg-secondary hover:text-foreground"
                  )}
                >
                  {session.title}
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
