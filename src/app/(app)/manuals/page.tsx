import { redirect } from "next/navigation";
import FlightbooksBrowser from "@/components/flightbooks/FlightbooksBrowser";
import { getOrgAccessContext, getSupabaseAdminClient } from "@/lib/supabase/access";
import type { FlightbookSummary } from "@/lib/types/domain";
import { isApproverRole } from "@/lib/roles";

type BaseFlightbookRow = Omit<FlightbookSummary, "sectionCount" | "linkedLessonCount" | "pendingAssignmentCount">;

function isMissingSchemaError(error: { code?: string | null; message?: string | null }) {
  return (
    error.code === "PGRST205" ||
    /could not find the table/i.test(error.message ?? "") ||
    /relation .* does not exist/i.test(error.message ?? "")
  );
}

async function loadBooks() {
  const ctx = await getOrgAccessContext();
  if (!ctx) return null;

  const admin = getSupabaseAdminClient();

  const primaryQuery = await admin
    .from("flightbooks")
    .select("id, name, doc_type, version_label, aircraft, manual_group, effective_date, import_notes, tags, active, created_at")
    .eq("organization_id", ctx.orgId)
    .order("created_at", { ascending: false });

  const books = primaryQuery.data;
  const booksError = primaryQuery.error;

  if (booksError && /column .* does not exist/i.test(booksError.message ?? "")) {
    const fallback = await admin
      .from("flightbooks")
      .select("id, name, doc_type, version_label, active, created_at")
      .eq("organization_id", ctx.orgId)
      .order("created_at", { ascending: false });

    if (fallback.error && isMissingSchemaError(fallback.error)) return [];
    if (!fallback.data?.length) return [];

    const normalized = fallback.data.map((row) => ({
      ...row,
      aircraft: null,
      manual_group: null,
      effective_date: null,
      import_notes: null,
      tags: [],
    }));
    return enrichBooks(admin, ctx.orgId, normalized as BaseFlightbookRow[]);
  }

  if (booksError && isMissingSchemaError(booksError)) return [];
  if (!books?.length) return [];
  return enrichBooks(admin, ctx.orgId, books as BaseFlightbookRow[]);
}

async function enrichBooks(
  admin: ReturnType<typeof getSupabaseAdminClient>,
  orgId: string,
  books: BaseFlightbookRow[],
): Promise<FlightbookSummary[]> {
  const { data: counts, error: countsError } = await admin
    .from("flightbook_sections")
    .select("flightbook_id")
    .in("flightbook_id", books.map((b) => b.id));

  const lessonDocsResult = await admin
    .from("lesson_documents")
    .select("flightbook_id, lesson_id")
    .eq("organization_id", orgId)
    .in("flightbook_id", books.map((b) => b.id));

  const assignmentLessons = Array.from(
    new Set((lessonDocsResult.data ?? []).map((row) => row.lesson_id).filter(Boolean)),
  ) as string[];

  const assignmentsResult = assignmentLessons.length
    ? await admin
        .from("document_assignments")
        .select("lesson_id, status")
        .eq("organization_id", orgId)
        .in("lesson_id", assignmentLessons)
    : { data: [], error: null };

  if (countsError && isMissingSchemaError(countsError)) {
    return books.map((b) => ({ ...b, sectionCount: 0 }));
  }

  let exportsResult = await admin
    .from("flightbook_exports")
    .select("id, flightbook_id, version_number, change_source, created_at, note")
    .eq("organization_id", orgId)
    .in("flightbook_id", books.map((b) => b.id))
    .order("created_at", { ascending: false });

  // Retry without the note column if the schema is missing it
  if (exportsResult.error && /column .* does not exist/i.test(exportsResult.error.message ?? "")) {
    exportsResult = await admin
      .from("flightbook_exports")
      .select("id, flightbook_id, version_number, change_source, created_at")
      .eq("organization_id", orgId)
      .in("flightbook_id", books.map((b) => b.id))
      .order("created_at", { ascending: false }) as typeof exportsResult;
  }

  // Pending proposed_updates per flightbook (via flightbook_sections join)
  const bookIds = books.map((b) => b.id);
  const pendingUpdatesResult = await admin
    .from("proposed_updates")
    .select("flightbook_section_id, flightbook_sections!inner(flightbook_id)")
    .eq("organization_id", orgId)
    .eq("status", "pending")
    .in("flightbook_sections.flightbook_id", bookIds);

  const pendingUpdatesByBook = new Map<string, number>();
  if (!pendingUpdatesResult.error) {
    for (const row of pendingUpdatesResult.data ?? []) {
      const sections = Array.isArray(row.flightbook_sections) ? row.flightbook_sections : [row.flightbook_sections];
      for (const sec of sections) {
        if (!sec) continue;
        const fbId = (sec as { flightbook_id: string }).flightbook_id;
        pendingUpdatesByBook.set(fbId, (pendingUpdatesByBook.get(fbId) ?? 0) + 1);
      }
    }
  }

  const countMap = new Map<string, number>();
  for (const row of counts ?? []) {
    countMap.set(row.flightbook_id, (countMap.get(row.flightbook_id) ?? 0) + 1);
  }

  const exportsByBook = new Map<
    string,
    { id: string; version_number: number; change_source: string; created_at: string; note: string | null }[]
  >();
  if (!exportsResult.error && !isMissingSchemaError(exportsResult.error ?? {})) {
    for (const row of exportsResult.data ?? []) {
      const flightbookId = row.flightbook_id as string;
      if (!flightbookId) continue;
      const current = exportsByBook.get(flightbookId) ?? [];
      current.push({
        id: row.id as string,
        version_number: row.version_number as number,
        change_source: row.change_source as string,
        created_at: row.created_at as string,
        note: ("note" in row ? (row.note as string | null) : null) ?? null,
      });
      exportsByBook.set(flightbookId, current);
    }
  }

  const lessonCountMap = new Map<string, Set<string>>();
  for (const row of lessonDocsResult.data ?? []) {
    if (!row.flightbook_id || !row.lesson_id) continue;
    const current = lessonCountMap.get(row.flightbook_id) ?? new Set<string>();
    current.add(row.lesson_id);
    lessonCountMap.set(row.flightbook_id, current);
  }

  const assignmentRowsByLesson = new Map<string, { status: string }[]>();
  for (const row of assignmentsResult.data ?? []) {
    const current = assignmentRowsByLesson.get(row.lesson_id as string) ?? [];
    current.push({ status: String(row.status) });
    assignmentRowsByLesson.set(row.lesson_id as string, current);
  }

  return books.map((book) => {
    const lessonIds = Array.from(lessonCountMap.get(book.id) ?? []);
    const pendingAssignmentCount = lessonIds.reduce((sum, lessonId) => {
      const assignments = assignmentRowsByLesson.get(lessonId) ?? [];
      return sum + assignments.filter((assignment) => assignment.status === "assigned" || assignment.status === "pending").length;
    }, 0);

    return {
      ...book,
      aircraft: book.aircraft ?? null,
      manual_group: book.manual_group ?? null,
      effective_date: book.effective_date ?? null,
      import_notes: book.import_notes ?? null,
      tags: Array.isArray(book.tags) ? book.tags : [],
      sectionCount: countMap.get(book.id) ?? 0,
      linkedLessonCount: lessonIds.length,
      pendingAssignmentCount,
      pendingUpdateCount: pendingUpdatesByBook.get(book.id) ?? 0,
      generatedCopies: (exportsByBook.get(book.id) ?? []).slice(0, 3),
    };
  });
}

export default async function ManualsPage() {
  const [books, ctx] = await Promise.all([loadBooks(), getOrgAccessContext()]);
  if (books === null) {
    redirect("/");
  }
  return <FlightbooksBrowser books={books} canEdit={isApproverRole(ctx?.role)} />;
}
