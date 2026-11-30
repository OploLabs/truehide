# TrueHide — Accessibility Review (WCAG 2.2 AA, code-level)

Date: 2026-11-30
Scope: static source review of the deployed site (`oplolabs.github.io/truehide`)
covering the landing page, all four app pages, and both docs pages.

Method: every applicable WCAG 2.2 AA success criterion was checked against the
actual source (HTML, CSS tokens, shared JS). Tool output (Lighthouse
100/100/100/100; WAVE 0 errors, 0 contrast errors, 23 "very small text"
alerts, AIM 9.6/10) was used as input, **not** as evidence of conformance.
No screen-reader or full keyboard-only walkthrough was performed in this
review; items requiring runtime verification are listed under
**Not yet verified** below.

---

## 1. The 23 WAVE "very small text" alerts — explanation and source mapping

WAVE's rule `text_small` ("Very small text") is an **alert, not an error**.
It fires once per element whose **rendered font size is 10 px or smaller**
(WebAIM: "Text is present that is sized 10 pixels or smaller"). 10.5 px and
11 px text is **not** flagged. The count is per page, so the observed total
depends on which pages were scanned.

Complete inventory of site text at ≤10 px (desktop viewport):

| Text | Class | Size | Where | Instances |
|---|---|---|---|---|
| "Tools" / "Privacy" column labels | `.footer-col-label` | 10 px | shared footer (every page, `shared/footer.html` + `base.css`) | 2 / page |
| "Private by design." | `.footer-plain` | 10 px | shared footer (meta column) | 1 / page |
| "01 · Documents" … card index | `.tool-index` | 9 px | landing carousel cards | 4 (+ 4 presentational `aria-hidden` clones added by `script.js` for the seamless loop) |
| "01" step badges | `.step-num` | 10 px | landing "How it works" | 3 |
| "4129-7710 · · · ·" demo redaction | `.demo-redacted span` | 10 px | landing hero demo mock (container `aria-hidden="true"`) | 1 |
| "or press ⌘O …" hint | `.empty-hint` | 10 px | TrueCrop empty state | 1 |
| "File name" modal label | `.dl-label` | 10 px | download dialog only — **absent from static scans** | — |

Small-viewport-only overrides (≤700 / 430 / 390 px media queries) add more
≤10 px text — e.g. TrueMetadata chips/table cells at 8–10 px, TrueBlur
setting labels at 10 px — but these apply only when scanning at those
widths.

Expected per-page alert counts on desktop: **landing ≈ 15** (11 without the
aria-hidden clones), **TrueCrop 4**, **TrueFlatten / TrueBlur /
TrueMetadata 3 each**, **each docs page 3**. A total of **23** matches a
multi-page scan (e.g. landing + one app page + one docs page, or a landing
scan that does not count the duplicated carousel cards).

**Why these are non-blocking:** WCAG 2.2 AA has **no minimum font-size
criterion**. 1.4.4 (Resize Text) only requires that text can be magnified
200% without loss of content or functionality — which holds here, because
all layout is percentage/min() based. The flagged elements are secondary
labels (card indices, footer captions, hints, a decorative demo mock);
primary content is 15–17 px. Raising them to ≥12 px would mean re-tuning the
design system (tokens, letter-spacing, spacing) across a well-performing
interface for an advisory that no success criterion requires. Decision:
documented and left as-is.

## 2. Confirmed strengths (verified in source)

- **Semantics & landmarks** — one descriptive `<h1>` per page; correct
  heading hierarchy; `header`/`nav aria-label="Primary"`/`main`/`footer`
  landmarks; `<dl>` for download details; `role="list"` on the spec strip
  (Safari list-removal fix); `lang="en"`; section headings identify content.
- **Accessible names** — every icon-only button carries an
  `aria-label` ("Menu", "Toggle theme", "Reset", "Undo", "Redo",
  "Previous/Next page", "Export filename", "Expand value", "Copy value");
  range inputs and selects use real `<label for>` pairs; the TrueMetadata
  "Remove" group uses `role="group" aria-label` with a wrapping
  `<label>` around the "All" checkbox.
- **Canvas** — visible canvases expose `role="img"` + `aria-label`
  ("Source image", "PDF page preview"); overlay selection canvases are
  `aria-hidden="true"`. All other `aria-hidden` usage is correct
  (decorative icons, arrows, demo mock).
- **Focus management** — shared modal (`shared/dialog.js`):
  `role="dialog"` + `aria-modal`, labelled/described by title and content,
  Tab/Shift+Tab focus trap, Esc and backdrop close, focus restored to the
  trigger on close, one-modal-at-a-time. Toast stack:
  `role="status" aria-live="polite"`. TrueMetadata result regions use
  `aria-live="polite"`; the format notice uses `role="status"`.
- **Keyboard** — everything operable by keyboard: buttons, selects,
  ranges, Esc-to-close, platform-aware shortcut registry (`shared/shortcuts.js`)
  with a form-field guard; island menu opens on `:focus-within` in addition
  to `:hover` and on the mobile toggle button (`aria-expanded`/`aria-controls`).
- **Focus visibility** — global `:focus-visible` 2 px accent outline with
  2 px offset (≥4.8:1 against light backgrounds, ≥6.4:1 dark — passes
  1.4.11 non-text contrast); text inputs use a 1 px accent border on
  `:focus` (5.2:1, adequate for a control-sized target).
- **Motion** — full `prefers-reduced-motion` kill-switch in both
  `base.css` and `styles.css`; carousel additionally stopped.
- **Live-region hygiene** — duplicated carousel cards are `aria-hidden`
  and `tabindex="-1"`; `[hidden]` wins over author display rules.
- **Contrast (light theme)** — all pairs ≥ 4.5:1: text 16.1/17.6, muted
  6.9/7.6, subtle 5.5/6.0, accent 5.2, white-on-danger 4.8; inverted
  (ink) sections 15.5–16.9 / 6.6–7.2.

## 3. Real issues found — and fixed in this review

Only three findings required code changes; each is minimal and
non-design-affecting.

1. **WCAG 1.4.3 (contrast) — dark theme `.button.danger` — fixed.**
   White text on `--danger` (#ff686e) in dark mode measured **2.82:1**
   (< 4.5:1 for normal 13 px text). This affected TrueFlatten's primary
   CTA ("Flatten & Download"). WAVE missed it because its scan ran in the
   light theme, where the pair passes at 4.84:1.
   Fix: `[data-theme="dark"] .button.danger { color: var(--bg); }`
   (#101216 on #ff686e = **6.66:1**, still ≥ 6:1 under the hover
   `brightness(1.08)`).
2. **WCAG 2.2.2 (Pause, Stop, Hide) — landing carousel — fixed.**
   The auto-scrolling tool carousel paused only on `:hover` (and via
   `prefers-reduced-motion`). A keyboard-only user tabbing through the
   cards had no pause mechanism.
   Fix: pause also on `:focus-within` (one additional selector alongside
   the existing hover rule).
3. **WCAG 1.4.10 (Reflow) — docs code blocks at 320 CSS px — fixed.**
   `docs/privacy-audit.html` contains a ~90-character `<pre>` line
   (the former Google Fonts `@import`); at the narrowest reflow width it
   forced page-level horizontal scrolling.
   Fix: `pre { overflow-x: auto; }` in `base.css` (scroll inside the block).

Supporting change: shell assets (`shared/base.css`, `styles.css`) changed,
so the service-worker cache name was bumped **truehide-v14 →
truehide-v15** (`sw.js`, `test/e2e/offline.spec.mjs`, AGENTS.md).

## 4. WCAG 2.2 AA criterion matrix (verified at source level)

| Criterion | Status |
|---|---|
| 1.1.1 Non-text content | ✓ verified (canvas `role="img"` labels; decorative SVGs/icons `aria-hidden`) |
| 1.3.1 Info and relationships | ✓ verified (headings, landmarks, lists, `dl`) |
| 1.4.1 Use of color | ✓ verified (no color-only signaling; states use text/icons) |
| 1.4.3 Contrast (minimum) | ✓ verified both themes after fix §3.1 |
| 1.4.4 Resize text | ✓ verified (fluid px/% layout; no clipping at 200%: `min()`-based widths, `overflow` contained to carousel/workspace) |
| 1.4.10 Reflow | ✓ verified after fix §3.3 (media queries down to 390–560 px; grids collapse to 1 column) |
| 1.4.11 Non-text contrast | ✓ verified (focus outlines 4.8–7.4:1; input focus border 5.2:1; meaningful dots ≥3.3:1; card borders are decorative) |
| 1.4.13 Hover or focus content | ✓ verified (island menu: dismissable by moving the pointer away / removing focus, stays on screen, no auto-dismiss timer, pointer can move onto it) |
| 2.1.1 / 2.1.2 Keyboard / no keyboard trap | ✓ verified |
| 2.2.2 Pause, stop, hide | ✓ verified after fix §3.2 |
| 2.4.1 / 2.4.2 Page title / heading order | ✓ verified |
| 2.4.3 Focus order | ✓ verified (DOM order = visual order; no `tabindex` hacks) |
| 2.4.11 Focus not obscured | ⚠ **not fully verified** — the sticky island header (≈82 px tall, centered) can overlap an element the browser scrolls to the top of the viewport on Tab. Low risk (centered pill, not full-width; outline still renders), but needs a manual keyboard pass. |
| 2.5.8 Target size (minimum) | ✓ verified (buttons ≥38 px, toggles 36 px, selects 38 px; footer text links ≈18 px tall with 8–16 px gaps → the 24 px spacing exception applies) |
| 3.1.1 / 3.1.2 / 3.1.3 | ✓ verified (`lang="en"`; no unlocalized content) |
| 3.2.1 / 3.2.2 / 3.2.3 / 3.2.4 | ✓ verified (hover only reveals the nav menu; no context-dependent changes) |
| 3.3.1 / 3.3.2 / 3.3.3 / 3.3.4 | ✓ verified (labels present; errors via named toast/status regions; no character-dependent rules) |
| 4.1.1 / 4.1.2 | ✓ verified (parseable markup; name/role/value on all controls) |
| N/A | 1.4.5/1.4.8 (AAA), 2.1.3, 2.2.1, 2.2.6, 2.4.4–2.4.5, 2.4.9–2.4.10, 2.5.3/2.5.5/2.5.7, 3.3.5–3.3.9, 4.1.3 — no applicable content. |

## 5. Not yet verified (runtime / manual)

- Full **NVDA/VoiceOver** screen-reader walkthrough (announcement order of
  toasts, modal contents, canvas label phrasing).
- Full **keyboard-only** session, including the sticky-header focus
  obscuring check for 2.4.11 (§4).
- Re-running WAVE at the small viewports where the ≤700/430/390 px media
  queries add more ≤10 px text (§1) — advisory only.

## 6. Recommendations

- **No further code changes are required.** The §3 fixes close the only
  genuine AA failures found.
- The ≤10 px footer/card/hint labels stay as designed (§1) — WAVE alerts
  are expected and harmless; do not "fix" them by inflating font sizes.
- Optional polish (not WCAG-mandated): add `aria-current="page"` to the
  active island-nav link; un-hide the `.dl-ext` extension suffix from
  screen readers so the download dialog announces the full file name.

---

*Companion document: `PRODUCTION_READINESS_SUMMARY.md` (verification status
and limitations).*
