"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { formatWhen } from "@/lib/utils/format-date";

export type ReadingItem = {
  id: string;
  title: string;
  dueAt: string | null;
};

export default function MyReadingClient({ items }: { items: ReadingItem[] }) {
  const [done, setDone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function markRead(id: string) {
    setBusy(id);
    setError(null);
    try {
      const res = await fetch("/api/training/acknowledgements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, acknowledgementNote: null }),
      });
      if (!res.ok) throw new Error();
      setDone((prev) => new Set(prev).add(id));
    } catch {
      setError("That did not save. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  const open = items.filter((i) => !done.has(i.id));

  if (items.length === 0 || open.length === 0) {
    return (
      <p className="text-sm text-[var(--easa-color-text-muted)]">
        {items.length === 0
          ? "Nothing to sign. When your school assigns you reading, it will appear here."
          : "All signed. Thank you."}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <ul className="easa-list">
        {open.map((item) => (
          <li key={item.id} className="easa-list-row items-center">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">{item.title}</p>
              <p className="mt-0.5 text-xs text-[var(--easa-color-text-muted)]">
                {item.dueAt ? `Due ${formatWhen(item.dueAt, { withTime: false })}` : "No due date"}
              </p>
            </div>
            <button
              type="button"
              className="easa-btn primary shrink-0 text-sm"
              disabled={busy === item.id}
              onClick={() => void markRead(item.id)}
            >
              <Check size={15} strokeWidth={2} />
              {busy === item.id ? "Saving…" : "Mark as read"}
            </button>
          </li>
        ))}
      </ul>
      {error ? <p className="text-xs text-[var(--easa-color-danger)]">{error}</p> : null}
    </div>
  );
}
