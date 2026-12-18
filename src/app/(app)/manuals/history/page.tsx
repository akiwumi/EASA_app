import { History, RotateCcw } from "lucide-react";
import Link from "next/link";
import HistoryClient, { type VersionRow } from "@/components/history/HistoryClient";
import { getOptionalSupabaseAdminClient, getOrgAccessContext } from "@/lib/supabase/access";

function isMissingSchemaError(error: { code?: string | null; message?: string | null }) {
  return (
    error.code === "PGRST205" ||
    /could not find the table/i.test(error.message ?? "") ||
    /relation .* does not exist/i.test(error.message ?? "")
  );
}

export default async function HistoryPage() {
  const ctx = await getOrgAccessContext();
  const orgId = ctx?.orgId ?? null;
  const role = ctx?.role ?? "viewer";
  const isAdmin = role === "admin";
  const admin = getOptionalSupabaseAdminClient();

  if (!admin) {
    return (
      <div className="space-y-6">
        <div className="easa-card p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--easa-color-surface-2)]">
              <History size={20} strokeWidth={1.75} className="text-[var(--easa-color-text-muted)]" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Time machine</h1>
              <p className="mt-0.5 text-sm text-[var(--easa-color-text-muted)]">
                Browse every retained version by date, compare changes, and roll back a manual section to a specific earlier state.
              </p>
              <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
                Every AI-assisted update, manual edit, approval, and rollback remains traceable.
              </p>
            </div>
          </div>
        </div>

        <div className="easa-card p-10 text-center">
          <p className="text-sm font-medium">No version history found</p>
          <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
            Versions are created when flight book sections are edited or AI updates are approved.
          </p>
        </div>
      </div>
    );
  }

  let query = admin
    .from("flightbook_section_versions")
    .select("id, version_number, change_source, created_at, flightbook_section_id")
    .order("created_at", { ascending: false })
    .limit(200);

  if (orgId) {
    query = query.eq("organization_id", orgId);
  } else {
    return (
      <div className="easa-card p-10 text-center">
        <p className="text-sm font-medium">No organisation found</p>
        <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
          Complete your account setup to access version history.
        </p>
      </div>
    );
  }

  const { data, error } = await query;

  const rawVersions = error ? [] : (data ?? []);
  const sectionIds = Array.from(
    new Set(
      rawVersions
        .map((v) => v.flightbook_section_id as string | null)
        .filter((value): value is string => Boolean(value)),
    ),
  );

  const sectionMap = new Map<
    string,
    {
      section_number: string | null;
      title: string | null;
      flightbook_id: string | null;
    }
  >();
  const flightbookMap = new Map<string, string | null>();
  let loadError = error;

  if (!error && sectionIds.length > 0) {
    const { data: sections, error: sectionsError } = await admin
      .from("flightbook_sections")
      .select("id, section_number, title, flightbook_id")
      .in("id", sectionIds);

    if (sectionsError && !isMissingSchemaError(sectionsError)) {
      loadError = sectionsError;
    } else {
      for (const section of sections ?? []) {
        sectionMap.set(section.id as string, {
          section_number: (section.section_number as string | null) ?? null,
          title: (section.title as string | null) ?? null,
          flightbook_id: (section.flightbook_id as string | null) ?? null,
        });
      }

      const flightbookIds = Array.from(
        new Set(
          Array.from(sectionMap.values())
            .map((section) => section.flightbook_id)
            .filter((value): value is string => Boolean(value)),
        ),
      );

      if (flightbookIds.length > 0) {
        const { data: flightbooks, error: flightbooksError } = await admin
          .from("flightbooks")
          .select("id, name")
          .in("id", flightbookIds);

        if (flightbooksError && !isMissingSchemaError(flightbooksError)) {
          loadError = flightbooksError;
        } else {
          for (const book of flightbooks ?? []) {
            flightbookMap.set(book.id as string, (book.name as string | null) ?? null);
          }
        }
      }
    }
  }

  const versions: VersionRow[] = rawVersions.map((v) => {
    const section = sectionMap.get(v.flightbook_section_id as string);
    return {
      id: v.id as string,
      version_number: v.version_number as number,
      change_source: v.change_source as string,
      created_at: v.created_at as string,
      flightbook_section_id: v.flightbook_section_id as string,
      flightbookId: section?.flightbook_id ?? null,
      sectionNumber: section?.section_number ?? null,
      sectionTitle: section?.title ?? null,
      flightbookName: section?.flightbook_id
        ? (flightbookMap.get(section.flightbook_id) ?? null)
        : null,
    };
  });

  let bookCount: number | null = 0;
  let sectionCount: number | null = 0;

  if (!loadError && versions.length === 0) {
    const { count: bc } = orgId
      ? await admin.from("flightbooks").select("id", { count: "exact", head: true }).eq("organization_id", orgId)
      : { count: 0 };
    bookCount = bc;

    const { count: sc } = (bookCount ?? 0) > 0 && orgId
      ? await admin.from("flightbook_sections").select("id", { count: "exact", head: true }).eq("organization_id", orgId)
      : { count: 0 };
    sectionCount = sc;
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="easa-card p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--easa-color-surface-2)]">
              <History size={20} strokeWidth={1.75} className="text-[var(--easa-color-text-muted)]" />
            </div>
            <div>
              <h1 className="text-xl font-semibold">Time machine</h1>
              <p className="mt-0.5 text-sm text-[var(--easa-color-text-muted)]">
                Browse every retained version by date, compare changes, and roll back a manual section to a specific earlier state.
              </p>
              <p className="mt-1 text-xs text-[var(--easa-color-text-muted)]">
                Every AI-assisted update, manual edit, approval, and rollback remains traceable.
              </p>
            </div>
          </div>
          <Link
            href="/manuals/history/rollback"
            className="easa-btn secondary flex items-center gap-2 text-sm"
          >
            <RotateCcw size={15} strokeWidth={1.75} />
            Rollback calendar
          </Link>
        </div>
      </div>

      {loadError && (
        <div className="easa-card p-6">
          <p className="text-sm text-[var(--easa-color-accent-pink)]">
            Failed to load version history. Please try again.
          </p>
        </div>
      )}

      {!loadError && versions.length === 0 && (
        <div className="easa-card p-10 text-center space-y-2">
          {(bookCount ?? 0) === 0 ? (
            <>
              <p className="text-sm font-medium">No flight books uploaded yet</p>
              <p className="text-xs text-[var(--easa-color-text-muted)]">
                Upload a flight book to start tracking version history.
              </p>
            </>
          ) : (sectionCount ?? 0) === 0 ? (
            <>
              <p className="text-sm font-medium">Flight books found but no sections</p>
              <p className="text-xs text-[var(--easa-color-text-muted)]">
                Sections are created when a flight book is parsed during upload. Try re-uploading.
              </p>
            </>
          ) : (
            <>
              <p className="text-sm font-medium">No version history yet</p>
              <p className="text-xs text-[var(--easa-color-text-muted)]">
                Versions are created when sections are edited or AI updates are approved.
                If you expect history here, run the repair script from the Supabase SQL Editor.
                See the Multi-School Diagnostics section in SUPABASE_SQL_NOVICE_GUIDE.md.
              </p>
            </>
          )}
        </div>
      )}

      {!loadError && versions.length > 0 && (
        <HistoryClient versions={versions} isAdmin={isAdmin} />
      )}
    </div>
  );
}
