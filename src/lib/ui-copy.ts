/**
 * Every user-facing label in one place.
 *
 * The pipeline has its own names for its parts (rss items, findings, proposed
 * updates, flightbooks, exports). Users only ever see four words:
 *
 *   EASA update  — something EASA published
 *   Review item  — one suggested change to one section of a manual
 *   Manual       — the school's own document
 *   Version      — a dated copy of a manual after approvals
 *
 * Database tables and API routes keep their names. Only what users read changes.
 */

export const VOCAB = {
  easaUpdate: "EASA update",
  easaUpdates: "EASA updates",
  reviewItem: "Review item",
  reviewItems: "Review items",
  manual: "Manual",
  manuals: "Manuals",
  version: "Version",
  versions: "Versions",
} as const;

export const NAV = {
  home: "Home",
  inbox: "Inbox",
  manuals: "Manuals",
  training: "Training",
  audit: "Audit",
  settings: "Settings",
  myReading: "My reading",
  profile: "Profile",
  help: "Help",
  contact: "Contact",
  signOut: "Sign out",
  search: "Search",
  notifications: "Notifications",
} as const;

export const INBOX = {
  title: "Inbox",
  subtitle: "Suggested changes to your manuals from recent EASA updates.",
  tabs: {
    toReview: "To review",
    drafting: "AI is drafting",
    done: "Done",
  },
  groupByPart: "Group by Part",
  unmatched: "Unmatched EASA updates",
  emptyToReview: "Nothing to review. When EASA publishes something that affects your manuals, it will appear here.",
  emptyDrafting: "Nothing is being drafted right now.",
  emptyDone: "Nothing decided yet. Items you approve or mark as not relevant will appear here.",
  emptyFiltered: "No items match these filters.",
  chips: {
    highRisk: "High risk",
    needsManualChange: "Needs manual change",
    lowConfidence: "Low confidence",
  },
  filter: "Filter",
  clearFilters: "Clear filters",
  open: "Review",
  notRelevant: "Not relevant",
  loadError: "The inbox could not load. Check your connection and refresh the page.",
} as const;

export const REVIEW = {
  why: "Why",
  where: "Where",
  whatChanges: "What changes",
  currentText: "Current text",
  proposedText: "Proposed text",
  approve: "Approve and update manual",
  edit: "Edit",
  notRelevant: "Not relevant",
  requestRevision: "Ask the AI for a new draft",
  left: (n: number) => (n === 1 ? "1 left" : `${n} left`),
  allDone: "All done. Your manuals are up to date.",
  downloadVersions: "Download the new versions",
  backToInbox: "Back to inbox",
  noSection: "The AI could not match this update to a section of your manuals.",
  lowConfidence: "The AI is not sure this is the right section. Check it before you approve.",
  readOnly: "You can read this item. Approving changes is limited to admins, editors and compliance managers.",
} as const;

export const HOME = {
  waitingOne: "1 change to review",
  waitingMany: (n: number) => `${n} changes to review`,
  nothingWaiting: "Nothing to review",
  startReviewing: "Start reviewing",
  manualsTitle: "Your manuals",
  lastCheckedTitle: "EASA checks",
  checkNow: "Check now",
} as const;

export const CONFIDENCE_WORDS = {
  high: "High",
  medium: "Medium",
  low: "Low",
} as const;

export const HISTORY = {
  title: "History",
  subtitle: "Every change to your manuals, who made it and when. Open any version or restore an earlier one.",
  howVersionsAreMade: "A version is saved each time someone edits a section or approves a change.",
  calendarLink: "Calendar view",
  calendarTitle: "History calendar",
  calendarSubtitle: "Pick a day to see what changed and restore an earlier version.",
  readOnly: "You can look but not restore. Admins and compliance managers can restore earlier versions.",
  restore: "Restore this version",
  restoredLabel: "Restored",
  emptyNoManuals: "No manuals yet",
  emptyNoManualsHint: "Upload a manual and every change to it will be listed here.",
  emptyNoSections: "Your manuals have no sections yet",
  emptyNoSectionsHint: "Sections are read from the file when you upload it. Upload the manual again as PDF, Word, text or Markdown.",
  noSchool: "Your account is not linked to a school yet. Ask your school admin to invite you.",
} as const;

/**
 * One sentence for every error: what did not happen, the reason if the server
 * gave one, and what to do next.
 */
export function couldNot(what: string, detail?: string | null): string {
  const reason = detail && detail.trim() ? ` (${detail.trim().replace(/\.$/, "")})` : "";
  return `Could not ${what}${reason}. Try again in a moment.`;
}

export function couldNotLoad(what: string): string {
  return `Could not load ${what}. Refresh the page to try again.`;
}
