# ProofSnap 2.0 — Chief's Cinematic Architecture & UI/UX Master Prompt

> **Prepared by:** Chief Architect (in coordination with UI/UX Design Systems Lead)  
> **Inspiration:** Harborlux *"Claim Your Summit"* multi-layer cinematic stage, adapted natively to **ProofSnap 2.0** (cryptographic rental property evidence, transparent security deposits, and home insurance FNOL verification).

---

## 1. Master Design Prompt (Reusable Specification)

Build **ProofSnap 2.0** as a sovereign obsidian-black luxury verification platform paired with an alabaster archival light mode, controlled globally via a single **icon-only Dark / Light button** present in the header of every page.

### Visual Direction & Color System (Figma Tokens: `design-tokens/proofsnap.figma-tokens.json`)
- **Obsidian Noir (Default):** Pure pitch-obsidian canvas (`#050506`), elevated carbon surfaces (`#0D0D10`), recessed charcoal controls (`#141419`), hairline borders (`rgba(245, 243, 238, 0.09)`), warm ivory ink (`#F5F3EE`), muted champagne gold accents (`#D6B26E`), and jade verification seals (`#45C494`). Zero blue/navy casts.
- **Alabaster Archival (Light Mode):** Warm stone paper (`#F6F4EF`), pure paper surfaces (`#FFFFFF`), carbon ink (`#0E0E11`), brushed gold accents (`#9A742E`, WCAG AA contrast), and deep emerald verification text (`#0F7652`).
- **Typography (2+1 Rule):** `Fraunces` optical-size editorial display serif for hero statements, monumental letters, and page titles; `Plus Jakarta Sans` for crisp UI density; `IBM Plex Mono` (`tabular-nums`) strictly for SHA-256 hashes, timestamps, and monetary totals.

### Landing Page — Harborlux-Inspired Layered Stage & Animated Workflow
1. **Minimal Sticky Header:** Animated geometric `ProofSnap` optical aperture logo on the left; clean `Sign In` link + icon-only Sun/Moon theme button on the right. Zero "Evidence Model" or "Demo Sandbox" header clutter.
2. **Opening Lacquer Doors (`0.12s -> 1.27s`):** Matte obsidian double doors with a hairline champagne-gold center seam part smoothly from the exact center (`cubic-bezier(0.16, 0.25, 0.8, 1)` left, `cubic-bezier(0.4, 0.6, 0.9, 1)` right) and unmount cleanly. Replayable via a discreet `Replay` trigger.
3. **4-Layer Depth Stage:**
   - **Layer 1 (Back):** Obsidian horizon glow with subtle champagne-gold radial atmospheric drift (`ps-sky-drift`) and faint architectural grid lines.
   - **Layer 2 (Mid-Back):** Kicker (`CLAIM YOUR PROOF`) + giant letter-by-letter staggered display word (`PROOFSNAP`) rising smoothly from `0.18em` with `48ms` stagger per letter.
   - **Layer 3 (Front):** Bespoke editorial person artifact (man in a tailored matte-black wool overcoat from behind with champagne-gold rim lighting) rising from `translateY(26%) -> -2.2% -> 0%` so his silhouette overlaps the bottom baseline of the giant word, responding subtly to pointer parallax (`±6px` max).
   - **Layer 4 (Foreground Rail):** Architectural frosted glass horizon rail (`blur 1.2px`, `1px` top specular edge) framing the verification strip (`SHA-256 Sealed · C2PA & SSIM Verified`).
4. **Animated 4-Stage Interactive Product Workflow (Replaces Static Property Photo):**
   - Self-advancing (`4.2s`, pauses on hover) + clickable 4-step workflow explaining **01. Sealed Capture**, **02. Visual Forensics & SSIM**, **03. Deposit Transparency**, and **04. Carrier FNOL & PDF Pack** with live animated visual diagrams (shutter lock, SSIM scan grid, escrow capital bar, HMAC-256 carrier dossier).
5. **Focused Sticky Sign-In Rail:** Workspace role selector (`Landlord | Manager | Tenant`), primary Google OAuth CTA, validated email sign-in/signup, and a collapsed-by-default `"Preview workspace with a sample role"` link.

### Workspace Pages & Macro Animations
- **Global Theme Persistence:** Every page (`Landing`, `Overview`, `Properties`, `Inspections`, `Deposits`, `Insurance Claims`, `Evidence Timeline`, `Comparisons`, `Trust Analyzer`, `Reports`, `Annexure API`, `Team & Audit`, `Settings`, `Annexure Portal`) shares one global `ThemeContext` and icon-only toggle.
- **Macro Animations (Compositor-Only):** Smooth `260ms` view entrance (`ps-page-enter`) on navigation switches, `200ms` hover lift (`ps-macro-card`) on KPI tiles, animated numeric KPI count-ups (`useAnimatedCount`), and `prefers-reduced-motion: reduce` instant fallbacks across every animation.

---

## 2. UI/UX Designer Audit & Fixes Completed

| Audit Issue Identified | Resolution Applied |
| :--- | :--- |
| Blue/navy surfaces clashed with luxury obsidian aesthetic | Replaced all `#0A1220` / `#0F1E36` surfaces with `#050506` / `#0D0D10` obsidian-carbon & `#D6B26E` champagne gold across landing, sidebar, and dark-mode workspace. |
| Theme toggle had verbose text label and was landing-only | Replaced with a global 40×40px **icon-only** `<ThemeToggleButton />` synced via `ThemeContext` across every page header. |
| Landing header cluttered with "Evidence Model" & "Demo Sandbox" | Removed both nav links and the dominant sandbox box; kept sample role preview in a discreet collapsed drawer. |
| Static exterior photo didn't explain how ProofSnap works | Replaced with the Harborlux-inspired foreground figure stage + animated 4-stage interactive `ProductWorkflowStage`. |
| Static overview numbers & flat navigation transitions | Added dynamic property scope filters, animated KPI counters, interactive portfolio telemetry bars, live inspection search/status filters, and `ps-page-enter` macro transitions. |
| Accessibility & motion safety | Enforced WCAG AA+ contrast in both themes, `aria-label` on icon-only toggles, and full `prefers-reduced-motion: reduce` disablement. |
