# Design System

One visual system for the signed-in app, set in `src/app/globals.css`. The marketing site keeps its own palette (`--ll-*`, `--mkt-*`) and is not covered here.

The rule: **components never hard-code a colour.** They read the tokens below through Tailwind arbitrary values, for example `text-[var(--easa-color-text-muted)]`, or use the shared classes further down. If a colour you need is missing, add a token here and in `globals.css`. Do not reach for a hex value, `bg-white`, or a Tailwind palette class such as `text-red-600`.

## Colour

The app is a neutral white and grey working surface with one accent. Red, amber and green mean risk or status, and nothing else.

### Surfaces and text

| Token | Value | Use |
|---|---|---|
| `--easa-color-bg` | `#f6f7f7` | Page background behind cards |
| `--easa-color-surface-1` | `#ffffff` | Cards, lists, inputs, panels |
| `--easa-color-surface-2` | `#f1f3f3` | Hover fills, quiet panels, neutral pills |
| `--easa-color-surface-3` | `#e5e8e8` | Pressed states, tracks |
| `--easa-color-border` | `#e0e4e4` | Every border and divider |
| `--easa-color-text-primary` | `#1b1f1f` | Headings, body text |
| `--easa-color-text-secondary` | `#3d4545` | Supporting text |
| `--easa-color-text-muted` | `#6b7373` | Labels, hints, timestamps, icons |
| `--easa-color-text-disabled` | `#b3b9b9` | Disabled text only |
| `--easa-color-overlay` | `rgba(16, 24, 24, 0.4)` | Backdrop behind drawers and dialogs |

### Accent

The landing page's ink green. Use it for the **one** main action on a screen, the Inbox count, links, the selected chip or tab, and focus. Keep it to a small share of any screen.

| Token | Value | Use |
|---|---|---|
| `--easa-color-accent` | `#1f3434` | Primary button, links, selected state |
| `--easa-color-accent-hover` | `#2b4848` | Hover on the above |
| `--easa-color-accent-soft` | `rgba(31, 52, 52, 0.07)` | Selected chip fill, info pills |
| `--easa-color-on-accent` | `#ffffff` | Text and icons on the accent or danger fill |

### Risk and status

Only for risk levels, decision state, errors and success messages.

| Token | Value | Means |
|---|---|---|
| `--easa-color-danger` / `-soft` | `#b42318` / `#fdecea` | High risk, errors, destructive actions |
| `--easa-color-warn` / `-soft` | `#9a5b00` / `#fff4e0` | Medium risk, low confidence, needs attention |
| `--easa-color-ok` / `-soft` | `#2a7049` / `#e6f4ec` | Low risk, approved, saved, up to date |

Use the strong colour for text and icons and the `-soft` colour for fills behind them.

### Legacy names

Older names still resolve so nothing breaks, but new code should not use them:

| Old | Now points at |
|---|---|
| `--easa-color-brand-primary`, `-accent-blue`, `-accent-cyan`, `-accent-purple`, `-accent-teal` | `--easa-color-accent` |
| `--easa-color-brand-secondary` | `--easa-color-accent-hover` |
| `--easa-color-brand-light` | `--easa-color-accent-soft` |
| `--easa-color-brand-muted` | `--easa-color-surface-2` |
| `--easa-color-accent-pink`, `-accent-red` | `--easa-color-danger` |
| `--easa-color-accent-orange`, `-accent-yellow`, `--easa-color-warning` | `--easa-color-warn` |
| `--easa-color-accent-green` | `--easa-color-ok` |

There is no dark theme.

## Type

| Role | Style |
|---|---|
| Page title | `.easa-page-title`: Instrument Serif, 400, `clamp(1.9rem, 3vw, 2.4rem)`, line height 1.1. One per page, the same face as the landing page. |
| Section heading | System sans, 600, `text-base` (16px) or `text-lg` |
| Section label | 12px, 600, uppercase, wide tracking, muted (used for Why / Where / What changes) |
| Body | System sans, `text-sm` (14px), line height about 1.6 |
| Small print | `text-xs` (12px), muted |
| Keys and code | JetBrains Mono through `.easa-kbd` |

The body face is the system UI stack (`ui-sans-serif, system-ui, -apple-system, "Segoe UI"`).

## Spacing, radius, elevation

- Spacing follows the Tailwind 4px scale. Pages use `px-4` on phones and `px-8` from `lg`. Sections inside a page are `space-y-6` to `space-y-8`.
- Radius: `--easa-radius-xs` 6, `-sm` 8, `-md` 10, `-lg` 14, `-xl` 18. Buttons and inputs are 8. Cards and lists are 12 to 14. Chips and status pills are fully round.
- Elevation is mostly flat. Depth comes from borders and spacing:
  - `--easa-shadow-1`: `0 1px 2px rgba(16, 24, 24, 0.06)` on cards
  - `--easa-shadow-2`: `0 4px 16px rgba(16, 24, 24, 0.08)` on floating things only (drawers, the Henry bubble, menus)

## Components

### Buttons: `.easa-btn` plus one of four kinds

| Class | Looks like | Use |
|---|---|---|
| `primary` | Accent fill, white text | The one main action on a screen |
| `secondary` | White, bordered | Every other action |
| `quiet` | No fill until hover | Toolbar and inline actions |
| `danger` | Danger fill, white text | Destructive actions, behind a confirmation |

Every button is 38px high with 8px corners (`quiet` is 34px). Do not build one-off buttons with their own background colours.

### Status words: `.easa-status`

Small pill for risk and decision state: `.is-risk-high`, `.is-risk-medium`, `.is-risk-low`, `.is-ok`, `.is-neutral`.

### Chips: `.easa-chip`

Round filter toggles. Add `.is-on` when selected (accent border, accent-soft fill). Counts go in `.easa-chip-count`.

### Lists: `.easa-list` and `.easa-list-row`

The default way to show items: one bordered white container with rows split by a 1px border. Prefer lists to grids of cards.

### Badges: `.easa-badge`

Older label pills. `.is-green`, `.is-orange` and `.is-red` map to the status colours. `.is-blue` and `.is-purple` map to the accent. Prefer `.easa-status` in new code.

### Inputs: `.easa-input`

White fill, 8px corners, border token, no shadow.

### Keyboard hints: `.easa-kbd`

Small key caps used on the review screen's decision bar and in the shortcut legend.

## Layout

- Sidebar 232px from `lg` up. A hamburger menu below that.
- Sticky top bar with search and notifications.
- Content column up to `max-w-6xl`, centred.
- The review screen keeps a fixed decision bar at the bottom. Nothing between it and the page may set `transform`, `filter` or `backdrop-filter`, or the bar stops being fixed to the viewport.

## Motion

- `.easa-page-enter`: 180ms opacity fade on each page change. Opacity only: a transform would trap fixed elements.
- Respect `prefers-reduced-motion`: the page fade is switched off there.
- Buttons press to `scale(0.98)`. No hover lifts on buttons.

## Dates

Use `src/lib/utils/format-date.ts`: `formatWhen` ("Today at 06:00", "Yesterday at 14:10", "17 Dec 2026") and `formatDay`. Never show an ISO string.

## Words

Labels live in `src/lib/ui-copy.ts`. Users see four nouns: EASA update, Review item, Manual, Version. Errors go through `couldNot()` and `couldNotLoad()` so each one says what failed and what to do next.

## Accessibility

- Body text at least 4.5:1 against its background, large text at least 3:1. All text tokens above pass on `surface-1` and `bg`.
- Icons and control outlines at least 3:1.
- Focus rings must be visible on both white and accent fills.
- Status is never shown by colour alone. Every risk pill carries a word.
