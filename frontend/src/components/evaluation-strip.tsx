"use client";

import * as React from "react";
import { ChatMessage } from "@/lib/api";

interface MetricItem {
  label: string;
  value: string;
  progress: number | null;
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

export function EvaluationStrip({
  latestAssistant,
}: {
  latestAssistant: ChatMessage | null;
}) {
  const metrics: MetricItem[] = React.useMemo(() => {
    if (!latestAssistant) {
      return [
        { label: "Supported claims", value: "—", progress: null },
        { label: "Citation coverage", value: "—", progress: null },
        { label: "Resolved citations", value: "—", progress: null },
        { label: "Evidence gate", value: "—", progress: null },
      ];
    }

    const v = latestAssistant.verification;
    const claimSupport =
      v.claim_count > 0 ? clamp01(v.supported_claim_count / v.claim_count) : null;
    const citationResolution =
      v.cited_count > 0 ? clamp01(v.resolved_citations / v.cited_count) : null;
    const citationCoverage = clamp01(v.citation_coverage);

    return [
      {
        label: "Supported claims",
        value:
          claimSupport === null
            ? "—"
            : `${v.supported_claim_count} / ${v.claim_count}`,
        progress: claimSupport,
      },
      {
        label: "Citation coverage",
        value: `${Math.round(citationCoverage * 100)}%`,
        progress: citationCoverage,
      },
      {
        label: "Resolved citations",
        value: `${v.resolved_citations} / ${v.cited_count}`,
        progress: citationResolution,
      },
      {
        label: "Evidence gate",
        value: v.evidence_sufficient ? "Sufficient" : "Insufficient",
        progress: v.evidence_sufficient ? 1 : 0,
      },
    ];
  }, [latestAssistant]);

  return (
    <footer className="border-t border-border bg-card/40 px-5 py-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
        <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
          {metrics.map((metric) => {
            const pct = metric.progress === null ? null : Math.round(metric.progress * 100);
            return (
              <div key={metric.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-muted-foreground">{metric.label}</span>
                  <span className="font-semibold tabular-nums text-foreground">{metric.value}</span>
                </div>
                {pct !== null && (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-700"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">
        Research quality signals · Calculated from the latest response
      </p>
    </footer>
  );
}
