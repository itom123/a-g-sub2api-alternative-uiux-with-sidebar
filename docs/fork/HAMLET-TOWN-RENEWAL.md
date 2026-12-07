# Hamlet Town renewal

Owner brief, 7 December 2026: an ASCII-styled Stardew Valley in Cultural Revolution-era China,
with 人定胜天, AG's glitch identity, fairer development for heavy use, useful weather and a separate
administrator overview. Usage continues to operate the settlement automatically.

## Baseline and compatibility

Based on released main `3b6f932c793fc66f86ca5f99fa1364e3df498175` (PR 61). Its exact listener,
installed/controller receipts, later natural poll, public index, viewer and selected assets were
independently verified on both public origins. Evidence is private under the project artifacts.
The permanent ledger and original seeds, town identifiers and save format remain authoritative.
No destructive migration or town reset belongs in this change.

The read-only production audit found ledger ingestion and caught-up saves. Rewards were logarithmic,
then development was logarithmic again. Homes are built in blocks, simulation time can advance
without adding homes, and the working inventory can run out while points sit in the granary.

## Progression

Use linear spend and weighted-token rewards with the existing small active-day grant. For identical
usage inputs the new reward is never below the previous logarithmic reward. Volume adds 40 points per reference spend and 40 per reference token work: a reference
day earns 86, ten times the use earns 806. A heavy day must produce at least 50% more assigned
homes than thirty tiny visits; a mere points advantage would fail. Heavy volume dominates
the daily grant. Tier thresholds are 150 / 1,500 / 15,000 work points; progression within a tier is
linear. Construction gets its own virtual material allocation so granary accounting cannot stall
earned growth. Test actual saved-world development, not just the points labels. Physical land limits
must be supplemented by visibly evolving infrastructure and building quality.

## Visual plan

- World: legible rural lanes, field rows, waterworks, substantial civic courtyards and workshop
  complexes. Farms, homes and industrial buildings have distinct silhouettes and upgrade stages.
- Rendering: redesigned geometry beneath a coherent ASCII/glyph treatment, preserving depth,
  camera controls and readable small details. Prototype performance before fixing glyph density.
- Palette: paper `#F5F5F2`, ink `#242824`, grey tile `#626963`, work blue `#527A91`, crop green
  `#778565`, brick red `#A34C3D`. Adapt luminance for the existing dark theme.
- Type: the established JetBrains Mono and Noto Sans SC. Period terms in Chinese and clear English
  equivalents; use ordinary language for controls and meaningful descriptions for weather effects.
- Motion: brief construction/reveal glitches communicate an actual saved change. Town life and
  weather respect pause/reduced motion. The world remains legible between transitions.
- Layout: the town is the primary content; compact growth and weather explanations accompany it.
  Administrator oversight has its own route, list and read-only town inspection.

Review against brief: a glyph-only surrounding UI would not satisfy the requested world treatment.
Replacing the assets and rendering must affect the settlement itself. The rural reference guides
atmosphere and readable change; AG retains its own artwork and the authorized watch-only interaction.

## References and scope of evidence

[Stardew Valley's official description](https://www.stardewvalley.net/about/) identifies a developing
farm, local community and seasonal life. These guide the experience rather than supplying copied art.
[Princeton's ca. 1964–76 Dazhai drawing](https://artmuseum.princeton.edu/art/collections/objects/55310)
documents fields, dams, power lines and period inscriptions. The
[Chinese Posters Dazhai collection](https://chineseposters.net/themes/dazhai) supplies additional dated
visual sources and critical historical context. These are references for the setting, not evidence
that the game's simulation represents historical outcomes. Individual assets and narrative lines are
AG's stylized design unless specifically attributed.

## Acceptance

Engine and Go parity; heavier-use cohorts with materially different saved worlds; preserved old saves;
ordinary-user isolation and server-side administrator authorization; explained simulated weather with
visible practical effects; all asset families reviewed and rendered at different development stages;
light/dark, zh/en and phone/desktop checks; frozen builds, normal PR gates and guarded production
deployment; exact listener, public assets and real town progress verified after deployment.
