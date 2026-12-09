"use client";

import * as React from "react";

export const AVAILABLE_MODELS = [
  { id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" },
  { id: "gemini-2.5-pro", label: "Gemini 2.5 Pro" },
] as const;

export function ModelSelector({
  model,
  onModelChange,
  rigor,
  onRigorChange,
}: {
  model: string;
  onModelChange: (model: string) => void;
  rigor: "strict" | "broad";
  onRigorChange: (rigor: "strict" | "broad") => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <select
        aria-label="Model"
        value={model}
        onChange={(e) => onModelChange(e.target.value)}
        className="rounded-[var(--radius)] border border-border bg-transparent px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground focus:border-[var(--border-strong)] focus:outline-none"
      >
        {AVAILABLE_MODELS.map((m) => (
          <option key={m.id} value={m.id} className="bg-card text-foreground">
            {m.label}
          </option>
        ))}
      </select>

      <select
        aria-label="Retrieval rigor"
        value={rigor}
        onChange={(e) => onRigorChange(e.target.value as "strict" | "broad")}
        className="rounded-[var(--radius)] border border-border bg-transparent px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground focus:border-[var(--border-strong)] focus:text-foreground focus:outline-none"
      >
        <option value="strict" className="bg-card text-foreground">
          Strict Gate
        </option>
        <option value="broad" className="bg-card text-foreground">
          Broad Recall
        </option>
      </select>
    </div>
  );
}
