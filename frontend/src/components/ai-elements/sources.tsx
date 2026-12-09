"use client";

import * as React from "react";
import { CitationRef } from "@/lib/api";
import { toSuperscript } from "@/components/ai-elements/inline-citation";
import { cn } from "@/lib/utils";

export function Sources({
  citations,
  sourceLabelMap,
  activeChunkId,
  onHoverCitation,
  onPinCitation,
}: {
  citations: CitationRef[];
  sourceLabelMap: Map<string, string>;
  activeChunkId: string | null;
  onHoverCitation: (citation: CitationRef | null) => void;
  onPinCitation: (citation: CitationRef) => void;
}) {
  if (citations.length === 0) return null;

  return (
    <div className="mt-4 border-t border-border pt-2.5">
      <p className="mono-label mb-2 text-muted-foreground">Evidence & citations</p>
      <div className="flex flex-wrap gap-x-4 gap-y-1">
        {citations.map((cit, idx) => {
          const sourceLabel = sourceLabelMap.get(cit.document_id) || "SRC-0000";
          const isActive = activeChunkId === cit.chunk_id;
          return (
            <button
              key={cit.chunk_id}
              type="button"
              onMouseEnter={() => onHoverCitation(cit)}
              onMouseLeave={() => onHoverCitation(null)}
              onClick={() => onPinCitation(cit)}
              className={cn(
                "inline-flex items-baseline gap-1.5 border-b border-transparent py-0.5 text-left text-xs transition-colors",
                isActive
                  ? "border-accent bg-[var(--highlight-wash)] px-1 text-foreground"
                  : "text-muted-foreground hover:border-[var(--border-strong)] hover:text-foreground"
              )}
            >
              <span className="font-serif text-accent">{toSuperscript(idx + 1)}</span>
              <span className="font-mono text-[10px] tracking-[0.1em]">{sourceLabel}</span>
              <span className="font-serif italic">{cit.document_name}</span>
              {cit.page_number && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  p.{cit.page_number}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
