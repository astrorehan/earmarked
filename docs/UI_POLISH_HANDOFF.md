# UI Polish Handoff · 4 Clear Gaps to Carry Across the App

This document captures the four core visual-craft gaps diagnosed during the landing page polish pass and translates them into concrete improvements for the rest of the application—primarily the `/treasury` workspace, activity feed, transaction receipts, and modal dialogs—while preserving Shared Budget's warm cream paper (`#fbfaf4`), deep forest ink (`#14221c`), emerald (`#007a52` / `#0c9868`), violet (Maintenance), and amber (Reimbursements) design system.

Keep all existing workflows, test labels (`tests/e2e/treasury.spec.ts`), accessibility roles, and reduced-motion fallbacks intact.

---

## Gap 1 · Flat Surfaces & Missing Atmospheric Depth

**What held the previous UI back**
Containers relied on flat fills and uniform 1px borders without tonal layering, subtle ambient lighting, or crisp specular edges. Key focal cards blended into the page background rather than feeling physical and elevated.

**Where it still applies outside the landing page**
- **Workspace header & canvas (`app/treasury/treasury.css`, `components/treasury/screen.tsx`)**: `.workspace-header` and `.workspace-main` sit on a completely flat background. Adding a whisper-soft radial emerald paper mist at the top of `.workspace-main` (dimmed in dark mode, matching the landing page's warm editorial atmosphere) will immediately anchor the page.
- **Primary balance panel (`app/treasury/treasury.css`, `.overview-panel`)**: The watermark `.overview-panel::before` sits plainly in the corner. Pairing a subtle top-edge inner highlight (`inset 0 1px 0 rgb(255 255 255 / 0.6)` in light mode, `rgb(255 255 255 / 0.06)` in dark mode), softer layered elevation (`--shadow-float` on primary focal cards vs `--shadow-card` on secondary containers), and a faint emerald tint glow behind the primary balance figure gives clear focal hierarchy.
- **Dialogs (`app/treasury/treasury.css`, `.dialog`)**: Native `<dialog>` surfaces have flat padding (`1rem`) and uniform muted inputs. Increasing inner breathing room (`1.25rem–1.5rem`), adding subtle inner rim refraction (`inset 0 1px 0 rgb(255 255 255 / 0.08)` in dark mode), and distinguishing primary action footers from form bodies will make every modal feel intentional.

---

## Gap 2 · Low Contrast & Weak Visual Anchoring on Interactive Controls

**What held the previous UI back**
Important state indicators, status badges, and dark-mode primary buttons lacked crisp figure-ground contrast (for example, dark surfaces using flat muted containers or low-contrast pills, and key metrics competing visually with secondary labels).

**Where it still applies outside the landing page**
- **Program status & metadata bar (`components/treasury/screen.tsx`, `.program-metadata`)**: Status (`Active`, `Draft`, `Closed`), `Period N`, and `Block N` share nearly identical visual weight. Upgrade the live network/program state badge to match the tactile glossy pill treatment or crisp high-contrast chip hierarchy, keeping `Period N` unmistakably interactive (subtle hover elevation + pill surface) and `Block N` quietly secondary.
- **Dark-mode primary CTAs (`app/globals.css`, `app/treasury/treasury.css`)**: On the landing page, `.nav-pill .button` and `.final-cta-button` use a rich specular emerald gradient (`linear-gradient(180deg, #0d9d6b, #00774f)`) with white text in both light and dark modes. Verify that primary workspace CTAs (`.policy-actions .button-wide`, dialog submit buttons) retain high-contrast specular gloss across light and dark themes rather than washing out into flat pastel fills.
- **Receipt banners (`components/treasury/screen.tsx`, `ReceiptCard`, `.receipt`)**: Confirmation, pending (`submitted`), and rejection receipts currently render as generic bordered bars with a small icon. Give each receipt state a dedicated candy icon medallion (`candy-green`, `candy-amber`, `candy-red`) plus a subtle tinted left accent or hairline so transaction feedback reads at a glance.

---

## Gap 3 · Static, Boxy Lists & Generic State Transitions

**What held the previous UI back**
Repeated rows, filters, and accordions felt like utilitarian forms—boxed borders stacked vertically, plain text loading placeholders, and abrupt state swaps without visual continuity or rhythm.

**Where it still applies outside the landing page**
- **Loading & empty states (`components/treasury/screen.tsx`, `components/treasury/activity.tsx`, `components/treasury/history.tsx`, `components/treasury/dialogs.tsx`)**:
  - Replace plain text states (`Reading Onyx…`, `Reading reservations…`, `Reading programs…`) with layout-matched **shimmer skeleton rows/blocks** (respecting `prefers-reduced-motion: reduce`) so balances, policy meters, and activity rows don't jump when Onyx RPC responds.
  - Replace bare one-line empty states (`No matching reservations on this page.`, `Open a program to see its activity.`) with composed empty states featuring a muted icon tile, clear message, and contextual next step.
- **Activity rows & Transaction history (`components/treasury/activity.tsx`, `components/treasury/history.tsx`, `app/treasury/treasury.css`)**:
  - Instead of boxing every `.activity-row` in its own heavy rounded rectangle with gaps, consider sleek editorial hairline dividers inside a clean surface (matching the upgraded landing FAQ) or refined hover lift with tabular alignment on period, status pill, and `ugnot` amount.
  - Enhance `.history-transaction` entries with a crisp vertical step/event spine (reusing the `.mini-timeline` visual language from the landing page) so multi-event transactions read like a live audit trail.
- **Policy meters & allocation bar (`components/budget-card.tsx`, `app/globals.css`)**: Keep smooth animated fills and consider subtle hover tooltips/highlights pairing each allocation legend item (`Available`, `Reserved`, `Claimable`, `Paid`) with its bar segment.

---

## Gap 4 · Under-Staged Technical Proof & Architecture Context

**What held the previous UI back**
High-trust protocol details—evidence SHA-256 verification, 2-of-3 quorum voting progress, and role permissions—were presented as dense plain text or undifferentiated definition lists instead of clear, confidence-building visual states.

**Where it still applies outside the landing page**
- **Item detail & voting dialog (`components/treasury/details.tsx`, `.decision-votes`, `.fact-list`)**:
  - Render Maintenance `2 of 3` voting progress as a crisp visual quorum meter / stepper (showing matched votes, pending reviewers, and blocked self-reviewers clearly) rather than a plain text list.
  - Render Reimbursements / Maintenance **evidence verification** (`components/treasury/evidence.tsx`, `.proof-result`, `.proof-match`) with a higher-craft cryptographic verification banner (monospace commitment pill + tactile verified/mismatch badge) echoing the landing page's `Guarantees` evidence card.
- **Program setup checklist (`components/treasury/details.tsx`, `.setup-steps`)**: Present draft setup (`Configure Maintenance` → `Configure Reimbursements` → `Open and fund program`) as an unmistakable 3-step visual progress spine so sponsors immediately see where a draft program stands.
- **Period usage & Program directory dialogs (`components/treasury/history.tsx`, `components/treasury/dialogs.tsx`)**: Show inline compact cap-usage bars inside the period dialog and subtle status badges + balance previews in `SelectProgramDialog` (`.directory-row`) so switching programs feels rich and informative.

---

## Guardrails for the Next Agent

- **Preserve E2E selectors & roles**: Run `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:e2e` after changes. Keep button accessible names, dialog titles, alert roles, and URL query sync (`?program=&release=&lane=&item=`) compatible with `tests/e2e/treasury.spec.ts`.
- **Keep both themes & 390px mobile spotless**: Verify desktop light, desktop dark, and `390px` mobile (`document.documentElement.scrollWidth <= 390`) as well as `prefers-reduced-motion: reduce`.
- **Stay zero-dependency-bloat**: Reuse existing pure CSS custom properties (`app/globals.css`), `@hugeicons/core-free-icons` via `components/ui.tsx`, and semantic HTML primitives.
