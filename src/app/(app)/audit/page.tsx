import { redirect } from "next/navigation";
import AuditSnapshotCard from "@/components/audit/AuditSnapshotCard";
import ExportsTab from "@/components/admin/ExportsTab";
import { getOrgScopedContext } from "@/lib/supabase/access";
import {
  loadDashboardOperationalStats,
  loadDashboardSetupSummary,
  loadDashboardStats,
  loadLatestAuditSnapshot,
  loadRecentPipelineRun,
} from "@/services/dashboard";
import { formatWhen } from "@/lib/utils/format-date";

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-[var(--easa-color-border)] pt-6">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 max-w-prose text-sm text-[var(--easa-color-text-muted)]">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

export default async function AuditPage() {
  const ctx = await getOrgScopedContext(["admin", "compliance_manager"]);
  if (!ctx) redirect("/dashboard");

  const [snapshot, run, stats, ops, setup] = await Promise.all([
    loadLatestAuditSnapshot(ctx.orgId),
    loadRecentPipelineRun(ctx.orgId),
    loadDashboardStats(ctx.orgId),
    loadDashboardOperationalStats(ctx.orgId, ctx.userId),
    loadDashboardSetupSummary(ctx.orgId),
  ]);

  const defaultEnd = new Date();
  const defaultStart = new Date(defaultEnd.getTime() - 90 * 24 * 60 * 60 * 1000);
  const runStatus = (run?.status ?? "").toLowerCase();
  const runOk = runStatus === "completed" || runStatus === "success";
  const runAt = run?.finishedAt ?? run?.startedAt ?? null;

  return (
    <div className="space-y-8">
      <header>
        <h1 className="easa-page-title">Audit</h1>
        <p className="mt-1 max-w-prose text-sm text-[var(--easa-color-text-muted)]">
          The record a CAA inspector asks for: what changed, who approved it, and every dated version of your manuals.
        </p>
      </header>

      <Section title="Compliance report" description="Every approval, dismissal and open item in a date range, as a document you can hand over.">
        <form action="/api/reports/compliance" method="GET" className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="block text-xs text-[var(--easa-color-text-muted)]">From</span>
            <input type="date" name="start" defaultValue={defaultStart.toISOString().slice(0, 10)} className="easa-input text-sm" />
          </label>
          <label className="space-y-1">
            <span className="block text-xs text-[var(--easa-color-text-muted)]">To</span>
            <input type="date" name="end" defaultValue={defaultEnd.toISOString().slice(0, 10)} className="easa-input text-sm" />
          </label>
          <button type="submit" className="easa-btn primary text-sm">Download report</button>
        </form>
      </Section>

      <Section title="Audit snapshots">
        <AuditSnapshotCard latest={snapshot} />
      </Section>

      <Section title="This week">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-4">
          {[
            ["Changes approved", stats.approvedThisWeek],
            ["New EASA changes, last 7 days", stats.newChanges7d],
            ["Readings not yet signed", ops.studentsPendingAcknowledgement],
            ["Sign-offs waiting", ops.instructorsPendingSignoff],
          ].map(([label, value]) => (
            <div key={label as string}>
              <dt className="text-xs text-[var(--easa-color-text-muted)]">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <Section title="EASA monitoring">
        <p className="text-sm text-[var(--easa-color-text-secondary)]">
          <span className={`easa-status mr-2 ${runOk ? "is-ok" : run ? "is-risk-high" : "is-neutral"}`}>
            {runOk ? "Working" : run ? (runStatus === "running" ? "Running" : "Needs attention") : "Not run yet"}
          </span>
          {runAt ? `Last check ${formatWhen(runAt).replace(/^Today/, "today").replace(/^Yesterday/, "yesterday")}. ` : ""}
          {setup.rssSourceCount > 0
            ? `${setup.activeRssCount} of ${setup.rssSourceCount} EASA sources switched on.`
            : "No EASA sources are set up."}
        </p>
      </Section>

      <Section title="Records and versions" description="Download the evidence registers and every saved version of your manuals.">
        <ExportsTab />
      </Section>
    </div>
  );
}
