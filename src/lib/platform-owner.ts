import { hasLifetimeAccessEmail } from "@/lib/billing/lifetime-access";

/**
 * Platform owners are Flight Lyceum staff, not school admins. They (and anyone
 * in local development) can open the pipeline diagnostics. Customers never can.
 *
 * Set PLATFORM_OWNER_EMAILS to a comma-separated list. Without it, the internal
 * lifetime-access accounts count as platform owners.
 */
export function isPlatformOwner(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  const configured = (process.env.PLATFORM_OWNER_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configured.length > 0) return configured.includes(normalized);
  return hasLifetimeAccessEmail(normalized);
}

export function canSeeDiagnostics(email?: string | null): boolean {
  return process.env.NODE_ENV === "development" || isPlatformOwner(email);
}
