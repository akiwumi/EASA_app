"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ExternalLink, Keyboard, Loader2, Pencil, RotateCcw, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { diffLines } from "@/lib/utils/text-diff";
import { getConfidenceLevel } from "@/lib/utils/confidence";
import { formatDay, formatDayTime } from "@/lib/utils/format-date";
import { REVIEW } from "@/lib/ui-copy";

function decodeAndStripHtml(raw: string): string {
  let text = raw;
  for (let i = 0; i < 3; i++) {
    const decoded = text
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
    if (decoded === text) break;
    text = decoded;
  }
  return text.replace(/<[^>]*>/g, " ").replace(/\s{2,}/g, " ").trim();
}

interface Note {
  id: string;
  body: string;
  author_email: string | null;
  created_at: string;
}

interface Props {
  updateId: string;
  classification: string;
  riskLevel: string;
  confidenceScore: number | null;
  status: string;
  aiRationale: string | null;
  aiSuggestedText: string | null;
  flightbookSectionId: string | null;
  regPart: string | null;
  sectionRef: string | null;
  changeType: string;
  diffText: string | null;
  findingId: string | null;
  rssTitle: string | null;
  rssSummary: string | null;
  rssLink: string | null;
  publishedAt: string | null;
  aiImpact: string | null;
  aiConfidence: string | null;
  aiSummary: string | null;
  sectionNumber: string | null;
  sectionTitle: string | null;
  sectionBody: string | null;
  flightbookName: string | null;
  canManage?: boolean;
  whyThisSection?: string | null;
  sourceCitations?: Array<{
    kind?: string | null;
    id?: string | null;
    score?: number | null;
    section_number?: string | null;
    title?: string | null;
    flightbook_name?: string | null;
    quote?: string | null;
  }>;
  /** Pending review items with a draft, in inbox order. Drives "3 left" and auto-advance. */
  queueIds?: string[];
}

const CONFIDENCE_WORD = { high: "High", medium: "Medium", low: "Low" } as const;

function riskTone(risk: string) {
  if (risk === "high") return "is-risk-high";
  if (risk === "medium") return "is-risk-medium";
  return "is-risk-low";
}

function isTypingTarget(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

type DiffSegment =
  | { kind: "same"; lines: string[] }
  | { kind: "change"; removed: string[]; added: string[] };

const CONTEXT_LINES = 2;

function buildSegments(current: string, proposed: string): DiffSegment[] {
  const segments: DiffSegment[] = [];
  for (const t of diffLines(current, proposed)) {
    const last = segments[segments.length - 1];
    if (t.type === "equal") {
      if (last?.kind === "same") last.lines.push(t.text);
      else segments.push({ kind: "same", lines: [t.text] });
    } else {
      const seg = last?.kind === "change" ? last : null;
      const target = seg ?? { kind: "change" as const, removed: [], added: [] };
      if (!seg) segments.push(target);
      if (t.type === "delete") target.removed.push(t.text);
      else target.added.push(t.text);
    }
  }
  return segments;
}

function DiffLines({ lines, tone }: { lines: string[]; tone?: "removed" | "added" }) {
  if (lines.length === 0) return <div aria-hidden className="min-h-[1.5rem]" />;
  const cls =
    tone === "removed"
      ? "rounded-sm bg-[var(--easa-color-danger-soft)] px-1 text-[var(--easa-color-danger)] line-through decoration-1"
      : tone === "added"
        ? "rounded-sm bg-[var(--easa-color-ok-soft)] px-1 text-[var(--easa-color-ok)]"
        : "";
  return (
    <div className={cls}>
      {lines.map((l, i) => (
        <div key={i}>{l || "\u00a0"}</div>
      ))}
    </div>
  );
}

function FoldedSame({ lines, isFirst, isLast }: { lines: string[]; isFirst: boolean; isLast: boolean }) {
  const [open, setOpen] = useState(false);
  const head = isFirst ? 0 : CONTEXT_LINES;
  const tail = isLast ? 0 : CONTEXT_LINES;
  const hidden = lines.length - head - tail;
  if (open || hidden <= 3) {
    return (
      <div className="grid gap-x-6 text-[var(--easa-color-text-secondary)] md:grid-cols-2">
        <DiffLines lines={lines} />
        <div className="hidden md:block">
          <DiffLines lines={lines} />
        </div>
      </div>
    );
  }
  const before = lines.slice(0, head);
  const after = lines.slice(lines.length - tail);
  return (
    <div className="text-[var(--easa-color-text-secondary)]">
      {before.length ? (
        <div className="grid gap-x-6 md:grid-cols-2">
          <DiffLines lines={before} />
          <div className="hidden md:block"><DiffLines lines={before} /></div>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="my-1 w-full rounded-md border border-dashed border-[var(--easa-color-border)] py-1 text-xs text-[var(--easa-color-text-muted)] hover:bg-[var(--easa-color-surface-2)]"
      >
        {hidden} unchanged {hidden === 1 ? "line" : "lines"}. Show
      </button>
      {after.length ? (
        <div className="grid gap-x-6 md:grid-cols-2">
          <DiffLines lines={after} />
          <div className="hidden md:block"><DiffLines lines={after} /></div>
        </div>
      ) : null}
    </div>
  );
}

function SideBySide({ current, proposed }: { current: string; proposed: string }) {
  const segments = useMemo(() => buildSegments(current, proposed), [current, proposed]);
  const changed = segments.some((s) => s.kind === "change");
  return (
    <div className="max-h-[32rem] overflow-auto text-sm leading-relaxed whitespace-pre-wrap md:col-span-2">
      {!changed ? (
        <p className="text-[var(--easa-color-text-muted)]">The draft is the same as the current text.</p>
      ) : null}
      {segments.map((seg, i) =>
        seg.kind === "same" ? (
          <FoldedSame key={i} lines={seg.lines} isFirst={i === 0} isLast={i === segments.length - 1} />
        ) : (
          <div key={i} className="my-1 grid gap-x-6 gap-y-1 md:grid-cols-2">
            <DiffLines lines={seg.removed} tone="removed" />
            <DiffLines lines={seg.added} tone="added" />
          </div>
        ),
      )}
    </div>
  );
}

export default function DiffViewer({
  updateId,
  classification,
  riskLevel,
  confidenceScore,
  status: initialStatus,
  aiRationale,
  aiSuggestedText: initialSuggestedText,
  flightbookSectionId,
  regPart,
  sectionRef,
  diffText,
  findingId,
  rssTitle,
  rssSummary,
  rssLink,
  publishedAt,
  aiConfidence,
  aiSummary,
  sectionNumber,
  sectionTitle,
  sectionBody,
  flightbookName,
  canManage = false,
  whyThisSection,
  sourceCitations = [],
  queueIds = [],
}: Props) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [suggestedText, setSuggestedText] = useState(initialSuggestedText);
  const [draftText, setDraftText] = useState(initialSuggestedText ?? "");

  const [mode, setMode] = useState<"view" | "edit" | "dismiss">("view");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [allDone, setAllDone] = useState(false);
  const [legendOpen, setLegendOpen] = useState(false);

  const [dismissReason, setDismissReason] = useState("This regulation part does not apply to our operation.");
  const [hideFuture, setHideFuture] = useState(false);
  const [revisionNote, setRevisionNote] = useState("");
  const [generating, setGenerating] = useState(false);

  const [notes, setNotes] = useState<Note[]>([]);
  const [noteBody, setNoteBody] = useState("");
  const [noteBusy, setNoteBusy] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const realtimeRef = useRef<any>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const dismissRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const target = mode === "dismiss" ? dismissRef.current : mode === "edit" ? draftRef.current : null;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    target.focus({ preventScroll: true });
  }, [mode]);

  // Position in the queue.
  const index = queueIds.indexOf(updateId);
  const prevId = index > 0 ? queueIds[index - 1] : null;
  const nextInOrder = index >= 0 ? queueIds[index + 1] ?? null : queueIds[0] ?? null;
  const remaining = index >= 0 ? queueIds.length : queueIds.length + 1;
  // The next item after a decision: the one after this, else wrap to the first one still open.
  const nextAfterDecision = nextInOrder ?? queueIds.find((id) => id !== updateId) ?? null;

  const decided = status === "approved" || status === "boneyard" || status === "rejected";
  const confidenceLevel = getConfidenceLevel(confidenceScore, aiConfidence);
  const canAct = canManage && !decided && !busy;

  const loadNotes = useCallback(async () => {
    try {
      const res = await fetch(`/api/notes?updateId=${updateId}`);
      const json = await res.json();
      setNotes(json.notes ?? []);
    } catch {
      // notes are best-effort
    }
  }, [updateId]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/notes?updateId=${updateId}`)
      .then((res) => res.json())
      .then((json) => {
        if (!cancelled) setNotes(json.notes ?? []);
      })
      .catch(() => {
        // notes are best-effort
      });
    return () => {
      cancelled = true;
    };
  }, [updateId]);

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    let cancelled = false;
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled || !user) return;
      realtimeRef.current = supabase
        .channel(`notes:${updateId}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "update_notes", filter: `proposed_update_id=eq.${updateId}` },
          (payload) => {
            const note = payload.new as Note;
            setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [...prev, note]));
          },
        )
        .subscribe();
    });
    return () => {
      cancelled = true;
      if (realtimeRef.current) {
        getSupabaseBrowserClient()?.removeChannel(realtimeRef.current);
        realtimeRef.current = null;
      }
    };
  }, [updateId]);

  const advance = useCallback(() => {
    if (nextAfterDecision) {
      router.push(`/inbox/${nextAfterDecision}`);
    } else {
      setAllDone(true);
      router.refresh();
    }
  }, [nextAfterDecision, router]);

  const approve = useCallback(async () => {
    if (!canAct) return;
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = { ids: [updateId], action: "approved" };
    if (flightbookSectionId && draftText.trim()) {
      body.flightbookSectionId = flightbookSectionId;
      body.aiSuggestedText = draftText.trim();
      body.clearAfterApproval = true;
    }
    try {
      const res = await fetch("/api/updates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(
          json.conflict
            ? "Someone changed this section of the manual after the draft was written. Check the current text, then approve again."
            : (json.error ?? "The approval did not save. Try again."),
        );
        setBusy(false);
        return;
      }
      setStatus("approved");
      advance();
    } catch {
      setError("The connection dropped before the approval saved. Try again.");
      setBusy(false);
    }
  }, [advance, canAct, draftText, flightbookSectionId, updateId]);

  const dismiss = useCallback(async () => {
    if (!canAct) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/findings/mark-not-relevant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          findingId,
          proposedUpdateId: updateId,
          dismissalReason: dismissReason,
          ...(hideFuture ? { filterRegPart: regPart, filterCategory: classification } : {}),
        }),
      });
      const payload = await res.json().catch(() => ({} as { error?: string }));
      if (!res.ok) {
        setError(payload.error ?? "That did not save. Try again.");
        setBusy(false);
        return;
      }
      setStatus("boneyard");
      advance();
    } catch {
      setError("The connection dropped before that saved. Try again.");
      setBusy(false);
    }
  }, [advance, canAct, classification, dismissReason, findingId, hideFuture, regPart, updateId]);

  const requestRevision = useCallback(async () => {
    if (!canAct) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/updates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [updateId], action: "revision_requested", comment: revisionNote || undefined }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error ?? "The request did not save. Try again.");
        setBusy(false);
        return;
      }
      setStatus("revision_requested");
      advance();
    } catch {
      setError("The connection dropped before the request saved. Try again.");
      setBusy(false);
    }
  }, [advance, canAct, revisionNote, updateId]);

  async function generateDraft() {
    if (!findingId) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/findings/generate-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ findingId, notes: notes.length > 0 ? notes.map((n) => n.body) : undefined }),
      });
      const text = await res.text();
      const json = text ? (JSON.parse(text) as { suggestedText?: string; error?: string }) : null;
      if (!res.ok || json?.error) setError(json?.error ?? "The AI could not write a draft. Try again in a minute.");
      else {
        setSuggestedText(json?.suggestedText ?? null);
        setDraftText(json?.suggestedText ?? "");
      }
    } catch {
      setError("The AI could not write a draft. Try again in a minute.");
    }
    setGenerating(false);
  }

  async function submitNote() {
    if (!noteBody.trim()) return;
    setNoteBusy(true);
    const res = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updateId, body: noteBody.trim() }),
    });
    if (res.ok) {
      setNoteBody("");
      await loadNotes();
    }
    setNoteBusy(false);
  }

  // Keyboard: A approve, E edit, N not relevant, J/K next/previous, ? legend, Esc closes.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") {
        setLegendOpen(false);
        if (mode !== "view") setMode("view");
        return;
      }
      if (isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === "?" || (event.shiftKey && key === "/")) {
        event.preventDefault();
        setLegendOpen((o) => !o);
      } else if (key === "a" && canAct && suggestedText) {
        event.preventDefault();
        void approve();
      } else if (key === "e" && canAct) {
        event.preventDefault();
        setMode("edit");
        window.setTimeout(() => draftRef.current?.focus(), 0);
      } else if (key === "n" && canAct) {
        event.preventDefault();
        setMode("dismiss");
      } else if (key === "j" && nextInOrder) {
        event.preventDefault();
        router.push(`/inbox/${nextInOrder}`);
      } else if (key === "k" && prevId) {
        event.preventDefault();
        router.push(`/inbox/${prevId}`);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [approve, canAct, mode, nextInOrder, prevId, router, suggestedText]);

  if (allDone) {
    return (
      <div className="py-16 text-center">
        <span className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--easa-color-ok-soft)] text-[var(--easa-color-ok)]">
          <Check size={22} strokeWidth={2.4} />
        </span>
        <h1 className="easa-page-title">{REVIEW.allDone}</h1>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Link href="/manuals" className="easa-btn primary text-sm">{REVIEW.downloadVersions}</Link>
          <Link href="/dashboard" className="easa-btn secondary text-sm">Home</Link>
        </div>
      </div>
    );
  }

  const regLabel = [regPart, sectionRef ? `§${sectionRef}` : null].filter(Boolean).join(" · ");
  const sectionLabel = [sectionNumber ? `§${sectionNumber}` : null, sectionTitle].filter(Boolean).join(" ");
  const whyText = diffText ?? aiSummary;

  return (
    <div className="space-y-8 pb-28">
      {/* Top bar: back, progress, prev/next */}
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/inbox" className="easa-btn quiet text-sm">
          <ArrowLeft size={15} />
          {REVIEW.backToInbox}
        </Link>
        {!decided && queueIds.length > 0 ? (
          <span className="text-sm font-medium text-[var(--easa-color-text-secondary)]">{REVIEW.left(remaining)}</span>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous item (K)"
            className="easa-btn quiet p-2"
            disabled={!prevId}
            onClick={() => prevId && router.push(`/inbox/${prevId}`)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            aria-label="Next item (J)"
            className="easa-btn quiet p-2"
            disabled={!nextInOrder}
            onClick={() => nextInOrder && router.push(`/inbox/${nextInOrder}`)}
          >
            <ChevronRight size={16} />
          </button>
          <button type="button" aria-label="Keyboard shortcuts (?)" className="easa-btn quiet p-2" onClick={() => setLegendOpen((o) => !o)}>
            <Keyboard size={16} />
          </button>
        </div>
      </div>

      {legendOpen ? (
        <div role="dialog" aria-label="Keyboard shortcuts" className="easa-panel flex flex-wrap gap-x-6 gap-y-2 p-4 text-sm">
          {[
            ["A", "Approve"],
            ["E", "Edit"],
            ["N", "Not relevant"],
            ["J", "Next"],
            ["K", "Previous"],
            ["?", "Show or hide this"],
            ["Esc", "Close"],
          ].map(([k, label]) => (
            <span key={k} className="flex items-center gap-2">
              <kbd className="easa-kbd">{k}</kbd>
              {label}
            </span>
          ))}
        </div>
      ) : null}

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`easa-status ${riskTone(riskLevel)}`}>{riskLevel ? `${riskLevel[0].toUpperCase()}${riskLevel.slice(1)} risk` : "Risk unknown"}</span>
          <span
            className="text-xs text-[var(--easa-color-text-muted)]"
            title={confidenceScore != null ? `${Math.round(Number(confidenceScore))}% confidence` : undefined}
          >
            {CONFIDENCE_WORD[confidenceLevel]} confidence
          </span>
          {decided ? (
            <span className={`easa-status ${status === "approved" ? "is-ok" : "is-neutral"}`}>
              {status === "approved" ? "Approved" : "Marked not relevant"}
            </span>
          ) : null}
        </div>
        <h1 className="easa-page-title">{rssTitle ?? (regLabel || "EASA update")}</h1>
      </header>

      {confidenceLevel === "low" && !decided ? (
        <p className="rounded-lg bg-[var(--easa-color-warn-soft)] px-4 py-3 text-sm text-[var(--easa-color-warn)]">{REVIEW.lowConfidence}</p>
      ) : null}

      {/* Why */}
      <section aria-labelledby="why" className="grid gap-2 md:grid-cols-[8rem_1fr]">
        <h2 id="why" className="text-xs font-semibold uppercase tracking-wide text-[var(--easa-color-text-muted)]">{REVIEW.why}</h2>
        <div className="space-y-2 text-sm text-[var(--easa-color-text-secondary)]">
          <p className="text-[var(--easa-color-text-primary)]">
            {[regLabel, publishedAt ? `published ${formatDay(publishedAt)}` : null].filter(Boolean).join(", ") || "EASA update"}
          </p>
          {whyText ? <p className="leading-relaxed">{whyText}</p> : null}
          {rssSummary && rssSummary !== whyText ? (
            <p className="leading-relaxed text-[var(--easa-color-text-muted)]">{decodeAndStripHtml(rssSummary)}</p>
          ) : null}
          {rssLink ? (
            <a href={rssLink} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--easa-color-accent)] underline-offset-2 hover:underline">
              Read it on EASA
              <ExternalLink size={13} />
            </a>
          ) : null}
        </div>
      </section>

      {/* Where */}
      <section aria-labelledby="where" className="grid gap-2 md:grid-cols-[8rem_1fr]">
        <h2 id="where" className="text-xs font-semibold uppercase tracking-wide text-[var(--easa-color-text-muted)]">{REVIEW.where}</h2>
        <div className="space-y-2 text-sm text-[var(--easa-color-text-secondary)]">
          {sectionLabel || flightbookName ? (
            <p className="text-[var(--easa-color-text-primary)]">
              {flightbookName ? <span className="font-medium">{flightbookName}</span> : null}
              {flightbookName && sectionLabel ? ", " : null}
              {sectionLabel}
            </p>
          ) : (
            <p>{REVIEW.noSection}</p>
          )}
          {whyThisSection || aiRationale ? <p className="leading-relaxed">{whyThisSection ?? aiRationale}</p> : null}
          {sourceCitations.length > 0 ? (
            <details className="text-xs">
              <summary className="cursor-pointer text-[var(--easa-color-text-muted)]">Evidence the AI used ({Math.min(sourceCitations.length, 3)})</summary>
              <ul className="mt-2 space-y-2">
                {sourceCitations.slice(0, 3).map((c, i) => (
                  <li key={`${c.id ?? "c"}-${i}`} className="border-l-2 border-[var(--easa-color-border)] pl-3">
                    <p className="font-medium text-[var(--easa-color-text-secondary)]">
                      {[c.section_number ? `§${c.section_number}` : null, c.title].filter(Boolean).join(" ") || "Source"}
                    </p>
                    {c.quote ? <p className="mt-0.5 text-[var(--easa-color-text-muted)]">“{c.quote}”</p> : null}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      </section>

      {/* What changes */}
      <section aria-labelledby="what" className="space-y-3">
        <h2 id="what" className="text-xs font-semibold uppercase tracking-wide text-[var(--easa-color-text-muted)]">{REVIEW.whatChanges}</h2>
        {suggestedText ? (
          <div className="grid gap-4 rounded-xl border border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)] p-4 md:grid-cols-2 md:gap-6 md:p-5">
            <p className="text-xs font-semibold text-[var(--easa-color-text-muted)]">{REVIEW.currentText}</p>
            <p className="hidden text-xs font-semibold text-[var(--easa-color-text-muted)] md:block">{REVIEW.proposedText}</p>
            {mode === "edit" ? (
              <>
                <div className="max-h-[28rem] overflow-auto whitespace-pre-wrap text-sm leading-relaxed text-[var(--easa-color-text-secondary)]">
                  {sectionBody ?? "No current text."}
                </div>
                <textarea
                  ref={draftRef}
                  aria-label={REVIEW.proposedText}
                  className="easa-input min-h-[18rem] w-full resize-y text-sm leading-relaxed"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  disabled={!canManage || busy}
                />
              </>
            ) : sectionBody ? (
              <SideBySide current={sectionBody} proposed={draftText} />
            ) : (
              <>
                <p className="text-sm text-[var(--easa-color-text-muted)]">No current text for this section.</p>
                <div className="whitespace-pre-wrap text-sm leading-relaxed">{draftText}</div>
              </>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--easa-color-border)] p-5 text-sm text-[var(--easa-color-text-secondary)]">
            <p>The AI has not written a draft for this item yet.</p>
            {canManage && findingId ? (
              <button type="button" className="easa-btn secondary mt-3 text-sm" disabled={generating} onClick={() => void generateDraft()}>
                {generating ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
                {generating ? "Writing a draft…" : "Write a draft now"}
              </button>
            ) : null}
          </div>
        )}
        {suggestedText && !decided ? (
          <p className="text-xs text-[var(--easa-color-text-muted)]">
            AI draft. Approving writes it into the manual as a new version; the current text is kept and can be restored.
          </p>
        ) : null}
      </section>

      {/* Edit tools */}
      {mode === "edit" && canAct ? (
        <section className="easa-panel space-y-3 p-4">
          <p className="text-sm text-[var(--easa-color-text-secondary)]">
            Change the proposed text above, then approve. Or ask the AI to try again with a note.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="easa-input min-w-[16rem] flex-1 text-sm"
              placeholder="What should the new draft do differently? (optional)"
              value={revisionNote}
              onChange={(e) => setRevisionNote(e.target.value)}
            />
            <button type="button" className="easa-btn secondary text-sm" disabled={busy} onClick={() => void requestRevision()}>
              {REVIEW.requestRevision}
            </button>
          </div>
        </section>
      ) : null}

      {/* Not relevant */}
      {mode === "dismiss" && canAct ? (
        <section className="easa-panel space-y-3 p-4">
          <label className="block text-sm" htmlFor="dismiss-reason">
            Why does this not affect your manuals? The reason is kept in the audit trail.
          </label>
          <input ref={dismissRef} id="dismiss-reason" className="easa-input w-full text-sm" value={dismissReason} onChange={(e) => setDismissReason(e.target.value)} />
          <label className="flex items-center gap-2 text-sm text-[var(--easa-color-text-secondary)]">
            <input type="checkbox" checked={hideFuture} onChange={(e) => setHideFuture(e.target.checked)} />
            Also hide future {regPart ?? "similar"} updates for your school
          </label>
          <div className="flex gap-2">
            <button type="button" className="easa-btn primary text-sm" disabled={busy || !dismissReason.trim()} onClick={() => void dismiss()}>
              Confirm: not relevant
            </button>
            <button type="button" className="easa-btn quiet text-sm" onClick={() => setMode("view")}>
              Cancel
            </button>
          </div>
        </section>
      ) : null}

      {/* Notes */}
      <section className="border-t border-[var(--easa-color-border)] pt-4">
        <button type="button" aria-expanded={notesOpen} className="text-sm font-medium text-[var(--easa-color-text-secondary)]" onClick={() => setNotesOpen((o) => !o)}>
          {notesOpen ? "Hide notes" : notes.length ? `Notes (${notes.length})` : "Add a note for your team"}
        </button>
        {notesOpen ? (
          <div className="mt-3 space-y-3">
            {notes.map((note) => (
              <div key={note.id} className="text-sm">
                <p className="text-xs text-[var(--easa-color-text-muted)]">
                  {note.author_email ?? "Unknown user"} · {formatDayTime(note.created_at)}
                </p>
                <p className="mt-0.5 leading-relaxed">{note.body}</p>
              </div>
            ))}
            <textarea
              className="easa-input w-full resize-none text-sm"
              rows={2}
              placeholder="Add a note…"
              value={noteBody}
              onChange={(e) => setNoteBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submitNote();
              }}
            />
            <button type="button" className="easa-btn secondary text-sm" disabled={noteBusy || !noteBody.trim()} onClick={() => void submitNote()}>
              {noteBusy ? "Adding…" : "Add note"}
            </button>
          </div>
        ) : null}
      </section>

      {/* Decision bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)]/95 backdrop-blur lg:left-[232px]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3 lg:px-8">
          {!canManage ? (
            <p className="text-sm text-[var(--easa-color-text-muted)]">{REVIEW.readOnly}</p>
          ) : decided ? (
            <p className="text-sm text-[var(--easa-color-text-muted)]">
              This item has been decided. Earlier versions of the manual stay available under the manual&apos;s History.
            </p>
          ) : (
            <>
              <button type="button" className="easa-btn primary text-sm" disabled={!canAct || !suggestedText} onClick={() => void approve()}>
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} strokeWidth={2.2} />}
                {REVIEW.approve}
                <kbd className="easa-kbd ml-1 hidden !border-[var(--easa-color-on-accent)]/30 !bg-transparent !text-[var(--easa-color-on-accent)]/80 sm:inline-flex">A</kbd>
              </button>
              <button
                type="button"
                className="easa-btn secondary text-sm"
                aria-pressed={mode === "edit"}
                disabled={!canAct}
                onClick={() => {
                  setMode(mode === "edit" ? "view" : "edit");
                  window.setTimeout(() => draftRef.current?.focus(), 0);
                }}
              >
                <Pencil size={14} />
                {REVIEW.edit}
                <kbd className="easa-kbd ml-1 hidden sm:inline-flex">E</kbd>
              </button>
              <button
                type="button"
                className="easa-btn secondary text-sm"
                aria-pressed={mode === "dismiss"}
                disabled={!canAct}
                onClick={() => setMode(mode === "dismiss" ? "view" : "dismiss")}
              >
                <X size={14} />
                {REVIEW.notRelevant}
                <kbd className="easa-kbd ml-1 hidden sm:inline-flex">N</kbd>
              </button>
            </>
          )}
          {error ? <p className="w-full text-sm text-[var(--easa-color-danger)]">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}
