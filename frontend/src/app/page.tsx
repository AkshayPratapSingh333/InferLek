import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenCheck,
  FileImage,
  FileSearch,
  GitCompareArrows,
  Layers3,
  Network,
  Presentation,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const capabilities = [
  {
    icon: FileSearch,
    title: "Bring your sources",
    description:
      "Collect papers, reports, notes, and working files in one focused workspace.",
  },
  {
    icon: GitCompareArrows,
    title: "Connect the evidence",
    description:
      "Search across documents, compare findings, and follow citations to the original passages.",
  },
  {
    icon: BookOpenCheck,
    title: "Leave with something useful",
    description:
      "Create grounded answers, study prompts, flashcards, quizzes, and structured research briefs.",
  },
];

const featureShowcase = [
  {
    number: "01",
    category: "Workspaces",
    title: "Give every source a room of its own",
    description:
      "Keep documents organized in user-scoped workspaces, ready for research, comparison, and reuse.",
    icon: ShieldCheck,
    features: [
      "Upload, organize, search, and manage multiple documents",
      "Preserve document, page, slide, section, heading, and table metadata",
      "Workspace access controls, audit trails, and secure document deletion",
    ],
  },
  {
    number: "02",
    category: "Understand",
    title: "Answers with receipts",
    description:
      "Find relevant passages, synthesize what they say, and keep every answer close to its evidence.",
    icon: FileSearch,
    features: [
      "Structure-aware chunking with hybrid semantic and keyword search",
      "Query transformation and reranking for more precise retrieval",
      "Grounded answers with page- and section-level citations",
      "Evidence sufficiency, citation validation, contradiction awareness, and abstention",
    ],
  },
  {
    number: "03",
    category: "Visual thinking",
    title: "Make concepts visible—and movable",
    description:
      "Turn a document, chapter, selected text, topic, or document set into a navigable concept map.",
    icon: Network,
    features: [
      "Build central topics, branches, sub-branches, and supporting details",
      "Show definitions, examples, causes, effects, dependencies, and contrasts",
      "Rename, add, remove, collapse, expand, and rearrange nodes",
      "Attach citations to nodes and relationships",
      "Export PNG, SVG, PDF, or editable graph JSON",
    ],
  },
  {
    number: "04",
    category: "Visual thinking",
    title: "Draw how the system actually works",
    description:
      "Model workflows, architectures, data, and decisions—not just hierarchical concepts.",
    icon: GitCompareArrows,
    features: [
      "Flowcharts, software architecture, UML, ER, data-flow, and infrastructure diagrams",
      "Timelines, Gantt plans, workflows, decision trees, and troubleshooting flows",
      "Generate from natural language, documents, code, or database schemas",
      "Edit nodes, edges, labels, groups, and layouts; validate before rendering",
      "Export PNG, SVG, PDF, or Mermaid with source mappings",
    ],
  },
  {
    number: "05",
    category: "Documentation",
    title: "A README grounded in the repo—not guesswork",
    description:
      "Build practical project documentation from repository files, configuration, APIs, and your notes.",
    icon: BookOpenCheck,
    features: [
      "Overview, features, technology stack, architecture, and repository structure",
      "Prerequisites, setup, environment templates, database, migrations, and seed steps",
      "API examples, usage, screenshots, testing, linting, build, and deployment",
      "Troubleshooting and setup help grounded in actual repository files",
      "Do not invent commands, endpoints, environment variables, or features",
    ],
  },
  {
    number: "06",
    category: "Documentation",
    title: "Give every report a clear spine",
    description:
      "Shape source material into clear, structured documents for research, work, and learning.",
    icon: FileSearch,
    features: [
      "Academic, research, technical, project, comparison, meeting, and study reports",
      "Cover, abstract, contents, figures, tables, introduction, scope, and related work",
      "Methodology, implementation, evaluation, limitations, conclusion, future work, and references",
      "Headings, captions, page numbers, headers, footers, and citation styles",
      "Separate content generation from document styling",
      "Export DOCX, PDF, and Markdown with reusable templates",
    ],
  },
  {
    number: "07",
    category: "Present",
    title: "Slides where every frame earns its place",
    description:
      "Plan the narrative first, then build concise, visual slides grounded in your sources.",
    icon: Presentation,
    features: [
      "Generate and review an outline before drafting slides",
      "Academic, research, technical, business, pitch, and education templates",
      "Concise text, diagrams, charts, citations, image placeholders, and speaker notes",
      "Reorder, edit, regenerate, and approve individual slides",
      "Export PPTX and PDF",
    ],
  },
  {
    number: "08",
    category: "Learn",
    title: "Turn reading into recall",
    description:
      "Create cited study decks from a document, chapter, topic, difficulty, or selected passage.",
    icon: Layers3,
    features: [
      "Question-answer, definition, formula, concept, code, and interview-style cards",
      "Flip, shuffle, search, organize decks, and track known or unknown cards",
      "Spaced repetition with an SM-2-style schedule and user-controlled intervals",
      "Citations on answers; export decks to CSV or PDF",
    ],
  },
  {
    number: "09",
    category: "Learn",
    title: "Practice that explains the why",
    description:
      "Create assessments with explanations, source links, and useful feedback after every attempt.",
    icon: BookOpenCheck,
    features: [
      "MCQ, true/false, fill-in, short/long answer, matching, scenario, and numerical questions",
      "Set topic, difficulty, question count, marks, duration, randomization, and negative marking",
      "Auto-grade objective answers; use rubrics as guidance for subjective responses",
      "Review scores, strengths, weak areas, explanations, and retakes",
      "Export question papers and answer keys as PDF or DOCX",
    ],
  },
  {
    number: "10",
    category: "Communicate",
    title: "Make facts visual, never fictional",
    description:
      "Make source-grounded facts easier to understand without overstating what the data says.",
    icon: FileImage,
    features: [
      "Educational, statistical, process, timeline, comparison, architecture, and step-by-step layouts",
      "Portrait, landscape, and social formats with theme, palette, typography, and density controls",
      "Edit and export PNG, SVG, and PDF",
      "Label derived calculations; omit missing statistics or mark illustrative examples clearly",
    ],
  },
] as const;

const supportedFormats = [
  { name: "PDF", detail: "Page number, reading order, headings, tables", icon: FileSearch },
  { name: "DOCX", detail: "Headings, paragraphs, tables, lists", icon: FileSearch },
  { name: "PPTX", detail: "Slide number, title, text, speaker notes", icon: Presentation },
  { name: "TXT / Markdown", detail: "Headings, code blocks, section hierarchy", icon: FileSearch },
  { name: "CSV / XLSX", detail: "Sheet names, headers, row context, provenance", icon: Layers3 },
  { name: "Images / scanned PDFs", detail: "OCR confidence, language, page coordinates", icon: FileImage },
] as const;

export default function HomePage() {
  return (
    <main className="min-h-screen overflow-hidden bg-background text-foreground">
      <header className="sticky top-0 z-30 border-b border-border bg-background/85 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="group flex flex-col leading-none" aria-label="InferLek Research Lab home">
            <span className="font-serif text-lg font-semibold tracking-tight">InferLek</span>
            <span className="mono-label mt-1 text-[8px] text-muted-foreground">
              Research Lab
            </span>
          </Link>

          <nav aria-label="Main navigation" className="flex items-center gap-2 sm:gap-7">
            <a
              href="#how-it-works"
              className="hidden text-sm font-medium text-muted-foreground transition hover:text-foreground sm:inline"
            >
              How it works
            </a>
            <a
              href="#capabilities"
              className="hidden text-sm font-medium text-muted-foreground transition hover:text-foreground md:inline"
            >
              Capabilities
            </a>
            <Link
              href="/lab"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground shadow-lg shadow-accent/15 transition hover:-translate-y-0.5 hover:shadow-accent/25"
            >
              Open workspace <ArrowRight className="h-4 w-4" />
            </Link>
            <ThemeToggle />
          </nav>
        </div>
      </header>

      <section className="relative isolate">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-36 -top-20 -z-10 h-[34rem] w-[34rem] rounded-full bg-accent/15 blur-[120px]"
        />
        <div className="mx-auto grid min-h-[680px] max-w-7xl items-center gap-16 px-5 py-20 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/70 px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-sm">
              <span className="h-2 w-2 rounded-full bg-[var(--success)]" />
              Research, grounded in your own sources
            </div>
            <h1 className="mt-7 text-5xl font-semibold leading-[1.04] tracking-[-0.055em] sm:text-6xl lg:text-7xl">
              Read deeply.
              <br />
              <span className="bg-gradient-to-r from-accent via-amber-200 to-slate-400 bg-clip-text text-transparent">
                Think clearly.
              </span>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-8 text-muted-foreground">
              Bring a stack of papers, scattered notes, or a whole project library. InferLek
              helps you find the signal, follow its source, and turn what you learn into something useful.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <Link
                href="/lab"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-accent-foreground shadow-xl shadow-accent/20 transition hover:-translate-y-0.5 hover:shadow-accent/30"
              >
                Start researching <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-border bg-card/50 px-5 text-sm font-semibold transition hover:border-[var(--border-strong)] hover:bg-card"
              >
                Explore the workflow <ArrowUpRight className="h-4 w-4 text-muted-foreground" />
              </a>
            </div>
            <div className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-[var(--success)]" />
                Traceable citations
              </span>
              <span className="inline-flex items-center gap-2">
                <Layers3 className="h-4 w-4 text-accent" />
                Multi-document search
              </span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[560px]">
            <div className="absolute -inset-5 rounded-[32px] bg-gradient-to-br from-accent/15 via-transparent to-slate-400/10 blur-2xl" />
            <div className="relative overflow-hidden rounded-3xl border border-border bg-card/90 shadow-[var(--shadow-card)] backdrop-blur">
              <div className="flex items-center justify-between border-b border-border px-5 py-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent/15 text-accent">
                    <BookOpenCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold">Research workspace</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">A clearer path from source to insight</p>
                  </div>
                </div>
                <span className="rounded-full border border-[var(--success)]/25 bg-[var(--success)]/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--success)]">
                  Evidence-first
                </span>
              </div>

              <div className="grid gap-0 sm:grid-cols-[0.86fr_1.14fr]">
                <div className="border-b border-border p-5 sm:border-b-0 sm:border-r">
                  <p className="mono-label text-muted-foreground">Your library</p>
                  <div className="mt-4 space-y-2.5">
                    {[
                      ["01", "Research paper.pdf", "PDF · 24 pages"],
                      ["02", "Field notes.docx", "DOCX · 8 pages"],
                      ["03", "Study results.csv", "CSV · 3 sheets"],
                    ].map(([number, name, detail]) => (
                      <div
                        key={number}
                        className="flex min-w-0 items-center gap-3 rounded-xl border border-border/80 bg-background/50 px-3 py-3"
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary text-[10px] font-bold text-accent">
                          {number}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-xs font-semibold">{name}</span>
                          <span className="mt-1 block text-[10px] text-muted-foreground">{detail}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary text-accent">
                      <Layers3 className="h-3.5 w-3.5" />
                    </span>
                    Add a source to get started
                  </div>
                </div>

                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <p className="mono-label text-muted-foreground">Evidence desk</p>
                    <span className="rounded-full bg-secondary px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
                      Sample view
                    </span>
                  </div>
                  <div className="mt-4 rounded-2xl border border-border bg-background/70 p-4">
                    <p className="text-xs font-medium text-muted-foreground">Your question</p>
                    <p className="mt-2 text-sm leading-6">
                      What do the sources say about the relationship between these findings?
                    </p>
                  </div>
                  <div className="mt-3 rounded-2xl border border-accent/25 bg-accent/[0.07] p-4">
                    <div className="flex items-center gap-2 text-xs font-semibold text-accent">
                      <Sparkles className="h-3.5 w-3.5" />
                      Answer, with evidence
                    </div>
                    <p className="mt-3 text-sm leading-6 text-card-foreground">
                      Explore an answer alongside the passages that support it, then inspect
                      the source or broaden your search.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[10px] font-medium text-muted-foreground">
                        <FileSearch className="h-3 w-3 text-accent" /> Source passage
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[10px] font-medium text-muted-foreground">
                        <ShieldCheck className="h-3 w-3 text-[var(--success)]" /> Citation checked
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-border bg-background/40 px-5 py-3 text-[11px] text-muted-foreground">
                <span>PostgreSQL search + optional Pinecone vectors</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
                  Built around your sources
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="border-y border-border bg-card/35">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="max-w-2xl">
            <p className="mono-label text-accent">What it does · How it works</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
              From a growing library to a grounded next step.
            </h2>
            <p className="mt-4 text-base leading-7 text-muted-foreground">
              Keep the research process in one place: collect source material, ask focused
              questions, and inspect where the answer came from.
            </p>
          </div>
          <div className="mt-10 grid gap-4 md:grid-cols-3">
            {capabilities.map(({ icon: Icon, title, description }, index) => (
              <article
                key={title}
                className="group rounded-2xl border border-border bg-card p-6 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent transition group-hover:bg-accent group-hover:text-accent-foreground">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="mono-label text-muted-foreground">0{index + 1}</span>
                </div>
                <h3 className="mt-6 text-lg font-semibold tracking-tight">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
              </article>
            ))}
          </div>
          <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-border bg-background/60 p-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-semibold">Ready to explore your sources?</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Open the workspace to upload material and start a research session.
              </p>
            </div>
            <Link
              href="/lab"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold transition hover:border-accent hover:bg-[var(--highlight-wash)]"
            >
              Go to workspace <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <section aria-labelledby="formats-heading" className="border-b border-border">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20">
          <div className="max-w-2xl">
            <p className="mono-label text-accent">Bring your material</p>
            <h2 id="formats-heading" className="mt-4 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">
              One library for your working sources.
            </h2>
            <p className="mt-4 text-sm leading-6 text-muted-foreground">
              Organize multiple documents in access-controlled, user-scoped workspaces. Extracted
              content keeps page, slide, section, table, and sheet context wherever the source format provides it.
            </p>
          </div>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {supportedFormats.map(({ name, detail, icon: Icon }) => (
              <li key={name} className="flex items-center gap-3 rounded-xl border border-border bg-card/70 p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold">{name}</span>
                  <span className="mt-1 block text-sm leading-5 text-muted-foreground">{detail}</span>
                </span>
              </li>
            ))}
          </ul>
          <div className="mt-5 grid gap-3 text-sm leading-6 text-muted-foreground md:grid-cols-2">
            <p className="rounded-xl border border-border bg-card/50 p-4">
              <strong className="text-foreground">Scanned pages and images:</strong> OCR fallbacks
              can use Tesseract or PaddleOCR, with confidence, language, and page-coordinate
              context to help users review extracted text.
            </p>
            <p className="rounded-xl border border-border bg-card/50 p-4">
              <strong className="text-foreground">Default upload limits:</strong> 25 MB per file
              and 100 MB total storage per user. These limits can be changed by the deployment.
            </p>
          </div>
        </div>
      </section>

      <section id="capabilities" aria-labelledby="capabilities-heading" className="bg-card/35">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="mono-label text-accent">Research · Create · Learn</p>
            <h2 id="capabilities-heading" className="mt-4 text-3xl font-semibold tracking-[-0.04em] sm:text-5xl">
              A complete journey from documents to understanding.
            </h2>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              From a single passage to a whole library: trace the evidence, spot where sources
              disagree, then turn your findings into maps, reports, lessons, and presentations.
            </p>
          </div>

          <div className="mt-12 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {featureShowcase.map(({ number, category, title, description, icon: Icon, features }) => (
              <article
                key={number}
                className="group rounded-2xl border border-border bg-card p-6 transition duration-200 hover:-translate-y-1 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-accent/10 text-accent transition group-hover:bg-accent group-hover:text-accent-foreground">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-xs uppercase tracking-[0.12em] text-muted-foreground">{number} / {category}</span>
                </div>
                <h3 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h3>
                <p className="mt-2 min-h-[4rem] text-base leading-7 text-muted-foreground">{description}</p>
                <ul className="mt-5 space-y-2.5 border-t border-border pt-5">
                  {features.map((feature) => (
                    <li key={feature} className="flex gap-2.5 text-sm leading-6 text-card-foreground">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                      {feature}
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>

          <div className="mt-8 grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
            <article className="rounded-2xl border border-border bg-background/70 p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <GitCompareArrows className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Multi-document intelligence</p>
                  <p className="mt-1 text-sm text-muted-foreground">Every synthesis stays connected to its sources.</p>
                </div>
              </div>
              <p className="mt-4 text-base leading-7 text-muted-foreground">
                Put terminology, claims, methods, results, and conclusions side by side. Find
                agreement, expose disagreements, name the gaps, and carry the trail of evidence
                into combined answers, comparison tables, mind maps, reports, and slide decks.
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-background/70 p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">Quality and control</p>
                  <p className="mt-1 text-sm text-muted-foreground">Designed to make reliability inspectable.</p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {[
                  "Precision@K",
                  "Recall@K",
                  "MRR",
                  "NDCG@K",
                  "Hit Rate@K",
                  "Faithfulness",
                  "Answer relevancy",
                  "Answer correctness",
                  "Context precision",
                  "Context recall",
                  "Unsupported claim rate",
                  "Hallucination rate",
                  "Citation accuracy",
                  "Citation coverage",
                  "Abstention accuracy",
                  "False abstention rate",
                  "Contradiction detection",
                  "Latency & throughput",
                ].map((metric) => (
                  <span key={metric} className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                    {metric}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">
                Workspace-level access controls, audit trails, and document deletion support
                responsible handling. These evaluation measures cover retrieval ranking, answer
                quality, citation support, hallucination risk, abstention, contradictions, and
                system performance; automated judges should be reviewed against expert judgment.
              </p>
            </article>
          </div>

          <div className="mt-8 flex flex-col items-start justify-between gap-5 rounded-2xl border border-accent/20 bg-accent/[0.06] p-6 sm:flex-row sm:items-center">
            <div>
              <p className="text-base font-semibold">Your sources are the starting point—not the finish line.</p>
              <p className="mt-1 text-base text-muted-foreground">
                Open the lab, gather your documents, and follow the ideas wherever they lead.
              </p>
            </div>
            <Link
              href="/lab"
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground transition hover:-translate-y-0.5"
            >
              Open research lab <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-7xl flex-col gap-3 px-5 py-7 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <span className="font-serif font-semibold text-foreground">InferLek Research Lab</span>
        <span>Research with context. Answers with provenance.</span>
        <Link href="/lab" className="inline-flex items-center gap-1 hover:text-foreground">
          Open workspace <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </footer>
    </main>
  );
}
