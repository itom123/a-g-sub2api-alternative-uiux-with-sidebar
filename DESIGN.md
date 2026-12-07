---
version: alpha
name: AG-ink-and-zones
status: "Implemented on branch design/ag-identity-navigation-20261204 (2026-12-04), golden-ratio scale added the same evening; awaiting owner review before merge. Reasoning and validation: docs/fork/AG-IDENTITY-NAVIGATION.md"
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
  # Golden ladder: 15px × √φⁿ, rounded; text leads by φ, titles by √φ. Every size below sits on it.
  hero:         { fontSize: 39px, fontWeight: 700, lineHeight: 50px }
  figure:       { fontSize: 31px, fontWeight: 700, lineHeight: 39px, numeric: tabular }
  heading:      { fontSize: 24px, fontWeight: 700, lineHeight: 31px }
  title:        { fontSize: 19px, fontWeight: 650, lineHeight: 24px }
  body:         { fontSize: 15px, fontWeight: 400, lineHeight: 24px }
  caption:      { fontSize: 12px, fontWeight: 400, lineHeight: 19px }
  zone-label:   { fontSize: 12px, fontWeight: 600, lineHeight: 16px }   # sidebar, unchanged

rounded:
  none: 0px

spacing:
  ladder: [4px, 5px, 7px, 9px, 12px, 15px, 19px, 24px, 31px, 39px, 50px, 64px]   # 15 × √φⁿ, every second step ×1.618

layout:
  sidebar-width: 256px
  header-height: 64px            # 15 × φ³
  control-height: 39px           # body 15 × φ²
  control-height-sm: 31px        # caption 12 × φ²
  control-height-lg: 50px        # title 19 × φ²
  control-height-header: 39px
  page-gap: 24px
  pad-x: 15px                    # side padding = text size
  pad-x-sm: 12px
  pad-x-lg: 19px
  gap-icon: 9px                  # text × 0.618 (7 small, 12 large)
  gap-nav: 12px                  # sidebar and palette rows (unchanged)
  gap-group: 12px
  gap-tight: 9px
  icon-control: 19px             # text × √φ (15 small, 24 large)
  icon-nav: 18px                 # sidebar and palette rows (unchanged)
  icon-header: 19px
  box: "15px × 24px (block = inline × 0.618); phones 12px × 19px"
  golden-section: "61.8% / 38.2%"

components:
  button-primary:        { background: "{colors.ink}", text: "{colors.paper}", border: "1px {colors.ink}", rounded: "{rounded.none}", height: "{layout.control-height}" }
  button-secondary:      { background: "{colors.paper}", text: "{colors.ink}", border: "1px {colors.rule}", rounded: "{rounded.none}" }
  button-danger:         { background: "{colors.signal-crit}", text: "{colors.signal-crit-on}", rounded: "{rounded.none}", use: "destructive confirmation only" }
  segmented-selected:    { background: "{colors.ink}", text: "{colors.paper}" }
  page-tab:              { background: "{colors.paper}", text: "{colors.ink-2}" }
  page-tab-selected:     { text: "{colors.ink}", fontWeight: 700, underline: "3px {zone}" }
  zone-label:            { text: "{colors.ink}", typography: "{typography.zone-label}", marker: "8px square {zone}" }
  sidebar-link:          { text: "{colors.ink}", typography: "{typography.body}", icon: "{colors.ink}" }
  sidebar-link-active:   { background: "{tint}", text: "{colors.ink}", fontWeight: 700, icon: "{zone}", edge: "3px left bar {zone}" }
  console-switch:        { segments: "管理控制台 | 我的账户", selected: "{components.segmented-selected}" }
  header-breadcrumb:     { text: "{colors.ink}", marker: "8px square {zone}", separator: "/", visible: "all widths" }
  header-rule:           { height: 1px, color: "{colors.rule}", position: "bottom edge of the header, continuous with the sidebar head" }
  wordmark-cursor:       { glyph: "_ in AG_>", color: "{zone}, ink on public pages" }
  badge-ok:              { background: "{colors.paper}", text: "{colors.ink}", border: "1px {colors.ink}", icon: "✓" }
  badge-warn:            { background: "{colors.signal-warn-soft}", text: "{colors.signal-warn-text}", border: "1px {colors.signal-warn}", icon: "▲" }
  badge-crit:            { background: "{colors.signal-crit-soft}", text: "{colors.signal-crit-text}", border: "1px {colors.signal-crit}", icon: "✕" }
  alert:                 { background: "{signal-soft}", text: "{colors.ink}", edge: "3px left bar {signal}", icon: "required" }
  status-dot:            { ok: "solid {colors.ink}", warn: "{colors.signal-warn}", crit: "{colors.signal-crit}", unknown: "dashed outline" }
  meter:                 { track: "{colors.paper} + 1px {colors.rule}", fill: "{colors.ink}", fill-at-80: "{colors.signal-warn}", fill-at-95: "{colors.signal-crit}" }
  chart-series:          { order: ["{colors.zone-observe}", "{colors.zone-connect}", "{colors.zone-apps}", "{colors.zone-money}"], fifth-and-more: "Other, {colors.ink}", secondary-encoding: "existing dash patterns and textures" }
---

## Overview

AG_> is black ink on white paper (white on black in dark mode), one geometric sans, square corners and 1px rules. Its accents are the 60s palette from paletadecolores.org (60年代：サイケデリック), chosen by the owner on 5 December 2026: orange `#F9A03F`, coral `#E84A5F`, purple `#6A4C93`, teal `#2A9D8F`. The palette's cream `#FFF1D6` is not used. The background stays white or black (owner, 5 December: "the basic background color however should stay either black or white"). The black fill is the system's emphasis. Colour follows one rule:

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
- **Keys are separate arrays** (owner, 7 December: the customer's Token 使用趋势 and every similar diagram follow the admin's legend). No chart draws a key on its canvas (the chart theme turns every Chart.js legend off). `components/charts/ChartKey.vue` lists each series with the line or fill the chart actually drew (read back from the chart after the theme, so a swatch can never disagree with its line), its value for the range or the hovered bucket, and its share: as a table beside a plot (`layout="list"`, the admin token chart), or as an equal-width array of cells above or below one (`layout="cells"`: up to five in a row, wrapping to two on a phone with a leftover cell spanning the row). Series the reader can hide are square checkboxes (`role="checkbox"`); a hidden series stays hidden through refreshes. One series takes no key: its heading names it and carries its figure (account switching). Doughnuts keep their tables.
- Spend direction uses ↑/↓ in ink, never red or green (in China red reads as "up").
- **Many series (the multi-user chart, up to 24 users):** never more than four hues. The four users with the largest totals take the series inks; everyone else is a 1px grey context line. A ranked list beside the chart (61.8 / 38.2) names every user with total and share, so no value depends on colour or hover; hovering or focusing a row draws that user's line in its ink at 3px and steps the rest back; clicking hides or shows it (`aria-pressed`), with "show all" to undo. The tooltip lists the eight largest values at the hovered time, value first, with a short line key, and folds the rest into "其他 N 位 · 合计". Colours are fixed when the data loads, so hiding a user never repaints the others. Datasets set `agStyled` so the global chart theme keeps these strokes. `components/admin/dashboard/AdminUserTrendPanel.vue`, rules in `userTrend.ts`.

## Typography

- One family for everything: `{typography.family}`, `font-variant-numeric: tabular-nums` globally. Sentence case; no all-caps tracking.
- **Golden scale:** caption 12/19, body 15/24, title 19/24, heading 24/31, figure 31/39, hero 39/50 (size/line height). Each step is ×1.272 (√φ), every second step ×1.618 (φ), and every line height is itself on the ladder. Chinese text never goes below 12px.
- Upstream Tailwind sizes map to the nearest role inside the main interface and dialogs (`text-xs` → caption, `text-sm`/`text-base` → body, `text-lg` → title, `text-xl`/`text-2xl` → heading, `text-3xl` → figure, `text-4xl` → hero), with responsive variants at their breakpoints; component stylesheets written before the scale snap to it in `ag-system.css` §13. Section and card titles marked `text-sm` read as titles.
- The sidebar keeps its 14px rows and 12px zone labels.
- **One family, everywhere, monospace** (owner, 4 December: one family; 6 December: "universally throughout the whole website … hacker vibe chinese or english fonts … hacker industry standard font"): JetBrains Mono for Latin and numbers, self-hosted, and Noto Sans SC for Chinese, self-hosted in unicode-range slices, so every visitor gets the same glyphs whatever fonts their computer has. The terminal voice (`--ag-font-mono`) is the same family. `tailwind.config.js` maps both `font-sans` and `font-mono` to it; charts read `--ag-font`.

## Golden ratio

The main interface takes every font size, line height, control size and gap from one ladder: **4 · 5 · 7 · 9 · 12 · 15 · 19 · 24 · 31 · 39 · 50 · 64** (15px × √φⁿ, rounded). The left bar keeps its own measures, which already sit beside the ladder (36px rows, 18px icons, 12px gaps).

| Rule | Ratio | Result |
|---|---|---|
| Control height = its text × φ² | 2.618 | 39 default (15px text), 31 small (12px), 50 large (19px) |
| Side padding = its text size | 1 | 15 / 12 / 19 |
| Icon = its text × √φ | 1.272 | 19 / 15 / 24 |
| Icon gap = its text × 0.618 | 0.618 | 9 / 7 / 12 |
| Box padding: block = inline × 0.618 | 0.618 | cards, dialogs, toolbars 15 × 24; phones 12 × 19 |
| Nested whitespace shrinks by 0.618 | 0.618 | card padding 24 → gap between items 15 → item padding 9 |
| Header height = 15 × φ³ | 4.236 | 64 |
| Content split | 61.8 / 38.2 | multi-user chart and its list (`.ag-golden-split`) |
| Chart canvases | φ : 1 and φ² : 1 | split charts 1.618 : 1, full-width charts 2.618 : 1 (240–480px) |
| Stat cards | ≈ φ² : 1 | 15 × 24 padding around caption, figure, caption |

No partial rows: a grid of actions shows 8, 6 or 4 tiles, so the card never ends in a half-empty row.

**Golden fill** (owner, 4 December): content takes about 61.8% of the box it sits in, vertically or horizontally; the rest is breathing room. A box whose content cannot fill it gets larger content (the balance is a 50px figure in its card) or a smaller box, never a stretched gap. A row that would end in blank space carries a full-width element instead (an uncapped plan shows a hatched bar where a capped plan shows its meter).

**One column grid** (owner, 5 December: box widths must be consistent). Every split row puts its wide box (61.8%) on the left and its narrow box (38.2%) on the right, so the gutter falls at the same place in every row and each column line runs down the page. Peers share one width: the segments of a control, the cells of a metric strip, the windows of a quota row. Bars in one card share one length and start on one line. When peers wrap onto more rows, the rows keep one column grid; a leftover cell spans columns rather than stretching the row.

## Toggles

One family, everywhere (`ag-system.css` §15):

- **Switch** (`Toggle.vue` and older upstream switches): a golden rectangle 39 × 24 with a 15px knob (24 × 0.618). Off is paper with the knob left; on is ink with the knob right; the state word follows in body text.
- **Segmented control** (`.ag-segmented`, upstream `.tabs`, chart view toggles, time windows): flush segments with 1px separators; the choice takes the ink fill. 39px, or 31px (`ag-segmented-sm`) inside chart and card heads. Every segment in a control has one width: as wide as the longest label when the control sizes itself, or an equal share of the width it is given (a card slot, a phone row), where labels keep 5px sides. On phones it spans the row: up to five segments share one row, six sit in rows of three, seven or eight in rows of four (a seventh spans the last two columns). A head holding a title and a segmented control gives the control its own full-width line on phones.
- **Disclosure** (`details > summary`): a 39px row with a chevron that turns when open.
- Choices that used to be dropdowns become segmented controls when there are seven or fewer (the account page's date range and refresh interval).

## Check marks

Every check-selection is one square (owner, 7 December: "所有界面的勾选都不是完美的方块"; `ag-system.css` §25). Native checkboxes kept the browser's own rounded drawing whatever `border-radius` said, so every box is drawn by the system:

- A 15px square (the small icon step), 1px of ink, square corners, on paper. Ticked and mixed are one pixel image each: an ink square with a paper tick or bar, drawn on a pixel grid so every edge sits on a whole pixel (the box keeps a paper backdrop, so its frame reads against the page).
- Disabled keeps 55% and a dashed edge; focus the 2px ring; hover (unticked) paper 2. A native box's hit area is 25px without moving the box.
- The same box marks custom controls: `.ag-check` inside a `role="checkbox"` (chart keys), column and filter menus (`menuitemcheckbox`, the box leads the label and the trailing tick goes) and multi-select options (`span.checkbox`). Switches and radios are not checkboxes and keep their own forms. Forced-colours mode returns to the system's checkbox.

## Empty states

A box with no data keeps its populated height and shows, faintly, the shape of what belongs there, so it never reads as blank space (owner, 5 December: "too empty … breaks our rule of the golden ratio"). One component, `components/common/EmptyState.vue`, styled in `ag-system.css` §17:

- **Plot** (`shape="plot"`, charts): four faint rules (10% ink) and an ink baseline, like the chart at rest.
- **Rows** (`shape="rows"`, the default for tables and lists): faint rules every 50px, like rows waiting for data.
- **Message:** on paper in the middle, at most 61.8% of the width: a 39px framed mark (a chart or an inbox), the title (19px), a caption, and one action when there is something to do. `compact` drops the mark in small boxes (under about 10rem). The whole message takes about 61.8% of the box's height in a chart card.
- Older `.ag-empty` panels with their own content take the same look without new markup: ruled rows at the sides and the content on a paper band in the middle 61.8%. Empty states never use a dashed frame: dashed means "unknown".
- A one-line empty row inside a populated table (an expanded breakdown) stays a caption.

## Meters and readings

Every ops reading is a horizontal bar read across, not a ring, a square or a line of small text (owner, 5 December: "everything is way too small and gives too much blank space"). One component, `views/admin/ops/components/OpsMeter.vue`, styled in `ag-system.css` §18:

- **Bar:** a framed track, the fill from the left, 1px ink ticks at thresholds, and scale labels underneath (12px; ends align to their edge). Heights: 24px for the health bar, 12px for gauges and system rows, 9px for ladder rows. A bar that stands for a reading is `role="meter"` with the printed value as its text; a bar beside a printed value (a ladder row) is hidden from assistive technology.
- **Judged readings** (they have thresholds) fill in the state colour: good, warning or alert. A state chip (icon and word) sits beside the figure when a reading is near or past its threshold, and the health chip always shows. A reading without a configured threshold stays neutral and never claims "good".
- **Only the reading is coloured** (owner, 5 December: "leaked colorization"): the fill, and a state chip with its icon. Nothing outside the fill takes a state colour: no tinted ranges in the track, no coloured strip under it. Numbers stay ink, even beside a coloured bar; a number takes a signal colour only together with its icon (the system rows' "⚠ 83.4%").
- **Plain measures** (percentile ladders) fill in the first series ink (purple). A TTFT row near or past the configured limit fills in the warning or alert colour; its value stays ink.
- **Health:** the score at 50px "/ 100", the chip (健康 / 风险 / 严重 / 待机 / 暂无评分), and the bar. Its track holds only the reading: a solid fill in the state colour, then plain paper for what is left. Ticks mark 60 and 90, with 0, 60, 90 and 100 under them. Under the scale, one ink caption names the ranges (严重 0–59 · 风险 60–89 · 健康 90–100), with the range the score is in bold. While idle, the bar stays empty.
  - The ranges were first tints inside the track, which made the empty part look half-loaded. They then became a coloured strip under the track, which leaked colour past the reading (orange under the empty part). Both were dropped.
- **Score breakdown** (得分构成, under the bar; owner, 5 December: the space under the bar was "too blank"): the backend formula part by part, recomputed from the readings on the page. The parts are request errors 35%, first-token latency 35%, storage 12%, CPU and memory 9%, and background jobs 9%. Each part shows its weight, its own 0–100 bar in the state colour, its score and the reading behind it, and the parts add up to the score. Idle traffic has no score, so a line says so instead.
- **Findings and the watch list:** beside the bar, up to four findings. When fewer than three need attention, 离阈值最近 lists the readings nearest their configured limits, each as the share of the way there. SLA counts the share of its error budget used. That keeps the two columns of the band about the same height.
- **Gauges:** SLA uses the highest floor of 99.9, 99, 95 or 90 that keeps both the reading and the target on the scale, with the target labelled at its tick. Error rates run to twice the limit, so the limit tick sits in the middle until the rate passes it.
- **Ladders:** P50, P90, P95 and P99 (output speed: P5, P10, P50, Avg) on one scale, with the average and maximum in a caption. A limit within reach of the tail shows as a tick, and the scale runs a tenth past it. All the ladders use one template, so their bars start and end on the same lines down the wide column.
- **System rows:** CPU, memory, database pool, Redis pool, goroutines and jobs as one list of bars on one start line, with warning and alert ticks (80/95, 85/95, 70/90, 8,000/15,000). The reading carries an icon when it is past a line, and the detail sits in the narrow column.
- **Type:** figures 39px, card titles 15px, ruled figures 24–31px, ladder values 15px, captions 12px. Numbers use thousands separators, and rates of 100 or more drop the decimal. Missing values show "—".

## Layout

- Golden ladder (above). Sidebar 256px, header 64px, content padding 15px (phone) / 24px. Sections stack 24px apart.
- One control height per size class: 39px default, 31px small, 50px large, so controls sharing a row line up.
- **Touching frames share one line** (owner, 5 December: "whenever the edges of boxes converge, the thickness doubles"). Framed cells that touch draw one 1px rule between them (a grid with a 1px gap over the rule colour, or cells that overlap by 1px); a framed box never sits flush inside another frame; two frames never sit 0–3px apart. The browser audit (`e2e/singleRules.ts`, run by `audit()` on every route in both themes at 390 and 1440px) fails on any doubled edge. Class-substring selectors (`[class*="badge-"]`) must exclude parts that are not frames.

## Spacing system

One value per relationship, all on the golden ladder. Tokens live in `frontend/src/styles/ag-system.css`.

| Relationship | Value | Applies to |
|---|---|---|
| Icon ↔ label inside a control | 9px (7 small, 12 large) | buttons, menu items, header actions |
| Icon ↔ label in a navigation row | 12px | sidebar, command palette |
| Badge icon ↔ text | 4px | badges and status chips |
| Controls in a toolbar or action row | 12px | any row of buttons (also a button inside a dropdown wrapper or a `md:contents` wrapper), dialog footers, `.ag-toolbar`; grids, `space-x-*` rows and joined `gap-0` groups keep their own spacing |
| Tight button cluster | 9px | rows upstream spaces at 2-6px (`gap-0.5`/`gap-1`/`gap-1.5`), such as table-row actions |
| Clustered header actions | 9px | header right side |
| Control height | 39px / 31px small / 50px large / 39px header | buttons, fields, selects, upstream `.tabs` groups; every header control (palette, notices, docs, currency, language, plan, balance, account, menu toggle). Compact rows (the model-status toolbar, `h-8` selects) are small |
| Icon-only button | a square: 39px, 31px small, 39px in the header | `.btn-icon`, or `.btn[data-ag-icon-only]`, which `utils/iconOnlyButtons.ts` sets on any `.btn` that shows only an icon, including toolbar buttons whose label is hidden at the current width (never on `w-full`/`flex-1` buttons) |
| Control side padding | 15px / 12px small and compact / 19px large / 0 icon buttons | `.btn`, `.btn-sm`/`.btn-xs` and `text-xs`/`py-0`/`py-1` buttons, `.btn-lg`, `.btn-icon` |
| Icon size | 19px in buttons (15 small, 24 large), 19px in header controls, 18px in sidebar and palette rows | |
| Sidebar row | min 36px (32 / 28 on short windows), 8px 12px padding | unchanged |
| Zone label | 16px above, 4px below, 8px marker | unchanged |
| Card | 15px × 24px everywhere (phones 12px × 19px) | `.card-header`, `.card-body`, `.card-footer`, `.card.p-3…p-6` |
| Dialog | 15px × 24px (phones 12px × 19px) | |
| Table cell | 12px block padding (rows ≈ 49px); `.table` cells 12px × 15px; headers in caption | |
| Badge | 24px tall, 7px sides, caption text | |
| Row actions in phone cards | wrap onto another line (9px between lines); labels never break | `DataTable` `.data-card-actions` |
| Page | 24px gutter (15px phones), 24px between sections, hub tabs 24px above content | |
| Form | label → field 9px, field → hint 5px; fields 39px | |

Icon margins inside buttons are removed; the gap is the only spacing between an icon and its label.

## Interaction states

| State | Treatment |
|---|---|
| Hover | Links and nav rows underline the label. Secondary, ghost and choice controls show a 1px ink line inset 4px; primary and danger buttons show the same line in paper. Menu items take `paper-2`. |
| Press | 1px downward nudge. No colour change. |
| Keyboard focus | 2px ink outline, 3px offset, never removed. Sidebar rows inset it by 2px so the scroller cannot clip it. |
| Selected (a choice) | Ink fill, paper text: segmented controls, chips, options, switches, the console switch. |
| Current (a place) | Zone tint + 3px zone bar on nav rows and palette rows; 3px zone underline on hub and page tabs; `aria-current="page"`. |
| Disabled | 55% opacity and a dashed border. |
| Loading | `aria-busy`; skeletons on `paper-2`; ink spinner. |
| Warning / error | Signal soft fill, 1px signal rule, icon and word; toasts carry a 3px signal edge. |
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

Zero radius everywhere: buttons, inputs, cards, badges, markers. Only spinners stay round. All lines are 1px; the only thicker strokes are the 2px focus outline and the 3px zone rails and underlines.

## Components

### Navigation
- **Zone label:** 8px zone-ink square + label in `{typography.zone-label}` ink. Core zones use a solid ink square.
- **Sidebar link:** icon + label in ink, one icon per destination (no shared icons).
- **Active link:** zone tint background, 3px zone-ink bar on the left edge, label bold; the icon stays ink (a zone-ink icon on its own tint fell to 1.6–2.6:1). Hover underlines the label, as now.
- **Console switch (admins):** segmented **管理控制台 | 我的账户** at the top of the sidebar; each side has its own zone list.
- **Header breadcrumb:** zone square + zone name + `/` + page title, at every width. The header's bottom edge is its own 1px ink rule, continuous with the sidebar head, the same weight as every other line (owner, 4 December: the zone-coloured 3px rule read as off).
- **Header actions** (owner, 5 December: "in the top bar I'm not too sure if you really need those boxes"): no frames. Search is its icon with the shortcut as a muted caption; notices, currency and language are bare icons and words. The plan and the cash are two-line readouts, a 12px caption over a 15px figure (both lines 12px on phones, where the extra-plans note moves to the plan popover). One 1px ink rule, 24px tall, parts the tools from the account. Hover keeps the inset outline, so each item still shows it can be pressed; the avatar stays the one filled tile.
- **Wordmark cursor:** the `_` in `AG_>` takes the current zone ink; it stays ink on public pages.
- **Sidebar head:** the wordmark alone; no version badge (owner, 4 December: updates are automated). The owner asked again on 6 December for the Sub2API version "i" under `AG_>` to go altogether: no element, no focus stop and no leftover space. The fork guard fails if `<VersionBadge` returns to the sidebar.
- **Page tabs** (navigation inside a page): selected tab bold with a 3px zone-ink underline.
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
  - Its right edge lines up with its trigger's (a select's left edge with its own), and it moves inward wherever that would cross an edge. It is never squeezed.
  - It opens below when it fits, above when only that side fits, else on the roomier side. Its height is capped to that side's room, so a long list scrolls inside the menu while its search row stays in view, and the first and last item can always be reached.
  - It is placed again while open: on scroll, resize, rotation, zoom and the on-screen keyboard (the visual viewport). A trigger scrolled out of sight takes its menu with it until it returns.
- **Behaviour:** an outside press or Escape closes it, returning focus to the trigger; it stays open while columns are ticked. Arrow keys, Home and End move through the items; Tab leaves where the menu was opened. Toggles are `menuitemcheckbox` items and the trigger carries `aria-expanded`. Long labels wrap.
- **The date picker** opens under its trigger from 641px up. On phones it is the bottom sheet, 16px from the edges, above the home indicator.
- **Never** cure a cut menu with z-index or `overflow: hidden`. `e2e/floating-menus.spec.ts` measures every open menu, list and picker against the screen on both roles, in both languages and themes, at 320–1024px wide and 480–1000px high.
- **Frozen table columns:** a frozen first column never covers the table. In the users table, a long address stops at 18rem (or a third of the screen) with an ellipsis, and the full address is in its title. A 70-character address had hidden every scrolling column at 1024px.

### Account page (用量与余额)
- One control row on the page's golden columns: date range (61.8%, seven equal segments) beside auto refresh (38.2%, five equal segments with short labels), each in its own card; the manual refresh is the refresh button (Actions) in the refresh card's head, its line running down with the caption. Below 1280px the two cards stack; on phones the date range sits in rows of four.
- Nothing on this page is taken away in a redesign; new analysis is added beside what is there (owner, 5 December).
- Overview in the golden section: the balance (61.8%, a 50px figure, today's spend and 充值 when the top-up page is available) beside four live figures (38.2%: active keys, total keys, RPM, TPM).
- **Account notices** (PR 52's service notices, laid out in this system; owner, 5 December): directly under the overview, and first on 我的订阅. One row per notice: a 19px signal icon and a 15px title, then the facts in the notice's own words, with notes in captions. An empty wallet or a used-up plan is the alert; a low balance or a plan past 80% is the warning; the pools-and-fallback policy and a recent wallet charge are information. Only the icon takes the signal colour.
  - Available and frozen funds are listed apart. Each plan's allowance is its own. A wallet charge is shown as a charge, never as proof of fallback. Data that did not refresh sits in a dashed frame, never as a firm claim.
  - The balance row holds the browser's threshold field. The card ends with 充值 first, then the plans.
  - The rules are PR 52's (`utils/serviceNotices.ts`); the design changes layout and titles only.
- **Balance runway** (in the balance card): how many days the balance lasts and the date it runs out. The pace is switchable: the selected range's daily average, the last 30 days, or today. A bar runs from 0 to 90 days with lines at a week and a month: under a week fills in the alert colour, under a month in warning, longer in good. It is estimated from actual spend, which includes subscription allowance, and the note says so. The chosen pace is remembered on the device.
- Subscriptions: one row per plan, name and expiry (38.2%) beside the weekly pool (61.8%). The pool's head line reads period, remaining and share used; its bar spans the column, so capped and uncapped bars have one length and start on the same line as the platform quota bars.
- Selected range: four figures, a token-composition bar in the series inks (each bucket keeps its token-chart colour) with its legend, and the exact values in a disclosure.
- **Where the money goes** (钱花在哪里, after the selected range; owner, 5 December: users should see which key spends how much and "twist" their own analysis): one ranked list, split by key, model or group and measured by spend, calls or tokens.
  - Each row shows a bar of its share in the first series ink, the share, the figure, cost per call and, for models and groups, what the account price saved against the standard price.
  - Rows past eight fold into one.
  - The head totals what was paid, the standard price and the saving.
  - A key opens its details below the key list, and the page scrolls to them.
- Platforms: one row each, identity and usage beside the quota windows (meters, or hatched bars when uncapped) in equal columns; on phones each window takes the full width.
- Charts: trends 61.8% beside model and group distribution stacked in the 38.2% column, where the group doughnut grows into the column's height instead of leaving it blank; stability (61.8%), which ends with the last 7 days against the 7 before as bars on one scale, beside activity (38.2%). On phones the trend legend sits two by two and each API key is a ruled block, not a box inside the card. Every card uses one head (19px title, caption meta) and ruled metrics, never boxes inside boxes.

### Import into CC Switch (API 密钥)
PR 52's import, laid out in this system; its checks and logic (`utils/ccswitchImport.ts`) are unchanged.
- **Entry:** the 导入到 CCS row action names its key in its label and tooltip. Closing the dialog returns focus to it.
- **Dialog:** the key it imports is named and masked on a paper-2 line at the top. Then come four numbered steps, in the order they decide each other: 目标应用, 地区／线路, the key's 默认模型 (with the optional Claude roles), and 导入预览. Each step is a 15px label over a native select, with its notes in captions.
- **Scope notes:** what an app cannot do (Claude Desktop's scope and restart, a composite group's Codex-only import) is body text behind a 3px ink rule, the toast's callout without a signal colour.
- **Preview:** a ruled list of exactly what will be handed over: application and protocol, endpoint, default model and any Claude roles. Until it is complete it is a dashed frame. The full key and the deep link never appear.
- **Failures:** a failed check, a changed permission, an unusable key or a missing route is an alert in the footer, above the 打开 CC Switch button it disables, so the reason never scrolls away. 刷新模型 (the refresh button) checks again. On phones the actions take two rows: 取消 and 刷新模型, then the import at full width.

### Usage Town (用量小镇)
The customer's own town, grown by the town engine from their use of AG, in a region every AG customer's town shares (owner, 5 December). Styled in `ag-system.css` §21; the 3D viewer is the engine's (`/town-viewer/viewer.js`).
- **Identity:** a customer can tell their own town at a glance, and nobody can tell who owns any other (owner: "visually identifiable to themselves but anonymous to each other").
  - Yours: the solid seal (ink square, paper characters), 你的小镇 over its name, 你的… on the map and in the dealings (bold), and ink lines to its neighbours.
  - Every other town: an outlined seal, a generated name, its tier and its condition. No account name, email or id; no homes count (a size bucket only); no amounts; strangers' dealings are dated by the day.
- **Seal:** the name's two-character stem in a square, with a second inner frame from 村 up. A ruined or abandoned town fades. 50px in the page header, 16px in the map key.
- **Words of the period** (owner, 5 December: town halls and council terms follow the Cultural Revolution period's standing terms). The page uses its administrative names only, never the era's campaign vocabulary:
  - halls: 队部, 大队部, 镇委, 市委 (not 革委会, which can read as making light of that decade; owner agreed);
  - council sessions: 碰头会; the public fund: 公积金.
  - The empty-granary state is 断粮, not 饥荒, which beside 工分 and the commune-era halls would point at the Great Famine.
- **The look of the period** (owner, 5 December: the whole town redesigned as a Chinese village or town of the 1960s and 70s). The art direction is `docs-local/redesign-review/town-period-look.html`, published for the owner's review.
  - It covers grey tile, grey brick, lime and adobe, with door green and work blue as the only accents; poplars, willows and bamboo; threshing floors, loudspeaker poles and round granaries; halls from 队部 to 市委; and homes from adobe to 苏式 blocks.
  - The page names every building and good by its period name (供销社, 礼堂, 碾坊, 馒头, 农具…). The engine redrew its models in three phases: colour and trees, set pieces, city streets. All three ship in engine `ag-town-7` (6 December): low homes behind yard walls, two-storey brick and 苏式 blocks, walled halls from 队部 to 市委 with a loudspeaker pole, the 礼堂, 碾坊, round granaries, 供销社, threshing floors, wells, stone tables, power lines, factory chimneys and plane trees. Two optional touches remain: the smaller workshops keep recoloured shapes, and park lawns stay pale at dusk.
  - Leave out portraits, slogans, flags, stars and writing on walls; European and imperial forms; and anything that suggests collective hunger.
- **Page:** a header with the seal, the name, the rank line (村庄 · 村书记主事 · 大队部), the condition chip, 刷新 and 导出图片. Then two golden rows: the 3D stage | growth, granary, 保有 and 公积金; the dealings and the journal | the region map. The Inkline Town credit closes the page.
- **Stage:** the viewer fills its card (16:10; 4:3 on a phone). On a light page it draws the town in AG's paper and ink. On a dark page it draws its own dusk (a dark grey island on the black page, walls and roofs lighter than the ground, lit windows), because on AG's black paper the walls were the colour of the ground (owner: dark mode was "too hard to see with naked eye"). Switching theme draws it again. AG's own camera controls sit in the bottom-left corner: pause or play (the town moves on its own, so it can be stopped; it starts paused under reduced motion), then zoom out, the zoom, zoom in, then turn left, turn right, whole town. A button at its limit is disabled. Watch only: nothing on the page acts on the town.
- **One message, then numbers** (owner: growth shown in yuan "has reverse effect"; the one idea users need is that "as long as they run it and use it, the village will grow"):
  - The town counts in its own unit, points from the engine, never yuan, named 工分 (work points; the owner's choice, one word in the town locale's `unit`).
  - No ¥ appears on the town page. The owner dropped 金库 (5 December); balance and top-ups live on 用量与余额.
- **Readings** (the engine's upkeep law: a bigger town eats more a day, and an unfed town shrinks from its edges to the size its use can carry):
  - 成长: first the message, 持续使用 AG，你的小镇就会成长, as a 19px title. Under it: the points so far and today's, the tier bar in the first series ink, and the points still to the next tier.
  - 粮仓: the days the store lasts. The bar is the grain against the granary's cap (120 days of upkeep for the town the points have earned), in the state colours: good, warning under a week, alert in famine. A tick marks a week of today's upkeep. One line gives the date it runs out and any neighbours' aid, in days of food; the points themselves are too small to read.
  - 保有: the share of the earned town still kept up, filled in the condition's colour. Ticks mark where a starving town turns from hungry to famine (85%) and from famine to ruin (40%). A line says whether the last 30 days' use can keep the whole town, with a warning and its icon when it cannot.
  - 公积金: the public fund in 工分 (what the granary cannot hold), the last 30 days' spending, and the last 碰头会 with how many things the official did at it.
  - The granary, 保有 and 公积金 wait for the first day of use. The condition chip carries its icon; figures stay ink.
- **Weather, the official and neighbours** (the engine's town life):
  - A blackboard line under the town reads 今日 雪 · 明日 晴. A drought, flooding or typhoon adds a warning chip with its icon.
  - The official is named with this term's temperament, e.g. 村书记（精明）, and a journal line marks each new term.
  - Disasters are named plainly (火情, 台风, 风灾, 内涝, 霜冻, 虫害), never 自然灾害, and never linked to food; lost crops read 补种.
  - Barter, help and relation changes each get a journal line. A line under 邻里往来 lists the neighbours with how the officials get on (紧张, 疏远, 相识, 友好, 结对); on the map, the customer's own links are dashed when strained and doubled when twinned.
- **The official at work:** the stage note (只可观看：这里的事务由…打理, worded for every tier, since 镇上 would name one tier) says the official holds a 碰头会 every few hours to deal with the "!" and upgrade arrows. It never promises that every marker clears, because some are natural waits. Each huddle is one journal line, grouped by action, building and good (卖出 4 处农场的小麦), naming four things and counting the rest, with the 工分 drawn and the places still waiting.
- **Region map** (owner, 7 December: monotonous and unclear; it should carry a map's usual signs, true to the data). Everything on it is the region the server sends; `docs/fork/HAMLET-WORLD-ATLAS.md` §2.
  - A reference grid lettered across (A–H) and numbered down (1–8); north up; a scale of one grid square in cells (格), never kilometres; today's sky. The furniture sits in the margins, so it never covers a town.
  - Your town is the solid seal and neighbours outlined seals; every other town is its settlement sign by tier (聚落 open square, 村庄 filled, 城镇 square in square, 城市 filled with an open centre). A troubled town carries its signal glyph; a ruined or abandoned sign fades and breaks into dashes.
  - Lines are dealings, not roads: your own in ink (dashed when strained, doubled when twinned), others faint; arrowheads mark the latest aid, goods and trades.
  - Names show for your town, its neighbours and a chosen town, each on the first side of its mark that covers no other; from 1.5× every town that has room, from 2.25× every seal. Zoom centres on the chosen town, else yours; drag pans once zoomed, two cells past the rim.
  - Choosing a town marks its links with their length in cells; the readout under the map gives the name, tier, condition (icon and word), 邻居 and relation, distance from yours (与你相距 N 格) and its square. 你的 marks only your own town.
- **Card:** on 用量与余额, under the spending explorer. It shows the private picture of the whole town (kept once per visit to the town page), the seal, name and rank, the granary line, 保有 once the town has shrunk, the points so far, and 进入小镇.
- **Navigation:** 用量小镇 in the 用量 zone, shown only while the town state says the town is on.

### County oversight (县域建设总览)
Administrators only (owner, 7 December: the overview wasted space, read badly on a phone and lacked the dashboard's diagrams). `views/admin/TownOversightView.vue`, `components/town/oversight/`, `ag-system.css` §24.
- **Scope first.** A band names what its figures cover: the whole county (every active customer), or the customers a search matched (a segmented switch back to the county). Figures come from `GET /admin/town/overview`, never from the 50-row page; the page only marks its own rows on the points axis.
- **The band:** a condition strip of every customer (teal for working towns, the signals for troubled ones, the rest ink steps, towns not yet founded last) with its key as an array of counts and shares; development stages as one hue in four steps; points as a histogram on a log axis with the tiers as zones under it, the median and 90th percentile marked, the selected town as an ink caret and this page's towns as a rug; then totals in one ruled row. On a phone it starts as the condition strip, the rest one press away.
- **The ledger:** one grid for heads and rows: rank, seal, town and address, tier and points (a bar on the same log axis, tier ticks in it), homes, condition (icon and word), the six prosperity checks as one tally. Up and Down move through the rows; beside the reader they select as they go.
- **The reader:** one town, read-only: seal, name, the customer's current address, tier, official and condition, four figures, the stage, the readings, the prosperity card and the journal. The selection is one id in the address (`?town=`), never a copy of a row: a refresh re-reads it, a search or page that no longer lists it says so, a deleted customer says so. Beside the ledger from 960px of page (the first town opens by itself, once); on a phone a chosen town takes the page, with Back and steps to the next town.
- **World prototype** (a second tab): the larger world for review, generated in the browser from one fixed seed and tagged with the dashed "prototype" frame; never shown to customers (`components/town/atlas/`, `docs/fork/HAMLET-WORLD-ATLAS.md`).

### Dashboard
- **Quick actions:** whole rows of 64px tiles (8, 6 or 4; two name-only columns on phones), each a page the sidebar already offers, so label, icon and gates match it (`components/admin/dashboard/quickActions.ts`). A 3px zone rail marks each tile's zone.
- **Chart toolbar:** one row drives every chart: date range, a segmented 按小时 | 按天, and the refresh button at the far end.
- **Chart cards:** title 19px with a caption hint, their own controls on the right; the head wraps as a unit on narrow cards.
- **Time charts:** Token 使用趋势 and 最近使用 share the golden section (chart 61.8%, list 38.2%) and one time group, so a time reads straight down both. The token list shows range totals per type (with the line's ink and dash), or the hovered time's values, and the cache hit rate.
- **Ops:** the charts sit on the golden columns. Throughput and errors (the selected range) stack in the wide column as one time group; concurrency and the error mix beside them; latency, then account switching (its own window), last.
- **Ops header** (owner, 5 December): the health band, the metric cards and the system rows share the same column line from 1280px. The health band holds the score and its 0–100 bar (61.8%), with the first findings beside it (38.2%). The cards come in four rows: requests | live traffic, duration | SLA, TTFT | request errors, output speed | upstream errors. Volume and speed sit in the wide column, live traffic and reliability in the narrow one. The system list comes last. See "Meters and readings".

### Status
- **Badges:** soft fill, 1px signal rule, icon, signal text. OK badges are paper with an ink rule and ✓.
- **Inline counts:** only the troubled part takes colour, e.g. "6 启用 · ✕ 1 错误" with "✕ 1 错误" in `signal-crit-text`.
- **Alerts:** soft fill, 3px signal bar on the left edge, icon, ink text. Inside the content area only.
- **Meters:** ink fill; amber from 80% and red from 95%, always with the percentage printed. On the ops page, meters follow "Meters and readings" below.

## Do's and don'ts

### Do
- Keep ink for anything users read or press.
- Give every page a zone (core pages use ink) so the breadcrumb, rule, active item and cursor agree.
- Pair every signal with an icon and a word.
- Remap upstream status classes in `ag-system.css` rather than editing upstream views: `badge-*`, `ag-status-*`, status dots, meters, exact `text-red-*` tokens, amber text on block messages only, tinted pills and bordered alert panels. Decorative icon tiles (centred, borderless) and inline amber values stay ink.
- Name new classes without the substrings `text-`, `bg-` or `border-` (e.g. `.ag-zone-mark`, `.ag-sig-crit`, `.ag-tint`). `goblin.css:20–22` erases anything that contains them.
- Run `pnpm test:ui` (axe contrast, light and dark, 390/1440px) and review screenshots after every colour change.

### Don't
- Don't colour text, buttons, cards or panels with a zone ink.
- Don't put signals in the sidebar, header or page chrome, or use them decoratively.
- Don't add a fifth zone ink or a green "ok". Fold new areas into an existing family or core.
- Don't borrow colours from the guide's other palettes (avocado, mustard, neon): it warns that mixing eras blurs the look. A new need takes a step of one of the four 60s accents.
- Don't tint the background. Paper is white or black, and inverted surfaces are the other one; the palette's cream is not a paper colour.
- Don't use two zone inks in one control or one row.
- Don't signal state with colour alone, and don't use red or green for spend direction.
- Don't load fonts from Google Fonts; self-host (mainland China access).

## Responsive behavior

- Below 1024px the sidebar becomes a drawer with the same zone labels and markers; the header keeps the breadcrumb.
- On windows shorter than 900px, inactive admin zones collapse to their label row; the active zone stays open.
- Touch targets stay ≥ 40px; tab rows scroll sideways instead of wrapping.
- Menus, selects and the date picker stay inside the visible screen at every width and height (see Menus and pickers). A wide table scrolls sideways, and its frozen columns leave room for the columns between them.

## Iteration guide

1. Start with tokens and the zone registry (`navigation/zones.ts`: path prefix → zone). Sidebar, header, cursor and command palette all read it.
2. Ship wayfinding before signals, and signals before hierarchy (`ink-2`, `rule-soft`, `paper-2`), so each step can be judged on its own.
3. Re-run the palette validator for any new colour (`validate_palette.js <hexes> --mode light|dark --surface #ffffff|#000000 --pairs all`) and keep every pair ≥ 15 normal-vision ΔE.
4. Record any departure from this file in `docs/fork/AG-IDENTITY-NAVIGATION.md`, and register implemented parts in `docs/fork/CUSTOMIZATIONS.md`.
