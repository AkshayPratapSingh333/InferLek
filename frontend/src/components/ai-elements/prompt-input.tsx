"use client";

import * as React from "react";
import { ArrowUp, Paperclip, X } from "lucide-react";
import { cn } from "@/lib/utils";

export function PromptInput({
  value,
  onChange,
  onSubmit,
  onAttachClick,
  quotedExcerpt,
  onClearQuote,
  mode,
  onModeChange,
  disabled,
  loading,
  placeholder,
}: {
  value: string;
  onChange: (val: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onAttachClick: () => void;
  quotedExcerpt: string | null;
  onClearQuote: () => void;
  mode: "qa" | "compare";
  onModeChange: (mode: "qa" | "compare") => void;
  disabled?: boolean;
  loading?: boolean;
  placeholder?: string;
}) {
  return (
    <form onSubmit={onSubmit} className="mx-auto w-full max-w-4xl">
      {quotedExcerpt && (
        <div className="mb-3 flex items-start justify-between gap-2 rounded-xl border border-accent/20 bg-accent/[0.07] px-3 py-2.5 text-xs">
          <p className="line-clamp-2 text-foreground">
            &ldquo;{quotedExcerpt}&rdquo;
          </p>
          <button
            type="button"
            onClick={onClearQuote}
            aria-label="Clear quoted passage"
            className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="mb-1 flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-secondary p-1">
          <button
            type="button"
            onClick={() => onModeChange("qa")}
            aria-pressed={mode === "qa"}
            className={cn(
              "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
              mode === "qa"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Ask
          </button>
          <button
            type="button"
            onClick={() => onModeChange("compare")}
            aria-pressed={mode === "compare"}
            className={cn(
              "rounded-lg px-3 py-1 text-xs font-medium transition-colors",
              mode === "compare"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Compare
          </button>
        </div>

        <button
          type="button"
          onClick={onAttachClick}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-muted-foreground transition hover:bg-secondary hover:text-foreground"
        >
          <Paperclip className="h-3.5 w-3.5" />
          <span>Add sources</span>
        </button>
      </div>

      <div className="rounded-2xl border border-border bg-card p-2.5 shadow-sm transition focus-within:border-accent focus-within:shadow-md focus-within:shadow-accent/5 sm:p-3">
        <textarea
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (!disabled && (value.trim() || quotedExcerpt)) {
                onSubmit(e);
              }
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          aria-label="Ask a question about your sources"
          className="max-h-32 min-h-11 w-full resize-y bg-transparent px-1 py-1 text-sm leading-6 text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-45"
        />
        <div className="mt-1.5 flex items-center justify-between border-t border-border pt-2">
          <span className="text-[11px] text-muted-foreground">
            {loading ? "Searching your sources…" : "Enter to send · Shift + Enter for a new line"}
          </span>
          <button
            type="submit"
            disabled={disabled || (!value.trim() && !quotedExcerpt)}
            title="Send question"
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-accent px-3.5 text-xs font-semibold text-accent-foreground transition hover:-translate-y-0.5 hover:shadow-md hover:shadow-accent/20 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {loading ? "Thinking…" : "Ask"}
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </form>
  );
}
