"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export function Reasoning({
  note,
  defaultOpen = false,
}: {
  note: string;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="my-2">
      <CollapsibleTrigger className="group flex items-center gap-1.5 font-serif text-xs italic text-muted-foreground transition-colors hover:text-foreground">
        <ChevronRight
          className={cn("h-3 w-3 transition-transform duration-150", open && "rotate-90")}
        />
        <span>Marginalia · Curator&apos;s note</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="marginal-hand mt-1.5 border-l border-[var(--border-strong)] pl-3 text-muted-foreground">
        {note}
      </CollapsibleContent>
    </Collapsible>
  );
}
