/**
 * Where each role lands and what it can do. Shared by the proxy, the login
 * redirect and the app shell so the three never disagree.
 */

export const APPROVER_ROLES = ["admin", "editor", "compliance_manager"] as const;
export const READER_ROLES = ["instructor", "student"] as const;

export function isApproverRole(role: string | null | undefined): boolean {
  return APPROVER_ROLES.includes((role ?? "") as (typeof APPROVER_ROLES)[number]);
}

export function isReaderRole(role: string | null | undefined): boolean {
  return READER_ROLES.includes((role ?? "") as (typeof READER_ROLES)[number]);
}

export function canSeeAudit(role: string | null | undefined): boolean {
  return role === "admin" || role === "compliance_manager";
}

/** The first page a role sees after signing in. */
export function landingPathForRole(role: string | null | undefined): string {
  if (isApproverRole(role)) return "/dashboard";
  if (isReaderRole(role)) return "/my-reading";
  if (role === "viewer") return "/manuals";
  return "/dashboard";
}

export function roleLabel(role: string | null | undefined): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "compliance_manager":
      return "Compliance manager";
    case "editor":
      return "Editor";
    case "viewer":
      return "Viewer";
    case "instructor":
      return "Instructor";
    case "student":
      return "Student";
    default:
      return "Team member";
  }
}
