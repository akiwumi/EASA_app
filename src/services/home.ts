import { getSupabaseAdminClient } from "@/lib/supabase/access";
import { loadDashboardSetupSummary } from "@/services/dashboard";

export type HomeManual = {
  id: string;
  name: string;
  versionNumber: number | null;
  versionDate: string | null;
  openItems: number;
};

export type HomeData = {
  toReview: number;
  drafting: number;
  firstReviewId: string | null;
  manuals: HomeManual[];
  lastCheckAt: string | null;
  lastCheckStatus: string | null;
  lastCheckOk: boolean;
  sourcesActive: number;
  sourcesTotal: number;
  hasManual: boolean;
  hasCompletedCheck: boolean;
};

const RISK_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 };
const ACTIONABLE_DAYS = 90;

/** Pending review items, ordered the way the inbox orders them: risk, then newest. */
export async function loadReviewOrder(organizationId: string) {
  const admin = getSupabaseAdminClient();
  const since = new Date(Date.now() - ACTIONABLE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const { data } = await admin
    .from("proposed_updates")
    .select("id, risk_level, created_at, ai_suggested_text, flightbook_section_id")
    .eq("organization_id", organizationId)
    .eq("status", "pending")
    .gte("created_at", since)
    .limit(500);
  const rows = (data ?? []) as {
    id: string;
    risk_level: string | null;
    created_at: string;
    ai_suggested_text: string | null;
    flightbook_section_id: string | null;
  }[];
  const sorted = [...rows].sort((a, b) => {
    const r = (RISK_RANK[a.risk_level ?? "medium"] ?? 1) - (RISK_RANK[b.risk_level ?? "medium"] ?? 1);
    if (r !== 0) return r;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });
  return {
    withDraft: sorted.filter((r) => r.ai_suggested_text),
    withoutDraft: sorted.filter((r) => !r.ai_suggested_text),
  };
}

export async function loadHomeData(organizationId: string): Promise<HomeData> {
  const admin = getSupabaseAdminClient();

  const [order, setup, booksResult, lastRunResult, completedRunResult] = await Promise.all([
    loadReviewOrder(organizationId),
    loadDashboardSetupSummary(organizationId),
    admin
      .from("flightbooks")
      .select("id, name, created_at")
      .eq("organization_id", organizationId)
      .eq("active", true)
      .order("name", { ascending: true }),
    admin
      .from("pipeline_runs")
      .select("status, started_at, finished_at")
      .eq("organization_id", organizationId)
      .order("started_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("pipeline_runs")
      .select("id")
      .eq("organization_id", organizationId)
      .in("status", ["completed", "success"])
      .limit(1)
      .maybeSingle(),
  ]);

  const books = (booksResult.data ?? []) as { id: string; name: string; created_at: string }[];
  const bookIds = books.map((b) => b.id);

  // Latest version of each manual.
  const latestVersion = new Map<string, { version: number; at: string }>();
  if (bookIds.length) {
    const { data: exportsData } = await admin
      .from("flightbook_exports")
      .select("flightbook_id, version_number, created_at")
      .in("flightbook_id", bookIds)
      .order("version_number", { ascending: false });
    for (const row of (exportsData ?? []) as { flightbook_id: string; version_number: number; created_at: string }[]) {
      if (!latestVersion.has(row.flightbook_id)) {
        latestVersion.set(row.flightbook_id, { version: row.version_number, at: row.created_at });
      }
    }
  }

  // Open review items per manual.
  const openPerBook = new Map<string, number>();
  const sectionIds = Array.from(
    new Set([...order.withDraft, ...order.withoutDraft].map((r) => r.flightbook_section_id).filter(Boolean)),
  ) as string[];
  if (sectionIds.length) {
    const { data: sections } = await admin
      .from("flightbook_sections")
      .select("id, flightbook_id")
      .in("id", sectionIds);
    const bookBySection = new Map(
      ((sections ?? []) as { id: string; flightbook_id: string }[]).map((s) => [s.id, s.flightbook_id]),
    );
    for (const row of [...order.withDraft, ...order.withoutDraft]) {
      const bookId = row.flightbook_section_id ? bookBySection.get(row.flightbook_section_id) : null;
      if (bookId) openPerBook.set(bookId, (openPerBook.get(bookId) ?? 0) + 1);
    }
  }

  const lastRun = lastRunResult.data as { status: string | null; started_at: string | null; finished_at: string | null } | null;
  const lastStatus = (lastRun?.status ?? "").toLowerCase();

  return {
    toReview: order.withDraft.length,
    drafting: order.withoutDraft.length,
    firstReviewId: order.withDraft[0]?.id ?? null,
    manuals: books.map((b) => ({
      id: b.id,
      name: b.name,
      versionNumber: latestVersion.get(b.id)?.version ?? null,
      versionDate: latestVersion.get(b.id)?.at ?? b.created_at,
      openItems: openPerBook.get(b.id) ?? 0,
    })),
    lastCheckAt: lastRun?.finished_at ?? lastRun?.started_at ?? null,
    lastCheckStatus: lastStatus || null,
    lastCheckOk: lastStatus === "completed" || lastStatus === "success",
    sourcesActive: setup.activeRssCount,
    sourcesTotal: setup.rssSourceCount,
    hasManual: setup.hasFlightbooks,
    hasCompletedCheck: Boolean(completedRunResult.data),
  };
}
