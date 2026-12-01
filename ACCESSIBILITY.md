# TrueHide — Accessibility

**WCAG 2.2 AA status: not established as conformance.** The criteria below
were verified at source level and by automated tests (2026-11-30), three
genuine failures were found and fixed, but **no screen-reader testing
(NVDA/VoiceOver) has been performed** and certified conformance is not
claimed. Read this document together with
`PRODUCTION_READINESS_SUMMARY.md` (verification status and limitations).

## 1. Tested scope

| Page | URLs | Notes |
|---|---|---|
| Landing | `/` | hero, carousel, how-it-works, install prompt, footer |
| TrueFlatten | `/app/trueflatten/` | PDF redaction + flatten |
| TrueBlur | `/app/trueblur/` | image redaction (5 modes) |
| TrueCrop | `/app/truecrop/` | image crop |
| TrueMetadata | `/app/truemetadata/` | metadata inspection + verified removal |
| Privacy audit | `/docs/privacy-audit/` | docs |
| Security & privacy | `/docs/security/` | docs |

Themes: light and dark (`data-theme`, persisted; default follows
`prefers-color-scheme`). Viewports: desktop (1280×800) and the five
emulated mobile/tablet devices in `playwright.config.mjs`
(320×568, 390×844, 430×932, 360×640, 768×1024), in Chromium, Firefox,
and WebKit.

**Last verified:** 2026-11-30 (local full suite + GitHub Actions CI run
#20 on commit `e49292f`, completed successfully).

## 2. Methods

- **Code-level WCAG review** — every applicable 2.2 AA success criterion
  checked against source (HTML, CSS design tokens, shared JS), both
  themes. Contrast ratios computed from the exact token hex values.
  §4 below records pass / fail / not-verified status per criterion.
- **axe-core** — `test/e2e/axe-test.spec.mjs` runs axe on the landing
  page, all four apps (TrueMetadata in both empty and results states),
  and the download/shortcut dialogs; critical/serious violations block.
- **Keyboard-only sessions (automated)** — `test/e2e/keyboard-only.spec.mjs`
  performs per-app sessions using synthesized key events (Tab, Enter,
  Space, Escape, Ctrl+Z/Y) across all four apps. One step per canvas app
  is necessarily pointer-driven (selection/region drawing); the rest of
  the session is keyboard. This is a close substitute for a human
  keyboard-only walkthrough, **not** one.
- **Practical checks** — `test/e2e/a11y-practical.spec.mjs`:
  Tab-reachability of primary controls, accessible-name computation for
  every interactive control, canvas `role`/`aria-label` checks,
  keyboard-operable dialogs.
- **Mobile layout a11y** — `test/e2e/mobile.spec.mjs`: no horizontal
  overflow, dialogs fit the viewport, controls usable at each device
  size.

## 3. Automated tool results (preserved, not re-run in this review)

These were captured on the deployed site and are preserved as input,
**not** as evidence of conformance:

- **Lighthouse** (2026-11-30): Performance 100 · Accessibility 100 ·
  Best Practices 100 · SEO 100.
- **WAVE** (2026-11-30): 0 errors, 0 contrast errors, 23 "very small
  text" **alerts**, Accessibility Impairment Metric 9.6/10.

### The 23 WAVE "very small text" alerts — explained

WAVE's `text_small` rule is an **alert, not an error**: it fires for text
rendered at **10 px or smaller** (10.5 px and 11 px are not flagged). The
complete ≤10 px inventory on desktop is:

| Text | Class | Size | Where | Instances |
|---|---|---|---|---|
| "Tools" / "Privacy" column labels | `.footer-col-label` | 10 px | shared footer (every page) | 2 / page |
| "Private by design." | `.footer-plain` | 10 px | shared footer (meta column) | 1 / page |
| "01 · Documents" … card index | `.tool-index` | 9 px | landing carousel cards | 4 (+ 4 `aria-hidden` loop clones) |
| "01" step badges | `.step-num` | 10 px | landing "How it works" | 3 |
| "4129-7710 · · · ·" demo mock | `.demo-redacted span` | 10 px | landing hero mock (`aria-hidden="true"`) | 1 |
| "or press ⌘O …" hint | `.empty-hint` | 10 px | TrueCrop empty state | 1 |
| "File name" modal label | `.dl-label` | 10 px | download dialog only (absent from static scans) | — |

Small-viewport overrides (≤700/430/390 px media queries) add further
≤10 px text (e.g. TrueMetadata chips at 8–10 px) that only appear when
scanning at those widths. A total of 23 matches a multi-page scan; per
page: landing ≈ 11–15, app pages ≈ 3–4, docs pages ≈ 3.

**Decision: left as designed.** WCAG 2.2 AA has no minimum font-size
criterion (1.4.4 only requires lossless 200% magnification, which holds:
layout is percentage/`min()`-based). The flagged elements are secondary
labels; primary content is 15–17 px. Do not "fix" them by inflating
font sizes.

## 4. WCAG 2.2 AA criterion status (2026-11-30)

Legend: **PASS** = verified at source level and/or by automated tests.
**FAIL → FIXED** = failed this review, now fixed (see §6).
**NOT VERIFIED** = needs manual testing or is a known gap.

| Criterion | Status | Evidence |
|---|---|---|
| 1.1.1 Non-text content | PASS | canvas `role="img"` + labels; decorative SVGs `aria-hidden`; `alt` on meaningful images |
| 1.3.1 Info and relationships | PASS | landmarks, one `h1`, ordered headings, lists, `<dl>`, labeled inputs |
| 1.4.1 Use of color | PASS | states always carry text/icon, never color alone |
| 1.4.3 Contrast (minimum) | FAIL → FIXED | dark-theme `.button.danger` 2.82:1 → 6.66:1 (§6.1); all other token pairs ≥ 4.5:1 both themes |
| 1.4.4 Resize text | PASS | percentage/`min()` layout; no clipping at 200% |
| 1.4.10 Reflow | FAIL → FIXED | docs `<pre>` forced page-level scroll at 320 px; now `pre { overflow-x: auto }` (§6.3) |
| 1.4.11 Non-text contrast | PASS | focus outlines 4.8–7.4:1 both themes; input focus border 5.2:1 |
| 1.4.13 Hover or focus content | PASS | island menu opens on `:hover` **and** `:focus-within`; dismissable; no auto-hide |
| 2.1.1 Keyboard | **PARTIAL — known gap** | all native controls keyboard-operable; **canvas region selection (TrueCrop crop, TrueBlur selection, TrueFlatten redaction) has no keyboard affordance** — pointer drag only (§8.1). May fall under the 2.1.1 position-dependent-pointer exception, but a keyboard alternative is not provided. |
| 2.1.2 No keyboard trap | PASS | modal focus trap has Esc + close buttons; no dead-end Tab states (verified in keyboard-only sessions) |
| 2.2.2 Pause, stop, hide | FAIL → FIXED | carousel now pauses on `:focus-within` as well as `:hover` (§6.2); `prefers-reduced-motion` stops it entirely |
| 2.4.1 Page title | PASS | descriptive unique titles per page |
| 2.4.2/2.4.6 Headings | PASS | one `h1`, ordered `h2`/`h3`, landmarks |
| 2.4.3 Focus order | PASS | DOM order = visual order; no positive `tabindex`; verified by Tab walks in the keyboard-only sessions |
| 2.4.4 Focus visible | PASS | global `:focus-visible` 2 px accent outline (2 px offset) |
| 2.4.11 Focus not obscured | NOT VERIFIED | sticky island header can cover the top of the viewport; Tab walks succeed in automated sessions, but a manual visual pass confirming the focused element is never obscured is outstanding (§8.3) |
| 2.5.8 Target size (minimum) | PASS | buttons ≥ 38 px, toggles 36×36 px; text links pass via the 24 px spacing exception |
| 3.1.1/3.1.2/3.1.3 Language | PASS | `lang="en"`, single language, no unlocalized content |
| 3.2.1–3.2.4 Predictability | PASS | focus/resize/interactions never trigger unexpected changes; hover only reveals the nav menu |
| 3.3.1/3.3.2 Labels | PASS | every input has a programmatic label (`for` or `aria-label`) |
| 3.3.3/3.3.4 Errors | PASS | error notices are `role="status"` / `aria-live="polite"` with descriptive text; no format-dependent rules |
| 4.1.1/4.1.2 Name, role, value | PASS | parseable markup; all controls expose name/role/value (axe + name-computation checks) |
| N/A (no applicable content) | — | 1.4.5, 1.4.8, 2.1.3, 2.2.1, 2.2.6, 2.4.4–2.4.5, 2.4.9–2.4.10, 2.5.3, 2.5.5, 2.5.7, 3.3.5–3.3.9, 4.1.3 |

## 5. Screen-reader status (NVDA / VoiceOver)

**No screen-reader testing has been performed.** NVDA is not available in
the development environment and VoiceOver requires macOS. The automated
substitutes run in CI:

- axe-core heuristics covering live regions, name/role/value, and
  structural rules;
- accessible-name computation for every interactive control
  (`a11y-practical.spec.mjs`);
- canvas `role="img"` + `aria-label` checks;
- toasts use `role="status"` / `aria-live="polite"`; TrueMetadata result
  regions use `aria-live="polite"`; dialogs are `role="dialog"` +
  `aria-modal` with focus trap and focus restore.

What remains genuinely untested: announcement order and phrasing of
toasts, modal contents, canvas labels, and the TrueMetadata before/after
tables in NVDA and VoiceOver. **WCAG 2.2 AA conformance therefore
cannot be claimed** and is not claimed.

## 6. Issues found and fixed (this review, 2026-11-30)

1. **1.4.3 — dark-theme `.button.danger` contrast (2.82:1 → 6.66:1).**
   `[data-theme="dark"] .button.danger { color: var(--bg); }` in
   `shared/base.css`. Affected TrueFlatten's primary CTA. WAVE missed it
   (its scan ran in the light theme, where the pair passes at 4.84:1).
2. **2.2.2 — carousel not pausable on keyboard focus.**
   `.carousel:focus-within .carousel-track { animation-play-state: paused }`
   added alongside the existing `:hover` rule in `styles.css`.
3. **1.4.10 — docs code blocks at 320 CSS px.**
   `pre { overflow-x: auto }` in `shared/base.css` (scroll inside the
   block instead of page-level horizontal scrolling).

Shell assets changed, so the service-worker cache was bumped
`truehide-v14 → truehide-v15` (`sw.js`, `test/e2e/offline.spec.mjs`,
AGENTS.md).

## 7. Test evidence (2026-11-30, verified by execution)

- `npm test`: unit **1/1**, E2E **648/648** (81 tests × 8 projects:
  chromium, firefox, webkit, iphone-se, iphone-13, iphone-15-pro-max,
  pixel-2, ipad), integrity **11/11**.
- `npm run test:privacy`: **24/24** (3 tests × 8 projects).
- GitHub Actions (`.github/workflows/ci.yml`): **run #20 on commit
  `e49292f` completed successfully** (2026-11-30), confirming the CI
  workflow executes end-to-end.
- a11y-relevant counts inside the E2E run: axe 8 tests, keyboard-only 4,
  practical a11y 6, mobile 27 — each × 8 projects.

## 8. Known limitations (honest, open)

1. **Canvas region selection is pointer-only (2.1.1 gap).**
   Creating, moving, and resizing a crop / blur / redaction region is a
   pointer drag on a canvas with no `tabindex` and no key handling.
   There is no keyboard alternative (e.g. a focusable selection with
   arrow-key nudging). Automated keyboard-only sessions document this:
   they perform the drag with the pointer and everything else with the
   keyboard. This is the largest remaining accessibility debt.
2. **No screen-reader verification (§5).** NVDA/VoiceOver walkthroughs
   outstanding; conformance not claimed.
3. **2.4.11 not visually confirmed** — sticky header vs. focused element
   at the top of the viewport; needs a manual keyboard pass.
4. **Dialog busy-state Tab edge case** — the modal focus-trap list is
   computed when the dialog opens; a button that becomes disabled while
   the dialog is open (e.g. the download confirm button during file
   export) can be skipped by Tab. Escape and the close button remain
   available, so no function is lost.
5. **Toast duration** — toasts auto-dismiss (~2.8 s) without a pause on
   hover/focus; short enough to miss for some screen-reader users.
   Consider extending or making dismissible on focus.
6. **WAVE small-text advisories** — intentional design, documented §3;
   not a WCAG requirement.

## 9. Reporting accessibility issues

File a GitHub issue on [`OploLabs/truehide`](https://github.com/OploLabs/truehide)
with:

- **Label** it `accessibility`.
- **Environment** — browser + version, OS, viewport, theme (light/dark),
  and assistive technology + version (NVDA/VoiceOver/JAWS + browser) or
  "keyboard-only" where relevant.
- **Reproduction** — page URL, exact steps (which keys/commands), and the
  observed vs. expected behavior (what was announced / what the focus
  indicator looked like).
- **Criterion** — the WCAG success criterion you believe is affected, if
  known.

Triage maps to this document: confirmed failures are fixed in
`shared/` (or the affected app), covered by a regression test in
`test/e2e/` (axe, keyboard-only, or practical), and the §4 status table
is updated. CI (`.github/workflows/ci.yml`) must pass before merge.

## 10. Recommended follow-ups (not yet implemented)

- Provide a keyboard alternative for region selection (focusable
  selection + arrow-key nudge / numeric entry) to close §8.1.
- Manual NVDA + VoiceOver passes; record results here and flip §5.
- Confirm 2.4.11 visually with the sticky island header.
- Optional polish: `aria-current="page"` on the active nav link; expose
  the download dialog's file extension to screen readers.

---

*Supersedes `ACCESSIBILITY_REVIEW.md`. Companion document:
`PRODUCTION_READINESS_SUMMARY.md`.*
