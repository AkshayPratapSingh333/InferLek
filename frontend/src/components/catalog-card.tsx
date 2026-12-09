"use client";

import * as React from "react";
import { Check, ChevronDown, FileText, Trash2 } from "lucide-react";
import { DocumentItem, formatBytes, formatDate } from "@/lib/api";
import { cn } from "@/lib/utils";

export function CatalogCard({
  doc,
  sourceLabel,
  highlighted,
  scoped,
  open,
  previewText,
  previewLoading,
  onToggleScope,
  onPull,
  onDelete,
  onSendQuote,
}: {
  doc: DocumentItem;
  sourceLabel: string;
  highlighted: boolean;
  scoped: boolean;
  open: boolean;
  previewText: string | null;
  previewLoading: boolean;
  onToggleScope: () => void;
  onPull: () => void;
  onDelete: () => void;
  onSendQuote: (passage: string) => void;
}) {
  const previewRef = React.useRef<HTMLDivElement>(null);
  const [selection, setSelection] = React.useState<string | null>(null);
  const statusStyles: Record<DocumentItem["status"], string> = {
    pending: "bg-amber-500/10 text-amber-500",
    processing: "bg-sky-500/10 text-sky-500",
    ready: "bg-[var(--success)]/10 text-[var(--success)]",
    failed: "bg-[var(--danger)]/10 text-[var(--danger)]",
  };

  function captureSelection() {
    const sel = window.getSelection();
    const root = previewRef.current;
    if (!sel || sel.isCollapsed || !root) {
      setSelection(null);
      return;
    }
    const text = sel.toString().replace(/\s+/g, " ").trim();
    const anchor = sel.anchorNode;
    if (text.length < 12 || !anchor || !root.contains(anchor)) {
      setSelection(null);
      return;
    }
    setSelection(text.slice(0, 480));
  }

  return (
    <article
      className={cn(
        "rounded-2xl border bg-card p-3.5 transition duration-200",
        highlighted
          ? "border-accent shadow-md shadow-accent/10"
          : "border-border hover:border-[var(--border-strong)]",
        scoped && !highlighted && "border-[var(--border-strong)] bg-[var(--highlight-wash)]"
      )}
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-accent">
          <FileText className="h-[18px] w-[18px]" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="mono-label text-[10px] text-muted-foreground">{sourceLabel}</span>
            <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize", statusStyles[doc.status])}>
              {doc.status}
            </span>
          </div>
          <h3 className="mt-1 truncate text-sm font-semibold text-foreground" title={doc.original_filename}>
            {doc.original_filename}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {doc.file_type.toUpperCase()} <span aria-hidden="true">·</span> {formatBytes(doc.file_size_bytes)}{" "}
            <span aria-hidden="true">·</span> {formatDate(doc.created_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={onDelete}
          className="rounded-lg p-2 text-muted-foreground transition hover:bg-[var(--danger)]/10 hover:text-[var(--danger)]"
          aria-label={`Remove ${doc.original_filename}`}
          title="Remove source"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs leading-5 text-muted-foreground">
          <input
            type="checkbox"
            checked={scoped}
            onChange={onToggleScope}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Use only this source
        </label>
        <button
          type="button"
          onClick={onPull}
          aria-expanded={open}
          aria-label={open ? `Close preview for ${doc.original_filename}` : `Preview ${doc.original_filename}`}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          {open ? "Hide preview" : "Preview"}
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="mt-3 border-t border-border pt-3">
          {previewLoading || previewText === null ? (
            <div className="space-y-2" aria-label="Loading document preview">
              <div className="h-3 w-full animate-pulse rounded bg-secondary" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-secondary" />
              <div className="h-3 w-2/3 animate-pulse rounded bg-secondary" />
            </div>
          ) : previewText.length === 0 ? (
            <p className="text-xs text-muted-foreground">No extracted text is available for this source.</p>
          ) : (
            <>
              <div
                ref={previewRef}
                onMouseUp={captureSelection}
                className="workspace-scroll max-h-40 overflow-y-auto rounded-xl bg-background/70 p-3 font-serif text-[13px] leading-relaxed text-foreground"
              >
                {previewText}
              </div>
              {selection && (
                <button
                  type="button"
                  onClick={() => {
                    onSendQuote(selection);
                    setSelection(null);
                    window.getSelection()?.removeAllRanges();
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-accent/10 px-3 py-2 text-xs font-medium text-accent transition hover:bg-accent/20"
                >
                  <Check className="h-3.5 w-3.5" />
                  Ask about selection
                </button>
              )}
            </>
          )}
        </div>
      )}
    </article>
  );
}
