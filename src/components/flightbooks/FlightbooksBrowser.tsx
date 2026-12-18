"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import DownloadFlightbookButton from "@/components/flightbooks/DownloadFlightbookButton";
import FlightbookUpload from "@/components/flightbooks/FlightbookUpload";
import type { FlightbookSummary } from "@/lib/types/domain";
import { formatWhen } from "@/lib/utils/format-date";

/** Each manual appears once, with its current version and its open review items. */
export default function FlightbooksBrowser({ books, canEdit }: { books: FlightbookSummary[]; canEdit: boolean }) {
  const router = useRouter();

  if (books.length === 0) {
    return (
      <div className="space-y-6">
        <header>
          <h1 className="easa-page-title">Manuals</h1>
          <p className="mt-1 max-w-prose text-sm text-[var(--easa-color-text-muted)]">
            Upload the manuals your school must keep in line with EASA: your operations manual, training manual and
            any others. Flight Lyceum compares every EASA update against them and drafts the changes for you to approve.
          </p>
        </header>
        {canEdit ? (
          <FlightbookUpload existingBooks={[]} onUploaded={() => router.refresh()} />
        ) : (
          <p className="text-sm text-[var(--easa-color-text-muted)]">
            No manuals yet. Your school&apos;s admin or compliance manager can upload them.
          </p>
        )}
      </div>
    );
  }

  const sorted = [...books].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="easa-page-title">Manuals</h1>
          <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
            The current version of each of your school&apos;s manuals.
          </p>
        </div>
        {canEdit ? (
          <Link className="easa-btn secondary text-sm" href="/manuals/upload">
            <Upload size={15} strokeWidth={1.75} /> Upload a manual
          </Link>
        ) : null}
      </header>

      <ul className="easa-list">
        {sorted.map((book) => {
          const latest = [...(book.generatedCopies ?? [])].sort((a, b) => b.version_number - a.version_number)[0];
          const open = book.pendingUpdateCount ?? 0;
          return (
            <li key={book.id} className="easa-list-row items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/manuals/${book.id}`} className="text-sm font-semibold hover:underline">
                  {book.name}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--easa-color-text-muted)]">
                  {[
                    book.doc_type,
                    latest ? `Version ${latest.version_number}` : book.version_label || "Original upload",
                    formatWhen(latest?.created_at ?? book.created_at, { withTime: false }),
                    `${book.sectionCount} ${book.sectionCount === 1 ? "section" : "sections"}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              {open > 0 ? (
                <Link href="/inbox" className="easa-status is-risk-medium hover:underline">
                  {open} open {open === 1 ? "item" : "items"}
                </Link>
              ) : (
                <span className="easa-status is-ok">Up to date</span>
              )}
              <DownloadFlightbookButton id={book.id} name={book.name} compact exportId={latest?.id} label="Download" />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
