"use client";

import * as React from "react";
import { CitationRef } from "@/lib/api";
import { cn } from "@/lib/utils";

const SUPERSCRIPTS: Record<string, string> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
};

export function toSuperscript(num: number): string {
  return String(num)
    .split("")
    .map((d) => SUPERSCRIPTS[d] || d)
    .join("");
}

export function InlineCitation({
  footnoteNumber,
  citation,
  isPinned,
  isHovered,
  onHover,
  onPin,
}: {
  footnoteNumber: number;
  citation: CitationRef;
  isPinned: boolean;
  isHovered: boolean;
  onHover: (citation: CitationRef | null) => void;
  onPin: (citation: CitationRef) => void;
}) {
  const active = isPinned || isHovered;
  const sup = toSuperscript(footnoteNumber);

  return (
    <button
      type="button"
      onMouseEnter={() => onHover(citation)}
      onMouseLeave={() => onHover(null)}
      onClick={() => onPin(citation)}
      aria-label={`Footnote ${footnoteNumber}: ${citation.document_name}`}
      className={cn(
        "relative mx-0.5 inline-flex items-baseline px-1 font-serif text-[13px] font-medium transition-colors duration-150",
        active
          ? "bg-[var(--highlight-wash)] text-accent underline decoration-accent underline-offset-4"
          : "text-accent hover:bg-[var(--highlight-wash)]"
      )}
    >
      <span>{sup}</span>
    </button>
  );
}
