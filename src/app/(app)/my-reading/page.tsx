import Link from "next/link";
import { redirect } from "next/navigation";
import MyReadingClient, { type ReadingItem } from "@/components/reading/MyReadingClient";
import { getTrainingPageContext, loadAcknowledgements } from "@/services/training";
import { getSupabaseAdminClient } from "@/lib/supabase/access";
import { formatWhen } from "@/lib/utils/format-date";

type ApprovedChange = {
  id: string;
  ai_rationale: string | null;
  updated_at: string;
  flightbook_sections:
    | { section_number: string | null; title: string | null; flightbooks: { id: string; name: string } | { id: string; name: string }[] | null }
    | { section_number: string | null; title: string | null; flightbooks: { id: string; name: string } | { id: string; name: string }[] | null }[]
    | null;
};

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export default async function MyReadingPage() {
  const ctx = await getTrainingPageContext();
  if (!ctx.orgId) redirect("/");

  const acks = await loadAcknowledgements(ctx.orgId, ctx.userId, ctx.role);
  const toSign: ReadingItem[] = acks.schemaReady
    ? acks.acknowledgements
        .filter((row) => row.user_id === ctx.userId && row.status === "pending")
        .map((row) => {
          const assignment = one(row.document_assignments);
          return { id: row.id, title: assignment?.title ?? "Assigned reading", dueAt: assignment?.due_at ?? null };
        })
    : [];

  const since = new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await getSupabaseAdminClient()
    .from("proposed_updates")
    .select("id, ai_rationale, updated_at, flightbook_sections ( section_number, title, flightbooks ( id, name ) )")
    .eq("organization_id", ctx.orgId)
    .eq("status", "approved")
    .gte("updated_at", since)
    .order("updated_at", { ascending: false })
    .limit(30);
  const changes = ((data ?? []) as unknown as ApprovedChange[]).filter((c) => one(c.flightbook_sections));

  return (
    <div className="space-y-10">
      <header>
        <h1 className="easa-page-title">My reading</h1>
        <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
          Changes to your school&apos;s manuals, and the reading you have been asked to sign.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">To read and sign</h2>
        <MyReadingClient items={toSign} />
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Recent manual changes</h2>
        {changes.length === 0 ? (
          <p className="text-sm text-[var(--easa-color-text-muted)]">
            No manual has changed in the last 60 days. Approved changes will appear here.
          </p>
        ) : (
          <ul className="easa-list">
            {changes.map((change) => {
              const section = one(change.flightbook_sections);
              const manual = one(section?.flightbooks);
              return (
                <li key={change.id} className="easa-list-row">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">
                      {section?.section_number ? `§${section.section_number} ` : ""}
                      {section?.title ?? "Manual section"}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--easa-color-text-muted)]">
                      {manual?.name ?? "Manual"} · changed {formatWhen(change.updated_at, { withTime: false })}
                    </p>
                    {change.ai_rationale ? (
                      <p className="mt-1.5 line-clamp-3 text-sm text-[var(--easa-color-text-secondary)]">
                        <span className="font-medium text-[var(--easa-color-text-primary)]">Why: </span>
                        {change.ai_rationale}
                      </p>
                    ) : null}
                  </div>
                  {manual?.id ? (
                    <Link href={`/manuals/${manual.id}`} className="easa-btn quiet shrink-0 text-sm">
                      Read
                    </Link>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">Your training</h2>
        <div className="flex flex-wrap gap-2">
          <Link href="/training/assignments" className="easa-btn secondary text-sm">Assignments</Link>
          <Link href="/training/programmes" className="easa-btn secondary text-sm">Programmes and lessons</Link>
          {ctx.role === "instructor" ? (
            <Link href="/training/signoffs" className="easa-btn secondary text-sm">Sign-offs</Link>
          ) : null}
        </div>
      </section>
    </div>
  );
}
