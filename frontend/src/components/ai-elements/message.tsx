"use client";

import * as React from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { visit } from "unist-util-visit";
import type { Link, Root, Text } from "mdast";
import { AlertCircle, Sparkles, UserRound } from "lucide-react";
import { ChatMessage, CitationRef } from "@/lib/api";
import { InlineCitation, toSuperscript } from "@/components/ai-elements/inline-citation";
import { Reasoning } from "@/components/ai-elements/reasoning";
import { ChainOfThought } from "@/components/ai-elements/chain-of-thought";
import { Sources } from "@/components/ai-elements/sources";
import { Suggestion } from "@/components/ai-elements/suggestion";
import { cn } from "@/lib/utils";

function remarkCitationLinks() {
  return (tree: Root) => {
    visit(tree, "text", (node, index, parent) => {
      if (index === undefined || !parent || parent.type === "link") return;

      const citationPattern = /\[(C\d+)\]/g;
      const parts: Array<Text | Link> = [];
      let cursor = 0;
      let match: RegExpExecArray | null;

      while ((match = citationPattern.exec(node.value)) !== null) {
        if (match.index > cursor) {
          parts.push({ type: "text", value: node.value.slice(cursor, match.index) });
        }
        parts.push({
          type: "link",
          url: `#citation-${match[1]}`,
          children: [{ type: "text", value: match[0] }],
        });
        cursor = match.index + match[0].length;
      }

      if (parts.length === 0) return;
      if (cursor < node.value.length) {
        parts.push({ type: "text", value: node.value.slice(cursor) });
      }
      parent.children.splice(index, 1, ...parts);
      return index + parts.length;
    });
  };
}

function MarkdownBody({
  content,
  citations,
  pinnedChunkId,
  hoveredChunkId,
  onHoverCitation,
  onPinCitation,
}: {
  content: string;
  citations: CitationRef[];
  pinnedChunkId: string | null;
  hoveredChunkId: string | null;
  onHoverCitation: (citation: CitationRef | null) => void;
  onPinCitation: (citation: CitationRef) => void;
}) {
  const citationIndex = new Map(
    citations.map((citation, index) => [citation.citation_id, { citation, number: index + 1 }])
  );

  const components: Components = {
    a: ({ href, title, children }) => {
      const match = href?.match(/^#citation-(C\d+)$/);
      const entry = match ? citationIndex.get(match[1]) : undefined;
      if (entry) {
        return (
          <InlineCitation
            footnoteNumber={entry.number}
            citation={entry.citation}
            isPinned={pinnedChunkId === entry.citation.chunk_id}
            isHovered={hoveredChunkId === entry.citation.chunk_id}
            onHover={onHoverCitation}
            onPin={onPinCitation}
          />
        );
      }
      if (match) return <>{children}</>;

      const external = href?.startsWith("http://") || href?.startsWith("https://");
      return (
        <a
          href={href}
          title={title}
          target={external ? "_blank" : undefined}
          rel={external ? "noopener noreferrer" : undefined}
          className="font-medium text-inherit underline decoration-current/40 underline-offset-4 hover:decoration-current"
        >
          {children}
        </a>
      );
    },
    p: ({ children }) => <p className="my-3 leading-7 first:mt-0 last:mb-0">{children}</p>,
    h1: ({ children }) => <h1 className="mb-3 mt-6 text-2xl font-semibold tracking-tight first:mt-0">{children}</h1>,
    h2: ({ children }) => <h2 className="mb-2 mt-6 text-xl font-semibold tracking-tight first:mt-0">{children}</h2>,
    h3: ({ children }) => <h3 className="mb-2 mt-5 text-lg font-semibold first:mt-0">{children}</h3>,
    h4: ({ children }) => <h4 className="mb-2 mt-4 text-base font-semibold first:mt-0">{children}</h4>,
    ul: ({ children }) => <ul className="my-3 list-disc space-y-1 pl-6 marker:text-accent">{children}</ul>,
    ol: ({ children }) => <ol className="my-3 list-decimal space-y-1 pl-6 marker:text-accent">{children}</ol>,
    li: ({ children }) => <li className="pl-1 leading-7">{children}</li>,
    blockquote: ({ children }) => (
      <blockquote className="my-4 border-l-2 border-accent/60 bg-accent/[0.06] py-1 pl-4 opacity-80">
        {children}
      </blockquote>
    ),
    pre: ({ children }) => (
      <pre className="my-4 overflow-x-auto rounded-xl border border-border bg-background/80 p-4 text-[13px] leading-6">
        {children}
      </pre>
    ),
    code: ({ className, children }) => {
      const fenced = Boolean(className);
      return (
        <code
          className={
            fenced
              ? "font-mono text-[13px]"
              : "rounded-md border border-current/15 bg-black/10 px-1.5 py-0.5 font-mono text-[0.88em] text-inherit"
          }
        >
          {children}
        </code>
      );
    },
    table: ({ children }) => (
      <div className="my-4 overflow-x-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-left text-sm">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="bg-muted/70 text-foreground">{children}</thead>,
    th: ({ children }) => <th className="border-b border-border px-3 py-2 font-semibold">{children}</th>,
    td: ({ children }) => <td className="border-t border-border px-3 py-2 align-top">{children}</td>,
    hr: () => <hr className="my-5 border-border" />,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    del: ({ children }) => <del className="text-muted-foreground">{children}</del>,
  };

  return (
    <div className="min-w-0 break-words text-sm text-inherit sm:text-[15px] [&_.katex-display]:my-5 [&_.katex-display]:overflow-x-auto [&_.katex]:text-[1em]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, [remarkMath, { singleDollarTextMath: true }], remarkCitationLinks]}
        rehypePlugins={[rehypeKatex]}
        components={components}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

export function Message({
  message,
  sourceLabelMap,
  pinnedCitation,
  hoveredCitation,
  onHoverCitation,
  onPinCitation,
  onWidenSearch,
}: {
  message: ChatMessage;
  sourceLabelMap: Map<string, string>;
  pinnedCitation: CitationRef | null;
  hoveredCitation: CitationRef | null;
  onHoverCitation: (citation: CitationRef | null) => void;
  onPinCitation: (citation: CitationRef) => void;
  onWidenSearch?: () => void;
}) {
  if (message.role === "user") {
    return (
      <div className="mx-auto flex w-full max-w-4xl justify-end gap-3 py-3">
        <div className="min-w-0 max-w-[88%] sm:max-w-[80%]">
          <div className="mb-2 flex items-center justify-end gap-2">
            <span className="text-xs font-medium text-muted-foreground">You</span>
            <span className="rounded-full border border-border bg-card px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
              {message.mode === "compare" ? "Compare" : "Question"}
            </span>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-border bg-secondary text-muted-foreground">
              <UserRound className="h-4 w-4" />
            </span>
          </div>
          <div className="rounded-2xl rounded-tr-md border border-accent/20 bg-[var(--highlight-wash)] px-4 py-3 text-foreground sm:px-5">
            <MarkdownBody
              content={message.content}
              citations={[]}
              pinnedChunkId={null}
              hoveredChunkId={null}
              onHoverCitation={onHoverCitation}
              onPinCitation={onPinCitation}
            />
          </div>
        </div>
      </div>
    );
  }

  const activeMarginCitation = hoveredCitation || pinnedCitation;
  const activeInThisMessage =
    activeMarginCitation &&
    message.citations.some((citation) => citation.chunk_id === activeMarginCitation.chunk_id)
      ? activeMarginCitation
      : null;

  const activeFootnoteIdx = activeInThisMessage
    ? message.citations.findIndex((citation) => citation.chunk_id === activeInThisMessage.chunk_id) + 1
    : 0;

  const lowConfidence =
    message.abstained ||
    message.confidence === "low" ||
    message.confidence === "insufficient";

  if (lowConfidence) {
    return (
      <div className="mx-auto max-w-3xl py-3">
        <div className="flex items-start gap-4 rounded-2xl border border-amber-500/20 bg-amber-500/[0.06] px-5 py-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
            <AlertCircle className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-foreground">Not enough evidence yet</p>
            <p className="mt-1 max-w-md text-sm leading-6 text-muted-foreground">
              {message.abstention_reason ||
                "The selected sources do not contain enough verified evidence to answer."}
            </p>
            {onWidenSearch && (
              <div className="mt-4">
                <Suggestion
                  label="Search across all workspace sources"
                  onSelect={() => onWidenSearch()}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const chainSteps = [
    {
      id: "retrieve",
      label: "Hybrid Retrieval",
      detail: `Pinecone dense + Postgres FTS · top score ${message.verification.top_retrieval_score.toFixed(4)}`,
    },
    {
      id: "verify",
      label: "Footnote Verification",
      detail: `${message.verification.resolved_citations} citations resolved (${Math.round(
        message.verification.citation_coverage * 100
      )}% claim coverage)`,
    },
  ];

  const marginalNote =
    message.contradictions.length > 0
      ? `Conflicting passages observed regarding "${message.contradictions[0].topic}": ${message.contradictions[0].perspectives.join(" versus ")}.`
      : `Based on ${message.citations.length} cited source passage${
          message.citations.length === 1 ? "" : "s"
        }; unsupported claims are withheld.`;

  return (
    <div
      className={cn(
        "mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 py-3",
        activeInThisMessage ? "2xl:grid-cols-[minmax(0,1fr)_230px]" : ""
      )}
    >
      <div className="min-w-0 space-y-4 rounded-2xl border border-border bg-card/70 p-4 shadow-sm shadow-black/[0.03] sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
              <Sparkles className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground">InferLek</p>
              <p className="text-xs text-muted-foreground">Evidence-grounded answer</p>
            </div>
          </div>
          {message.confidence && (
            <span className="shrink-0 rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium capitalize text-muted-foreground">
              {message.confidence} confidence
            </span>
          )}
        </div>
        <MarkdownBody
          content={message.content}
          citations={message.citations}
          pinnedChunkId={pinnedCitation?.chunk_id || null}
          hoveredChunkId={hoveredCitation?.chunk_id || null}
          onHoverCitation={onHoverCitation}
          onPinCitation={onPinCitation}
        />

        <div className="pt-1">
          <Reasoning note={marginalNote} />
          <ChainOfThought steps={chainSteps} />
        </div>

        <p className="flex flex-wrap items-center gap-x-1.5 border-t border-border pt-3 text-[10px] text-muted-foreground">
          Provenance · {message.model_used || "unspecified press"} ·{" "}
          {message.citations.length} passage{message.citations.length === 1 ? "" : "s"}
          {message.latency_ms != null ? ` · ${message.latency_ms} ms` : ""}
        </p>

        <Sources
          citations={message.citations}
          sourceLabelMap={sourceLabelMap}
          activeChunkId={activeInThisMessage?.chunk_id || null}
          onHoverCitation={onHoverCitation}
          onPinCitation={onPinCitation}
        />
      </div>

      <aside className={cn("relative hidden", activeInThisMessage ? "2xl:block" : "")}>
        {activeInThisMessage && (
          <div className="sticky top-4 flex items-start">
            <div className="mt-3 h-px w-5 shrink-0 bg-accent transition-all duration-150" />
            <div className="w-full rounded-[var(--radius)] border border-[var(--border-strong)] bg-card p-3">
              <div className="mb-1.5 flex items-center justify-between border-b border-border pb-1 font-mono text-[10px] uppercase tracking-[0.12em]">
                <span className="text-accent">
                  {toSuperscript(activeFootnoteIdx)}{" "}
                  {sourceLabelMap.get(activeInThisMessage.document_id) || "SRC-0001"}
                </span>
                <span className="text-muted-foreground">
                  {activeInThisMessage.page_number
                    ? `p. ${activeInThisMessage.page_number}`
                    : activeInThisMessage.slide_number
                      ? `s. ${activeInThisMessage.slide_number}`
                      : "Excerpt"}
                </span>
              </div>
              <p className="mb-1.5 font-serif text-xs font-medium text-foreground">
                {activeInThisMessage.document_name}
              </p>
              <blockquote className="bg-[var(--highlight-wash)] px-2 py-1.5 font-serif text-[12px] italic leading-relaxed text-foreground">
                &ldquo;{activeInThisMessage.excerpt}&rdquo;
              </blockquote>
              <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.12em] text-muted-foreground">
                {pinnedCitation?.chunk_id === activeInThisMessage.chunk_id
                  ? "Pinned · Click footnote to unpin"
                  : "Click footnote to pin"}
              </p>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
