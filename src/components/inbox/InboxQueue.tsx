"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ChevronDown, ChevronRight, Download, Loader2, MapPin, SlidersHorizontal, X } from "lucide-react";
import type { UpdateQueueItem } from "@/lib/types/domain";
import { getConfidenceLevel, type ConfidenceLevel } from "@/lib/utils/confidence";
import { formatWhen } from "@/lib/utils/format-date";
import { INBOX } from "@/lib/ui-copy";
import type { EasaUpdate } from "@/lib/ai-scraper";
import AddToQueueButton from "@/components/results/AddToQueueButton";

export type InboxTab = "review" | "drafting" | "done";

type Chip = "highRisk" | "needsChange" | "lowConfidence";

type PanelFilters = {
  classification: "" | "mandatory" | "recommended" | "watchlist";
  risk: "" | "high" | "medium" | "low";
  confidence: "" | ConfidenceLevel;
  match: "" | "matched" | "partial" | "unmatched";
};

const EMPTY_PANEL: PanelFilters = { classification: "", risk: "", confidence: "", match: "" };

const CONFIDENCE_WORD: Record<ConfidenceLevel, string> = { high: "High", medium: "Medium", low: "Low" };

function relevance(item: UpdateQueueItem): "matched" | "partial" | "unmatched" {
  if (item.flightbook_sections?.title) return "matched";
  const ms = (item.ai_mapped_section ?? "").trim();
  if (ms && !ms.toLowerCase().startsWith("general")) return "partial";
  return "unmatched";
}

function needsManualChange(item: UpdateQueueItem) {
  const risk = (item.risk_level ?? "").toLowerCase();
  const cls = (item.classification ?? "").toLowerCase();
  return cls === "mandatory" && (risk === "high" || risk === "medium");
}

function partOf(item: UpdateQueueItem) {
  return item.reg_part ?? item.reg_changes?.reg_documents?.part ?? "General";
}

function itemTitle(item: UpdateQueueItem) {
  const reg = [
    item.reg_changes?.reg_documents?.part,
    item.reg_changes?.reg_documents?.reg_number,
    item.reg_changes?.section_ref,
  ].filter(Boolean).join(" · ");
  return reg || item.ai_rationale?.slice(0, 90) || "EASA update";
}

function whereLabel(item: UpdateQueueItem) {
  const level = relevance(item);
  if (level === "matched") {
    const num = item.flightbook_sections?.section_number;
    return `${num ? `§${num} ` : ""}${item.flightbook_sections?.title ?? ""}`.trim();
  }
  if (level === "partial") return (item.ai_mapped_section ?? "").replace(/^\[.*?\]\s*/, "");
  return "No matching section";
}

function RiskWord({ risk }: { risk: string }) {
  const r = (risk ?? "").toLowerCase();
  const tone = r === "high" ? "is-risk-high" : r === "medium" ? "is-risk-medium" : "is-risk-low";
  return <span className={`easa-status ${tone}`}>{r ? `${r[0].toUpperCase()}${r.slice(1)} risk` : "Risk unknown"}</span>;
}

function ConfidenceWord({ item }: { item: UpdateQueueItem }) {
  const level = getConfidenceLevel(item.confidence_score, item.ai_confidence_label);
  const title = item.confidence_score != null ? `${Math.round(Number(item.confidence_score))}% confidence` : undefined;
  return (
    <span className="text-xs text-[var(--easa-color-text-muted)]" title={title}>
      {CONFIDENCE_WORD[level]} confidence
    </span>
  );
}

function exportCsv(items: UpdateQueueItem[]) {
  const headers = ["ID", "Risk", "Confidence", "Regulation", "Section Ref", "Manual section", "Drafted", "Created"];
  const rows = items.map((item) => [
    item.id,
    item.risk_level,
    CONFIDENCE_WORD[getConfidenceLevel(item.confidence_score, item.ai_confidence_label)],
    item.reg_changes?.reg_documents?.reg_number ?? "",
    item.reg_changes?.section_ref ?? "",
    item.flightbook_sections?.title ?? "",
    item.ai_suggested_text ? "Yes" : "No",
    new Date(item.created_at).toISOString(),
  ]);
  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `inbox-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

async function fetchItems(params: Record<string, string>) {
  const res = await fetch(`/api/updates?${new URLSearchParams({ limit: "100", ...params })}`);
  if (!res.ok) throw new Error("load failed");
  const json = (await res.json()) as { items?: UpdateQueueItem[]; total?: number };
  return { items: json.items ?? [], total: json.total ?? 0 };
}

export default function InboxQueue({
  canManage,
  initialTab,
  initialGroupByPart,
  unmatched,
}: {
  canManage: boolean;
  initialTab: InboxTab;
  initialGroupByPart: boolean;
  unmatched: EasaUpdate[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<InboxTab>(initialTab);
  const [items, setItems] = useState<UpdateQueueItem[]>([]);
  const [counts, setCounts] = useState<{ review: number; drafting: number }>({ review: 0, drafting: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [groupByPart, setGroupByPart] = useState(initialGroupByPart);
  const [chips, setChips] = useState<Set<Chip>>(new Set());
  const [panel, setPanel] = useState<PanelFilters>(EMPTY_PANEL);
  const [panelOpen, setPanelOpen] = useState(false);
  const [unmatchedOpen, setUnmatchedOpen] = useState(false);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkMode, setBulkMode] = useState<null | "dismiss" | "approve">(null);
  const [bulkReason, setBulkReason] = useState("This regulation part does not apply to our operation.");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  const load = useCallback(async (which: InboxTab) => {
    setLoading(true);
    setError(null);
    setSelected(new Set());
    try {
      const [review, drafting] = await Promise.all([
        fetchItems({ actionOnly: "1", hasDraft: "1" }),
        fetchItems({ actionOnly: "1", hasDraft: "0" }),
      ]);
      setCounts({ review: review.total, drafting: drafting.total });
      if (which === "review") setItems(review.items);
      else if (which === "drafting") setItems(drafting.items);
      else setItems((await fetchItems({ done: "1" })).items);
    } catch {
      setError(INBOX.loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(tab), 0);
    return () => window.clearTimeout(timer);
  }, [load, tab]);

  // Keep the URL in step so refresh and back land on the same tab.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (tab === "review") url.searchParams.delete("tab");
    else url.searchParams.set("tab", tab);
    if (groupByPart) url.searchParams.set("group", "part");
    else url.searchParams.delete("group");
    window.history.replaceState(window.history.state, "", url);
  }, [tab, groupByPart]);

  const visible = useMemo(() => {
    return items.filter((item) => {
      const conf = getConfidenceLevel(item.confidence_score, item.ai_confidence_label);
      if (chips.has("highRisk") && item.risk_level !== "high") return false;
      if (chips.has("needsChange") && !needsManualChange(item)) return false;
      if (chips.has("lowConfidence") && conf !== "low") return false;
      if (panel.classification && item.classification !== panel.classification) return false;
      if (panel.risk && item.risk_level !== panel.risk) return false;
      if (panel.confidence && conf !== panel.confidence) return false;
      if (panel.match && relevance(item) !== panel.match) return false;
      return true;
    });
  }, [items, chips, panel]);

  const chipCounts = useMemo(() => ({
    highRisk: items.filter((i) => i.risk_level === "high").length,
    needsChange: items.filter(needsManualChange).length,
    lowConfidence: items.filter((i) => getConfidenceLevel(i.confidence_score, i.ai_confidence_label) === "low").length,
  }), [items]);

  const panelTags = (Object.entries(panel) as [keyof PanelFilters, string][]).filter(([, v]) => v);
  const anyFilter = chips.size > 0 || panelTags.length > 0;

  const groups = useMemo(() => {
    if (!groupByPart || tab !== "review") return [{ part: null as string | null, rows: visible }];
    const map = new Map<string, UpdateQueueItem[]>();
    for (const item of visible) {
      const key = partOf(item);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    }
    return [...map.entries()]
      .sort(([a], [b]) => (a === "General" ? 1 : b === "General" ? -1 : a.localeCompare(b)))
      .map(([part, rows]) => ({ part: part as string | null, rows }));
  }, [visible, groupByPart, tab]);

  function toggleChip(chip: Chip) {
    setChips((prev) => {
      const next = new Set(prev);
      if (next.has(chip)) next.delete(chip);
      else next.add(chip);
      return next;
    });
  }

  function toggleSelected(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function runBulk() {
    if (!bulkMode || selected.size === 0) return;
    setBulkBusy(true);
    setBulkError(null);
    try {
      if (bulkMode === "approve") {
        const res = await fetch("/api/updates", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: Array.from(selected), action: "approved" }),
        });
        if (!res.ok) {
          const json = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(json.error ?? "Approval failed.");
        }
      } else {
        const chosen = items.filter((i) => selected.has(i.id));
        for (const item of chosen) {
          const res = await fetch("/api/findings/mark-not-relevant", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              findingId: item.finding_id ?? null,
              proposedUpdateId: item.id,
              dismissalReason: bulkReason,
            }),
          });
          if (!res.ok) {
            const json = (await res.json().catch(() => ({}))) as { error?: string };
            throw new Error(json.error ?? "Could not mark every item as not relevant.");
          }
        }
      }
      setBulkMode(null);
      await load(tab);
      router.refresh();
    } catch (err) {
      setBulkError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBulkBusy(false);
    }
  }

  const tabs: { id: InboxTab; label: string; count?: number }[] = [
    { id: "review", label: INBOX.tabs.toReview, count: counts.review },
    { id: "drafting", label: INBOX.tabs.drafting, count: counts.drafting },
    { id: "done", label: INBOX.tabs.done },
  ];

  const emptyText = tab === "review" ? INBOX.emptyToReview : tab === "drafting" ? INBOX.emptyDrafting : INBOX.emptyDone;
  const selectable = canManage && tab === "review";

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="easa-page-title">{INBOX.title}</h1>
          <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">{INBOX.subtitle}</p>
        </div>
        {tab === "review" && items.length > 0 ? (
          <button type="button" className="easa-btn quiet flex items-center gap-2 text-sm" onClick={() => exportCsv(visible)}>
            <Download size={15} strokeWidth={1.75} />
            Export CSV
          </button>
        ) : null}
      </header>

      <div role="tablist" aria-label="Inbox" className="flex gap-1 border-b border-[var(--easa-color-border)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => { setTab(t.id); setChips(new Set()); setPanel(EMPTY_PANEL); }}
            className={`-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition ${
              tab === t.id
                ? "border-[var(--easa-color-accent)] text-[var(--easa-color-text-primary)]"
                : "border-transparent text-[var(--easa-color-text-muted)] hover:text-[var(--easa-color-text-secondary)]"
            }`}
          >
            {t.label}
            {t.count ? (
              <span className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none ${
                t.id === "review" ? "bg-[var(--easa-color-accent)] text-[var(--easa-color-on-accent)]" : "bg-[var(--easa-color-surface-2)] text-[var(--easa-color-text-muted)]"
              }`}>
                {t.count}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {/* Filters: shown only when there is something to filter. */}
      {!loading && !error && items.length > 0 && tab === "review" ? (
        <div className="flex flex-wrap items-center gap-2">
          {([
            ["highRisk", INBOX.chips.highRisk],
            ["needsChange", INBOX.chips.needsManualChange],
            ["lowConfidence", INBOX.chips.lowConfidence],
          ] as [Chip, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={chips.has(id)}
              onClick={() => toggleChip(id)}
              className={`easa-chip ${chips.has(id) ? "is-on" : ""}`}
            >
              {label}
              <span className="easa-chip-count">{chipCounts[id]}</span>
            </button>
          ))}
          <button type="button" className="easa-chip" onClick={() => setPanelOpen(true)}>
            <SlidersHorizontal size={13} strokeWidth={1.85} />
            {INBOX.filter}
          </button>
          {panelTags.map(([key, value]) => (
            <button
              key={key}
              type="button"
              className="easa-chip is-on"
              onClick={() => setPanel((p) => ({ ...p, [key]: "" }))}
              aria-label={`Remove ${key} filter`}
            >
              {key === "match" ? { matched: "Section matched", partial: "AI suggested section", unmatched: "No section match" }[value] : `${value[0].toUpperCase()}${value.slice(1)}`}
              <X size={12} strokeWidth={2} />
            </button>
          ))}
          {anyFilter ? (
            <button type="button" className="text-xs text-[var(--easa-color-text-muted)] underline underline-offset-2" onClick={() => { setChips(new Set()); setPanel(EMPTY_PANEL); }}>
              {INBOX.clearFilters}
            </button>
          ) : null}
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm text-[var(--easa-color-text-secondary)]">
            <input type="checkbox" checked={groupByPart} onChange={(e) => setGroupByPart(e.target.checked)} />
            {INBOX.groupByPart}
          </label>
        </div>
      ) : null}

      {selectable && selected.size > 0 ? (
        <div className="easa-panel space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <p className="mr-auto text-sm font-medium">{selected.size} selected</p>
            <button type="button" className="easa-btn secondary text-sm" disabled={bulkBusy} onClick={() => setBulkMode("dismiss")}>
              Mark as not relevant
            </button>
            <button type="button" className="easa-btn secondary text-sm" disabled={bulkBusy} onClick={() => setBulkMode("approve")}>
              Approve all
            </button>
            <button type="button" className="easa-btn quiet text-sm" onClick={() => { setSelected(new Set()); setBulkMode(null); }}>
              Clear
            </button>
          </div>
          {bulkMode === "dismiss" ? (
            <div className="space-y-2">
              <label className="block text-xs text-[var(--easa-color-text-muted)]" htmlFor="bulk-reason">
                One reason for all {selected.size}. It is kept in the audit trail.
              </label>
              <input id="bulk-reason" className="easa-input w-full text-sm" value={bulkReason} onChange={(e) => setBulkReason(e.target.value)} />
              <button type="button" className="easa-btn primary text-sm" disabled={bulkBusy || !bulkReason.trim()} onClick={() => void runBulk()}>
                {bulkBusy ? "Saving…" : `Confirm: ${selected.size} not relevant`}
              </button>
            </div>
          ) : null}
          {bulkMode === "approve" ? (
            <div className="space-y-2">
              <p className="text-xs text-[var(--easa-color-text-muted)]">
                Each draft is applied to its manual section as written. The previous text is kept as a version you can restore.
              </p>
              <button type="button" className="easa-btn primary text-sm" disabled={bulkBusy} onClick={() => void runBulk()}>
                {bulkBusy ? "Approving…" : `Confirm: approve ${selected.size}`}
              </button>
            </div>
          ) : null}
          {bulkError ? <p className="text-xs text-[var(--easa-color-danger)]">{bulkError}</p> : null}
        </div>
      ) : null}

      {loading ? (
        <p className="flex items-center gap-2 py-8 text-sm text-[var(--easa-color-text-muted)]">
          <Loader2 size={15} className="animate-spin" /> Loading…
        </p>
      ) : error ? (
        <p className="flex items-start gap-2 py-8 text-sm text-[var(--easa-color-danger)]">
          <AlertCircle size={15} strokeWidth={1.75} className="mt-0.5" /> {error}
        </p>
      ) : items.length === 0 ? (
        <p className="py-10 text-sm text-[var(--easa-color-text-muted)]">{emptyText}</p>
      ) : visible.length === 0 ? (
        <p className="py-10 text-sm text-[var(--easa-color-text-muted)]">{INBOX.emptyFiltered}</p>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.part ?? "all"} className="space-y-2">
              {group.part ? (
                <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--easa-color-text-muted)]">
                  {group.part} · {group.rows.length}
                </h2>
              ) : null}
              <ul className="easa-list">
                {group.rows.map((item) => (
                  <li key={item.id} className="easa-list-row">
                    {selectable ? (
                      <input
                        type="checkbox"
                        aria-label="Select item"
                        className="mt-1 h-4 w-4 shrink-0"
                        checked={selected.has(item.id)}
                        onChange={() => toggleSelected(item.id)}
                      />
                    ) : null}
                    {tab === "drafting" ? (
                      <Loader2 size={15} className="mt-0.5 shrink-0 animate-spin text-[var(--easa-color-text-muted)]" aria-label="Drafting" />
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--easa-color-text-primary)]">{itemTitle(item)}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--easa-color-text-secondary)]">
                        <MapPin size={11} strokeWidth={2} className="shrink-0" />
                        <span className="truncate">{whereLabel(item)}</span>
                      </p>
                      {tab !== "drafting" && item.ai_rationale ? (
                        <p className="mt-1.5 line-clamp-2 text-sm text-[var(--easa-color-text-secondary)]">{item.ai_rationale}</p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        {tab === "done" ? (
                          <span className={`easa-status ${item.status === "approved" ? "is-ok" : "is-neutral"}`}>
                            {item.status === "approved" ? "Approved" : "Not relevant"}
                          </span>
                        ) : (
                          <RiskWord risk={item.risk_level} />
                        )}
                        {tab === "review" ? <ConfidenceWord item={item} /> : null}
                        <span className="text-xs text-[var(--easa-color-text-muted)]">
                          {formatWhen(tab === "done" ? item.updated_at : item.created_at)}
                        </span>
                      </div>
                    </div>
                    {tab !== "drafting" ? (
                      <Link href={`/inbox/${item.id}`} className={`easa-btn ${tab === "review" ? "primary" : "quiet"} shrink-0 text-sm`}>
                        {tab === "review" ? INBOX.open : "Open"}
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {canManage && tab === "review" && unmatched.length > 0 ? (
        <section className="border-t border-[var(--easa-color-border)] pt-4">
          <button
            type="button"
            aria-expanded={unmatchedOpen}
            className="flex items-center gap-2 text-sm font-medium text-[var(--easa-color-text-secondary)]"
            onClick={() => setUnmatchedOpen((o) => !o)}
          >
            {unmatchedOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
            {INBOX.unmatched} ({unmatched.length})
          </button>
          {unmatchedOpen ? (
            <>
              <p className="mt-2 text-xs text-[var(--easa-color-text-muted)]">
                EASA published these, but the AI did not tie them to a section of your manuals. Add one to the inbox if you think it matters.
              </p>
              <ul className="easa-list mt-3">
                {unmatched.map((u) => (
                  <li key={u.id} className="easa-list-row">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{u.title}</p>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--easa-color-text-secondary)]">{u.summary}</p>
                      <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">{formatWhen(u.publishedAt, { withTime: false, fallback: "" })}</p>
                    </div>
                    <AddToQueueButton findingId={u.id} />
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}

      {panelOpen ? (
        <div className="fixed inset-0 z-[70] flex justify-end bg-[var(--easa-color-overlay)]" onClick={() => setPanelOpen(false)}>
          <aside
            role="dialog"
            aria-label="Filters"
            className="flex h-full w-full max-w-sm flex-col gap-5 overflow-y-auto bg-[var(--easa-color-surface-1)] p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{INBOX.filter}</h2>
              <button type="button" aria-label="Close filters" className="easa-btn quiet p-1.5" onClick={() => setPanelOpen(false)}>
                <X size={16} />
              </button>
            </div>
            {([
              ["classification", "Category", [["mandatory", "Mandatory"], ["recommended", "Recommended"], ["watchlist", "Watchlist"]]],
              ["risk", "Risk", [["high", "High"], ["medium", "Medium"], ["low", "Low"]]],
              ["confidence", "Confidence", [["high", "High"], ["medium", "Medium"], ["low", "Low"]]],
              ["match", "Manual section", [["matched", "Section matched"], ["partial", "AI suggested section"], ["unmatched", "No section match"]]],
            ] as [keyof PanelFilters, string, [string, string][]][]).map(([key, label, options]) => (
              <fieldset key={key} className="space-y-2">
                <legend className="text-xs font-semibold uppercase tracking-wide text-[var(--easa-color-text-muted)]">{label}</legend>
                <div className="flex flex-wrap gap-2">
                  {[["", "Any"], ...options].map(([value, text]) => (
                    <button
                      key={value || "any"}
                      type="button"
                      aria-pressed={panel[key] === value}
                      className={`easa-chip ${panel[key] === value ? "is-on" : ""}`}
                      onClick={() => setPanel((p) => ({ ...p, [key]: value }))}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
            <button type="button" className="easa-btn primary mt-auto text-sm" onClick={() => setPanelOpen(false)}>
              Show {visible.length} {visible.length === 1 ? "item" : "items"}
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
