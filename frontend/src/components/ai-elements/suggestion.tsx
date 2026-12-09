"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function Suggestion({
  label,
  onSelect,
  disabled,
  className,
}: {
  label: string;
  onSelect: (text: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onSelect(label)}
      className={cn(
        "rounded-[var(--radius)] border border-border bg-transparent px-3 py-1.5 text-left font-serif text-[13px] italic text-foreground/85 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--highlight-wash)] hover:text-foreground disabled:opacity-40",
        className
      )}
    >
      {label}
    </button>
  );
}
