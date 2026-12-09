"use client";

import * as React from "react";
import { Download, FileText, Printer, X } from "lucide-react";
import {
  ArtifactState,
  CitationRef,
  ResearchArtifact,
  readingRoomApi,
} from "@/lib/api";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

async function exportSvg(svg: SVGSVGElement, filename: string, format: "svg" | "png") {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const source = new Blob([new XMLSerializer().serializeToString(clone)], {
    type: "image/svg+xml;charset=utf-8",
  });
  if (format === "svg") {
    downloadBlob(source, `${filename}.svg`);
    return;
  }

  const image = new Image();
  const sourceUrl = URL.createObjectURL(source);
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("The diagram could not be converted to PNG."));
      image.src = sourceUrl;
    });
    const bounds = svg.viewBox.baseVal;
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, bounds.width || svg.clientWidth) * 2;
    canvas.height = Math.max(1, bounds.height || svg.clientHeight) * 2;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("PNG export is unavailable in this browser.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("PNG export failed."))), "image/png");
    });
    downloadBlob(png, `${filename}.png`);
  } finally {
    URL.revokeObjectURL(sourceUrl);
  }
}

function wrapWords(text: string, maxLength: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > maxLength) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function toMindMapMermaid(artifact: Extract<ResearchArtifact, { artifact_type: "mindmap" }>): string {
  const nodes = artifact.payload.nodes;
  const children = new Map<string | null, typeof nodes>();
  for (const node of nodes) {
    const siblings = children.get(node.parent_id) || [];
    siblings.push(node);
    children.set(node.parent_id, siblings);
  }
  const roots = children.get(null) || [];
  const clean = (text: string) =>
    text.replace(/[\[\]{}()"';:#<>|`]/g, " ").replace(/\s+/g, " ").trim() || "Concept";
  const lines = ["mindmap", `  root((${clean(artifact.payload.title)}))`];
  const visited = new Set<string>();

  function append(parentId: string | null, depth: number) {
    for (const node of children.get(parentId) || []) {
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      lines.push(`${"  ".repeat(depth + 1)}${clean(node.label)}`);
      append(node.id, depth + 1);
    }
  }

  append(null, 0);
  if (roots.length === 0) lines.push("    No concepts available");
  return lines.join("\n");
}

function MermaidDiagram({ source, onReady }: { source: string; onReady: (ready: boolean) => void }) {
  const [svg, setSvg] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const renderId = React.useId().replace(/[^a-zA-Z0-9_-]/g, "");

  React.useEffect(() => {
    let active = true;
    setSvg("");
    setError(null);
    onReady(false);

    async function render() {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: "neutral" });
        const result = await mermaid.render(`artifact-diagram-${renderId}`, source);
        if (active) {
          setSvg(result.svg);
          onReady(true);
        }
      } catch {
        if (active) {
          setError("This diagram could not be rendered. Its source is shown below.");
          onReady(false);
        }
      }
    }
    void render();
    return () => {
      active = false;
    };
  }, [onReady, renderId, source]);

  return (
    <div>
      {error && <p role="alert" className="mb-3 text-sm text-[var(--danger)]">{error}</p>}
      {svg && (
        <div
          className="max-h-[65vh] overflow-auto rounded-xl bg-white p-3 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      )}
      {error && (
        <pre className="max-h-72 overflow-auto rounded-xl border border-border bg-background p-4 text-xs text-foreground">
          {source}
        </pre>
      )}
    </div>
  );
}

function CitationList({ citations }: { citations: CitationRef[] }) {
  if (citations.length === 0) return null;
  return (
    <details className="mt-5 rounded-xl border border-border bg-background p-4">
      <summary className="cursor-pointer text-sm font-semibold text-foreground">
        Source evidence ({citations.length})
      </summary>
      <ul className="mt-3 space-y-3">
        {citations.map((citation) => (
          <li key={citation.citation_id} className="rounded-lg border border-border bg-card p-3">
            <p className="text-xs font-semibold text-accent">
              [{citation.citation_id}] {citation.document_name}
              {citation.page_number ? ` · p. ${citation.page_number}` : ""}
              {citation.slide_number ? ` · slide ${citation.slide_number}` : ""}
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-muted-foreground">
              {citation.excerpt}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
}

function citationIdsFor(artifact: ResearchArtifact): string[] {
  switch (artifact.artifact_type) {
    case "mindmap":
      return [...new Set(artifact.payload.nodes.flatMap((node) => node.citation_ids))];
    case "quiz":
      return [...new Set(artifact.payload.questions.flatMap((question) => question.citation_ids))];
    case "flashcards":
      return [...new Set(artifact.payload.cards.flatMap((card) => card.citation_ids))];
    case "slides":
      return [...new Set(artifact.payload.slides.flatMap((slide) => slide.citation_ids))];
    case "report":
      return [...new Set(artifact.payload.sections.flatMap((section) => section.citation_ids))];
    case "infographic":
      return [...new Set(artifact.payload.metrics.flatMap((metric) => metric.citation_ids))];
    case "readme":
      return artifact.payload.citation_ids;
  }
}

function MarkdownReport({
  artifact,
  onActionError,
}: {
  artifact: Extract<ResearchArtifact, { artifact_type: "report" }>;
  onActionError: (message: string) => void;
}) {
  const downloadMarkdown = () => {
    const sources = artifact.citations
      .filter((citation) => citationIdsFor(artifact).includes(citation.citation_id))
      .map((citation) => `- [${citation.citation_id}] ${citation.document_name}${citation.page_number ? `, p. ${citation.page_number}` : ""}\n  > ${citation.excerpt.replace(/\s+/g, " ")}`);
    const body = [
      `# ${artifact.payload.title}`,
      "",
      artifact.payload.abstract,
      "",
      ...artifact.payload.sections.flatMap((section) => [
        `## ${section.heading}`,
        "",
        section.body,
        "",
        `Sources: ${section.citation_ids.map((id) => `[${id}]`).join(", ")}`,
        "",
      ]),
      "## Sources",
      "",
      ...sources,
    ].join("\n");
    downloadBlob(new Blob([body], { type: "text/markdown;charset=utf-8" }), "research-report.md");
  };

  const printPdf = () => {
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      onActionError("Allow pop-ups to print or save this report as PDF.");
      return;
    }
    const escapeHtml = (text: string) =>
      text.replace(/[&<>"']/g, (character) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] || character);
    const sections = artifact.payload.sections
      .map((section) => `<h2>${escapeHtml(section.heading)}</h2><p>${escapeHtml(section.body).replace(/\n/g, "<br>")}</p><small>Sources: ${escapeHtml(section.citation_ids.join(", "))}</small>`)
      .join("");
    const sourceList = artifact.citations
      .filter((citation) => citationIdsFor(artifact).includes(citation.citation_id))
      .map((citation) => `<li><strong>[${escapeHtml(citation.citation_id)}] ${escapeHtml(citation.document_name)}</strong><p>${escapeHtml(citation.excerpt)}</p></li>`)
      .join("");
    printWindow.document.open();
    printWindow.document.write(
      `<!doctype html><html><head><title>${escapeHtml(artifact.payload.title)}</title><style>body{font:16px/1.6 Georgia,serif;max-width:760px;margin:48px auto;color:#222}h1,h2{line-height:1.2}p{white-space:normal}small{color:#555}li{margin:16px 0}@media print{body{margin:18mm;max-width:none}}</style></head><body><h1>${escapeHtml(artifact.payload.title)}</h1><p>${escapeHtml(artifact.payload.abstract)}</p>${sections}<h2>Sources</h2><ul>${sourceList}</ul></body></html>`
    );
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={downloadMarkdown} className="artifact-action">
          <Download className="h-4 w-4" /> Download Markdown
        </button>
        <button type="button" onClick={printPdf} className="artifact-action">
          <Printer className="h-4 w-4" /> Print / Save as PDF
        </button>
      </div>
      <section className="rounded-xl border border-border bg-card p-5">
        <h3 className="text-lg font-semibold">Abstract</h3>
        <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{artifact.payload.abstract}</p>
      </section>
      {artifact.payload.sections.map((section) => (
        <section key={section.heading} className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-lg font-semibold">{section.heading}</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{section.body}</p>
          <p className="mt-3 text-xs font-medium text-accent">{section.citation_ids.map((id) => `[${id}]`).join(" ")}</p>
        </section>
      ))}
    </div>
  );
}

function InfographicGraphic({
  artifact,
  svgRef,
}: {
  artifact: Extract<ResearchArtifact, { artifact_type: "infographic" }>;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const rows = Math.ceil(artifact.payload.metrics.length / 2);
  const height = 220 + rows * 190;
  return (
    <svg
      ref={svgRef}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 1000 ${height}`}
      role="img"
      aria-label={artifact.payload.title}
      className="w-full rounded-xl bg-[#f7f4ec]"
    >
      <rect width="1000" height={height} rx="24" fill="#f7f4ec" />
      <text x="60" y="76" fill="#252922" fontSize="34" fontWeight="700">{artifact.payload.title}</text>
      {wrapWords(artifact.payload.subtitle, 95).slice(0, 2).map((line, index) => (
        <text key={index} x="60" y={116 + index * 24} fill="#63685f" fontSize="17">{line}</text>
      ))}
      {artifact.payload.metrics.map((metric, index) => {
        const x = 60 + (index % 2) * 450;
        const y = 170 + Math.floor(index / 2) * 190;
        const detailLines = wrapWords(metric.detail, 48).slice(0, 3);
        return (
          <g key={`${metric.label}-${index}`}>
            <rect x={x} y={y} width="410" height="160" rx="18" fill="#fffefa" stroke="#ded8ca" />
            <text x={x + 24} y={y + 43} fill="#a27b34" fontSize="31" fontWeight="700">{metric.value}</text>
            <text x={x + 24} y={y + 72} fill="#292a27" fontSize="17" fontWeight="600">
              {wrapWords(metric.label, 42).slice(0, 1)[0]}
            </text>
            {detailLines.map((line, lineIndex) => (
              <text key={lineIndex} x={x + 24} y={y + 104 + lineIndex * 18} fill="#6d716e" fontSize="13">{line}</text>
            ))}
            <text x={x + 24} y={y + 148} fill="#a27b34" fontSize="11">{metric.citation_ids.map((id) => `[${id}]`).join(" ")}</text>
          </g>
        );
      })}
      <text x="60" y={height - 28} fill="#787b72" fontSize="12">Source-grounded summary · citations are listed in the artifact</text>
    </svg>
  );
}

export function ArtifactViewer({
  artifact,
  onClose,
  onSaveState,
}: {
  artifact: ResearchArtifact;
  onClose: () => void;
  onSaveState: (state: ArtifactState) => Promise<void>;
}) {
  const [state, setState] = React.useState<ArtifactState>(artifact.state);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [exporting, setExporting] = React.useState(false);
  const [diagramReady, setDiagramReady] = React.useState(false);
  const [slideIndex, setSlideIndex] = React.useState(artifact.state.slideIndex || 0);
  const diagramRef = React.useRef<HTMLDivElement>(null);
  const infographicRef = React.useRef<SVGSVGElement>(null);
  const usedCitationIds = React.useMemo(() => new Set(citationIdsFor(artifact)), [artifact]);
  const citations = artifact.citations.filter((citation) => usedCitationIds.has(citation.citation_id));

  React.useEffect(() => {
    setState(artifact.state);
    setSlideIndex(artifact.state.slideIndex || 0);
    setActionError(null);
  }, [artifact.id, artifact.state]);

  const persistState = (next: ArtifactState) => {
    setState(next);
    setActionError(null);
    void onSaveState(next).catch((error: unknown) => {
      setActionError(error instanceof Error ? error.message : "Progress could not be saved.");
    });
  };

  const exportDiagram = async (format: "svg" | "png") => {
    const svg = diagramRef.current?.querySelector("svg");
    if (!svg) throw new Error("The diagram is not ready to export.");
    await exportSvg(svg, artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, "-"), format);
  };

  const downloadDiagramSource = (source: string) => {
    downloadBlob(new Blob([source], { type: "text/plain;charset=utf-8" }), "diagram.mmd");
  };

  const downloadReadme = (artifact: Extract<ResearchArtifact, { artifact_type: "readme" }>) => {
    const sources = artifact.citations
      .filter((citation) => artifact.payload.citation_ids.includes(citation.citation_id))
      .map((citation) => `- [${citation.citation_id}] ${citation.document_name}${citation.page_number ? `, p. ${citation.page_number}` : ""}`);
    const content = [
      `# ${artifact.payload.title}`,
      "",
      artifact.payload.summary,
      "",
      "```mermaid",
      artifact.payload.mermaid,
      "```",
      "",
      "## Sources",
      "",
      ...sources,
      "",
    ].join("\n");
    downloadBlob(new Blob([content], { type: "text/markdown;charset=utf-8" }), "README-diagram.md");
  };

  async function exportPptx() {
    setExporting(true);
    setActionError(null);
    try {
      const blob = await readingRoomApi.exportSlidesPptx(artifact.workspace_id, artifact.id);
      downloadBlob(blob, `${artifact.title.replace(/[^a-z0-9._-]+/gi, "-")}.pptx`);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "PowerPoint export failed.");
    } finally {
      setExporting(false);
    }
  }

  const quizScore =
    artifact.artifact_type === "quiz" && state.checked
      ? artifact.payload.questions.reduce(
          (score, question) =>
            score + (state.answers?.[question.id] === question.correct_answer_index ? 1 : 0),
          0
        )
      : null;

  React.useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="artifact-viewer-title"
        className="flex max-h-[94dvh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-[var(--shadow-card)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-border bg-card px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-accent">
              {artifact.artifact_type} · saved to this workspace
            </p>
            <h2 id="artifact-viewer-title" className="mt-1 truncate text-xl font-semibold text-foreground">
              {artifact.title}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close artifact" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="workspace-scroll flex-1 overflow-y-auto p-4 sm:p-7">
          {actionError && (
            <p role="alert" className="mb-4 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger)]/10 p-3 text-sm text-foreground">
              {actionError}
            </p>
          )}

          {artifact.artifact_type === "mindmap" && (
            <div className="space-y-4">
              <div ref={diagramRef}>
                <MermaidDiagram
                  source={toMindMapMermaid(artifact)}
                  onReady={setDiagramReady}
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => downloadDiagramSource(toMindMapMermaid(artifact))} className="artifact-action">
                  <FileText className="h-4 w-4" /> Mermaid source
                </button>
                <button type="button" disabled={!diagramReady} onClick={() => void exportDiagram("svg").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "SVG export failed."))} className="artifact-action">
                  <Download className="h-4 w-4" /> SVG
                </button>
                <button type="button" disabled={!diagramReady} onClick={() => void exportDiagram("png").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "PNG export failed."))} className="artifact-action">
                  <Download className="h-4 w-4" /> PNG
                </button>
              </div>
              <ul className="grid gap-3 sm:grid-cols-2">
                {artifact.payload.nodes.map((node) => (
                  <li key={node.id} className="rounded-xl border border-border bg-card p-4">
                    <h3 className="font-semibold">{node.label}</h3>
                    {node.detail && <p className="mt-1 text-sm leading-6 text-muted-foreground">{node.detail}</p>}
                    <p className="mt-2 text-xs font-medium text-accent">{node.citation_ids.map((id) => `[${id}]`).join(" ")}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {artifact.artifact_type === "quiz" && (
            <div className="space-y-4">
              {quizScore !== null && (
                <p role="status" className="rounded-xl border border-accent/30 bg-accent/10 p-4 font-semibold">
                  Score: {quizScore} / {artifact.payload.questions.length}
                </p>
              )}
              {artifact.payload.questions.map((question, questionIndex) => {
                const selected = state.answers?.[question.id];
                const isChecked = Boolean(state.checked);
                return (
                  <fieldset key={question.id} className="rounded-xl border border-border bg-card p-4 sm:p-5">
                    <legend className="px-1 text-sm font-semibold text-foreground">
                      {questionIndex + 1}. {question.question}
                    </legend>
                    <div className="mt-2 space-y-2">
                      {question.options.map((option, optionIndex) => {
                        const correct = isChecked && optionIndex === question.correct_answer_index;
                        const incorrect = isChecked && selected === optionIndex && !correct;
                        return (
                          <label key={optionIndex} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${correct ? "border-[var(--success)] bg-[var(--success)]/10" : incorrect ? "border-[var(--danger)] bg-[var(--danger)]/10" : "border-border hover:bg-secondary/60"}`}>
                            <input
                              type="radio"
                              name={`quiz-${artifact.id}-${question.id}`}
                              checked={selected === optionIndex}
                              disabled={isChecked}
                              onChange={() => persistState({
                                ...state,
                                answers: { ...state.answers, [question.id]: optionIndex },
                                checked: false,
                              })}
                              className="mt-0.5 accent-[var(--accent)]"
                            />
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </div>
                    {isChecked && (
                      <div className="mt-3 rounded-lg bg-background p-3">
                        <p className="text-sm leading-6 text-muted-foreground">{question.explanation}</p>
                        <p className="mt-2 text-xs font-medium text-accent">{question.citation_ids.map((id) => `[${id}]`).join(" ")}</p>
                      </div>
                    )}
                  </fieldset>
                );
              })}
              <button
                type="button"
                disabled={artifact.payload.questions.some((question) => state.answers?.[question.id] === undefined)}
                onClick={() => persistState({ ...state, checked: true })}
                className="artifact-action"
              >
                Check answers
              </button>
              {state.checked && (
                <button type="button" onClick={() => persistState({ answers: {}, checked: false })} className="artifact-action">
                  Try again
                </button>
              )}
            </div>
          )}

          {artifact.artifact_type === "flashcards" && (() => {
            const index = Math.min(state.flashcardIndex || 0, artifact.payload.cards.length - 1);
            const card = artifact.payload.cards[index];
            const reviewed = state.reviewedCardIds || [];
            return (
              <div className="mx-auto max-w-2xl">
                <p className="mb-3 text-center text-sm text-muted-foreground">Card {index + 1} of {artifact.payload.cards.length}</p>
                <button
                  type="button"
                  onClick={() => persistState({ ...state, revealed: !state.revealed })}
                  className="flex min-h-64 w-full flex-col items-center justify-center rounded-2xl border border-accent/30 bg-card p-8 text-center shadow-[var(--shadow-card)]"
                  aria-label={state.revealed ? "Hide flashcard answer" : "Reveal flashcard answer"}
                >
                  <span className="text-xs font-semibold uppercase tracking-wide text-accent">{state.revealed ? "Answer" : "Question"}</span>
                  <span className="mt-4 text-xl font-semibold leading-relaxed text-foreground">
                    {state.revealed ? card.back : card.front}
                  </span>
                  {state.revealed && <span className="mt-4 text-xs font-medium text-accent">{card.citation_ids.map((id) => `[${id}]`).join(" ")}</span>}
                  {!state.revealed && <span className="mt-5 text-xs text-muted-foreground">Select to reveal</span>}
                </button>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <button type="button" disabled={index === 0} onClick={() => persistState({ ...state, flashcardIndex: index - 1, revealed: false })} className="artifact-action">Previous</button>
                  <button type="button" disabled={!state.revealed} onClick={() => persistState({ ...state, reviewedCardIds: [...new Set([...reviewed, card.id])], flashcardIndex: Math.min(index + 1, artifact.payload.cards.length - 1), revealed: false })} className="artifact-action">Got it · next</button>
                  <button type="button" disabled={!state.revealed} onClick={() => persistState({ ...state, flashcardIndex: Math.min(index + 1, artifact.payload.cards.length - 1), revealed: false })} className="artifact-action">Review again · next</button>
                </div>
                <p className="mt-4 text-center text-xs text-muted-foreground">{reviewed.length} card{reviewed.length === 1 ? "" : "s"} marked reviewed</p>
              </div>
            );
          })()}

          {artifact.artifact_type === "slides" && (() => {
            const index = Math.min(slideIndex, artifact.payload.slides.length - 1);
            const slide = artifact.payload.slides[index];
            return (
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">Slide {index + 1} of {artifact.payload.slides.length}</p>
                  <button type="button" disabled={exporting} onClick={() => void exportPptx()} className="artifact-action">
                    <Download className="h-4 w-4" /> {exporting ? "Preparing…" : "Download PowerPoint"}
                  </button>
                </div>
                <article className="mx-auto flex aspect-video w-full max-w-4xl flex-col justify-center rounded-2xl border border-border bg-card p-7 shadow-[var(--shadow-card)] sm:p-12">
                  <p className="text-xs font-semibold uppercase tracking-widest text-accent">{artifact.title}</p>
                  <h3 className="mt-4 text-2xl font-semibold leading-tight sm:text-4xl">{slide.title}</h3>
                  <ul className="mt-6 space-y-3">
                    {slide.bullets.map((bullet, bulletIndex) => (
                      <li key={bulletIndex} className="flex gap-3 text-sm leading-6 text-muted-foreground sm:text-lg">
                        <span className="text-accent">•</span><span>{bullet}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-5 text-xs font-medium text-accent">{slide.citation_ids.map((id) => `[${id}]`).join(" ")}</p>
                </article>
                <div className="mx-auto mt-4 flex max-w-4xl items-center justify-between">
                  <button type="button" disabled={index === 0} onClick={() => { const next = index - 1; setSlideIndex(next); persistState({ ...state, slideIndex: next }); }} className="artifact-action">Previous slide</button>
                  <button type="button" disabled={index === artifact.payload.slides.length - 1} onClick={() => { const next = index + 1; setSlideIndex(next); persistState({ ...state, slideIndex: next }); }} className="artifact-action">Next slide</button>
                </div>
                <details className="mx-auto mt-5 max-w-4xl rounded-xl border border-border bg-card p-4">
                  <summary className="cursor-pointer text-sm font-semibold">Speaker notes</summary>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-muted-foreground">{slide.speaker_notes || "No speaker notes."}</p>
                </details>
              </div>
            );
          })()}

          {artifact.artifact_type === "report" && (
            <MarkdownReport artifact={artifact} onActionError={setActionError} />
          )}

          {artifact.artifact_type === "infographic" && (
            <div className="space-y-4">
              <div className="overflow-auto rounded-xl border border-border">
                <InfographicGraphic artifact={artifact} svgRef={infographicRef} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => { if (infographicRef.current) void exportSvg(infographicRef.current, "infographic", "svg").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "SVG export failed.")); }} className="artifact-action">
                  <Download className="h-4 w-4" /> SVG
                </button>
                <button type="button" onClick={() => { if (infographicRef.current) void exportSvg(infographicRef.current, "infographic", "png").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "PNG export failed.")); }} className="artifact-action">
                  <Download className="h-4 w-4" /> PNG
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {artifact.payload.metrics.map((metric, index) => (
                  <article key={`${metric.label}-${index}`} className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-accent">{metric.label}</p>
                    <p className="mt-1 text-2xl font-bold">{metric.value}</p>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">{metric.detail}</p>
                    <p className="mt-2 text-xs font-medium text-accent">{metric.citation_ids.map((id) => `[${id}]`).join(" ")}</p>
                  </article>
                ))}
              </div>
            </div>
          )}

          {artifact.artifact_type === "readme" && (
            <div className="space-y-4">
              <p className="rounded-xl border border-border bg-card p-4 text-sm leading-7 text-muted-foreground">{artifact.payload.summary}</p>
              <div ref={diagramRef}><MermaidDiagram source={artifact.payload.mermaid} onReady={setDiagramReady} /></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => downloadReadme(artifact)} className="artifact-action">
                  <FileText className="h-4 w-4" /> README Markdown
                </button>
                <button type="button" onClick={() => downloadDiagramSource(artifact.payload.mermaid)} className="artifact-action">
                  <FileText className="h-4 w-4" /> Mermaid source
                </button>
                <button type="button" disabled={!diagramReady} onClick={() => void exportDiagram("svg").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "SVG export failed."))} className="artifact-action">
                  <Download className="h-4 w-4" /> SVG
                </button>
                <button type="button" disabled={!diagramReady} onClick={() => void exportDiagram("png").catch((error: unknown) => setActionError(error instanceof Error ? error.message : "PNG export failed."))} className="artifact-action">
                  <Download className="h-4 w-4" /> PNG
                </button>
              </div>
            </div>
          )}

          <CitationList citations={citations} />
        </div>
      </section>
    </div>
  );
}
