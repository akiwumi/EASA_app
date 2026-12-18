/**
 * Old URLs from before the inbox / manuals / audit restructure. Every one lands
 * somewhere useful so bookmarks, emails and notifications keep working.
 * Applied in src/proxy.ts.
 */

const EXACT: Record<string, string> = {
  "/updates": "/inbox",
  "/results": "/inbox",
  "/changes": "/inbox?group=part",
  "/flightbooks": "/manuals",
  "/history": "/manuals/history",
  "/history/rollback": "/manuals/history/rollback",
  "/reports": "/audit",
  "/settings/scope": "/settings?tab=scope",
  "/dashboard/proposed-updates": "/inbox",
  "/dashboard/compliance": "/audit",
  "/dashboard/pipeline": "/audit",
  "/dashboard/operations": "/audit",
  "/dashboard/rss-ingestion": "/audit",
  "/dashboard/time-machine": "/manuals/history",
  "/dashboard/flightbook-mapping": "/manuals",
  "/dashboard/lessons-affected": "/training/programmes",
  "/dashboard/setup": "/dashboard",
  "/dashboard/admin-settings": "/settings",
};

export function legacyRedirect(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (EXACT[path]) return EXACT[path];
  if (path.startsWith("/updates/")) return `/inbox/${path.slice("/updates/".length)}`;
  if (path.startsWith("/results/")) return "/inbox";
  if (path.startsWith("/flightbooks/")) return `/manuals/${path.slice("/flightbooks/".length)}`;
  return null;
}
