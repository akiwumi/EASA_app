/**
 * One way to print dates for people: "Today at 06:00", "Yesterday at 14:10",
 * or "17 Dec 2026". Never ISO strings.
 */

function toDate(value: string | number | Date | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

function time(date: Date) {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** "17 Dec 2026" */
export function formatDay(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = toDate(value);
  if (!date) return fallback;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/**
 * Relative to today: "Today at 06:00", "Yesterday at 14:10", otherwise "17 Dec 2026".
 * Pass withTime=false to drop the clock time from today/yesterday.
 */
export function formatWhen(
  value: string | number | Date | null | undefined,
  options: { withTime?: boolean; fallback?: string; now?: Date } = {},
): string {
  const { withTime = true, fallback = "—", now = new Date() } = options;
  const date = toDate(value);
  if (!date) return fallback;
  const dayDelta = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (dayDelta === 0) return withTime ? `Today at ${time(date)}` : "Today";
  if (dayDelta === 1) return withTime ? `Yesterday at ${time(date)}` : "Yesterday";
  return formatDay(date, fallback);
}

/** "17 Dec 2026 at 14:10", for audit trails where the time always matters. */
export function formatDayTime(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = toDate(value);
  if (!date) return fallback;
  return `${formatDay(date)} at ${time(date)}`;
}
