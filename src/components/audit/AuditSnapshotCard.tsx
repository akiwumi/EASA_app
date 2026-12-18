"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { AuditSnapshotPreview } from "@/services/dashboard";
import { formatDayTime } from "@/lib/utils/format-date";

/** Locks a dated baseline: every manual exported, plus queue and source counts. */
export default function AuditSnapshotCard({ latest }: { latest: AuditSnapshotPreview | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function take() {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/audit-snapshots", { method: "POST" });
      const payload = (await res.json().catch(() => ({}))) as { error?: string; exports?: unknown[] };
      if (!res.ok || payload.error) throw new Error(payload.error ?? "The snapshot was not saved.");
      const n = payload.exports?.length ?? 0;
      setMessage({ tone: "ok", text: `Saved, with ${n} manual ${n === 1 ? "export" : "exports"}.` });
      router.refresh();
    } catch (error) {
      setMessage({ tone: "error", text: `${error instanceof Error ? error.message : "The snapshot was not saved."} Try again.` });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="min-w-0 flex-1">
        {latest ? (
          <p className="text-sm text-[var(--easa-color-text-secondary)]">
            Last snapshot <span className="font-medium text-[var(--easa-color-text-primary)]">{latest.label}</span>,{" "}
            {formatDayTime(latest.createdAt)}. {latest.flightbookCount} {latest.flightbookCount === 1 ? "manual" : "manuals"},{" "}
            {latest.pendingReviewCount} open review {latest.pendingReviewCount === 1 ? "item" : "items"}.
          </p>
        ) : (
          <p className="text-sm text-[var(--easa-color-text-secondary)]">
            No snapshot yet. A snapshot saves a copy of every manual and the state of the inbox, so you can show an
            inspector exactly where things stood on a given day.
          </p>
        )}
        {message ? (
          <p className={`mt-1 text-sm ${message.tone === "ok" ? "text-[var(--easa-color-ok)]" : "text-[var(--easa-color-danger)]"}`}>
            {message.text}
          </p>
        ) : null}
      </div>
      <button type="button" className="easa-btn secondary text-sm" disabled={busy} onClick={() => void take()}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : null}
        {busy ? "Saving…" : "Take a snapshot"}
      </button>
    </div>
  );
}
