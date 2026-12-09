"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => setMounted(true), []);

  const isLight = mounted && resolvedTheme === "golden-silver-light";

  function toggleTheme() {
    document.documentElement.classList.add("theme-xfade");
    setTheme(isLight ? "golden-silver-dark" : "golden-silver-light");
    window.setTimeout(() => document.documentElement.classList.remove("theme-xfade"), 760);
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={
        isLight
          ? "Switch to golden silver dark theme"
          : "Switch to golden silver light theme"
      }
      title={isLight ? "Switch to golden silver dark theme" : "Switch to golden silver light theme"}
      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground transition hover:border-accent hover:bg-[var(--highlight-wash)] hover:text-foreground"
    >
      {isLight ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
    </button>
  );
}
