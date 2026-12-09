"use client";

import * as React from "react";

export function Context({
  usedTokens,
  maxTokens = 32768,
}: {
  usedTokens: number;
  maxTokens?: number;
}) {
  const pct = Math.min(100, Math.round((usedTokens / Math.max(1, maxTokens)) * 100));

  return (
    <div className="flex items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em]">
      <span className="text-muted-foreground">Context</span>
      <div className="h-[2px] w-16 bg-border">
        <div
          className="h-full bg-accent transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="tabular-nums text-foreground">
        {usedTokens.toLocaleString()}/{Math.round(maxTokens / 1000)}k ({pct}%)
      </span>
    </div>
  );
}
