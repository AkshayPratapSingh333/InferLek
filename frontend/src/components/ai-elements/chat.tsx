"use client";

import * as React from "react";
import { ChatMessage, CitationRef } from "@/lib/api";
import { Message } from "@/components/ai-elements/message";

export function ChatThread({
  messages,
  sourceLabelMap,
  pinnedCitation,
  hoveredCitation,
  onHoverCitation,
  onPinCitation,
  onWidenSearch,
}: {
  messages: ChatMessage[];
  sourceLabelMap: Map<string, string>;
  pinnedCitation: CitationRef | null;
  hoveredCitation: CitationRef | null;
  onHoverCitation: (citation: CitationRef | null) => void;
  onPinCitation: (citation: CitationRef) => void;
  onWidenSearch?: () => void;
}) {
  const bottomRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length]);

  return (
    <div className="workspace-scroll flex-1 overflow-y-auto px-4 py-4 sm:px-6 md:px-8">
      {messages.map((msg) => (
        <article key={msg.id} className="py-1">
          <Message
            message={msg}
            sourceLabelMap={sourceLabelMap}
            pinnedCitation={pinnedCitation}
            hoveredCitation={hoveredCitation}
            onHoverCitation={onHoverCitation}
            onPinCitation={onPinCitation}
            onWidenSearch={onWidenSearch}
          />
        </article>
      ))}
      <div ref={bottomRef} />
    </div>
  );
}
