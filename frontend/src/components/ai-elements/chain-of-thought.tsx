"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";

export interface ChainStep {
  id: string;
  label: string;
  detail: string;
}

export function ChainOfThought({
  steps,
  defaultOpen = false,
}: {
  steps: ChainStep[];
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = React.useState(defaultOpen);

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="my-2">
      <CollapsibleTrigger className="flex items-center gap-1.5 font-serif text-xs italic text-muted-foreground transition-colors hover:text-foreground">
        <ChevronRight
          className={cn("h-3 w-3 transition-transform duration-150", open && "rotate-90")}
        />
        <span>Chain of thought · {steps.length} provenance checks</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-2 border-l border-border pl-3">
        <ol className="space-y-1.5">
          {steps.map((step, i) => (
            <li key={step.id} className="text-xs leading-relaxed">
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                0{i + 1}. {step.label} —{" "}
              </span>
              <span className="marginal-hand text-foreground/90">{step.detail}</span>
            </li>
          ))}
        </ol>
      </CollapsibleContent>
    </Collapsible>
  );
}
