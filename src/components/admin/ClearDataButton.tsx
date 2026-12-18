"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";

/**
 * Settings → Danger zone. Deletes the school's pipeline data (EASA updates,
 * AI findings, review items). Manuals and settings are kept. The admin has to
 * type the school's name before the button works, so it is never one click.
 */
export default function ClearDataButton({ schoolName }: { schoolName: string }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const expected = schoolName.trim();
  const matches = expected.length > 0 && typed.trim() === expected;

  async function handleClear() {
    if (!matches) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/clear-data", { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; errors?: string[] };
      if (!res.ok || !json.ok) {
        setMessage({ tone: "error", text: json.errors?.join(", ") ?? "The data was not cleared. Try again, or contact support if it keeps failing." });
        return;
      }
      setTyped("");
      setMessage({ tone: "ok", text: "Cleared. The next EASA check will start from an empty inbox." });
    } catch {
      setMessage({ tone: "error", text: "The connection dropped before the data was cleared. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-[var(--easa-color-danger)]/30 p-5">
      <h2 className="text-base font-semibold text-[var(--easa-color-danger)]">Clear all EASA data</h2>
      <p className="mt-1 max-w-prose text-sm text-[var(--easa-color-text-secondary)]">
        Deletes every EASA update, AI finding and review item for your school. Your manuals, their versions and
        your settings are kept. This cannot be undone.
      </p>
      <label className="mt-4 block text-sm" htmlFor="confirm-school-name">
        Type <span className="font-semibold">{expected || "your school's name"}</span> to confirm
      </label>
      <input
        id="confirm-school-name"
        className="easa-input mt-1.5 w-full max-w-sm text-sm"
        autoComplete="off"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
      <div className="mt-3">
        <button type="button" className="easa-btn danger text-sm" disabled={!matches || busy} onClick={() => void handleClear()}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : null}
          {busy ? "Clearing…" : "Clear all EASA data"}
        </button>
      </div>
      {message ? (
        <p className={`mt-3 text-sm ${message.tone === "ok" ? "text-[var(--easa-color-ok)]" : "text-[var(--easa-color-danger)]"}`}>
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
