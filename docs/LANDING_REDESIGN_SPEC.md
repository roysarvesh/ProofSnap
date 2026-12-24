# ProofSnap 2.0 — Landing Page Redesign Specification

**Scope:** ProofSnap 2.0 Entry / Landing Experience (`AuthScreen.tsx` + `src/components/landing/*` + scoped landing design tokens in `src/index.css`). Authenticated workspace views remain strictly isolated and unchanged.

---

## 1. Layout & Visual Architecture

### Desktop Architecture (`>= 1024px`, 1440px Baseline, `max-w-[1360px]`)

```text
+------------------------------------------------------------------------------------------------+
| [ProofSnap]                      [Evidence Model]  [Demo Sandbox]  [Sign In]    [Light Archival]|
+------------------------------------------------------------------------------------------------+
|                                                                                                |
|  LEFT COLUMN (7 cols — Editorial Hero)             RIGHT COLUMN (5 cols — Access Rail)         |
|  -----------------------------------------         -----------------------------------------   |
|  (seal) ProofSnap 2.0 · SHA-256 & C2PA             +---------------------------------------+   |
|                                                    | Isolated Fictional Sandbox · No Creds |   |
|  Neutral visual evidence across                    | Launch a Role-Scoped Demo Workspace   |   |
|  the rental property lifecycle.                    | [Rahul Sharma · Property Manager   >] |   |
|                                                    |  rahul.manager@proofsnap.demo         |   |
|  Value proposition prose (56ch measure)            |  Full portfolio scope (unclipped)     |   |
|                                                    | [Ananya Mehta · Landlord           >] |   |
|  -----------------------------------------         | [Arjun Verma · Tenant              >] |   |
|  01. Immutable    02. Trust Layer  03. Shared      | [Priya Kapoor · Tenant             >] |   |
|      Evidence         & CV             Reports     +---------------------------------------+   |
|                                                                                                |
|  +---------------------------------------+         --- Isolated Demo · Live Production ----    |
|  |                                       |                                                     |
|  |   16:9 Architectural Property Photo   |         +---------------------------------------+   |
|  |   (Zero glare, zero clipped caption)  |         | Production Workspace · Firebase Auth  |   |
|  +---------------------------------------+         | Production Account Sign In            |   |
|  | Green Residency · Sector 45, Gurugram |         | [ Landlord | Manager | Tenant ]       |   |
|  | 2 BHK Baseline  (seal) SHA-256 · C2PA |         | [ Continue with Google            -> ]|   |
|  +---------------------------------------+         | -------- or continue with email ----- |   |
|                                                    | [ Email Sign In | Create Account ]    |   |
|                                                    | [ Email input + inline validation ]   |   |
|                                                    | [ Password input + inline validation ]|   |
|                                                    | [ Sign In with Email                ] |   |
|                                                    +---------------------------------------+   |
+------------------------------------------------------------------------------------------------+
| ProofSnap 2.0 · Neutral Rental & Property Evidence Ledger    SHA-256 · C2PA · Dual-Party       |
+------------------------------------------------------------------------------------------------+
```

### Mobile & Tablet Reflow (`< 1024px`)
- **Top Bar:** Single-row `64px` height (well under the 15% mobile viewport cap); brand wordmark left, Dark/Light theme toggle right (min `40px` touch height); anchor links collapse cleanly so nothing wraps to two lines.
- **Content Stack:** Single vertical column (`gap-8`). Editorial Hero renders first with `16:9` unclipped property figure, followed by the single-column Demo Sandbox persona stack, explicit hairline boundary, and Production Sign-In card (`min-h-[44px]` touch targets on all buttons and inputs).

### Key Structural Fixes Made
1. **Eliminated Left/Right Contrast & Radius Mismatch:** Both columns now live on a unified canvas (`--lp-canvas`) with unified container surfaces (`--lp-surface`), shared `14px / 10px / 8px` nested radius math, and matching `1px` hairline borders.
2. **Unclipped Property Evidence Preview:** Replaced the cramped `h-44` cropped image with an unclipped `aspect-[16/9]` figure and a dedicated `figcaption` verification ledger strip below the photo (never overlaid on top of cropped pixels).
3. **Zero Truncated Emails or Descriptions:** Replaced the cramped 2x2 persona mini-grid with a scannable single-column vertical persona stack where full names, roles, monospace emails, and scope summaries display cleanly without ellipsis cutoffs.

---

## 2. Design Tokens (Dark Ledger Default + Light Archival)

Scoped via `[data-landing-theme="dark"]` and `[data-landing-theme="light"]` in `src/index.css` alongside `@custom-variant dark (&:where(.dark, .dark *));`.

| Token | Dark Ledger (Default) | Light Archival | Usage |
| :--- | :--- | :--- | :--- |
| `--lp-canvas` | `#0A1220` | `#F4F2ED` | 60% dominant page canvas |
| `--lp-surface` | `#111C2F` | `#FFFFFF` | 30% elevated structural cards & preview frame |
| `--lp-surface-subtle` | `#16243B` | `#EFECE5` | Interactive persona cards |
| `--lp-surface-hover` | `#1C2D49` | `#F8F6F1` | Hover / active detent state |
| `--lp-surface-inset` | `#0C1526` | `#F7F5F0` | Segmented tracks & form inputs |
| `--lp-border` | `rgba(226, 232, 240, 0.11)` | `rgba(16, 28, 46, 0.12)` | Hairline structural rules |
| `--lp-border-strong` | `rgba(226, 232, 240, 0.24)` | `rgba(16, 28, 46, 0.25)` | Inputs, toggles, active radio borders |
| `--lp-ink` | `#F4F1EA` | `#121C2B` | Primary display & body ink (`>13:1` contrast) |
| `--lp-ink-secondary` | `#B9C5D6` | `#414F63` | Supporting copy (`>7.5:1` contrast) |
| `--lp-ink-muted` | `#8B9BB2` | `#5B697D` | Metadata, captions, monospace emails (`>4.8:1`) |
| `--lp-accent` | `#C9954A` | `#9A6B27` | 10% archival bronze/amber verification accent |
| `--lp-accent-border` | `rgba(201, 149, 74, 0.42)` | `rgba(154, 107, 39, 0.36)` | Sandbox boundary & active seal frame |
| `--lp-verified` | `#58BE96` | `#0E6E4A` | Cryptographic seal & verified status text |
| `--lp-cta-primary-bg` | `#F4F1EA` | `#121C2B` | Single primary Google OAuth CTA fill |
| `--lp-cta-primary-ink` | `#0A1220` | `#FFFFFF` | High-contrast CTA label |
| `--lp-danger` | `#F87171` | `#B42318` | Inline validation & error alerts (paired with icon) |

### Typography, Spacing & Radius Scale
- **Display:** `Plus Jakarta Sans` (`clamp(2.25rem, 3.8vw, 3.4rem)`, `-0.025em` tracking, `1.08` line-height, `text-wrap: balance`).
- **Body:** `DM Sans` (`15.5px` hero prose, `1.65` line-height, `56ch` measure; `12px–14px` card prose).
- **Cryptographic Metadata / Emails:** `IBM Plex Mono` (`tabular-nums`).
- **Radii (Nested Math):** Outer containers `14px`, interactive cards & buttons `10px`, inputs & segmented buttons `7px–8px`.
- **Padding Discipline:** Outer card padding `24px–28px` (`p-6 sm:p-7`) ≥ inner item gap (`10px–20px`).

---

## 3. Sandbox & Auth UX

1. **Isolated Fictional Sandbox (`SandboxPersonaRail.tsx`)**:
   - Framed with `--lp-accent-border` and quiet monospace metadata (`Isolated Fictional Sandbox · No Real Credentials`).
   - Single-column persona cards with full name, role, unclipped monospace email, and role-scoped summary.
   - Zero static pill enclosures; metadata uses clean typographic `·` separators.
2. **Explicit Visual Boundary**:
   - Dedicated hairline separator labeled `Isolated Demo Above · Live Production Below` creates an unmistakable separation between fictional demo data and Firebase production accounts.
3. **Production Account Sign-In (`ProductionSignInCard.tsx`)**:
   - Accessible `role="radiogroup"` segmented role selector (`Landlord`, `Manager`, `Tenant`).
   - Single unmistakable primary CTA (`Continue with Google`) + secondary email auth toggle (`Email Sign In` / `Create Account`).
   - Real-time inline validation on blur/submit (`aria-invalid`, `aria-describedby`, `role="alert"`, icon + message—never color-only).

---

## 4. Motion & Interaction Specification ("Lost Empires" Adapted for Trust)

- **Easing Curves:**
  - `--lp-ease-detent`: `cubic-bezier(0.16, 1, 0.3, 1)` (crisp architectural settle).
  - `--lp-ease-standard`: `cubic-bezier(0.22, 1, 0.36, 1)`.
- **Durations:**
  - Routine micro-interactions (hover lift, focus ring, button press): `160ms` (strictly `<= 200ms`).
  - Controlled detent persona aperture: `260ms` hold + `340ms` aperture settle (`scale(0.975) -> scale(1)`, `opacity: 0 -> 1`) while unselected persona cards attenuate (`opacity: 0.42`, `scale(0.99)`).
  - Verification seal concentric ring: `1.6s` subtle dashed-ring sweep strictly on hover (`.group:hover`) or active launch (`.lp-seal-active`) — calm and still at rest.
  - Zero-glare media hover: subtle `scale(1.015)` (`420ms`) on `<img>` only; zero distracting overlays or particles over photography.
- **Compositor-Only Guarantee:** Strictly animates `transform` and `opacity` (never `width`, `height`, `top`, `left`, or `margin`).
- **Accessibility (`prefers-reduced-motion: reduce`):** All keyframes disabled, transition durations forced to `0.01ms`, transforms zeroed, and the `260ms` persona launch beat skipped for instant workspace transition.

---

## 5. React Component Hierarchy & File Map

```text
src/
├── index.css                                   # @custom-variant dark, [data-landing-theme] tokens, motion CSS
└── components/
    ├── AuthScreen.tsx                          # Dual-theme state, split layout, boundary, detent aperture overlay
    └── landing/
        ├── LandingHeader.tsx                   # 3-zone top bar + Dark/Light toggle (persisted to localStorage)
        ├── EditorialHero.tsx                   # Display proposition, numbered trust pillars, unclipped 16:9 figure
        ├── SandboxPersonaRail.tsx              # Unclipped single-column fictional persona launcher
        ├── ProductionSignInCard.tsx            # Role radiogroup, Google OAuth CTA, validated email form
        └── VerificationSeal.tsx                # Concentric-ring cryptographic SVG seal
```
