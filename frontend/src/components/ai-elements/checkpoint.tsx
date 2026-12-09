"use client";

import * as React from "react";

export function Checkpoint({
  turnNumber,
  timestamp,
  onRestore,
}: {
  turnNumber: number;
  timestamp: string;
  onRestore?: () => void;
}) {
  const timeLabel = React.useMemo(() => {
    try {
      return new Intl.DateTimeFormat("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(timestamp));
    } catch {
      return "";
    }
  }, [timestamp]);

  return (
    <div className="my-6 flex items-center gap-3">
      <div className="h-px flex-1 bg-border" />
      <button
        type="button"
        onClick={onRestore}
        className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted-foreground transition-colors hover:text-foreground"
        title="Jump to reading checkpoint"
      >
        Folio {String(turnNumber).padStart(2, "0")} {timeLabel ? `· ${timeLabel}` : ""}
      </button>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}
