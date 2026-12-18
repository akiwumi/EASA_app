import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import FlightbookDetailClient from "@/components/flightbooks/FlightbookDetailClient";
import DeleteFlightbookButton from "@/components/flightbooks/DeleteFlightbookButton";
import DownloadFlightbookButton from "@/components/flightbooks/DownloadFlightbookButton";
import SaveFlightbookVersionButton from "@/components/flightbooks/SaveFlightbookVersionButton";
import { getOrgAccessContext, getSupabaseAdminClient } from "@/lib/supabase/access";
import HistoryClient, { type VersionRow } from "@/components/history/HistoryClient";
import { formatDay, formatDayTime } from "@/lib/utils/format-date";

function isMissingSchemaError(error: { code?: string | null; message?: string | null }) {
  return (
    error.code === "PGRST205" ||
    /could not find the table/i.test(error.message ?? "") ||
    /relation .* does not exist/i.test(error.message ?? "")
  );
}

async function loadBook(id: string) {
  const ctx = await getOrgAccessContext();
  if (!ctx) return { auth: false as const, book: null, sections: [] };
  const canManage = ["admin", "editor", "compliance_manager"].includes(ctx.role);

  const admin = getSupabaseAdminClient();

  const primaryBook = await admin
    .from("flightbooks")
    .select("id, name, doc_type, version_label, aircraft, manual_group, effective_date, import_notes, tags, active, created_at")
    .eq("id", id)
    .eq("organization_id", ctx.orgId)
    .maybeSingle();

  let book = primaryBook.data as
    | {
        id: string;
        name: string;
        doc_type: string;
        version_label: string | null;
        aircraft: string | null;
        manual_group: string | null;
        effective_date: string | null;
        import_notes: string | null;
        tags: string[] | null;
        active: boolean;
        created_at: string;
      }
    | null;
  let metadataReady = true;
  let bookError = primaryBook.error;

  if (bookError && /column .* does not exist/i.test(bookError.message ?? "")) {
    metadataReady = false;
    const fallbackBook = await admin
      .from("flightbooks")
      .select("id, name, doc_type, version_label, active, created_at")
      .eq("id", id)
      .eq("organization_id", ctx.orgId)
      .maybeSingle();
    book = fallbackBook.data
      ? {
          ...fallbackBook.data,
          aircraft: null,
          manual_group: null,
          effective_date: null,
          import_notes: null,
          tags: [],
        }
      : null;
    bookError = fallbackBook.error;
  }

  if (bookError && isMissingSchemaError(bookError)) return { auth: true as const, book: null, sections: [] };
  if (!book) return { auth: true as const, book: null, sections: [] };

  const { data: sections, error: sectionsError } = await admin
    .from("flightbook_sections")
    .select("id, section_number, title, body, sort_order")
    .eq("flightbook_id", id)
    .eq("organization_id", ctx.orgId)
    .order("sort_order");

  if (sectionsError && isMissingSchemaError(sectionsError)) {
    return { auth: true as const, book, sections: [], exports: [], canManage };
  }

  const lessonDocsResult = await admin
    .from("lesson_documents")
    .select(`
      id,
      required,
      lesson_id,
      flightbook_section_id,
      training_lessons ( id, title, lesson_code )
    `)
    .eq("organization_id", ctx.orgId)
    .eq("flightbook_id", id);

  const lessonIds = Array.from(
    new Set((lessonDocsResult.data ?? []).map((row) => row.lesson_id).filter(Boolean)),
  ) as string[];

  const assignmentsResult = lessonIds.length
    ? await admin
        .from("document_assignments")
        .select("lesson_id, status")
        .eq("organization_id", ctx.orgId)
        .in("lesson_id", lessonIds)
    : { data: [], error: null };

  const commentsResult = await admin
    .from("flightbook_section_comments")
    .select("id, flightbook_section_id, author_id, body, created_at")
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false });

  const sectionIds = (sections ?? []).map((s) => s.id as string);
  const pendingUpdatesResult = sectionIds.length
    ? await admin
        .from("proposed_updates")
        .select("flightbook_section_id")
        .eq("organization_id", ctx.orgId)
        .eq("status", "pending")
        .in("flightbook_section_id", sectionIds)
    : { data: [], error: null };

  const pendingUpdatesBySection = new Map<string, number>();
  for (const row of pendingUpdatesResult.data ?? []) {
    const sid = row.flightbook_section_id as string;
    if (sid) pendingUpdatesBySection.set(sid, (pendingUpdatesBySection.get(sid) ?? 0) + 1);
  }

  const commentsReady = !(
    commentsResult.error &&
    (isMissingSchemaError(commentsResult.error) || /column .* does not exist/i.test(commentsResult.error.message ?? ""))
  );

  const authorIds = Array.from(
    new Set((commentsResult.data ?? []).map((row) => row.author_id).filter(Boolean)),
  ) as string[];

  const profilesResult = authorIds.length
    ? await admin
        .from("user_profiles")
        .select("id, display_name")
        .in("id", authorIds)
    : { data: [], error: null };

  const { data: exports, error: exportsError } = await admin
    .from("flightbook_exports")
    .select("id, version_number, change_source, created_at, note")
    .eq("flightbook_id", id)
    .eq("organization_id", ctx.orgId)
    .order("version_number", { ascending: false })
    .limit(12);

  if (exportsError && isMissingSchemaError(exportsError)) {
    return {
      auth: true as const,
      book,
      sections: sections ?? [],
      exports: [],
      metadataReady,
      sectionUsage: [],
      commentsReady,
      canManage,
    };
  }

  const lessonsBySection = new Map<
    string,
    { id: string; title: string; lesson_code: string | null; required: boolean }[]
  >();

  for (const row of lessonDocsResult.data ?? []) {
    if (!row.flightbook_section_id) continue;
    const lessonValue = Array.isArray(row.training_lessons)
      ? row.training_lessons[0]
      : row.training_lessons;
    if (!lessonValue) continue;
    const current = lessonsBySection.get(row.flightbook_section_id) ?? [];
    current.push({
      id: lessonValue.id as string,
      title: lessonValue.title as string,
      lesson_code: (lessonValue.lesson_code as string | null) ?? null,
      required: Boolean(row.required),
    });
    lessonsBySection.set(row.flightbook_section_id, current);
  }

  const assignmentsByLesson = new Map<string, { status: string }[]>();
  for (const row of assignmentsResult.data ?? []) {
    const current = assignmentsByLesson.get(row.lesson_id as string) ?? [];
    current.push({ status: String(row.status) });
    assignmentsByLesson.set(row.lesson_id as string, current);
  }

  const profileMap = new Map((profilesResult.data ?? []).map((profile) => [profile.id as string, profile.display_name as string | null]));
  const commentsBySection = new Map<string, { id: string; body: string; created_at: string; authorName: string | null }[]>();
  for (const row of commentsResult.data ?? []) {
    const current = commentsBySection.get(row.flightbook_section_id as string) ?? [];
    current.push({
      id: row.id as string,
      body: row.body as string,
      created_at: row.created_at as string,
      authorName: row.author_id ? profileMap.get(row.author_id as string) ?? null : null,
    });
    commentsBySection.set(row.flightbook_section_id as string, current);
  }

  const sectionUsage = (sections ?? []).map((section) => {
    const linkedLessons = lessonsBySection.get(section.id as string) ?? [];
    const lessonIdsForSection = linkedLessons.map((lesson) => lesson.id);
    const assignmentCount = lessonIdsForSection.reduce(
      (sum, lessonId) => sum + (assignmentsByLesson.get(lessonId)?.length ?? 0),
      0,
    );
    const pendingAssignmentCount = lessonIdsForSection.reduce(
      (sum, lessonId) =>
        sum +
        (assignmentsByLesson.get(lessonId)?.filter((assignment) => assignment.status === "assigned" || assignment.status === "pending").length ?? 0),
      0,
    );
    return {
      id: section.id as string,
      section_number: (section.section_number as string | null) ?? null,
      title: (section.title as string | null) ?? null,
      body: section.body as string,
      linkedLessons,
      assignmentCount,
      pendingAssignmentCount,
      pendingUpdateCount: pendingUpdatesBySection.get(section.id as string) ?? 0,
      comments: commentsBySection.get(section.id as string) ?? [],
    };
  });

  return {
    auth: true as const,
    book,
    sections: sections ?? [],
    exports: exports ?? [],
    metadataReady,
    sectionUsage,
    commentsReady,
    canManage,
  };
}

async function loadSectionHistory(sectionRows: { id: string; section_number: string | null; title: string | null }[], book: { id: string; name: string }) {
  if (sectionRows.length === 0) return [] as VersionRow[];
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("flightbook_section_versions")
    .select("id, version_number, change_source, created_at, flightbook_section_id")
    .in("flightbook_section_id", sectionRows.map((s) => s.id))
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return [];
  const sectionById = new Map(sectionRows.map((s) => [s.id, s]));
  return (data ?? []).map((v) => {
    const section = sectionById.get(v.flightbook_section_id as string);
    return {
      id: v.id as string,
      version_number: v.version_number as number,
      change_source: v.change_source as string,
      created_at: v.created_at as string,
      flightbook_section_id: v.flightbook_section_id as string,
      flightbookId: book.id,
      sectionNumber: section?.section_number ?? null,
      sectionTitle: section?.title ?? null,
      flightbookName: book.name,
    };
  });
}

const TABS = [
  { id: "text", label: "Current text" },
  { id: "versions", label: "Versions" },
  { id: "history", label: "History" },
] as const;

export default async function ManualDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id } = await params;
  const { tab: rawTab } = await searchParams;
  const tab = TABS.some((t) => t.id === rawTab) ? (rawTab as (typeof TABS)[number]["id"]) : "text";
  const data = await loadBook(id);
  if (!data.auth) {
    redirect("/");
  }
  if (!data.book) notFound();

  const { book, sections, exports } = data;
  const ctx = await getOrgAccessContext();
  const history =
    tab === "history"
      ? await loadSectionHistory(
          (data.sectionUsage ?? []).map((s) => ({ id: s.id, section_number: s.section_number, title: s.title })),
          { id: book.id as string, name: book.name as string },
        )
      : [];
  const openItems = (data.sectionUsage ?? []).reduce((sum, s) => sum + (s.pendingUpdateCount ?? 0), 0);
  const latest = exports[0] as { id: string; version_number: number; created_at: string } | undefined;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/manuals" className="text-xs text-[var(--easa-color-text-muted)] hover:underline">
            Manuals
          </Link>
          <h1 className="easa-page-title mt-1">{book.name as string}</h1>
          <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
            {[
              book.doc_type as string,
              latest ? `Version ${latest.version_number}, ${formatDay(latest.created_at)}` : "Original upload",
              `${sections.length} ${sections.length === 1 ? "section" : "sections"}`,
            ].join(" · ")}
            {openItems > 0 ? (
              <>
                {" · "}
                <Link href="/inbox" className="font-medium text-[var(--easa-color-warn)] hover:underline">
                  {openItems} open review {openItems === 1 ? "item" : "items"}
                </Link>
              </>
            ) : null}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DownloadFlightbookButton id={book.id as string} exportId={latest?.id} label="Download latest" />
          {data.canManage ? (
            <details className="relative">
              <summary className="easa-btn quiet cursor-pointer list-none text-sm">More</summary>
              <div className="absolute right-0 z-20 mt-1 w-56 space-y-1 rounded-xl border border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)] p-2 shadow-[var(--easa-shadow-2)]">
                <Link href="/manuals/upload" className="block rounded-lg px-3 py-2 text-sm hover:bg-[var(--easa-color-surface-2)]">
                  Upload a new copy
                </Link>
                <SaveFlightbookVersionButton id={book.id as string} />
                <DeleteFlightbookButton id={book.id as string} name={book.name as string} redirectTo="/manuals" />
              </div>
            </details>
          ) : null}
        </div>
      </header>

      <nav aria-label="Manual" className="flex gap-1 border-b border-[var(--easa-color-border)]">
        {TABS.map((t) => (
          <Link
            key={t.id}
            href={t.id === "text" ? `/manuals/${book.id}` : `/manuals/${book.id}?tab=${t.id}`}
            aria-current={tab === t.id ? "page" : undefined}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium ${
              tab === t.id
                ? "border-[var(--easa-color-accent)] text-[var(--easa-color-text-primary)]"
                : "border-transparent text-[var(--easa-color-text-muted)] hover:text-[var(--easa-color-text-secondary)]"
            }`}
          >
            {t.label}
            {t.id === "versions" && exports.length ? (
              <span className="ml-1.5 text-xs text-[var(--easa-color-text-muted)]">{exports.length}</span>
            ) : null}
          </Link>
        ))}
      </nav>

      {tab === "text" ? (
        sections.length === 0 ? (
          <p className="py-8 text-sm text-[var(--easa-color-text-muted)]">
            No sections were found in this manual. Upload it again as PDF, Word (.doc or .docx), text or Markdown.
          </p>
        ) : (
          <FlightbookDetailClient
            book={{
              id: book.id as string,
              name: book.name as string,
              doc_type: book.doc_type as string,
              version_label: (book.version_label as string | null) ?? null,
              aircraft: (book.aircraft as string | null) ?? null,
              manual_group: (book.manual_group as string | null) ?? null,
              effective_date: (book.effective_date as string | null) ?? null,
              import_notes: (book.import_notes as string | null) ?? null,
              tags: Array.isArray(book.tags) ? (book.tags as string[]) : [],
              active: Boolean(book.active),
            }}
            sections={data.sectionUsage ?? []}
            canManage={Boolean(data.canManage)}
            metadataReady={Boolean(data.metadataReady)}
            commentsReady={Boolean(data.commentsReady)}
          />
        )
      ) : null}

      {tab === "versions" ? (
        exports.length === 0 ? (
          <p className="py-8 text-sm text-[var(--easa-color-text-muted)]">
            No versions yet. A dated version is saved every time you approve a change to this manual.
          </p>
        ) : (
          <ul className="easa-list">
            {exports.map((exportRow, index) => (
              <li key={exportRow.id as string} className="easa-list-row items-center">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    Version {exportRow.version_number as number}
                    {index === 0 ? <span className="easa-status is-ok ml-2">Current</span> : null}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--easa-color-text-muted)]">
                    {formatDayTime(exportRow.created_at as string)} · {changeSourceWord(exportRow.change_source as string)}
                    {(exportRow.note as string | null) ? ` · ${exportRow.note as string}` : ""}
                  </p>
                </div>
                <DownloadFlightbookButton id={book.id as string} exportId={exportRow.id as string} label="Download" compact />
              </li>
            ))}
          </ul>
        )
      ) : null}

      {tab === "history" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="max-w-prose text-sm text-[var(--easa-color-text-muted)]">
              Every change to every section of this manual. Compare two versions, or restore a section to an earlier one.
            </p>
            <Link href="/manuals/history/rollback" className="easa-btn secondary text-sm">
              Restore by date
            </Link>
          </div>
          {history.length === 0 ? (
            <p className="py-6 text-sm text-[var(--easa-color-text-muted)]">
              No changes yet. Each approved change, edit or restore appears here.
            </p>
          ) : (
            <HistoryClient versions={history} isAdmin={ctx?.role === "admin" || ctx?.role === "compliance_manager"} />
          )}
        </div>
      ) : null}
    </div>
  );
}

function changeSourceWord(source: string) {
  const map: Record<string, string> = {
    approved_update: "Approved change",
    approval: "Approved change",
    rollback: "Restored",
    manual: "Saved by hand",
    manual_save: "Saved by hand",
    audit_snapshot: "Audit snapshot",
  };
  return map[source] ?? source.replace(/_/g, " ");
}
