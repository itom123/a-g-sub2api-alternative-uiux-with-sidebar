---
version: alpha
name: AG-ink-and-zones
status: "Composition of 23 December 2026 on branch design/ag-less-is-more-20261223. Colours, type and voice of 4 to 6 December stay. Reasons and checks: docs/fork/AG-COMPOSITION.md; earlier decisions: docs/fork/AG-IDENTITY-NAVIGATION.md"
description: "AG_> is an ink-and-paper interface: black ink on white paper (white on black in dark mode), one monospace family (JetBrains Mono, with Noto Sans SC for Chinese), square corners, 1px rules and inverted panels, with its accents from the 1960s Showa palette (paletadecolores.org, 60年代：サイケデリック). Colour follows one rule — ink acts, zone inks guide, signals alert. The palette's four accents (purple, orange, teal, coral) say where you are; signals in the same orange, coral and teal say what needs attention; everything else stays ink."

colors:
  # Accents: the 1960s Showa palette (owner, 5 December 2026): orange #F9A03F, coral #E84A5F, purple #6A4C93, teal #2A9D8F.
  # Its cream #FFF1D6 is not used: paper stays white and black (owner, 5 December: "the basic background color however should stay either black or white").
  paper: "#ffffff"
  ink: "#000000"
  ink-2: "#474747"
  ink-3: "#6b6b6b"
  rule: "#000000"
  rule-soft: "#d1d1d1"
  paper-2: "#f5f5f5"
  zone-connect: "#2a9d8f"
  zone-observe: "#6a4c93"
  zone-apps: "#f9a03f"
  zone-money: "#e84a5f"
  tint-connect: "#e5f3f2"
  tint-observe: "#edeaf2"
  tint-apps: "#fef4e8"
  tint-money: "#fce9ec"
  signal-warn: "#c97704"
  signal-warn-text: "#975904"
  signal-warn-soft: "#feeedc"
  signal-warn-on: "#000000"
  signal-crit: "#b3001b"
  signal-crit-text: "#9c0018"
  signal-crit-soft: "#fbe2e5"
  signal-crit-on: "#ffffff"
  signal-good: "#21978a"
  signal-good-text: "#017469"
  signal-good-soft: "#ddefed"

colors-dark:
  paper: "#000000"
  ink: "#ffffff"
  ink-2: "#b8b8b8"
  ink-3: "#949494"
  rule: "#ffffff"
  rule-soft: "#2e2e2e"
  paper-2: "#0f0f0f"
  zone-connect: "#2a9d8f"
  zone-observe: "#8a6cbb"
  zone-apps: "#dc8227"
  zone-money: "#e84a5f"
  tint-connect: "#071917"
  tint-observe: "#16111e"
  tint-apps: "#231506"
  tint-money: "#250c0f"
  signal-warn: "#f9a03f"
  signal-warn-text: "#f9a03f"
  signal-warn-soft: "#37230e"
  signal-warn-on: "#000000"
  signal-crit: "#e84a5f"
  signal-crit-text: "#ff6575"
  signal-crit-soft: "#331015"
  signal-crit-on: "#000000"
  signal-good: "#2a9d8f"
  signal-good-text: "#2a9d8f"
  signal-good-soft: "#09231f"

typography:
  family: "'JetBrains Mono', 'Noto Sans SC Variable', 'PingFang SC', 'Microsoft YaHei', 'Noto Sans CJK SC', ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
  family-note: "One family, monospace (owner, 6 December 2026: 'hacker vibe … hacker industry standard font'). Latin and numbers: JetBrains Mono, self-hosted (public/fonts, OFL-1.1, variable 100–800, Latin and Latin Extended). Chinese: Noto Sans SC, self-hosted in unicode-range slices (@fontsource-variable/noto-sans-sc, OFL-1.1); its full-width characters sit on the mono grid."
  # Seven sizes. Every line height is a multiple of 4px, so lines, controls and rooms share one module.
  hero:         { fontSize: 39px, fontWeight: 700, lineHeight: 48px }
  figure:       { fontSize: 31px, fontWeight: 700, lineHeight: 40px, numeric: tabular }
  heading:      { fontSize: 24px, fontWeight: 700, lineHeight: 32px }
  title:        { fontSize: 19px, fontWeight: 650, lineHeight: 24px }
  body:         { fontSize: 15px, fontWeight: 400, lineHeight: 24px }
  caption:      { fontSize: 12px, fontWeight: 400, lineHeight: 20px }
  zone-label:   { fontSize: 12px, fontWeight: 600, lineHeight: 16px }   # sidebar, unchanged

rounded:
  none: 0px

spacing:
  module: 16px                   # with a 4px sub-module; every height, gap and padding is a multiple of 4px
  ladder: [4px, 8px, 12px, 16px, 20px, 24px, 32px, 40px, 48px, 64px]

layout:
  sidebar-width: 256px
  header-height: 64px
  control-height: 40px
  control-height-sm: 32px
  control-height-lg: 48px
  control-height-header: 40px
  band: 48px                     # title cards, tabs, tool rooms, floors, table heads
  row: 64px                      # table rows of one or two lines
  page-margin: 32px              # on all four sides; 16px below 1024px
  frame-limit: 1344px            # the frame is centred beyond it
  room-padding: 24px             # 16px on phones
  pad-x: 16px
  pad-x-sm: 12px
  pad-x-lg: 20px
  gap-icon: 8px
  gap-nav: 12px                  # sidebar and palette rows (unchanged)
  gap-group: 12px
  gap-tight: 8px
  icon-control: 20px             # 16 small, 24 large
  icon-nav: 20px
  icon-header: 20px
  rooms: "halves, thirds or quarters of one frame; never two unequal columns"

components:
  button-primary:        { background: "{colors.ink}", text: "{colors.paper}", border: "1px {colors.ink}", rounded: "{rounded.none}", height: "{layout.control-height}" }
  button-secondary:      { background: "{colors.paper}", text: "{colors.ink}", border: "1px {colors.rule}", rounded: "{rounded.none}" }
  button-danger:         { background: "{colors.signal-crit}", text: "{colors.signal-crit-on}", rounded: "{rounded.none}", use: "destructive confirmation only" }
  segmented-selected:    { background: "{colors.ink}", text: "{colors.paper}" }
  page-tab:              { background: "{colors.paper}", text: "{colors.ink-2}" }
  page-tab-selected:     { text: "{colors.ink}", fontWeight: 700, bar: "4px {zone} on top" }
  zone-label:            { text: "{colors.ink}", typography: "{typography.zone-label}", marker: "8px square {zone}" }
  sidebar-link:          { text: "{colors.ink}", typography: "{typography.body}", icon: "{colors.ink}" }
  sidebar-link-active:   { background: "{tint}", text: "{colors.ink}", fontWeight: 700, icon: "{zone}", edge: "4px left bar {zone}" }
  console-switch:        { segments: "管理控制台 | 我的账户", selected: "{components.segmented-selected}" }
  header-title:          { text: "{colors.ink}", typography: "{typography.title}", marker: "one 8px square {zone} on each side", position: "the axis of the page below" }
  header-rule:           { height: 1px, color: "{colors.rule}", position: "bottom edge of the header, continuous with the sidebar head" }
  wordmark-cursor:       { glyph: "_ in AG_>", color: "{zone}, ink on public pages" }
  badge:                 { background: "none", text: "{colors.ink}", mark: "8px solid square = on, open square = off or past" }
  badge-warn:            { background: "none", text: "{colors.signal-warn-text}", mark: "▲", use: "only when somebody must act" }
  badge-crit:            { background: "none", text: "{colors.signal-crit-text}", mark: "✕", use: "only when somebody must act" }
  alert:                 { background: "{signal-soft}", text: "{colors.ink}", edge: "3px left bar {signal}", icon: "required" }
  status-dot:            { ok: "solid {colors.ink}", warn: "{colors.signal-warn}", crit: "{colors.signal-crit}", unknown: "dashed outline" }
  meter:                 { track: "{colors.paper} + 1px {colors.rule}", fill: "{colors.zone-observe}", fill-at-80: "{colors.signal-warn}", fill-at-95: "{colors.signal-crit}" }
  chart-series:          { order: ["{colors.zone-observe}", "{colors.zone-connect}", "{colors.zone-apps}", "{colors.zone-money}"], fifth-and-more: "Other, {colors.ink}", secondary-encoding: "existing dash patterns and textures" }
---

## Overview

AG_> is black ink on white paper (white on black in dark mode), one monospace family, square corners and 1px rules. Its accents are the 60s palette from paletadecolores.org (60年代：サイケデリック), chosen by the owner on 5 December 2026: orange `#F9A03F`, coral `#E84A5F`, purple `#6A4C93`, teal `#2A9D8F`. The palette's cream `#FFF1D6` is not used. The background stays white or black (owner, 5 December: "the basic background color however should stay either black or white"). The black fill is the system's emphasis. Colour follows one rule:

> **Ink acts. Zone inks guide. Signals alert.**

- **Ink** is the brand and the colour of everything users read and press: text, frames, primary actions, selected controls, focus.
- **Zone inks** name places. The palette's four accents mark which part of the product you're in. They appear as small squares, rails, underlines and faint tints, never as text or buttons.
- **Signals** name problems. Warning is the palette's orange and critical its coral (teal marks the healthy end of a meter). They appear only on the thing that needs attention, always with an icon and a word. Healthy states stay ink.

About 95% of any screen stays ink on paper.

## Colors

### Ink and paper
- **Paper** (`{colors.paper}`) is white; **Ink** (`{colors.ink}`) is black. In dark mode they swap: black paper, white ink. Inverted surfaces (primary buttons, selected choices, tooltips) therefore stay black or white too. They keep every current job.
- **Ink 2** (`{colors.ink-2}`, 9.3:1 on white; 10.6:1 dark) for descriptions and metadata; **Ink 3** (`{colors.ink-3}`, 5.3:1; 6.9:1 dark) for captions, timestamps and helper text. Both meet WCAG AA for body text.
- **Rule** is ink, for outer frames, controls and focus. **Rule soft** (`{colors.rule-soft}`) is only for dividers *inside* a framed container (table rows, list separators).
- **Paper 2** (`{colors.paper-2}`) for inset areas: filter bars, code, table heads.
- QR codes keep a white tile, so phones read them reliably.

### Zone inks (wayfinding)

| Token | Palette colour | Customer zone | Admin zone | Light | Dark |
|---|---|---|---|---|---|
| `zone-observe` | purple | 用量 Usage | 监控 Monitor | `#6a4c93` | `#8a6cbb` |
| `zone-apps` | orange | 应用 Apps | 应用 Apps | `#f9a03f` | `#dc8227` |
| `zone-connect` | teal | 接入 Connect | 上游 Upstream | `#2a9d8f` | `#2a9d8f` |
| `zone-money` | coral | 钱包 Wallet | 营收 Revenue | `#e84a5f` | `#e84a5f` |
| (ink) | core | 首页 Home, 账户 Account | 客户 Customers, 系统 System | ink | ink |

- Light mode uses the palette's exact hexes. Dark mode keeps teal and coral exact and takes a lighter purple and a deeper orange, so every ink sits in the dark lightness band.
- Purple takes the monitoring zones, where most charts live, because it is the strongest mark on white (6.9:1). Orange (2.1:1) is faint on white and teal (3.3:1) only just clears 3:1, so zone inks only mark and never carry meaning alone: every zone also has its name, and every chart a legend, dashes and a table.
- Zone inks never colour text.
- **Tints** (`tint-*`, 12% of the ink over white; 16% over black) back the active sidebar row and optional header band. Ink on any tint ≥ 17.7:1.

### Signals (state only)
- **Warning:** fill `{colors.signal-warn}`, text `{colors.signal-warn-text}`, soft `{colors.signal-warn-soft}`, label on fill `{colors.signal-warn-on}` (black in both modes).
- **Critical:** fill `{colors.signal-crit}`, text `{colors.signal-crit-text}`, soft `{colors.signal-crit-soft}`, label on fill `{colors.signal-crit-on}` (white in light, **black in dark**).
- Signals come from the guide too (owner, 5 December: "see japanese color guide again"). Its 60s palette has no green or mustard, its FAQ lists mustard as a 70s colour, and it warns that mixing eras blurs the look. So warning takes the palette's orange, critical its coral and good its teal. On white the orange and teal are deepened in OKLCH, keeping hue and chroma, until a fill holds 3.4:1. The coral's deep step is the crimson `#b3001b` already in use, within 8° of its hue. The text step reaches 5.6:1, and the soft step is 16–18% of the swatch over white. On black they are the guide's swatches as printed, with a lighter coral (7.4:1) for text.
- They share hues with the apps, money and connect zones. The difference is where they appear: a signal always comes with its icon and word, and never sits in the sidebar, header or page chrome.
- The dataviz validator's separation and contrast checks pass for the three signals in both modes. Every pair is at ΔE ≥ 20.3 on white, and ≥ 12.8 under colour-blind simulation (≥ 20.2 and ≥ 8.9 on black). The leaf green and crimson they replace were 4.1 apart for deuteranopes. The coral swatch itself would sit 14.2 from the deep orange, below the floor of 15, which is why critical keeps the crimson. The validator's lightness band applies to chart series and is left out: the orange is brighter than that band on black.
- **OK** is ink with ✓ or a solid dot. **Info** is ink with ⓘ. **Unknown** keeps the dashed outline.
- **Good, on meters only** (owner, 5 December: "a colour-reflective health bar from 0 to 100"): fill `{colors.signal-good}`, icon `{colors.signal-good-text}`, soft `{colors.signal-good-soft}`. The palette's teal, 3.6:1 on white and 6.3:1 on black. It fills the healthy end of a judged meter (the ops health bar, the SLA and error gauges, the system rows) and colours the icon of a healthy state chip. It is never used for text, badges or chart series, and OK text stays ink. A meter's state always also shows as an icon and a word, or as the fill's position against threshold ticks.

### Data
- One series: ink, or the page's zone ink on a zone page.
- Several series: fixed order purple → orange → teal → coral (`zone-observe` → `zone-apps` → `zone-connect` → `zone-money`); a fifth and beyond fold into "Other" in ink. Keep the existing dash patterns and textures as the second channel. Orange and coral are never neighbours. The dataviz validator passes in both modes: worst CVD ΔE 8.9 (deutan, teal and coral), normal-vision ΔE ≥ 20.2 for every pair on white and ≥ 22.8 between neighbours on black. Its only warning is the orange's contrast on white (2.1:1), which the legends, dashes and tables relieve.
- Signal colours only for series that *mean* error, limit or breach: set `agTone: 'crit' | 'warn'` on the dataset.
- `utils/chartTheme.ts` applies this to every Chart.js chart; HTML share meters follow the same order through `data-series`.
- **Recessive grid** (owner, 5 December): faint lines (`#ebebeb` on white, `#1f1f1f` on black, about 8% ink) for the value axis only; the category axis draws no lines across the plot.
- **No axis titles** (owner, 5 December: "轴标题 … taking too much space"). `utils/chartTheme.ts` turns off every axis title at every width. The unit rides on the tick labels (`¥12.5K`, `80%`, `500ms`), the chart's heading ("Token 使用趋势") or its legend ("错误率（左轴 %）"). A chart with a second y axis still needs a legend that names each axis, or tick labels that tell the axes apart (the revenue chart's `¥` ticks next to plain order counts).
- **Charts on one time axis read vertically** (owner, 5 December). Charts that share a time axis stack in one column inside a `[data-ag-time-group]` element: equal axis gutters put a bucket at the same x in every chart, and hovering one marks that bucket in all of them (a dashed line and the points lit). A side list can follow the hovered bucket through `onTimeGroupLabel`. Charts on a different window, or not on a time axis, stay out of the group. The account page pairs its two trends the same way (`trendComparison.ts`).
- **Measured gutters** (owner, 7 December: the Y digits of the top diagram were "cut, blocked"). A group's gutter is the widest tick label any of its charts measured in the face that is drawn, never less than `data-ag-time-gutter` / `data-ag-time-gutter-right` (now floors) and never more than 40% of a chart (`utils/chartGutters.ts`). A fixed 56px had cut `200.00M`, which needs about 71px. When fonts arrive, every chart measures again.
- **Keys are separate arrays** (owner, 7 December: the customer's Token 使用趋势 and every similar diagram follow the admin's legend). No chart draws a key on its canvas (the chart theme turns every Chart.js legend off). `components/charts/ChartKey.vue` lists each series with the line or fill the chart actually drew (read back from the chart after the theme, so a swatch can never disagree with its line), its value for the range or the hovered bucket, and its share: as a table beside a plot (`layout="list"`, the admin token chart), or as an equal-width array of cells above or below one (`layout="cells"`: up to five in a row, fitting fewer columns from the measured labels when narrow, with a leftover cell spanning the row). Series the reader can hide are square checkboxes (`role="checkbox"`); a hidden series stays hidden through refreshes. One series takes no key: its heading names it and carries its figure (account switching). Doughnuts keep their tables.
- Spend direction uses ↑/↓ in ink, never red or green (in China red reads as "up").
- **Many series (the multi-user chart, up to 24 users):** never more than four hues. The four users with the largest totals take the series inks; everyone else is a 1px grey context line. A ranked list in the room beside the chart names every user with total and share, so no value depends on colour or hover; hovering or focusing a row draws that user's line in its ink at 3px and steps the rest back; clicking hides or shows it (`aria-pressed`), with "show all" to undo. The tooltip lists the eight largest values at the hovered time, value first, with a short line key, and folds the rest into "其他 N 位 · 合计". Colours are fixed when the data loads, so hiding a user never repaints the others. Datasets set `agStyled` so the global chart theme keeps these strokes. `components/admin/dashboard/AdminUserTrendPanel.vue`, rules in `userTrend.ts`.

## Typography

- One family for everything: `{typography.family}`, `font-variant-numeric: tabular-nums` globally. Sentence case; no all-caps tracking.
- One spelling for one thing: an ellipsis is one sign (…); a number and its unit have a space between them (近 7 天, 30 days); an amount has its thousands apart (¥8,753.85, `formatCny`).
- **Seven sizes:** caption 12/20, body 15/24, title 19/24, heading 24/32, figure 31/40, hero 39/48, display 50/64 (size/line height). No other size is used. Chinese text never goes below 12px.
- Upstream Tailwind sizes map to the nearest role inside the main interface and dialogs (`text-xs` → caption, `text-sm`/`text-base` → body, `text-lg` → title, `text-xl`/`text-2xl` → heading, `text-3xl` → figure, `text-4xl` → hero), with responsive variants at their breakpoints; component stylesheets written before the scale snap to it in `ag-system.css` §13. Section and card titles marked `text-sm` read as titles.
- The sidebar uses the body size for its rows and the caption size for its zone labels.
- **One family, everywhere, monospace** (owner, 4 December: one family; 6 December: "universally throughout the whole website … hacker vibe chinese or english fonts … hacker industry standard font"): JetBrains Mono for Latin and numbers, self-hosted, and Noto Sans SC for Chinese, self-hosted in unicode-range slices, so every visitor gets the same glyphs whatever fonts their computer has. The terminal voice (`--ag-font-mono`) is the same family. `tailwind.config.js` maps both `font-sans` and `font-mono` to it; charts read `--ag-font`.

## Composition

The owner asked on 23 December 2026 for a full redesign: "less is more", and order "as if you are Wes Anderson shooting his movies". An open, asymmetric draft (a 62% column beside a 38% column) was refused the same day. These rules replace the golden section and the golden ladder of 4 December. The styles are in `frontend/src/styles/ag-composition.css` and `frontend/src/styles/ag-overlays.css`.

> **AVOID UNNECESSARY SECONDARY LABELS AND DESCRIPTIONS. LET THE LAYOUT DO THE EXPLAINING.** (owner, 23 December 2026)

1. **One axis.** Everything is centred on the axis of the page, or stands left of it with a twin of the same width on the right. The page title in the header stands on the same axis as the page below it.
2. **Equal rooms.** A page is one frame (`.ag-set`), cut into halves, thirds or quarters. There are no unequal columns. Rooms share their walls: the frame is ink, the rooms are paper laid on it 1px apart. Thus a quarter line and a half line are one line, and no line is drawn twice. A row that is not full is a fault: change the number of columns.
3. **One module.** The module is 16px, with a 4px sub-module. Bands are 48px, the header 64px, table rows 64px, margins 32px on all four sides (16px below 1024px). The frame stops at 1344px and stays centred.
4. **A section opens with a title card.** Its name is on the axis. A control of the whole section fills an outer quarter. The empty quarter opposite stays, as its twin. A section without a control has one plain band.
5. **One star.** The main figure of a page can have a frame inside the frame (`.ag-star`). A page has one star or none.
6. **Each fact once.** The header says the name of the page, so the page does not. One figure has one place.
7. **Few words.** A consequence (money, deletion, access, security), a required format, an error and a state stay on the page. All other sentences go, or become a hint (`.input-hint`):
   - The hint of a field shows while the field has focus or the pointer. It stands at the right end of the line of the field's name when it fits there (`utils/fieldHints.ts`). A longer one hangs under the field; on a phone it takes a line of its own.
   - The hint of a switch stands in the row of the switch, between its name and its control, and covers nothing. It has three lines of 12px at most: about 64 Chinese or 108 Latin characters. Where the name leaves no room, the hint takes the place of the name while it shows (`SettingRow.vue`). On a phone the row opens for it.
   - The hint of a section's switch takes the place of the title in its card while the switch is in use: three lines at most.
   - A hint that must be read first has `keep` (`data-keep`) and always shows.
8. **A control that would change nothing is not drawn.** One page of results has no page buttons. Advanced detail waits behind a named tab or a disclosure. A tab that hides a problem says so on the tab.
9. **Rows mirror.** The first column is flush left, the last flush right, all others are centred. All rows have one height. A list shows at most seven data columns by default. A row shows two actions, then More.
10. **Buttons are rooms.** The actions of a section, a dialog or a phone card are its floor: equal rooms from wall to wall, the main action in ink. Three actions on a phone are two twins, and the main action on a row of its own.
11. **Neighbours share their lines.** The names of a row of figures stand on one line, their figures on one line, their notes on one line (`subgrid`). A room with one more line than its twin is a fault. A `container-type` on a room switches its `subgrid` off.

The parts, all in `components/common/`:

| Part | Use |
|---|---|
| `.ag-set`, `.ag-rooms` (`--ag-rooms: 2, 3 or 4`), `.ag-room` | the frame and its rooms; `data-stack` gives one column on a phone, `data-pair` two |
| `TitleCard.vue`, `SetSection.vue`, `.ag-sections` | a title card; a section with title card, fields and floor; a stack of sections (in a dialog it reaches the walls) |
| `.ag-form`, `.ag-wide`, `SettingRow.vue` | twin columns of fields; a field across both; one setting (name left, control right) |
| `.ag-floor` | buttons as equal rooms |
| `.ag-figures`, `ReadingGrid.vue` | readings in equal rooms; `data-words` for readings that are words |
| `ViewTabs.vue` | views of one page, with a count or a warning on the tab |
| `RecordToolbar.vue`, `TablePageLayout.vue`, `DataTable.vue`, `RowActions.vue`, `Pagination.vue` | every list: search, main action and tools in one band, filters in the next, then the rows and their foot |
| `charts/DistributionList.vue` | shares as rows with one bar scale |

## Toggles

One family, everywhere (`ag-system.css` §15):

- **Switch** (`Toggle.vue` and older upstream switches): a rectangle 40 × 24 with a 16px knob. Off is paper with the knob left; on is ink with the knob right. The knob says the state, so no "enabled" or "disabled" stands beside it (`compact`); the word stays in the accessible name.
- **Segmented control** (`.ag-segmented`, upstream `.tabs`, chart view toggles, time windows): flush segments with 1px separators; the choice takes the ink fill. 40px, or 32px (`ag-segmented-sm`) inside chart and card heads. Every segment in a control has one width: as wide as the longest label when the control sizes itself, or an equal share of the width it is given (a card slot, a phone row), where labels keep 4px sides. On phones it spans the row: up to five segments share one row, six sit in rows of three, seven or eight in rows of four (a seventh spans the last two columns). A head holding a title and a segmented control gives the control its own full-width line on phones.
- **Disclosure** (`details > summary`): a 40px row with a chevron that turns when open.
- A choice that belongs to a whole section fills an outer quarter of its title card as a select. Its list hangs from that room with the same width and the same centre.

## Interface icon roles

Owner, 10 December 2026: audit every sidebar subpage; remove useless miniature
logos and correct disproportionate glyphs. Reuse `Icon.vue`, `iconPaths.ts`,
`RowActions.vue`, `HelpTooltip.vue` and the existing control tokens first.

- **Titles and metric labels use words.** Do not put a chart, bolt, clock,
  payment or upload ornament beside a heading that already names the content.
  Remove its holder too. A disclosure keeps its working chevron, a status keeps
  its signal, and a help trigger keeps its explanation.
- **One optical frame.** Canonical paths use their existing 24-unit coordinates
  inside a 20-unit optical frame (2–22), retaining cap/join clearance. This makes
  the painted shape readable without enlarging or moving every containing box.
  The square caps, miter joins and AG ink remain. Dense pictograms are simplified
  so neighbouring strokes stay distinct at navigation and action sizes.
- **Sizes follow the module.** A micro marker is 12px; caption and status icons
  are 16px; body and control icons are 20px; large icons are 24px; display
  illustrations use 32, 40 or 48px. The tooltip and the accessible name of an
  icon button remain; phone actions keep visible names. The default help trigger
  has a 24px target, independently of its 16px glyph.
- **Only the icon component gets icon rules.** Provider/platform brands, the AG
  glitch mark, custom navigation artwork, QR codes and SVG chart data are not
  interface glyphs. They retain their geometry and their own sizing rules.
- **References used:** the local awesome-design-md GitHub analysis informs
  alignment and hierarchy within ruled cells; Retool informs consistent control
  rhythm and separation of text from functional symbols. Their marketing
  palettes, rounded tiles and fonts are not copied. The optical frame, role
  sizes and removal decisions above are AG-specific choices.

## Check marks

Every check-selection is one square (owner, 7 December: "所有界面的勾选都不是完美的方块"; `ag-system.css` §25). Native checkboxes kept the browser's own rounded drawing whatever `border-radius` said, so every box is drawn by the system:

- A 16px square (the small icon step), 1px of ink, square corners, on paper. Ticked and mixed are one pixel image each: an ink square with a paper tick or bar, drawn on a pixel grid so every edge sits on a whole pixel (the box keeps a paper backdrop, so its frame reads against the page).
- Disabled keeps 55% and a dashed edge; focus the 2px ring; hover (unticked) paper 2. A native box's hit area is 25px without moving the box.
- The same box marks custom controls: `.ag-check` inside a `role="checkbox"` (chart keys), column and filter menus (`menuitemcheckbox`, the box leads the label and the trailing tick goes) and multi-select options (`span.checkbox`). Switches and radios are not checkboxes and keep their own forms. Forced-colours mode returns to the system's checkbox.

## Empty states

A box with no data keeps its populated height and shows, faintly, the shape of what belongs there, so it never reads as blank space (owner, 5 December: "too empty"). One component, `components/common/EmptyState.vue`, styled in `ag-system.css` §17:

- **Plot** (`shape="plot"`, charts): four faint rules (10% ink) and an ink baseline, like the chart at rest.
- **Rows** (`shape="rows"`, the default for tables and lists): faint rules every 48px, like rows waiting for data.
- **Message:** on paper in the middle: the title (19px) and one action when there is something to do. Owner, 10 December: the structural silhouette and words replace the automatic miniature chart/inbox logo. A caller can explicitly supply a meaningful mark; `compact` omits that mark in small boxes (under about 10rem). The populated container height stays stable.
- Older `.ag-empty` panels with their own content take the same look without new markup: ruled rows at the sides and the content on a paper band in the middle. Empty states never use a dashed frame: dashed means "unknown".
- A one-line empty row inside a populated table (an expanded breakdown) stays a caption.

## Meters and readings

Every ops reading is a horizontal bar read across, not a ring, a square or a line of small text (owner, 5 December: "everything is way too small and gives too much blank space"). `OpsMeter.vue` draws one bar, `OpsReading.vue` one reading in a room, `OpsBars.vue` a list of bars on one scale (all in `views/admin/ops/components/`).

- **Bar:** a framed track, the fill from the left, 1px ink ticks at thresholds, and scale labels under it (12px). A bar that stands for a reading is `role="meter"` with the printed value as its text. A bar beside a printed value is hidden from assistive technology.
- **Judged readings** (they have thresholds) fill in the state colour: teal when good, orange near the limit, coral past it. A mark and a word stand beside the figure when it is near or past. The usage bars of upstream accounts and the quota bars of customers follow the same rule. A reading without a threshold stays purple, the first series ink, and never claims "good".
- **Only the reading is coloured** (owner, 5 December: "leaked colorization"). Nothing outside the fill takes a state colour. Numbers stay ink.
- **Health is the star of the ops page:** the score, its bar with ticks at 60 and 90, and one state (健康 / 风险 / 严重 / 待机 / 暂无评分). While idle, the bar is empty and the score is a dash.
- **The score explains itself** (owner, 5 December: the space under the bar was "too blank"). Under the star stand two equal rooms, open at rest: 得分构成, the formula part by part, and 离阈值最近, the readings nearest their limits. One press on the title folds them. Findings, when there are any, stand before them.
- **Readings in rooms:** SLA, request errors, upstream errors and TTFT in quarters; the machine, its pools and its jobs in the tab 性能. In each room the name, the figure, the bar and the note stand on the lines of the neighbours. A room with a detail opens it.
- **Ladders** (P50 to P99): bars on one scale in twin rooms, with the average and the maximum in a caption. A limit within reach of the tail shows as a tick.
- **Numbers** have thousands separators; rates of 100 or more drop the decimal; a missing value is "—", never 0.

## Layout

- Sidebar 256px, header 64px, page margins 32px (16px below 1024px), frame at most 1344px and centred.
- One control height for each size class: 40px default, 32px small, 48px large and in every band.
- **Touching frames share one line** (owner, 5 December: "whenever the edges of boxes converge, the thickness doubles"). The frame draws the lines: its rooms have no borders of their own. Two parallel lines never stand 0 to 3px apart. The browser audit (`e2e/singleRules.ts`, run by `audit()` on every route in both themes at 390 and 1440px) fails on any doubled edge. Class-substring selectors (`[class*="badge-"]`) must exclude parts that are not frames.

## Spacing system

One value for each relationship, all multiples of 4px. The tokens are in `frontend/src/styles/ag-system.css`.

| Relationship | Value | Applies to |
|---|---|---|
| Icon and label in a control | 8px | buttons, menu items, header actions |
| Icon and label in a navigation row | 12px | sidebar, command palette |
| Badge mark and word | 8px | badges and states |
| Rooms | 1px, on ink | every frame, tool room, tab row, floor, dialog foot |
| Control height | 40px, 32px small, 48px in a band | buttons, fields, selects, tabs |
| Icon-only button | a square: 40px, 32px small | `.btn-icon`, or `.btn[data-ag-icon-only]`, which `utils/iconOnlyButtons.ts` sets on any `.btn` that shows only an icon |
| Control side padding | 16px, 12px small, 20px large, 0 icon buttons | `.btn` and its sizes |
| Icon size | 20px (16 small, 24 large) | controls, header, sidebar |
| Sidebar row | 32px (28px on windows up to 1120px high) | names of zones and pages share one line pitch |
| Room padding | 24px, 16px on phones | sections, dialogs, panels |
| Fields | twin columns, 24px between them, 16px between rows; label to field 8px | `.ag-form` |
| Table | head 48px, rows 64px, first and last column 24px from the wall | `.ag-set .table-wrapper` |
| Phone card | 16px; mark, name and state on the first line; actions as the floor | `DataTable` with `mobileRole` |

Icon margins inside buttons are removed; the gap is the only spacing between an icon and its label.

## Interaction states

| State | Treatment |
|---|---|
| Hover | Links and nav rows underline the label. Secondary, ghost and choice controls show a 1px ink line inset 4px; primary and danger buttons show the same line in paper. Menu items take `paper-2`. |
| Press | 1px downward nudge. No colour change. |
| Keyboard focus | 2px ink outline, 3px offset, never removed. Sidebar rows inset it by 2px so the scroller cannot clip it. |
| Selected (a choice) | Ink fill, paper text: segmented controls, chips, options, switches, the console switch. |
| Current (a place) | Zone tint and a 4px zone bar on nav rows and palette rows; a 4px zone bar on top of hub and page tabs, which open into the room below; `aria-current="page"`. |
| Disabled | In a band, a floor or a dialog foot: paper with a pale word, never a grey block. A field on its own: 55% opacity and a dashed border. |
| Loading | `aria-busy`; skeletons on `paper-2`; ink spinner. |
| Warning / error | Mark and word in the signal's ink, on the axis of a band of the frame. A notice drops on the axis of the page, white on black in both themes, with its mark, its words and its close button. |
| Keyboard | Ctrl/⌘ K opens the command palette (↑ ↓ to move, Enter to open, Esc to close; focus returns to where it was). The phone drawer traps focus and closes on Esc. |
| Motion | No transitions on controls; `prefers-reduced-motion` removes the rest. |

**Glyphs survive every state** (owner, 5 December: no toggle or highlight may white out or black out an arrow, an icon or a piece of information). Everything drawn inside a control (text, icons, arrows, checks, ticks, dots) either follows the control's text colour in every state or is chosen against the fill it sits on:
- An icon never takes a zone ink on that zone's tint: current rows keep an ink icon, and the zone shows in the bar and the tint.
- A mark over a coloured fill (a meter tick) takes the paper colour; over the track it stays ink.
- Icons never rest faded; an icon that should appear only on hover starts at `opacity-0`.
- Thin separators drawn with a utility background (toolbar dividers, the "or" rules on the sign-in screens) use the rule colour.
- Logotypes are exempt (`data-logotype`, the brand's zone-coloured cursor).

The browser suite checks this with `e2e/glyphContrast.ts`: every glyph against what is painted behind it (text 4.5:1, or 3:1 when large; icons, arrows and thin marks 3:1; small solid marks and anything disabled 1.5:1). It runs on every audited route and in `e2e/highlight-contrast.spec.ts`, which hovers every control and opens every dropdown on the busiest pages in both themes.

## Elevation and depth

Flat. No shadows, no blur, no gradients. Depth comes from inversion (ink panels), `paper-2` insets and the frame. Dialogs float over an 80% paper scrim.

## Shapes

Zero radius everywhere: buttons, inputs, cards, badges, markers. Only spinners stay round. All lines are 1px; the only thicker strokes are the 2px focus outline and the 4px zone bars.

## Components

### Navigation
- **Zone label:** 8px zone-ink square + label in `{typography.zone-label}` ink. Core zones use a solid ink square.
- **Sidebar link:** icon + label in ink, one icon per destination (no shared icons).
- **Active link:** zone tint background, 4px zone-ink bar on the left edge, label bold; the icon stays ink (a zone-ink icon on its own tint fell to 1.6–2.6:1). Hover underlines the label, as now.
- **Console switch (admins):** segmented **管理控制台 | 我的账户** at the top of the sidebar; each side has its own zone list.
- **Header:** a title card. Its tools are at the left: search with its shortcut, then notices. The name of the page (its only h1) is on the axis of the page, between two 8px squares in the zone ink. At the right are two readouts (what is left of the plan nearest its limit, and the cash) and the avatar tile. The outer edges of the first tool and of the tile stand on the edges of the frame. The header's bottom edge is a 1px ink rule, continuous with the sidebar head.
- **Panels under the header** (plan, cash, account): no title of their own. Label at the left wall, value at the right, their link as the floor. Language, currency and, on phones, notices are three equal rooms in the account panel.
- **Sidebar foot:** two halves, theme and collapse.
- **Wordmark cursor:** the `_` in `AG_>` takes the current zone ink; it stays ink on public pages.
- **Sidebar head:** the wordmark alone; no version badge (owner, 4 December: updates are automated). The owner asked again on 6 December for the Sub2API version "i" under `AG_>` to go altogether: no element, no focus stop and no leftover space. The fork guard fails if `<VersionBadge` returns to the sidebar.
- **Page tabs** (`ViewTabs`, `HubTabs`): equal cells. The selected tab is bold, has a 4px zone bar on top and no lower wall, so it opens into the room below. An ink fill is never a tab.
- **Segmented controls** (time range, granularity, view toggles): selected segment ink fill. They are choices, not places.

### Actions
- **Primary:** ink fill, paper text, the single main action per view.
- **Secondary:** paper fill, ink text, 1px rule.
- **Danger:** critical fill, only for the confirm step of destructive actions. Row-level delete icons stay ink.
- **Refresh** (owner, 5 December: "redesign the refresh button"): one component, `components/common/RefreshButton.vue`, wherever a page reloads its own data (the account page and its plans card, the admin dashboard's chart toolbar, the ops toolbar). It is the refresh icon alone, no word and no frame (owner, 6 December: "all refresh icons should be standalone"); the word is its accessible name and tooltip, and upstream refresh buttons are drawn the same way (`utils/refreshButtons.ts`). While loading, the icon turns; nothing fades. When the page refreshes itself, a 2px ink line under the word runs down to the next refresh, and the caption or status beside it keeps the seconds. It is disabled while loading only where a repeat would duplicate the load; the account page instead queues one more refresh. Hover takes the inset outline, except while disabled. Upstream list pages keep their own framed refresh buttons, which match the toolbars they sit in.

### Menus and pickers
Owner, 6 December: on phones, toggle menus were "blocked and cut on the edges". The column and filter menus were absolute panels pinned to the right edge of a small button. At 390px they opened at x = −36 to −87, cutting the start of every label; the users filter list ran 898px down an 844px screen. Selects ran below short screens, also inside dialogs, and the date picker opened at x = −15 on a tablet.
- **One placement for every menu that opens from a control:** `useFloatingPanel` (`composables/useFloatingPanel.ts`), through `FloatingMenu` for toolbar menus (columns, filters, auto refresh, usage sort, a user's groups), and directly in `Select` and `DateRangePicker`.
  - The panel is teleported to body, so no table or card can clip it. It keeps 12px from every edge of the visible screen, or the safe area where that is larger.
  - A list hangs from its field: same width, same centre, one shared line. A menu that is wider than its room stays inside the frame, flush with the wall. It moves inward wherever it would cross the edge of the screen. It is never squeezed.
  - It opens below when it fits, above when only that side fits, else on the roomier side. Its height is capped to that side's room, so a long list scrolls inside the menu while its search row stays in view, and the first and last item can always be reached.
  - It is placed again while open: on scroll, resize, rotation, zoom and the on-screen keyboard (the visual viewport). A trigger scrolled out of sight takes its menu with it until it returns.
- **Behaviour:** an outside press or Escape closes it, returning focus to the trigger; it stays open while columns are ticked. Arrow keys, Home and End move through the items; Tab leaves where the menu was opened. Toggles are `menuitemcheckbox` items and the trigger carries `aria-expanded`. Long labels wrap.
- **The date picker** opens under its trigger from 641px up. On phones it is the bottom sheet, 16px from the edges, above the home indicator.
- **Never** cure a cut menu with z-index or `overflow: hidden`. `e2e/floating-menus.spec.ts` measures every open menu, list and picker against the screen on both roles, in both languages and themes, at 320–1024px wide and 480–1000px high.
- **Frozen table columns:** a frozen first column never covers the table. In the users table, a long address stops at 18rem (or a third of the screen) with an ellipsis, and the full address is in its title. A 70-character address had hidden every scrolling column at 1024px.
- **API key group choices** use the same measured placement, including on portrait
  desktop displays. The title, close action and search stay above a scrolling
  option list. A 1px ink frame and a 4px paper gap separate the picker from the
  table behind it. Names and descriptions use 15px body type; group identities
  wrap in full, with rates beside them or below when narrow. An estimated width
  must never position a content-sized panel.

### Phone reading and alignment

Owner, 10 December: inspect whole subpages and expanded controls, rather than
judging a desktop screenshot alone. At phone widths, paragraphs and form labels
use the 15px body step and its 24px line height. Inline metadata, rate badges,
chart ticks and table headers retain their compact roles. Match peer action
heights, align labelled fields at their input baseline, and let toolbar groups
wrap through the existing `useToolbarFit` mechanism. A deliberately scrollable
segmented row must keep its frame inside the page and make every full label
reachable.

Chart keys keep the columns computed from their actual label widths, including
inside narrow cards; a fixed two-column override must not undo that fit. Names
stay within two lines. Monitor time labels retain local time in the compact-axis
helper's date/time shape, with fewer ticks on small canvases and a visible gap
between neighbouring labels. The selected bucket's date and time remain
available in the chart key and tooltip.

Monitor settings have one dialog title. The form opens with its save action,
then enablement, cadence, platforms, groups, error categories and thresholds;
the detailed monitoring basis folds into a disclosure. On phones, the save
action and cadence take full rows, platform models sit below their identity and
toggle, and checkbox labels wrap with secondary identifiers on a separate line.

### Account page (用量与余额)

The page answers four questions in order: how much is left, what each plan has left, what the range cost, and where it went.

- **The star:** the cash, how long it lasts at the present pace, its bar, and 充值. The four paces and the way of estimating are behind 估算方式. An empty wallet, a used-up plan or data that did not refresh is a band above the star.
- **Plans:** twin rooms with the name, what is left, its bar, the period and the date it ends.
- **用量:** one title card with the range at the left and the refresh interval at the right; four figures in quarters; then 消费趋势 and 钱花在哪里 as twins. The ranking splits by key, model or group and measures spend, calls or tokens; both choices are in its title card. A key opens its own details.
- **Detail behind tabs:** 密钥, Token, 平台 and 活跃度. A platform near its limit and errors in the range show on their tab.
- Subscription allowance and cash are never added together. A wallet charge is shown as a charge, never as proof of fallback. The rules of the notices are in `utils/serviceNotices.ts`.

### Import into CC Switch (API 密钥)
PR 52's import, laid out in this system; its checks and logic (`utils/ccswitchImport.ts`) are unchanged.
- **Entry:** the 导入到 CCS row action names its key in its label and tooltip. Closing the dialog returns focus to it.
- **Dialog:** the key it imports is named and masked on a paper-2 line at the top. Then come four numbered steps, in the order they decide each other: 目标应用, 地区／线路, the key's 默认模型 (with the optional Claude roles), and 导入预览. Each step is a 15px label over a native select, with its notes in captions.
- **Scope notes:** what an app cannot do (Claude Desktop's scope and restart, a composite group's Codex-only import) is body text behind a 3px ink rule, the toast's callout without a signal colour.
- **Preview:** a ruled list of exactly what will be handed over: application and protocol, endpoint, default model and any Claude roles. Until it is complete it is a dashed frame. The full key and the deep link never appear.
- **Failures:** a failed check, a changed permission, an unusable key or a missing route is an alert in the footer, above the 打开 CC Switch button it disables, so the reason never scrolls away. 刷新模型 (the refresh button) checks again. On phones the actions take two rows: 取消 and 刷新模型, then the import at full width.

### Engagement and top-up forecasts (积极度与充值预测)

The Usage Town retired on 10 December 2026 (internal beta failed; docs/fork/USAGE-TOWN-SUNSET.md). Its successor is an
administrators' page, `/admin/engagement`:

- **The header names the page** (its h1 on desktop); the page opens with one lede saying what it is and where it came
  from, then 重新拟合模型 and the shared refresh glyph.
- **Four stat cards** (the payment overview's): customers expected to top up within 7 days (with how many are more likely
  than not), expected top-ups over 30 days, expected spend over 30 days (with the balance's part), balances running out
  within 7 days. Amounts in yuan through `formatCny`; people as 人 in Chinese and bare figures in English.
- **The model's line** states its version, fit time, the seven-day backtest (Brier against the base rate alone) and when
  the figures were computed; 模型说明 opens the method and the standardised coefficients.
- **The table**: a segmented filter (全部 / 可能充值 / 余额告急 / 可能流失, each with its count) and a search; the customer
  with their strongest reason under the address (↑ raises the chance in ink, ↓ lowers it in ink 2), the condition's
  signal with its word and level, the expected daily spend, the balance with its runway, the seven-day chance as a
  figure over a meter (teal from 50%), and the next top-up with the usual amount and the last top-up. The figure columns
  are fixed widths and the customer column takes the rest, so the table fits a desktop without scrolling; phones get
  cards (title, chance in the corner, the condition as the lead line, figures in pairs).
- **A customer** opens in an extra-wide dialog of two columns that fill independently: the top-up forecast (chances,
  the 30-day curve, the reasons) and the balance (runway, depletion, the top-up history) beside the spending habits (the
  cumulative-spend chart: the last 30 days solid, the next 30 dashed with the 80% band) and the engagement mathematics.

### Dashboard
- One frame: eight figures in quarters, then one title card that drives every chart (range at the left, 按小时 or 按天 and refresh at the right), then the charts as twins. The page has no quick actions: the sidebar and Ctrl K already offer each page.
- **Chart rooms:** title card, plot, key. Twins have plots of one height and keys on one line. The key shows the total of the range, or the values of the time under the pointer.
- **Shares** (models, groups, endpoints): one table with one bar scale; a row opens its breakdown.
- **Ops:** the range at the left of the title card, refresh and full screen at the right, then platform, group, alert rules and settings in quarters. Under the star and the four limits stand three tabs: 总览, 性能 and 日志. A tab that hides a failure says so.
- **Time runs down** (owner, 5 December: "keep everything vertically comparable"). Charts on one time axis stand one above the other in the left half; the right half says by whom. A moment is read straight down through all of them.

### Status
- **State of a record:** a mark and a word, no box. Solid square: on. Open square: off, past or used. ▲ in amber ink and ✕ in red ink only when somebody must act.
- **Inline counts:** only the troubled part takes colour, e.g. "6 启用 · ✕ 1 错误" with "✕ 1 错误" in `signal-crit-text`.
- **Alerts:** a band of the frame with its mark and its words on the axis. Inside the content area only.
- **Meters:** see "Meters and readings" above.

## Do's and don'ts

### Do
- Keep ink for anything users read or press.
- Give every page a zone (core pages use ink) so the header squares, tabs, active item and cursor agree.
- Pair every signal with an icon and a word.
- Remap upstream status classes in `ag-system.css` rather than editing upstream views: `badge-*`, `ag-status-*`, status dots, meters, exact `text-red-*` tokens, amber text on block messages only, tinted pills and bordered alert panels. Decorative icon tiles (centred, borderless) and inline amber values stay ink.
- Name new classes without the substrings `text-`, `bg-` or `border-` (e.g. `.ag-zone-mark`, `.ag-sig-crit`, `.ag-tint`). `goblin.css:20–22` erases anything that contains them.
- Run `pnpm test:ui` (axe contrast, light and dark, 390/1440px) and review screenshots after every colour change.

### Don't
- Don't colour text, buttons, cards or panels with a zone ink.
- Don't put two unequal columns beside each other, a card inside a card, or a box around a value.
- Don't repeat the name of the page, and don't explain what the layout shows.
- Don't put signals in the sidebar, header or page chrome, or use them decoratively.
- Don't add a fifth zone ink or a green "ok". Fold new areas into an existing family or core.
- Don't borrow colours from the guide's other palettes (avocado, mustard, neon): it warns that mixing eras blurs the look. A new need takes a step of one of the four 60s accents.
- Don't tint the background. Paper is white or black, and inverted surfaces are the other one; the palette's cream is not a paper colour.
- Don't use two zone inks in one control or one row.
- Don't signal state with colour alone, and don't use red or green for spend direction.
- Don't load fonts from Google Fonts; self-host (mainland China access).

## Responsive behavior

- Below 1024px the sidebar becomes a drawer with the same zone labels and markers; the header keeps the page title, on its own line.
- On windows shorter than 900px, inactive admin zones collapse to their label row; the active zone stays open.
- Touch targets stay ≥ 40px; tabs stand in pairs or in threes.
- Menus, selects and the date picker stay inside the visible screen at every width and height (see Menus and pickers). A wide table scrolls sideways, and its frozen columns leave room for the columns between them.

## Iteration guide

1. Start with tokens and the zone registry (`navigation/zones.ts`: path prefix → zone). Sidebar, header, cursor and command palette all read it.
2. Ship wayfinding before signals, and signals before hierarchy (`ink-2`, `rule-soft`, `paper-2`), so each step can be judged on its own.
3. Re-run the palette validator for any new colour (`validate_palette.js <hexes> --mode light|dark --surface #ffffff|#000000 --pairs all`) and keep every pair ≥ 15 normal-vision ΔE.
4. Record any departure from this file in `docs/fork/AG-IDENTITY-NAVIGATION.md`, and register implemented parts in `docs/fork/CUSTOMIZATIONS.md`.
