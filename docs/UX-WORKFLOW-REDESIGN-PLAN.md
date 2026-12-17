# Flight Lyceum: Workflow and Design Build Plan

**Written December 2026. Stack: Next.js 16, React 19, Tailwind v4, Supabase.**

This plan takes over from the UX sections of `docs/UX-SIMPLICITY-BUILD-PLAN.md`. Part of that plan is already built: the grouped sidebar, the 90-day filter on the queue and the "Not relevant" dismiss with its `org_finding_filters` table. This plan finishes the job. The database hardening in `docs/ROADMAP.md` is untouched.

---

## What the app is for

A flight school's manuals must follow EASA regulation, and EASA regulation keeps changing. Flight Lyceum watches EASA, finds the sections of the school's manuals that a change affects, drafts the new wording and lets a person approve it. Every approval produces a new dated version of the manual, and every version can be shown to a CAA inspector.

The whole product is one loop:

**Set up → Review → Update the manual → Prove it.**

The app already does all four. The problem is that it shows the machinery instead of the loop. A compliance manager meets three separate lists of the same changes, a dashboard that repeats the same number five times, ten words for four ideas and a setup page that prints SQL file paths. This plan removes the machinery from view so that the loop is all the user sees.

## The test for every change

Before building anything in this plan, ask one question.

> Can a compliance manager log in, see what is new, decide on each item and leave with an updated manual in under five minutes, without being told how?

If a change makes that slower or harder to explain, it does not ship.

---

## Phase 0: One vocabulary

**Why.** Users currently meet sources, findings, results, changes, proposed updates, drafts, revisions, exports, flight books and manuals. Those are the pipeline's names for its own parts. The user only needs four words.

**The words.**

| The user sees | Replaces | What it is |
|---|---|---|
| **EASA update** | RSS item, source item, result | Something EASA published |
| **Review item** | finding, proposed update, change, draft | One suggested change to one section of a manual |
| **Manual** | flight book, source document | The school's own document |
| **Version** | export, revised copy, snapshot of a book | A dated copy of a manual after approvals |

"Flight book" may stay as a secondary label inside the Manuals page if schools use the term, but it is never the only name on a button or a heading.

**Files.** Add `src/lib/ui-copy.ts` holding every user-facing label in one place, so that later phases import words instead of typing them. Database tables and API routes keep their current names. Only what the user reads changes.

**Done when.** The table above is agreed and `ui-copy.ts` exists. No screen changes yet.

---

## Phase 1: One inbox

**Why.** The same pipeline output appears in three places. `/updates` ("Today's work") lists proposed updates. `/results` ("Collated results") lists AI findings and is linked six times from the dashboard. `/changes` groups changes by EASA Part. The pipeline already moves findings into the queue automatically (`ensureQueuedUpdatesForOrg` in `src/lib/ai/proposed-updates.ts`), so the Results page is only a second view of work the queue already holds. Three lists make the user wonder which one is real.

**What changes.**

1. Create `/inbox` as the single place for review items, with three tabs:
   - **To review**: pending items that have a draft. This is the default tab and the default view after login for anyone who approves changes.
   - **AI is drafting**: pending items without a draft yet. A quiet list with a spinner, nothing to click.
   - **Done**: approved and dismissed items, newest first. This absorbs the archive and the deleted folder from `/results`.
2. Move the "group by EASA Part" view from `/changes` into a **Group by Part** toggle on the To review tab.
3. Keep the manual "Add to inbox" action from `/results` for findings the pipeline did not match to a manual. It moves to a small **Unmatched EASA updates** section at the foot of the To review tab, collapsed by default.
4. Redirect `/updates`, `/results` and `/changes` to the matching `/inbox` tab. The ten old `/dashboard/*` sub-routes are already redirects. Point them at the new destinations too.
5. Replace every link to `/results` in the dashboard components with `/inbox`.

**Files.**
- `src/app/(app)/inbox/page.tsx` (new), reusing `src/components/updates/UpdatesQueue.tsx`
- `src/components/results/UpdatedResultsSection.tsx`, `ReviewPanel.tsx`, `AddToQueueButton.tsx` (fold into the inbox or retire)
- `src/app/(app)/changes/page.tsx` (grouping logic moves into the queue)
- `src/app/(app)/updates/page.tsx`, `results/page.tsx`, `changes/page.tsx` (become redirects)
- `src/components/dashboard/DashboardHeaderActions.tsx`, `DashboardSectionPanels.tsx`, `PipelineStatusCard.tsx`, `AiScrapeButton.tsx`, `RoleFocusPanel.tsx` (links)
- The login redirect in `src/components/landing/LandingPage.tsx` and `src/proxy.ts`

**Done when.** There is one list of review items in the whole app. Every old URL lands somewhere sensible. `tests/review-queue-regressions.test.mjs` and `tests/queue-compensation.test.mjs` still pass.

---

## Phase 2: Navigation and shell

**Why.** The sidebar holds more than twenty links. The bottom block alone has ten, and on a laptop screen it pushes Training and Admin out of sight. "Clear all data", which deletes the school's data, sits permanently next to Sign out. The Admin group has seven links that mostly open tabs of one Settings page, and that page repeats Flight books and Regulatory scope from the main menu.

**What changes.**

1. The sidebar becomes five items:
   - **Home**
   - **Inbox**, with a count of items to review
   - **Manuals**
   - **Training**, collapsed by default for compliance roles
   - **Audit**, holding the compliance report, audit snapshots and version exports
2. **Settings** sits below a divider, visible to admins only, as a single link.
3. Profile, Help, Contact and Sign out move into a menu under the user's name at the foot of the sidebar. Search moves to the top of the page as a search field. Notifications become a bell icon beside it.
4. "Clear all data" leaves the sidebar. It moves to **Settings → Danger zone** behind a confirmation in which the admin types the school's name.
5. Settings drops its Flight books tab because Manuals already does that job. Regulatory scope stays in Settings only. The tab list becomes: School, Users, EASA sources, Regulatory scope, Automation, AI, Billing, Danger zone.
6. Henry becomes one round button in the corner. He no longer greets the user on every page. He greets them once, on their first visit.

**Files.**
- `src/components/navigation/AppShell.tsx` (nav arrays at lines 51 to 89, sidebar render from line 303)
- `src/components/admin/ClearDataButton.tsx`
- `src/app/(app)/settings/page.tsx` and the tabs in `src/components/admin/`
- `src/components/coworker/HenryWelcomeBubble.tsx`, `CoworkerLauncher.tsx`

**Done when.** Every navigation item fits on a 1280 by 720 screen without scrolling. A non-admin sees four items. Nothing destructive is one click from anything else.

---

## Phase 3: Home and first run

**Why.** `src/components/dashboard/FLDesignDashboard.tsx` is over a thousand lines and shows more than a dozen cards. The pending count appears about five times and "approved this week" three times. Two buttons run the same scan ("Run AI" and "Run RSS + AI"). A new school sees a wall of zeros and no instruction. The real first steps are buried in Settings → Setup, and that page shows customers a SQL file path, raw database IDs and "Current user: No email".

**What changes.**

1. Home answers three questions, in this order:
   - **Is anything waiting for me?** One large card: "4 changes to review" with a single **Start reviewing** button, or "Nothing to review" with the date of the last check.
   - **Are my manuals up to date?** One row per manual showing its current version, its date and whether any review item affects it.
   - **When did we last check EASA?** One line: "Last checked today at 06:00. All 8 sources responding." A **Check now** button sits beside it for admins. This replaces both scan buttons.
2. Every other card leaves Home. Pipeline health, acknowledgement rates and the audit lock move to **Audit**. Weekly charts move to the compliance report.
3. **First run.** Until a school has a manual and a completed scan, Home shows a three-step checklist instead of the cards above:
   1. **Upload your manual.** The upload runs right there on Home.
   2. **Choose what applies to you.** Tick the EASA Parts that cover the school (FCL, ORA, MED and so on). This writes to the same table as Settings → Regulatory scope.
   3. **Run your first check.** This runs the scan and shows its progress. It ends by opening the first review item, or by saying plainly that nothing in EASA affects the manual today.
4. The diagnostics in `SetupTab.tsx` move to `/settings/diagnostics`. That page exists only in development or for a platform owner. Customers never see SQL, IDs or file paths.

**Files.**
- `src/app/(app)/dashboard/page.tsx` (becomes Home), `src/components/dashboard/FLDesignDashboard.tsx` (replaced, not patched)
- `src/components/dashboard/SetupAssistCard.tsx`, `WorkflowBanner.tsx`, `NoFeedsWarning.tsx` (fold into the first-run checklist)
- `src/components/flightbooks/FlightbookUpload.tsx` (reused on Home)
- `src/components/admin/RegulatoryScopeSettings.tsx` (reused on Home)
- `src/components/admin/SetupTab.tsx` (moves to diagnostics)

**Done when.** A new admin can go from an empty account to their first review item without opening Settings. No number appears twice on Home.

---

## Phase 4: The review screen

**Why.** This is where the compliance manager spends their time, and `src/components/updates/DiffViewer.tsx` already has the right bones: Trigger, Match, Draft, then Approve, Dismiss or Request revision. What it lacks is speed. After each decision the user goes back to the list and picks the next item by hand. The draft and the current text are not shown side by side by default.

**Before you start.** The review screen has not been checked with real data. The local database has no review items because the scan needs an `OPENAI_API_KEY`. Either add the key to `.env.local` and run a scan, or write a seed file in `supabase/sql/seed/` with three or four realistic review items: one high risk with a strong match, one low confidence, one with no matching section. Build against that seed.

**What changes.**

1. Rename the three sections in plain words:
   - **Why**: the EASA update, its date and a link to the source
   - **Where**: the manual and the section it affects, and why the AI chose that section
   - **What changes**: the current text and the proposed text side by side, with changes highlighted. The text can be edited in place.
2. One main button: **Approve and update manual**. Two smaller ones: **Edit** and **Not relevant**. "Request revision" goes under Edit, since asking for a new draft is a form of editing.
3. After any decision the next item opens on its own, with "3 left" shown at the top. When the last item is done the user sees "All done. Your manuals are up to date." with a link to download the new versions.
4. Keyboard shortcuts: **A** approve, **E** edit, **N** not relevant, **J** and **K** next and previous. A small legend opens with **?**.
5. Low-confidence items can be selected in the inbox and dismissed together, with one reason for all of them.
6. Confidence is shown as a word (High, Medium, Low) with the number on hover, never a bare percentage.

**Files.**
- `src/components/updates/DiffViewer.tsx`
- `src/app/(app)/updates/[id]/page.tsx` (moves to `src/app/(app)/inbox/[id]/page.tsx`)
- `src/components/updates/UpdatesQueue.tsx` (selection and bulk dismiss)
- The approve, dismiss and revision API routes under `src/app/api/`, which need to return the next item's ID

**Done when.** A reviewer can clear five seeded items using only the keyboard, without returning to the list, in under two minutes.

---

## Phase 5: Lighter filters

**Why.** The queue shows six rows of filters (category, priority, risk, confidence, subject, book match) at all times, even when it is empty. The filters weigh more than the work.

**What changes.**

1. Three chips above the list: **High risk**, **Needs manual change** and **Low confidence**.
2. One **Filter** button opens the full set in a side panel. The chosen filters show as removable tags.
3. Filters are hidden entirely when the list is empty.
4. The four counters above the queue (Needs review, Drafts ready, Book section matched, No section match) become the tab counts from Phase 1. The matched and unmatched counts move into the chips.

**Files.** `src/components/updates/UpdatesQueue.tsx`, plus the saved filter state in `org_ui_state`, which already exists.

**Done when.** An empty inbox shows one sentence and nothing else.

---

## Phase 6: Manuals

**Why.** Flight books and History are two pages about one object. Each new approval adds another card to the flight books grid, so after six months it holds dozens of copies of the same manual.

**What changes.**

1. **Manuals** lists each manual once, with its current version, its date and its open review items.
2. Opening a manual shows three tabs: **Current text** (the sections), **Versions** (every dated version, with download and compare) and **History** (the rollback calendar from the Time machine).
3. Download offers the latest version by default. Older versions sit in the Versions tab.
4. The empty state says what to upload and why. It accepts drag and drop, and it lists the formats that are actually supported: PDF, Word (.doc and .docx), text, Markdown and JSON. The current message leaves out Word.

**Files.**
- `src/app/(app)/flightbooks/` (becomes `/manuals`, with redirects)
- `src/components/flightbooks/FlightbooksBrowser.tsx`, `FlightbookDetailClient.tsx`
- `src/app/(app)/history/page.tsx` and `src/components/history/*` (move into the manual's History tab)

**Done when.** History no longer exists as a top-level page, and every manual appears exactly once.

---

## Phase 7: A home screen for each role

**Why.** The app has six roles: admin, compliance manager, editor, viewer, instructor and student. Today every role that is not admin lands on the review queue, yet instructors and students do not approve regulation changes. What they need to do is read the changes and sign that they have read them, and the acknowledgements feature already exists for that.

**What changes.**

| Role | Lands on | What they see first |
|---|---|---|
| Admin, compliance manager, editor | Home | Items to review |
| Instructor | **My reading** | Manual changes to read and sign, then their training assignments |
| Student | **My reading** | Changes to read and sign, then their lessons |
| Viewer | Manuals | The current manuals, read only |

**My reading** is a new page built on `src/components/training/AcknowledgementsClient.tsx`. Each approved change that affects a manual becomes one card: what changed, why, and a **Mark as read** button.

**Files.**
- `src/proxy.ts` and the login redirect in `src/components/landing/LandingPage.tsx`
- `src/app/(app)/training/acknowledgements/`
- `src/components/navigation/AppShell.tsx` (menu per role)

**Done when.** Each role logs in and sees only work they can do.

---

## Phase 8: One visual system

**Why.** The landing page is dark green and gold with a serif display face. Inside the app the dashboard uses terracotta pills, while Manuals and Results use purple buttons. Some dates appear in raw machine format ("2026-12-17T22:…"). It reads as three products.

**What changes.**

1. One palette, set as tokens in `src/app/globals.css`, which already defines 58 `--easa-*` variables:
   - A neutral white and grey working surface
   - One accent colour taken from the landing page's brand, used only for the main action on each screen and for the Inbox count
   - Red, amber and green reserved for risk and status, and nowhere else
2. One button system: primary, secondary, quiet and danger. Every page uses those four and nothing else. Remove the separate purple and terracotta buttons.
3. One date helper in `src/lib/utils/` that prints "Today at 06:00", "Yesterday", or "17 Dec 2026". Never ISO strings.
4. The serif display face from the landing page is used for page titles inside the app, so the product and the website feel like one thing.
5. Keep the page entrance animation to 200ms or less and respect reduced motion. The 360ms `easa-page-enter` currently runs on every page change.

**Files.** `src/app/globals.css`, `docs/DESIGN_SYS.md` (update it to match), then a sweep of every component that hard-codes a colour.

**Done when.** No component outside `globals.css` uses a colour value directly, and a screenshot of any app page sits comfortably beside the landing page.

---

## Phase 9: Copy pass

**Why.** Once the screens are simpler, the words on them have to match.

**What changes.**

1. Every heading says what the page is for, not what the system did. "Collated results" becomes "Inbox". "Time machine" becomes "History".
2. Every empty state says what will appear and what the user can do to make it appear.
3. Every error says what went wrong and what to do next, in one sentence.
4. Run every label through `src/lib/ui-copy.ts` from Phase 0.

**Done when.** A flight school instructor who has never seen the app can say what each page is for from its heading alone.

---

## Order of work

| Order | Phase | Depends on | Size |
|---|---|---|---|
| 1 | 0. One vocabulary | nothing | Small |
| 2 | 2. Navigation and shell | 0 | Medium |
| 3 | 1. One inbox | 0 | Large |
| 4 | 4. The review screen | 1, plus seeded review items | Large |
| 5 | 5. Lighter filters | 1 | Small |
| 6 | 3. Home and first run | 1 | Large |
| 7 | 6. Manuals | 0 | Medium |
| 8 | 7. A home screen for each role | 1, 6 | Medium |
| 9 | 8. One visual system | can run alongside 1 to 7 | Medium |
| 10 | 9. Copy pass | everything else | Small |

Navigation comes before the inbox because it is cheap and it makes everything after it easier to see. The review screen comes before Home because Home's main button leads straight into it.

## Testing each phase

- Run `npm run test:unit` after every phase. The queue, review and Henry regression tests in `tests/` cover the riskiest paths.
- Walk the five-minute test by hand with the demo admin (`admin@easa.local`) and a seeded set of review items.
- Add a second demo user with the instructor role before Phase 7, so the role landing can be checked.
- Check every old URL still lands somewhere useful after Phases 1, 2 and 6.

## What this plan does not change

The pipeline, the AI prompts, the database schema, row-level security, billing and the marketing site all stay as they are. This plan is about what the user sees and in what order. The machinery underneath already works.
