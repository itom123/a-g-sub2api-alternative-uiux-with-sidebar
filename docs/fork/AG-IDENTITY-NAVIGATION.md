# AG identity and navigation: analysis and proposal

- **Date:** 2026-12-04 (Europe/London)
- **Branch / worktree:** `design/ag-identity-navigation-20261204` at `worktrees/ag-identity-navigation-20261204`, based on `origin/main` 9994e3e85 (PR #51)
- **Status:** implemented on this branch the same day (section 8); not merged, awaiting the owner's review. The companion spec is [`/DESIGN.md`](../../DESIGN.md); the visual board is [`AG-IDENTITY-NAVIGATION.html`](AG-IDENTITY-NAVIGATION.html); validated colour values and the zone-to-route map are in [`AG-IDENTITY-NAVIGATION.tokens.json`](AG-IDENTITY-NAVIGATION.tokens.json).
- **Method:** source reading (`goblin.css`, `tailwind.config.js`, `AppSidebar.vue`, `AppHeader.vue`, router, i18n), baseline screenshots captured on 2026-12-03 from production-equivalent fixtures, ten DESIGN.md references from the VoltAgent collection, and computed colour checks (OKLab ΔE, Machado 2009 colour-vision simulation, WCAG contrast).

## Summary

1. **Keep the identity; change what colour is allowed to do.** The ink-and-paper system (pure black and white, Futura/Jost, square corners, 1px rules, inverted panels, patterned charts) is distinctive and consistent. Its weakness is that the only emphasis device, the black fill, has to mean too many things, and that nothing tells a user where they are.
2. **One rule, three colour roles:** *ink acts, zone inks guide, signals alert.* Black stays the colour of actions and content. Four computed **zone inks** (teal, blue, purple, magenta) mark *places*. Two **signals** (amber, red) mark *problems*. A healthy state stays ink, as it is today.
3. **Navigation by zones.** Customer pages fall into six zones and admin pages into six, sharing four colour families so the same colour means the same kind of place for both roles. Admins get a console switch instead of a list of up to 38 items.
4. **The palette is measured, not picked.** Every zone pair stays ΔE 24.6 apart for full-colour readers in light mode (21.1 dark) and 12.5 / 11.1 under protanopia and deuteranopia (target 8). Every zone ink clears 3:1 on its page. The nearest zone-to-signal distance is 17.3 light / 17.6 dark, so no place colour can pass for a warning.
5. **It can ship without touching upstream pages.** Colour enters through AG-owned files: `goblin.css` tokens, the sidebar, the header and one zone registry. Upstream status utilities (about 3,000 red, amber and green classes) are remapped to signals in `goblin.css` rather than edited, so Sub2API merges stay cheap. The existing `portal-themes.spec.ts` axe audit covers every route in both themes.

## 1. The interface today

### 1.1 What works (keep)

- **A recognisable system.** Pure `#000`/`#fff` in both themes, one geometric family (Futura → Jost → MiSans/PingFang), zero radius (`tailwind.config.js:104`), one line weight (`goblin.css:501–508`), tabular numerals everywhere, sentence-case labels.
- **Big numerals as the voice.** Balances and spend in large Futura figures inside inverted panels are the most memorable surfaces.
- **Accessibility habits worth keeping.** Focus is a 2px ink outline (`goblin.css:49`); hover underlines instead of recolouring (`:142`); charts already separate series by dash pattern and texture (`goblin.css:191–195`, `TokenUsageTrend.vue:104–130`); healthy versus unhealthy dots differ by shape (`:36–39`).
- **The `AG_>` wordmark.** A terminal prompt is a strong brand idea, and the `_` cursor is an unused asset.

### 1.2 Problems

**P1. The black fill carries at least eight meanings.** Primary buttons, selected tabs and radios, selected options, switch-on, warning and critical status, tooltips, active date presets, reset actions and model-icon fallbacks all render as ink fill with paper text (`goblin.css:54–61, 105, 245, 254, 282, 289, 326, 432–435`). A user cannot tell *click this* from *this is chosen* from *this is wrong* at a glance.

**P2. Status is invisible.** Every colour utility is flattened to ink (`goblin.css:17, 20–22`). Warning and critical share one style (`:105`); progress bars that were green, amber or red all draw in ink (`:170`); dots are solid for green and outlined for every other state, so a warning dot and an error dot look identical (`:36–39`). In the admin dashboard "6 启用 1 错误" and on Ops "Request errors 0.00%" read with the same weight as healthy values.

**P3. Navigation has no landmarks.**
- The admin sidebar is a flat list of 21 top-level items (20 plus Settings) with no section labels, followed by a 17-item "My account" section that falls below the fold (`AppSidebar.vue:451–539, 96–116`). Related pages are scattered: Accounts sits between Subscriptions and Plugins, Usage between Orders and Audit logs.
- The only "you are here" signal is bold text (`goblin.css:141`).
- Different destinations share one icon: credit card ×6 (lines 377–379, 471, 500, 513), users ×4, shield ×3, order ×3.
- Labels overlap: two "Usage" pages, "Dashboard" versus "用量与余额", two Glaud entries, and three subscription entries, two of which open the same component (`/subscription` and `/purchase` → `PaymentView.vue`).
- English and Chinese disagree: *Available Channels*/可用分组, *Channel Status*/模型状态, *Proxies*/IP管理, *OpenClaw fleet*/OpenClaw 租户, *Usage*/使用记录. Admin Chinese labels repeat the suffix 管理.
- The page title and description in the header are hidden below 1024px (`AppHeader.vue:18`), and there is no breadcrumb or section context at any width.
- The header's right side has three unlabelled square icons in a row (announcements, Model Plaza, docs) at most widths.

**P4. Everything is a box.** Hierarchy comes from size and weight alone. There is no secondary text tone, no inset surface and no soft divider, so every container, row and control is drawn with the same full-strength 1px rule. Dense pages (API keys, Ops, account tables) read as a grid of frames.

**P5. Colour can only enter through tokens.** About 6,000 colour utilities in upstream components (red 1,168, amber 974, blue 861, green and emerald 889, purple 448, others ~1,600) are erased by attribute selectors such as `[class*="text-"]` and `[class*="bg-"]`. Two consequences: any new AG class must avoid those substrings (`.ag-signal-text-crit` would be erased), and the cheapest route to status colour is to *remap* the semantic upstream classes in `goblin.css` instead of editing upstream views.

Minor: dead upstream teal tokens remain (`tailwind.config.js:46–47, 58, 96`); the "mono" family is Futura (`:41`, `goblin.css:18`), so API keys show in a proportional face where `l`, `1`, `I`, `O` and `0` are hard to tell apart.

## 2. What the references contribute

Patterns borrowed from the VoltAgent DESIGN.md collection and how AG would use them:

| Reference | Pattern (as documented) | AG adaptation |
|---|---|---|
| **Nike** | Monochrome UI with Futura; category accents appear "almost exclusively as small chip backgrounds, swatch dots, or category illustrations", never as text or primary CTA | Zone inks are confined to markers, rails and tints. Text and actions stay ink |
| **GitHub** | Eyebrow labels with a green block cursor; the active FAQ category gets a square colour marker; a 2px coloured top rule on the footer; a pure-black dark theme | The `_` in `AG_>` and the zone label marker become zone-coloured squares; active nav items get a zone marker; the content header gets a zone rule. `#000` dark paper is in good company |
| **Basecamp** | Six near-white canvas tints above 0.97 lightness change a page's mood without changing a component; single-purpose signal colours; links underlined, never colour alone | Zone tints (L 0.975 light, L 0.18 dark) for the active nav row and header band; signals restricted to state; underlines stay |
| **IBM Carbon** | 0px corners everywhere; the selected tab gets a 2px accent underline; one accent plus a green/yellow/red semantic set; surface ladder for depth | Page-level tabs get a zone-ink underline instead of a black fill; signal set reduced to amber and red; `paper-2` inset surface |
| **Oracle** | One accent kept for one job ("Keep the brand mark on the wordmark and nowhere else"); moving a section one rung on the neutral ladder says "new region" | Each colour role has exactly one job; the ink ladder separates regions instead of drawing more boxes |
| **monday.com** | Status colours stay inside product cells and never fill chrome (nav, footer, cards) | Signals never appear in navigation or as panel fills, only on the item in trouble |
| **PostHog** | The four tinted callout banners (tip, warning, success, note) live only inside article content; one saturated colour for the primary action | Signal banners sit inside the content area only; the sidebar and header never carry them |
| **Linear** | Hierarchy from a surface ladder rather than shadow; the single accent used scarcely | Secondary text tones and inset surfaces replace extra rules |
| **Vercel, Sentry** | Soft tinted fills behind semantic badges (`error-soft`, `warning-soft`) | Signal badges use a soft fill, a 1px signal rule, an icon and a label |

Decisions made for AG (not taken from a reference): the choice and mapping of the four zone inks, keeping "ok" in ink, the zone families shared between customer and admin, the console switch, the zone-coloured cursor, the remap strategy for upstream classes and the command palette.

## 3. Proposal: ink acts, zone inks guide, signals alert

### 3.1 Ink and paper (the brand, unchanged)

`paper` `#fff`/`#000` and `ink` `#000`/`#fff` keep every job they have now: text, frames, primary actions, the selected state of controls, focus and selection. Two quiet additions give hierarchy without new boxes:

| Token | Light | Dark | Use | Contrast on paper |
|---|---|---|---|---|
| `ink-2` | `#484848` | `#bebebe` | secondary text: descriptions, metadata | 9.15 / 11.30 |
| `ink-3` | `#696969` | `#989898` | captions, timestamps, helper text | 5.49 / 7.28 |
| `rule-soft` | `#d7d7d7` | `#2e2e2e` | dividers *inside* a framed container (table rows, list separators) | decorative |
| `paper-2` | `#f5f5f5` | `#0f0f0f` | inset areas: filter bars, code, table heads | — |

Outer frames, controls and focus stay full ink. Only inner dividers soften.

### 3.2 Zone inks (wayfinding)

Four hues from the cool half of the wheel, so they never borrow the meaning of amber or red. Teal and purple are the light inks and blue and magenta the dark inks: that lightness alternation is what keeps them apart for colour-blind readers.

| Family | Customer zone | Admin zone | Light | Dark | On paper (L / D) | On own tint (L / D) |
|---|---|---|---|---|---|---|
| **Connect** (teal) | 接入 Connect | 上游 Upstream | `#029393` | `#05a7a7` | 3.75 / 7.09 | 3.51 / 6.30 |
| **Observe** (blue) | 用量 Usage | 监控 Monitor | `#0143bf` | `#2a66db` | 8.21 / 4.02 | 7.62 / 3.61 |
| **Apps** (purple) | 应用 Apps | 应用 Apps | `#a95af1` | `#ba7afb` | 3.87 / 7.26 | 3.58 / 6.56 |
| **Money** (magenta) | 钱包 Wallet | 营收 Revenue | `#95015d` | `#ba2c7a` | 8.61 / 3.73 | 7.96 / 3.36 |
| **Core** (ink) | 首页, 账户 | 客户, 系统 | ink | ink | — | — |

Zone tints: light `#e8fbfb` `#f1f7ff` `#f9f4ff` `#fff3f8`; dark `#001616` `#091121` `#150d1e` `#1d0b13`. Ink on every tint ≥ 18.6:1 and `ink-3` ≥ 5.07:1, so text on a tinted row needs no adjustment.

**Validation** (dataviz `validate_palette.js`, all pairs, surfaces `#fff` and `#000`): lightness band, chroma floor, contrast, CVD and normal-vision checks all PASS in both modes. Worst pairs: light blue↔purple ΔE 24.6 normal / 12.5 protan; dark blue↔purple 21.1 normal, magenta↔teal 11.1 deutan.

How the set was chosen: an exhaustive search over hue quadruples and per-mode lightness, maximising the worst colour-blind separation subject to ≥ 3:1 contrast, the ≥ 15 normal-vision floor and ≥ 15 ΔE from every signal. Two findings shaped it:
- Four cool hues at equal lightness fail outright: blue↔violet collapses to ΔE 4.1 (light) and 2.4 (dark) for colour-blind readers.
- If "ok" were green, light-mode teal would sit too close to it to pass. Keeping "ok" in ink, as AG already does, frees the teal.

Zone inks are for **marks**, never text. Teal and purple are under 4.5:1 on white, and zone-labelled text stays ink in any case.

### 3.3 Signals (state)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `signal-warn` | `#efa810` | `#f8bd40` | fill; label on it is always black (10.28 / 12.34) |
| `signal-warn-text` | `#8d5406` | `#f8ca65` | 6.17 / 13.63 on paper, 5.48 / 9.48 on its soft fill |
| `signal-warn-soft` | `#fff0d3` | `#362607` | badge and banner background |
| `signal-crit` | `#d61d22` | `#f75d59` | fill; label white in light (5.17), **black** in dark (6.66; white would be 3.15) |
| `signal-crit-text` | `#b7191c` | `#fe8b83` | 6.63 / 9.23 on paper, 5.68 / 6.97 on its soft fill |
| `signal-crit-soft` | `#fee9e6` | `#3c1715` | badge and banner background |

"OK" stays ink with a ✓ or a solid dot; information stays ink with ⓘ; unknown keeps the dashed outline. Every signal ships with an icon and a word (▲ warning, ✕ critical), never colour alone. The light-mode amber fill is 2.04:1 on white by nature; AG's 1px keyline plus the icon and label carry it, as the dataviz reference palette also documents for warning fills.

### 3.4 Where each colour may appear

| Slot | Ink | Zone ink | Zone tint | Signal |
|---|---|---|---|---|
| Body text, headings, values | ✓ | — | — | signal-text, only for the value in trouble |
| Primary button | ✓ fill | — | — | crit fill only for destructive confirmation |
| Selected segment, chip, option, switch | ✓ fill | — | — | — |
| Page-level tabs (navigation) | label | 3px underline | — | — |
| Sidebar zone label | label | 8px square | — | — |
| Sidebar active item | bold label | 3px left bar + icon | row fill | — |
| Header breadcrumb and rule | label | square + 3px rule | — | — |
| Wordmark cursor `AG_>` | — | the `_` | — | — |
| Badges, dots, meters, alerts | ok state | — | — | warn and crit states |
| Charts | single series and totals | categorical series | — | only series that *mean* error or limit |

Never: zone inks for text, buttons, panel fills or status; signals in navigation, headers or as decoration; two zone inks in one control.

### 3.5 Data

Single-series charts stay ink, or take the page's zone ink on zone pages. Multi-series charts use the fixed order blue → teal → purple → magenta, which passes every adjacent check in both modes (worst ΔE 14.8 CVD / 24.8 normal in light, 12.0 / 21.5 in dark). They keep the existing dash patterns and textures as the second channel. A fifth series and beyond folds into "Other" (ink). In China red means "up" in finance, so spend trends keep ink with ↑/↓ and never use red or green for direction.

## 4. Navigation

### 4.1 Customer sidebar

| Zone | Pages (zh / en), in order | Change |
|---|---|---|
| — (Core) | 用量与余额 Usage & balance | unchanged home |
| **接入 Connect** · teal | API 密钥 API keys · 模型与分组 Models & groups · MCP 接入 MCP | MCP moves here from Account; Model Plaza is linked from Models & groups; *Available Channels* renamed to match 可用分组 |
| **应用 Apps** · purple | OpenClaw 工作区 · Glaud 录音转写 · 批量生图 Batch images | "Tools" renamed Apps |
| **用量 Usage** · blue | 使用记录 Usage records · 模型状态 Model status | English labels aligned to the Chinese |
| **钱包 Wallet** · magenta | 充值与套餐 Top up & plans · 我的订阅 My plans · 我的订单 Orders · 兑换码 Redeem · 邀请返利 Referrals | `/subscription` and `/purchase` (same `PaymentView`) merge into one entry; each item gets its own icon |
| **账户 Account** · ink | 个人资料 Profile · Telegram · custom pages | — |

The order follows the customer's path: get a key, use an app, watch usage, pay, manage the account.

### 4.2 Admin console

Admins get a two-way switch at the top of the sidebar, **管理控制台 | 我的账户**, instead of one list of up to 38 items. The "My account" side is the customer sidebar above.

| Zone | Pages |
|---|---|
| **监控 Monitor** · blue | 仪表盘 Dashboard · 运维监控 Ops · 渠道监控 Channel monitor · 使用记录 Usage records |
| **上游 Upstream** · teal | 上游账号 Accounts · 分组 Groups · 渠道定价 Pricing · 代理 IP Proxies · 插件 Plugins |
| **应用 Apps** · purple | OpenClaw 租户 Fleet · Glaud 访问 · Telegram 机器人 |
| **营收 Revenue** · magenta | 订单与套餐 Orders & plans (tabs: 概览/订单/套餐) · 订阅 Subscriptions · 兑换码与优惠码 Codes (tabs) · 邀请返利 Referrals (tabs: 邀请/返利/提取) |
| **客户 Customers** · ink | 用户 Users · 公告 Announcements |
| **系统 System** · ink | 内容安全 Content safety (tabs: 内容审计/提示词审计) · 操作日志 Audit logs · 系统设置 Settings |

Merging sibling pages into tabbed hubs takes the list from 25 rows to 21 without hiding anything. The hubs can host the existing upstream views as nested routes, so the views themselves don't change. On windows shorter than 900px, non-current zones collapse to their header row; the active zone always stays open.

### 4.3 Wayfinding devices

1. **Zone label:** 8px square in the zone ink before the section label; ink zones use a solid ink square.
2. **Active item:** zone tint row, 3px zone-ink bar on the left edge, icon in zone ink, label bold. This replaces bold-only.
3. **Header breadcrumb:** "■ 钱包 / 我的订单" at every width, including phones, where the title is currently hidden. A 3px zone-ink rule runs along the bottom edge of the header.
4. **Cursor:** the `_` in `AG_>` takes the current zone ink, so the brand mark tells you where you are. Public pages keep an ink cursor.
5. **Page tabs:** a 3px zone-ink underline marks the selected tab. Segmented *controls* (time ranges, granularity) keep the ink fill, because they are choices, not places.

### 4.4 Label and icon fixes

- One icon per destination from the existing 104-glyph set, for example: top up `dollar`, my plans `badge`, orders `clipboard`, redeem `ticket`, referrals `userPlus`, plans `priceTag`, transfers `swap`, prompt audit `eye`, content safety `shieldX`, proxies `server`, accounts `database`, channel monitor `signal`, model status `navModelStatus`.
- Drop the repeated 管理 suffix inside zones (用户管理 → 用户, 分组管理 → 分组); the zone label already says it's management.
- Align English with Chinese where they describe different things (Available Channels → Models & groups, Channel Status → Model status, Proxies → Proxies & IPs, OpenClaw fleet → OpenClaw tenants).
- Header right side: label or group the icon cluster; move Model Plaza into Connect.

### 4.5 Command palette (Ctrl/⌘ K)

A search box that opens any page by name in either language, with each result prefixed by its zone square, plus actions such as "创建 API 密钥" and "充值". This is the fastest fix for admins working across 25 destinations. It is not in the reference set, so treat it as an AG decision.

### 4.6 Phones

The breadcrumb restores "where am I" in the header. The drawer uses the same zone labels and markers. An optional later step is a bottom bar for customers (首页 · 密钥 · 用量 · 钱包 · 我的) carrying zone markers.

## 5. Implementation plan

Each phase is shippable on its own and verified by `pnpm test:ui` (route audit in light and dark at 390 and 1440px with axe contrast), plus a screenshot review.

| Phase | Scope | Files |
|---|---|---|
| **0. Foundation** (no visual change) | Tokens for ink ladder, zone inks, tints and signals under `:root` and `html.dark`; a zone registry mapping path prefixes to zones (one source for sidebar, header and palette); `data-zone` on the layout root; register the theme and zone system in `docs/fork/CUSTOMIZATIONS.md` (fork-owned files and hook points) so `fork-guard` protects it during upstream syncs | `styles/goblin.css`, new `navigation/zones.ts`, `AppLayout.vue`, `docs/fork/CUSTOMIZATIONS.md` |
| **1. Wayfinding** | Customer and admin zone groups, console switch, markers, active item, header breadcrumb and rule, cursor, label and icon fixes, tabbed hubs | `AppSidebar.vue`, `AppHeader.vue`, `router/index.ts` (hub routes), `i18n/locales/*/common.ts` |
| **2. Signals** | Remap semantic classes in `goblin.css`: `badge-success` → ok ink, `badge-warning` → warn, `badge-danger` and `btn-danger` → crit, `.ag-status-warning`/`-critical`, status dots, threshold meters. Then a curated remap of `text-red-*`, `bg-red-50/100`, `text-amber-*` inside tables and stat cards, checked page by page | `styles/goblin.css` only |
| **3. Hierarchy** | `ink-2`/`ink-3` for metadata, `rule-soft` inside frames, `paper-2` insets, page tabs underline, chart colours from tokens, self-hosted mono for keys and code, removal of the dead teal tokens | `goblin.css`, `tailwind.config.js`, chart components |
| **4. Speed** | Command palette | new component |

Gotchas:
- New class names must not contain `text-`, `bg-` or `border-` (`goblin.css:20–22` would erase them). Use names like `.ag-zone-mark`, `.ag-sig`, `.ag-tint`, and set colour with `!important` under `:root body`, because `:root body *` forces `color: inherit` and ink borders (`:17`).
- Only remap upstream colour classes whose meaning is state. Decorative uses (platform badges, illustrations) stay neutralised.
- Fonts must be self-hosted (Google Fonts is unreliable in mainland China), as Jost already is.

## 6. Decisions for you

1. Adopt the three-role model and the four zone inks? The alternative is signals only, which fixes P1 and P2 but not navigation.
2. Keep "ok" as ink (recommended, and current behaviour) or add a green "ok" signal? Green would push the teal zone out of light mode.
3. Customer zones and admin zones as listed, including the merged entries and tabbed hubs?
4. Console switch for admins, or keep one long list with collapsible zones?
5. Ink ladder (`ink-2`/`ink-3`/`rule-soft`): this is the one change that softens the strict two-tone look. Phase 3 can ship without it.
6. Monospace for keys and code (an identity change from Futura everywhere)?

## 7. Records

- Baseline screenshots (2026-12-03, from the abandoned unified-interface review): kept outside the repo in the session scratchpad; they show the admin sidebar overflow, the bold-only active state and the uniform error styling cited above.
- Palette search and validation scripts: session scratchpad `palette-lab/` (`search.mjs`, `named15b.mjs`, `tokens.mjs`), using the dataviz skill's `validate_palette.js` (Machado 2009 at severity 1.0, OKLab ΔE ×100). Final values are in `AG-IDENTITY-NAVIGATION.tokens.json`.
- `docs/*` is ignored by `.gitignore` except an allowlist; this branch adds the board and tokens files to it so the proposal can be committed with `DESIGN.md`.
- Earlier design branches from 2026-12-03 (`design/ag-major-upgrade-review-20261203`, `feat/ag-unified-interface-20261203`, `feat/ag-workspace-overview-20261203`, `feat/ag-spacing-review-20261203`, `feat/ag-account-refinements-20261203`, `dormant/ag-interaction-review-20261203`) were declared unneeded by the owner on 2026-12-04. Their worktrees were removed; the branches still exist locally and this proposal does not build on them.

## 8. Implementation (2026-12-04)

The owner asked to finalise the redesign before reviewing it, so the recommended answer was taken for each open decision in section 6: four zone inks with amber and red signals; "ok" stays ink; the customer and admin zones as listed; the admin console switch; the ink ladder; monospace for keys and code. Each default, and where to change it, is listed in `docs-local/redesign-review/README.txt` ("Defaults chosen").

What changed (all frontend; upstream views keep their markup apart from small hooks listed below):

| Area | Files |
|---|---|
| Tokens, zones, signals, ink ladder, spacing, interaction states | `styles/ag-system.css` (new, loads after `goblin.css`) |
| Zone registry, tabbed hubs, palette state | `navigation/zones.ts`, `navigation/palette.ts` (new) |
| Sidebar: zone groups, console switch, unique icons, brand cursor, palette feed | `components/layout/AppSidebar.vue` |
| Header: breadcrumb at every width (own row below 1024px), palette trigger, 40px controls | `components/layout/AppHeader.vue` |
| Layout: `data-zone`, hub tabs, palette | `components/layout/AppLayout.vue`, `HubTabs.vue`, `CommandPalette.vue` (new) |
| Icon-only buttons drawn square | `utils/iconOnlyButtons.ts` (new), started in `main.ts` |
| Row actions in phone table cards | `components/common/DataTable.vue` (`data-card-actions`) |
| Charts: series inks for every Chart.js chart and share meter | `utils/chartTheme.ts`, `composables/useAgChartPalette.ts` (new), chart components, `groupContrastPlugin.ts`, `ModelShareMeter.vue` |
| Toast signals | `components/common/Toast.vue` (`ag-toast`, `data-type`) |
| Labels | `i18n/locales/{en,zh}/common.ts`, `admin/overview.ts` |
| Fork registry | `docs/fork/CUSTOMIZATIONS.md`, `tools/fork-guard.sh` |

Departures from the proposal, and why:

- **Ink ladder as a share of the local ink** (72% / 58% of `currentColor`) instead of fixed hexes. It renders as `#474747` / `#6b6b6b` on paper and stays correct on inverted surfaces without extra rules.
- **Hub tabs** are a navigation strip in the layout, not new routes; every page keeps its URL. Each hub keeps the feature gate of the sidebar group it replaces (payment, affiliate, risk control, simple mode).
- **Model Plaza** moved from the header into the Connect zone; the admin dashboard title became 仪表盘 / Dashboard, so it no longer repeats the console switch label.
- **Signal remap heuristics** (found in review): exact `text-red-*` tokens only (hover variants never match); amber only on block messages, because upstream also uses amber for decorative amounts; tinted pills and bordered or alert panels take signals, centred icon tiles do not.
- **Charts**: the global `chartTheme.ts` plugin had forced every dataset to ink, so the series inks were added there. It also fixes dark-mode token charts, which previously drew black on black.
- **Phones**: the command palette trigger is hidden below 640px (the drawer covers navigation); the header wraps so the location keeps its own row.
- **Icon-only buttons are marked at runtime.** 36 icon-only `.btn` buttons in 30 upstream files have no `btn-icon` class, and toolbar buttons such as 列设置 hide their label below 768px. CSS cannot see text nodes, so `utils/iconOnlyButtons.ts` sets `data-ag-icon-only` on any `.btn` that shows only an icon (re-checked on DOM changes and resizes; never on `w-full`/`flex-1` buttons). Editing 30 upstream views would have spread the change across many merge points.
- **Button rows** take one 12px gap (8px for tight clusters such as table-row actions) through a `:has()` rule in `ag-system.css`; grids, `space-x-*` rows and joined `gap-0` groups keep their own spacing.

Issues found by the acceptance run and the spacing audit, fixed before review:

- Secondary text inside signal panels faded twice (2.42:1) and nested secondary text compounded (2.99:1). Nested and in-signal secondary text now inherits instead (≥ 5.4:1).
- The breadcrumb title duplicated the page heading on phones. It is an `<h1>` only at ≥ 1024px, as the old header title was, and a plain location label below.
- Sentence-case nav labels ("Dark mode") required the theme-toggle acceptance spec (`e2e/portal-themes.spec.ts`) to follow.
- A page opened directly could sit below the sidebar fold; the current row now scrolls into view.
- Buttons escaped the scale: `py-3` made a 46px default button, `!px-2 !py-1` an 8px-padded small one, `btn-xs` text buttons sat at the default size, and labels wrapped into 49px buttons. The scale now uses `!important` padding, a fixed default rhythm (10px + 20px line), and `btn-xs` joins the small class.
- Icon-only buttons were 54×42, 46×42 or 38×42; header controls were 28 to 44px tall (and one reached 47px in an intermediate build, where an inline button sat on a text baseline); toolbar gaps were 8px or 12px; row actions in phone cards broke each label per character. All fixed (see the audit below).

Verification (2026-12-04, Windows, local synthetic data, final code):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 448 files) | 3,713 passed. Five unit specs were updated to the intended behaviour (chart colours ×3, the content-safety sidebar entry, the key-ranking column widths) and one browser spec (the "Dark mode" label); three spec files and two chart-theme tests are new |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 33 changed frontend files) | clean |
| Browser acceptance, full suite (Playwright: every route, light and dark, 390 / 1440px, axe contrast), run alone on the final code | 405 passed, 35 skipped, 0 failed (5.6 min). 28 of the skips are the shared-controls spec, which skips whenever a server address is given; run separately against the same server it gave 28 passed (light and dark, 320 to 1440px). The other 7 skips are phone duplicates of desktop-only viewport checks |
| Fork guard (`tools/fork-guard.sh`) | every invariant ok, including the six for this interface; frontend guard specs 23 files, 304 tests passed. The Go guard step cannot run on this PC (no Go toolchain); the backend is unchanged on this branch |
| Spacing audit (`docs-local/redesign-review/spacing-audit.mjs`), 25 pages at 1440 and 390px | see below |

Spacing audit, current design → redesign (values are px, with counts where mixed) (superseded by §9, which moved every size onto the golden ladder):

| Measure | Current (1440 / 390) | Redesign (1440 and 390) |
|---|---|---|
| Default button height | 42, one 46 | 42 everywhere |
| Default button side padding | 16 ×35, 12 ×8 (390: 8 ×8) | 16 everywhere |
| Small button height / sides | 30, 32 and two 49 (wrapped) / 12 or 8 | 32 / 12 everywhere |
| Icon-only buttons | 54×42, 46×42 or 38×42, one 32×32 | 42×42 squares (32×32 when small); 18 at 390px once hidden labels count |
| Icons in buttons / icon to label | 16 or 20 / 16, 14 or 8 | 16 / 8 |
| Space between neighbouring buttons | 12 ×17, 8 ×12 | 12 in all 29 rows (26 at 390px) |
| Header controls: height / gap | 28, 32, 36, 44 / 12 (390: 37, 44 / 4) | 40 / 8 |
| Sidebar rows: height / icon / icon to label | 40 / 20 / 12 | 36 / 18 / 12 |
| Badges: padding / icon gap | 10 / 4 | 8 / 4 |
| Button labels broken across lines | 2 (390: 12) | 0 |

The review folder (`docs-local/redesign-review/`, not committed) holds the launchers for both builds, the before/after gallery (63 comparisons), `spacing-audit.json` and the logs (`acceptance-final.log`, `acceptance-controls.log`, `vitest-final.log`, `typecheck-final.log`, `eslint-final.log`).

## 9. Golden ratio and the multi-user dashboard (2026-12-04, evening)

The owner reviewed the build and asked: "the diagram info bar wrap should be redesigned specifically to accommodate multiple user diagram scenario; the main interface font size and box size should follow 黄金比例 0.618 throughout to make aesthetically reasonable ratio consistently; the left bar is good; for example 快捷操作 only has one feature available, fill it up and make sure the blank space follows 0.618 as well."

How the request was read (decisions, open to correction):

- **"Diagram info bar wrap"** is the 最近使用 (recent usage) chart. It shows up to 24 users, and its legend wrapped into rows of names above the plot: two rows for the 14-user sample, four for 24 users. The chart filter bar above the charts was rebuilt too, as one toolbar.
- **"Throughout"** means the main interface: content area, header and dialogs. The left bar keeps its measures, as asked.
- **The scale is AG's own decision.** None of the 130 reference guides defines a golden-ratio scale (searched; only Lamborghini's "golden rectangle" as a metaphor). The analytics references (PostHog, Mixpanel) describe marketing sites, not in-product charts. So the multi-series chart follows the dataviz method instead: no more than four hues, emphasis plus grey context, colour fixed per user, a table view beside the chart, and the tooltip's tail folded into one line.

The golden ladder: **4 · 5 · 7 · 9 · 12 · 15 · 19 · 24 · 31 · 39 · 50 · 64** (15px × √φⁿ, rounded; every second step ×1.618). The base is 15px, not 14px. With 15px, captions stay at 12px, the floor for Chinese text. The 64px header (15 × φ³) and the left bar's 12px gaps also already sit on the ladder.

| Rule | Result |
|---|---|
| Type: each role × √φ, line height × φ (text) or × √φ (titles) | caption 12/19, body 15/24, title 19/24, heading 24/31, figure 31/39, hero 39/50 |
| Control height = text × φ² | 39 default, 31 small, 50 large; header controls 39 |
| Side padding = text; icon = text × √φ; icon gap = text × 0.618 | 15 / 19 / 9 (small 12 / 15 / 7) |
| Box padding: block = inline × 0.618 | cards, dialogs, toolbars 15 × 24 (phones 12 × 19) |
| Golden section | multi-user chart 61.8% and its ranked list 38.2% |
| Golden rectangles | split charts 1.618 : 1, full-width charts 2.618 : 1 |
| Whole rows | quick actions show 8, 6 or 4 tiles, never a half-empty row |

What changed:

| Area | Files |
|---|---|
| Ladder tokens, golden type mapping (Tailwind sizes and responsive variants), controls, boxes, tables, forms, badges, `.tabs` groups; component stylesheets snapped to the ladder | `styles/ag-system.css` §1, §8, §13 |
| Multi-user activity: chart + ranked list (hover highlights, click hides, show all), top-4 series inks, grey context lines, tooltip top 8 + "其他 N 位" | `components/admin/dashboard/AdminUserTrendPanel.vue`, `userTrend.ts` (new) |
| Quick actions: up to 8 pages the sidebar offers, with its labels, icons and gates; zone rail per tile; 2 × 4 name-only grid on phones | `components/admin/dashboard/AdminQuickActions.vue`, `quickActions.ts` (new) |
| Chart toolbar: date range, segmented 按小时 / 按天, icon refresh | `views/admin/DashboardView.vue` |
| Charts: `agStyled` datasets keep their own strokes; tooltip rows carry a short line key | `utils/chartTheme.ts` |
| Sample data: 14 users on the admin dashboard (Chinese name, email-only, unnamed and overlong users) | `e2e/fixtures.ts` |
| Spec, tokens, registry, guard | `DESIGN.md` ("Golden ratio"), tokens.json, `CUSTOMIZATIONS.md`, `tools/fork-guard.sh` |

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,726 passed; new: `userTrend.spec.ts` (8), `quickActions.spec.ts` (4), one chart-theme test |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 41 changed frontend files) | clean |
| Browser acceptance, full suite run alone (every route, light and dark, 390 / 1440px, axe contrast) | 407 passed, 35 skipped, 0 failed (5.9 min), including the new dashboard test on phone and desktop (8 quick actions, 14 users listed, list as tall as the plot, plot 1.618 : 1, hide and show all, no overflow). The shared-controls spec, skipped by the full run, gave 28 passed |
| Fork guard | every invariant ok, including the three new ones; frontend guard specs 25 files, 317 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |
| Golden audit (`spacing-audit.mjs`, 25 pages at 1440 and 390px) | font sizes in the main interface only 12 / 15 / 19 / 24 / 31 / 39; controls 39 or 31 with 15 or 12 sides, 19 or 15 icons, 9 or 7 icon gaps; icon-only squares 39 or 31; header controls 39 with 9 gaps; neighbouring buttons 12 apart; badges 24 tall with 7 sides; no wrapped labels; left bar unchanged (36 / 18 / 12) |

## 10. One font family and a black top line (2026-12-04, night)

The owner's review of §9: "The only thing I don't like is that the top bar you are using a really sick colorful line to indicate different selection, which is fine, but the line is a little bit off … keep it horizontally consistent in terms of its width so the thickness is the same, but … I want the line to be still black … I want you to be really consistent with the font. I actually want you to keep using the Futura font consistently throughout, and I want you to keep the Chinese font also something really sharp and consistent."

- **Top line.** The 3px zone-coloured rule sat 1px lower than the sidebar head's 1px black rule beside it, so the line changed weight and position at the sidebar edge. It is removed. The header's own 1px ink rule now continues the sidebar head's rule across the full width, at the same weight as every other line, in black (white in dark mode). Zone colour stays where it marks a place: the breadcrumb square, the sidebar and page tabs.
- **Futura everywhere.** §8 had introduced a monospace for API keys, code, key hints and palette paths. It is gone; those use the interface family like everything else. `tailwind.config.js` already mapped `font-mono` to it. Latin and numbers are Futura where it is installed and self-hosted Jost (a Futura revival) elsewhere.
- **Chinese.** Chinese text fell back to whatever each computer had (MiSans, PingFang SC or Microsoft YaHei; this PC showed YaHei), so it looked different from machine to machine. It is now **Noto Sans SC** (思源黑体, OFL-1.1). The app serves it in 101 unicode-range slices (`@fontsource-variable/noto-sans-sc` 5.3.1, variable weight 100–900, 4.6 MB in all); a page downloads only the slices its text needs. The admin dashboard needs 14. The backend binary embeds the frontend, so it grows by about 4.6 MB.

Verification (final code of this round, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,726 passed |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 43 changed frontend files) | clean |
| Browser acceptance, full suite run alone | 407 passed, 35 skipped, 0 failed; the controls spec alone 28 passed |
| Top line, measured in light and dark | one 1px ink rule at the same height on both sides of the sidebar edge |
| Chinese font | Noto Sans SC served from the app; the admin dashboard loads 14 of its 101 slices |
| Golden audit | unchanged from §9 |

## 11. Golden fill, the account page and one family of toggles (2026-12-04, night)

The owner's next review asked for four things:
- remove the sidebar's ⓘ version icon ("my routine of updating the system has already been fully autonomized");
- make the golden ratio mean that content "take[s] up around 61.8% of the actual box that they are occupying either vertically or horizontally", starting with the ¥700 balance box, which "is actually quite empty";
- "redesign entirely regarding the accounts situation because a lot of information are chaotic and the layout is not professional at all", with "all the toggles … redesigned entirely" and toggles on phones that "fill the space quite naturally";
- fill the blank horizontal space in the Research subscription row.

How it was read: "the accounts situation" is the account page (用量与余额, `account-usage-page`). The balance and the Research subscription the owner named are both on it. "Toggles" covers switches, segmented choices, the dropdowns that stood in for choices, and disclosures.

What changed:

| Area | Change | Files |
|---|---|---|
| Sidebar head | Version badge removed; the wordmark stands alone | `layout/AppSidebar.vue` (+ its source test) |
| Golden fill | Content ≈ 61.8% of its box. The balance is a 50px figure; rows that would end blank carry a full-width element (meter or hatched bar) | `DESIGN.md` "Golden ratio", `ag-system.css` §16 |
| Account page | One control bar. Golden overview: balance with today's spend and 充值 (61.8%) beside active keys, total keys, RPM, TPM (38.2%). Plan rows in a 38.2 / 61.8 split. A "selected range" card with four figures, a token-composition bar and an exact-values disclosure. Platform rows with quota meters. Trends (61.8%) beside model and group distribution (38.2%). Activity (38.2%) beside stability (61.8%); stability ends with the last 7 days against the 7 before as bars on one scale, and the group doughnut grows into its column's height, so neither card ends in blank space. One card head and ruled metrics throughout | `views/user/DashboardView.vue`, `components/user/dashboard/*`, `ag-system.css` §16 |
| Toggles | Golden switch (39 × 24 track, 15px knob) for `Toggle.vue` and older upstream switches. One segmented family (`.ag-segmented`, `.tabs`, chart, monitor and admin view toggles) with flush segments and an ink-filled choice; on phones it spans the row and wraps into rows that also fill. Chevron disclosures. The date range and refresh interval are segmented controls instead of dropdowns | `common/Toggle.vue`, `ag-system.css` §15, the chart and monitor components, `UserDashboardDatePresets.vue`, `UserDashboardRefreshControl.vue` |
| Phones | Toggles fill their rows. The admin chart toolbar puts the date range on one row and the bucket switch with refresh on the next. Profile figures sit three across | `ag-system.css` §15, §16 |

Tests changed with the design (behaviour kept, structure updated):
- Eight unit specs: date presets, refresh control, overview, chart layout, key ranking, stability (a new test for the 7-day bars), page orchestration and the sidebar source test.
- The account browser spec. It now asserts the golden overview: balance ≈ 61.8% of the width and as tall as the figures. It also asserts that both segmented controls share one line on desktop.

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,727 passed |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 69 changed frontend files, then on the 3 changed by the last fill fixes) | clean |
| Browser acceptance, full suite run alone | 406 passed, 35 skipped, 1 failed: `page.goto` timed out on dark `/admin/telegram` under load, and that test alone then passed 4 of 4 runs. The controls spec alone passed 28. After the last fill fixes the account spec alone passed 24 of 24 |
| Golden fill (`fill-probe.mjs`, account page at 1440, 1280 and 390px) | no card ends more than 22px above its bottom edge at 1440 and 390px in Chinese; the stability card keeps 57px at 1280px and in English at 1440px, where the activity card beside it is taller |
| Golden audit (`spacing-audit.mjs`, 25 pages at 1440 and 390px) | every font size on the ladder (12 / 15 / 19 / 24 / 31 / 39 / 50); controls, icons, gaps and badges as in §9; no wrapped labels |
| Fork guard (run before the last fill fixes, which touch no guarded text) | every invariant ok, including "switches use the golden track and knob" and "the account page keeps one control bar"; frontend guard specs 25 files, 317 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 12. One column grid: consistent box widths (2026-12-05)

The owner's review of §11: "Within the image there are still a lot of the problem with the inconsistency of the width of different boxes. If this is not intended we should fix it as well before releasing it."

How it was read: the golden split itself (61.8 / 38.2) is intended. What was not intended is boxes that should match and did not. Two probes in `docs-local/redesign-review/` measured it: `width-probe.mjs` lists every card edge, every group of side-by-side peers and every bar on the account page at 1440 and 390px, and `toggle-probe.mjs` lists every choice group on 30 pages with its segment widths. They found:
- **Desktop:**
  - the control bar split 539 / 515 while every row below split 682 / 422;
  - the activity row was reversed (narrow card left), so its gutter sat 260px left of the others;
  - segments in one control ran from 68 to 95px wide, sized to their labels, and every choice group on other pages did the same;
  - the capped subscription bar stopped 88px short of the uncapped one, and both started 71px right of the platform bars.
- **Phones:**
  - the date range wrapped 4 + 3, with the second row's cells a third wider;
  - the refresh interval wrapped 4 + 1, leaving 15分钟 alone across the full width;
  - quota windows broke 2 + 1;
  - the trend legend broke 3 + 1;
  - each API key was a box inside the card;
  - on the usage pages, chart titles were squeezed onto two lines beside their toggles.

What changed:

| Area | Change | Files |
|---|---|---|
| Rule | "One column grid" in `DESIGN.md`: wide box left, narrow box right in every split row, so one gutter runs down the page. Peers share one width, bars in a card share one length and start on one line, and wrapped rows keep one column grid | `DESIGN.md`, `ag-system.css` §16 intro |
| Segmented controls, app-wide | One width per control: as wide as the longest label, or an equal share of the width given. A label that cannot fit wraps inside its segment rather than widening it. On phones: up to five in one row, six in rows of three, seven or eight in rows of four, with a seventh spanning the last two columns. A head with a title and a toggle gives the toggle its own line on phones | `ag-system.css` §15 |
| Account control row | Two cards on the golden columns (date range 61.8%, refresh 38.2%), stacking below 1280px. The manual refresh is an icon in the refresh card's head (accessible name unchanged), so the five segments keep the full width | `UserDashboardStats.vue`, `UserDashboardDatePresets.vue`, `UserDashboardRefreshControl.vue`, `views/user/DashboardView.vue` |
| Activity row | Stability (61.8%) left, activity (38.2%) right, matching the rows above | `views/user/DashboardView.vue`, `ag-system.css` §16 |
| Subscription bars | The head line reads period, remaining and share used. The bar spans the column, so capped and uncapped bars have one length and start on the platform bars' line. Hatched bars match the 8px meters | `UserDashboardSubscriptions.vue`, `ag-system.css` §16 |
| Phones | Quota windows stack at full width; the trend legend sits two by two; API keys are ruled blocks, not boxes | `ag-system.css` §16, `UserDashboardCharts.vue`, `UserDashboardKeyRanking.vue` |

No behaviour changed. Every control keeps its test hooks (`data-preset`, `data-seconds`, `data-value`, the Refresh button's name).

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,727 passed |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 7 changed Vue files) | clean |
| Browser acceptance, full suite run alone | 407 passed, 35 skipped, 0 failed (5.8 min); the shared-controls spec alone passed 28 |
| Widths (`width-probe.mjs`, account page) | at 1440px every split row is 682 / 422 with one gutter (x 962–986); at 390px every card is 352 wide, and the date range's seventh cell spans two columns (77 / 155) |
| Choice groups (`toggle-probe.mjs`, 30 pages at 1440 and 390px) | every segment in a group has one width; no label wraps or overflows |
| Golden audit (`spacing-audit.mjs`, 25 pages) | every font size on the ladder (12 / 15 / 19 / 24 / 31 / 39 / 50); icon-only buttons square at 39 or 31, including the new refresh icon; no wrapped labels |
| Golden fill (`fill-probe.mjs`) | unchanged from §11 |
| Fork guard | every invariant ok, including "the account page keeps one control row" and "segments in a choice group share one width"; frontend guard specs 25 files, 317 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 13. One line weight, recessive grids and charts that read vertically (2026-12-05)

The owner's review of §12:
- "Whenever you are designing the boxes and the edge of them converge, the thickness also doubles. This is a consistent and recurring bug that we should fix and avoid throughout the whole design."
- "It also is unnecessary to show the unit parameter in diagrams when the screen is really narrow and tight."
- "when the horizontal diagram parameter is consistent, we should ideally keep everything vertically comparable … cross-referencing each other so that the user can understand the data quite intuitively through reading them vertically across different diagrams."
- "the background grids of the diagram should be less present. Currently it is too obvious with the gray color."

How it was read:
- **Doubled lines:** any place where two drawn edges come within 3px of each other. That covers boxes side by side, boxes stacked, and a framed box flush inside another frame, with lines drawn by borders, spread shadows or resting outlines. "Avoid throughout" means a check that fails, not a one-off sweep.
- **Units:** the rotated axis titles ("CNY", "Token"), dropped when the plot itself is narrow, whatever the screen.
- **Vertically comparable:** charts on the same time axis share one plot width and axis gutters, so a time sits at the same x in each. Hovering one marks that time in all of them. Charts on a different window, or not on a time axis, stay out.

Found (measured):
- **Doubled lines, first pass (31 pages at 1440 and 390px):**
  - The account overview's four tiles doubled every inner edge. goblin.css collapses card grids with negative margins only when every child is a card, and the RPM/TPM wrapper is not.
  - The separator inside every group badge got a full frame. goblin.css frames any class containing `badge-`, and `ag-badge-label` contains it.
  - At phone width on the subscriptions page, a platform tag touched a status pill.
- **Doubled lines, second pass (the new audit on every route):** a card holding only its header stacked the header's rule on the card's bottom edge (`/admin/channels/monitor`). goblin.css clears that rule, but an ag-system.css recolour of every card-header rule overrode it.
- **Detector false positives, fixed in the detector:**
  - content inside a closed `<details>`, which stays laid out under `content-visibility: hidden`;
  - an edge clipped away by a scrolling tab row;
  - Tailwind's transparent `outline-none`;
  - an open dropdown overlapping the page beneath it (edges are compared only within one layer).
- **The shared-controls fixture** (`e2e/controls.html`) loaded `goblin.css` but not `ag-system.css`, so it tested controls the app never shows.
  - Loading the app's stylesheets exposed a real bug: inside a selected group option (an ink row), a rate pill kept the amber warning tint, since ag-system maps `bg-amber-50` to the warning tint.
  - Its buttons also sat a text space (about 3px) apart.
- **Admin dashboard:** Token 使用趋势 spanned the full width while 最近使用 used the 61.8% column, so the same time sat at different x in the two charts.
- **Ops:** the three time charts sat in a 3- and 4-column grid, side by side.

What changed:

| Area | Change | Files |
|---|---|---|
| Rule and guard | DESIGN.md "Touching frames share one line". `e2e/singleRules.ts` finds every doubled edge; `audit()` runs it on every route in both themes at 390 and 1440px, so any new doubled edge fails the suite | `DESIGN.md`, `e2e/singleRules.ts`, `e2e/audit.ts` |
| Fixes | The overview tiles draw one rule (a 1px grid gap over the rule colour). The badge rule skips `.ag-badge-label`, via `:where()` so specificity is unchanged. The subscription header gets a gap. An empty card header keeps its transparent rule | `ag-system.css` §16 and the card-header rules, `goblin.css`, `SubscriptionsView.vue` |
| Selected options and the fixture | A tinted pill inside a selected option drops its fill and takes the row's text. The controls fixture loads the app's stylesheets, and its buttons sit in a 12px row | `ag-system.css` (before §6), `e2e/controls.html`, `e2e/Controls.vue` |
| Grids | About 8% ink (`#ebebeb` light, `#1f1f1f` dark), value axis only. The category axis draws no lines across the plot | `useAgChartPalette.ts`, `utils/chartTheme.ts` |
| Units | Axis unit titles show only on plots 480px or wider. The account trends narrow their shared gutter with them (80 to 48px) | `utils/chartTheme.ts`, `UserDashboardCharts.vue` |
| Linked time charts | Any `[data-ag-time-group]` element links the time charts inside it: equal left and right gutters, a dashed line at the hovered time in every chart, the points at that time lit, and `onTimeGroupLabel` for side lists | `utils/chartTheme.ts` |
| Admin dashboard | Token 使用趋势 takes the same golden section as 最近使用 (chart 61.8%, list 38.2%), and both join one time group. The token list shows range totals per type, with the line's ink and dash, plus the cache hit rate; while either chart is hovered, it shows that time's values | `TokenUsageTrend.vue` (`aside`), `views/admin/DashboardView.vue`, i18n `admin.dashboard.tokenTrend` |
| Ops | Charts on the golden columns. Throughput and errors (the selected range) stack in the wide column as one time group, and come first on phones. Concurrency and the error mix sit beside them; latency, then account switching (its own window), last | `views/admin/ops/OpsDashboard.vue`, `ag-system.css` §14 |

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,731 passed; new tests cover the recessive grid, tight-chart unit titles, linked gutters and hover, and the token list following a hovered time |
| Type check (`vue-tsc --noEmit`) and lint (eslint on the 15 changed files) | clean |
| Browser acceptance, full suite run alone, now auditing doubled edges on every route | 408 passed, 35 skipped, 1 failed: `page.goto` timed out waiting for network idle on light `/legal/terms` (desktop) under load. Those tests alone then passed 8 of 8 (both themes, both widths, twice). The full run before the last two fixes passed every audited route. New test: the admin time charts share one plot width, and a hover in either switches the token list to that time |
| Shared-controls spec (now with the app's stylesheets, auditing open dropdowns, the date picker, tooltip and dialogs) | 28 passed |
| Doubled edges (`border-probe.mjs`, 31 pages at 1440 and 390px) | none |
| Golden audit and choice groups | every font size on the ladder; no wrapped button or segment labels |
| Fork guard | every invariant ok, including the four new ones (doubled-border audit, linked time charts, the admin and ops time groups); frontend guard specs 25 files, 320 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 14. The 1960s Showa palette throughout (2026-12-05)

The owner: "color design should follow https://paletadecolores.org/ja/retro-color-palette.html 's classic 60s showa color from japan throughout".

How it was read: the page (fetched 5 December 2026) has twelve retro palettes and none is labelled Showa or Japan. Its only 1960s palette is **60年代：サイケデリック** ("for music posters and festivals"): cream `#FFF1D6`, orange `#F9A03F`, coral `#E84A5F`, purple `#6A4C93`, teal `#2A9D8F`. On a Japanese page the 1960s are the Showa 60s, so that is the palette used. The page's other 1960s-linked palette, レトロサーフ (`#FFF4E0 #FFB347 #FF6F59 #43AA8B #254441`), was not used. "Throughout" means the paper, the zone inks, the chart series and their tints, not only the accents.

How the palette maps:

| Role | Light (on cream) | Dark (on black) | Why |
|---|---|---|---|
| Paper / ink | cream `#fff1d6` / black | black / cream | The cream is the palette's base; black ink keeps text at 18.8:1, and the owner asked for black lines in §10. *Reversed in §19: paper stays white and black* |
| observe (监控, 用量), series 1 | purple `#6a4c93` | `#8a6cbb` | The strongest mark on cream (6.1:1), for the zones where most charts live |
| apps (应用), series 2 | orange `#f9a03f` | `#dc8227` | |
| connect (接入, 上游), series 3 | teal `#2a9d8f` | `#2a9d8f` | |
| money (钱包, 营收), series 4 | coral `#e84a5f` | `#e84a5f` | |
| warning | mustard `#a37f0c` | `#f5d76e` | Not palette colours: deeper than orange and coral on cream and lighter on black, so a warning never reads as a zone. *Replaced in §18 by the palette's orange* |
| critical | crimson `#b3001b` | `#ffb3a8` | as above. *In §18 the crimson stays (it is the coral's deep step) and dark mode takes the coral swatch* |

Validation (the dataviz validator, computed, not judged):
- **Series order** is purple, orange, teal, coral. Orange and coral are never neighbours.
- **Light, exact palette hexes:** every check passes. The only warning is contrast on cream: orange 1.86:1, teal 2.98:1. Every chart already has the relief this requires: legends, dash patterns, direct labels and data tables. Worst adjacent CVD ΔE 8.9 (deutan, teal and coral); normal-vision ΔE ≥ 20.2 for every pair.
- **Dark:** teal and coral stay exact. Purple is lighter and orange deeper, so all four sit in the dark lightness band (OKLCH L 0.48–0.70). Every check passes, all four ≥ 3:1 on black.
- **Earlier dark steps that failed:** `#F9A03F` and `#F29A38` were too light for the band. A deeper orange next to coral fell below the normal-vision floor (ΔE 14.3), which is why the order changed.
- **Zones and signals:** zone-to-signal OKLab ΔE ≥ 15.5 in light and ≥ 16.9 in dark. The first dark critical red, `#ff4d4f`, was ΔE 5.0 from coral and was replaced.
- **Text:** ink-2 8.8:1 and ink-3 5.2:1 on cream (9.6 and 6.3 in dark); every signal text colour is ≥ 6:1 on paper and on its soft tint.

What changed: the colour tokens in `goblin.css` (paper and ink) and `ag-system.css` §1 (zones, tints, paper 2, signals, series order), the chart palette fallbacks in `useAgChartPalette.ts`, the zone comment in `navigation/zones.ts`, DESIGN.md (front matter, Overview, Colors, Data), the arcade maze's light colour (`features/arcade/board.ts`, `ArcadeGame.vue`: cream instead of white, the maze stays black), and the colour assertions in three unit specs and three browser specs. QR-code tiles stay white so phones scan them reliably.

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,731 passed |
| Type check and lint (the changed files) | clean |
| Browser acceptance, full suite run alone (every route in light and dark, axe text contrast at 390 and 1440px) | 405 passed, 35 skipped, 4 failed: the arcade Play button still had a hard-coded white. With the arcade's light colour changed to cream, the arcade spec passed 6 of 6. No route failed text contrast in either theme |
| Shared-controls spec (app stylesheets, doubled-edge audit) | 28 passed |
| Fork guard | every invariant ok, including "paper is the cream of the 1960s Showa palette" and "zone inks are the Showa palette accents"; frontend guard specs 25 files, 320 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 15. Empty states that keep the golden fill (2026-12-05)

The owner: "The display when there is no data in the operational monitor or any other screen [is] too empty and this breaks our rule of the golden ratio as well. Please fix it consistently by a redesign."

What was there:
- **Shared `EmptyState`:** an 80px grey rounded icon tile and a line of text, centred in whatever space the box had.
- **About 25 components:** their own "暂无数据" line centred in an empty box: the chart cards, the multi-user and token trends, payment charts, tables, and the ops concurrency card, logs and alerts.
- **Some panels:** goblin's `.ag-empty`, a dashed frame. In this system a dashed outline means "unknown".
- **Side effect:** a box with no data read as a blank hole, mostly empty cream with a small grey line.

The design (DESIGN.md "Empty states", `ag-system.css` §17):
- **Shape, not blank space.** A box with no data keeps its populated height and faintly shows the shape of what belongs there:
  - **plot** (charts): four 10% rules and an ink baseline, the chart at rest;
  - **rows** (tables, lists): rules every 50px.
- **The message, on golden proportions.** It sits on paper in the middle of that field and takes at most 61.8% of the width:
  - a 39px framed mark (a chart for plots, an inbox for rows);
  - the title (19px), a caption, and one action when there is something to do.
  - In a chart card the message is about 61.8% of the box's height, and the field fills the rest.
  - `compact` drops the mark in boxes under about 10rem.
- **One component:** `EmptyState.vue` gains `shape` and `compact`, and every no-data box above now uses it. Its `message` prop, accepted but never shown before, now becomes the title. It tolerates an isolated mount without i18n.
- **Old panels:** `.ag-empty` panels with their own content (the Connections page) take the same look without new markup: no dashed frame, ruled rows at the sides, content on a paper band in the middle 61.8%. The channel views' empties, which mix text and links, moved to the component.
- **Deliberately unchanged:** a one-line empty row inside a populated table (an expanded breakdown) stays a caption.

Files:
- `common/EmptyState.vue`, `common/DataTable.vue`;
- the charts (`ModelDistributionChart`, `GroupDistributionChart`, `EndpointDistributionChart`, `TokenUsageTrend`), `AdminUserTrendPanel`, `UserDashboardCharts`, `UserDashboardConsistency`, `UserDashboardKeyDrilldown`;
- the payment charts and `AdminPaymentDashboardView`, `UserTokenRanking`, both `AccountStatsModal`s;
- the ops charts and cards (`OpsConcurrencyCard`, `OpsSystemLogTable`, `OpsAlertEventsCard`, `OpsAlertRulesCard`, `OpsRequestDetailsModal`, `OpsRuntimeSettingsCard`, `OpsErrorDetailModal`, the jobs dialog in `OpsDashboardHeader`);
- `MonitorTrendChart`, `ConfiguredChannels`, `AvailableChannelsView`, and `ag-system.css` §17.

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,731 passed |
| Type check and lint (the changed files) | clean |
| Browser acceptance, full suite run alone (every route in light and dark at 390 and 1440px: axe text contrast and the doubled-edge audit) | 409 passed, 35 skipped, 0 failed |
| Shared-controls spec | 28 passed |
| Fork guard | every invariant ok, including "empty boxes keep their height and show the shape of their data"; frontend guard specs 25 files, 320 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 16. A health bar and ops figures you can read (2026-12-05)

The owner asked for two changes. First, the square health status should become "the color reflective health bar from 0 to 100 that can reflect clearly the status horizontally instead of reading a small square or a circle", together with "the related parameter of the life status". Second, "everything is way too small and gives too much blank space everywhere, like TTFT or SLA P95, P90, etc."

What was there (`OpsDashboardHeader.vue`):
- **Health:** the score at 30px inside a 100px square frame (a dashed SVG path), with "健康状况 / 风险" in 12px under it and live traffic beside it in small type.
- **Metric cards:** six cards in three equal columns. Each had a 30px figure, then 12–13px "P95: 22400 ms" rows that used about a quarter of the card's width. The error cards ended in blank space.
- **System tiles:** six tiles (CPU, memory, database, Redis, goroutines, jobs), each an 18px value with a 10–12px note.

Reading of "related parameters": the state word next to the score, and the readings behind the score's infrastructure part (storage, compute and jobs, as the backend weights them). Both now use the same kind of bar.

The design (DESIGN.md "Meters and readings", `ag-system.css` §18, new `OpsMeter.vue`):
- **One bar for every reading.** A framed track, the fill, optional tinted zones, ticks at thresholds and scale labels. It is a `role="meter"` with the value as text, or hidden when it sits beside a printed value.
- **Health band.** The score at 50px "/ 100" and a state chip (icon and word).
  - A 24px bar from 0 to 100 fills in the state colour. Its track shows where each state begins: pale crimson to 60, pale mustard to 90, pale green to 100, with ticks at 60 and 90. These are the bands the backend and the diagnosis already use.
  - While idle the bar stays empty instead of claiming 100.
  - Beside it (38.2%) are the first three diagnosis findings with their impact and suggested action, and a count of the rest. The full diagnosis still opens below.
- **Golden columns.** The band, the cards and the system rows share the ops charts' 61.8 / 38.2 column line from 1280px.
  - Rows: requests | live traffic, duration | SLA, TTFT | request errors, output speed | upstream errors.
  - The wide column holds volume and speed: three percentile ladders whose bars start and end on the same lines. The narrow column holds live traffic and reliability: three gauges of one length.
  - Below 1280px the cards stack in one column in the same order. A card narrower than 600px shows four figures two by two.
- **Bigger type.** Figures 39px (was 30px), card titles 15px (was 12px), ruled figures 24–31px, ladder values 15px. Every size is on the golden ladder (the spacing audit confirms it at 1440 and 390px).
- **Gauges** (SLA, request errors, upstream errors). Each reading sits on its own scale with the configured threshold as a labelled tick.
  - SLA starts at the highest of 99.9, 99, 95 or 90 that keeps both the reading and the target on the scale.
  - Error rates run to twice the limit, so the limit sits in the middle until the rate passes it.
  - The fill follows the existing threshold rules (good, warning, alert), with a state chip when a reading is near or past its threshold. Without a configured threshold a gauge stays neutral rather than claiming "good".
- **Ladders** (request duration, TTFT, per-request output speed). P50, P90, P95 and P99 bars on one scale (output speed: P5, P10, P50, Avg), in the first series ink.
  - TTFT rows near or past the configured limit take the warning or alert colour. The limit shows as a tick when it is within reach of the tail; the scale then runs a tenth past it.
  - The average and maximum go in a caption. The gateway's own share of TTFT sits beside the figure, so the TTFT card is as tall as the other ladders.
- **Live traffic.** A small table: QPS and TPS against now (24px), peak and average (19px). The window switch is a segmented control that fills the rest of the head, or the whole card when it wraps.
- **System rows.** One list of bars on one start line, with warning and alert ticks (80/95, 85/95, 70/90, 8,000/15,000), the reading (with an icon past a line) and the detail in the narrow column. The jobs row keeps its detail button.
- **Colour** *(the green was replaced by the palette's teal in §18)*. A new `--ag-good` (light #2f7a3a: 4.74:1 on cream, ΔE 15.4 from the mustard, 28.2 from the crimson; dark #8fbf4f: 9.7:1 on black, ΔE 16.2 from the dark mustard, 21.0 from the dark red) and `--ag-good-soft`.
  - Used only for the healthy end of meters and the healthy chip's icon. Text stays in the text inks.
  - This narrows the "ok stays ink" decision (§6, question 2, taken in §8). OK text and badges stay ink, but meters show good in green so the bar reflects its state at a glance, as asked.
  - §3 kept "ok" out of green partly because green sits close to the teal zone ink. This green is ΔE 13.5 from teal on cream, below the 15 floor for neighbours. It stays confined to meters, where it never sits beside a teal mark, and on the ops page teal appears only as the charts' third series.
  - Green and crimson are close for deuteranopes (ΔE about 4), so every state also has an icon and a word, or a position against ticks.
- **Numbers.** Thousands separators (61,300 ms); rates of 100 or more drop the decimal; "—" for a missing value; labels that now sit above their value lose their trailing colon.

Files:
- `views/admin/ops/components/OpsMeter.vue` (new), `OpsDashboardHeader.vue` and its spec;
- `ag-system.css` §1 (tokens) and §18;
- `goblin.css`: the ring, score column and output-speed rules, now unused, removed;
- zh and en `admin/ops.ts` (`healthMeter`, `metricGauge`, `systemDown`, `successCount`);
- `tools/fork-guard.sh`: "the ops health score is a 0-100 bar read across" and "the healthy end of the ops meters has its own colour".

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 450 files) | 3,739 passed, including new tests for the health bar (ticks, tones, idle), the gauges (scales, ticks, neutral without a threshold), the ladders and the system rows |
| Type check and lint (the changed files) | clean |
| Browser acceptance, full suite run alone (every route in light and dark at 390 and 1440px: axe text contrast and the doubled-edge audit) | 409 passed, 35 skipped, 0 failed |
| Shared-controls spec | 28 passed |
| Doubled-border probe (review pages, ops included, 1440 and 390px) | none |
| Spacing audit (25 pages, 1440 and 390px) | every font size on the golden ladder; no wrapped button labels |
| Ops geometry at 1280, 1440 and 1920px | band, cards and system rows on one column line (within 0.5px); ladder bars on one start and end line; the three gauges one length; row heights equal; no horizontal scroll |
| Fork guard | every invariant ok, including the two new ones; frontend guard specs 25 files, 328 tests passed. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 17. No highlight hides what it highlights (2026-12-05)

The owner: "before you ship anything make sure that every toggle, every highlight doesn't give previously existent arrows such as information completely white out or black out because of the opposite contrast issue".

Why it can happen here: `goblin.css` resets every `bg-` utility to paper and makes children inherit their colour, and inverted surfaces (primary buttons, selected choices, tooltips) swap paper and ink. A child that keeps a colour of its own can end up the same colour as what is behind it. That colour might be a zone ink, an opacity utility, or the paper from the reset. axe checks text at rest; nothing checked icons, drawn arrows, ticks, or the hovered and opened states.

The check (`frontend/e2e/glyphContrast.ts`) compares every visible glyph with what is actually painted behind it:
- **What counts as a glyph:** text, icons (SVGs up to 48px), arrows and checks drawn by `::before` / `::after`, and small marks (ticks, dots, knobs).
- **How the backdrop is found:** by hit-testing, so layers that overlap without nesting count, such as a tick over a meter's fill or an icon on a selected segment. The page scrolls in steps so every glyph is measured in view.
- **Minimum contrast:**
  - text 4.5:1 (3:1 when large);
  - icons, arrows and thin marks 3:1;
  - small solid marks, series keys and anything disabled 1.5:1, since they may be faint but never gone.
- **Exempt:** logotypes (`data-logotype`). A backdrop with an image or gradient is unknown and skipped.

Where it runs:
- `audit()`, the existing route audit: every route in light and dark at 390 and 1440px.
- `e2e/highlight-contrast.spec.ts`: 11 busy pages in both themes at 1440px. It puts the pointer on every control in turn, checking the control and any tooltip or menu it opens, then opens every dropdown and hovers its options. Reintroducing the zone-coloured active icon makes it fail (checked).
- `docs-local/redesign-review/glyph-probe.mjs`: the 31 review pages, plus the ops page with full readings in three states. It covers rest at both widths, the hover sweep, dropdowns and the command palette.

The first full pass found 118 problems, 19 of them distinct; the route audit added the setup wizard's. Fixed:
- **Meter ticks over the fill:** cream on mustard, salmon and green in dark mode (1.27–1.93:1), black on crimson in light mode (2.93:1). A tick over the fill now takes the paper colour (4.9–14.8:1).
- **Thin separators drawn with a grey utility background:** the ops and channel-status toolbar dividers, the setup and add-account wizard step connectors, and the sign-in "或" rules. They were paper on paper (1:1) and now take the rule colour; only empty elements, so a thin track with a fill inside is untouched.
- **Help tooltips opened by click:** the close × was a paper icon on a paper button in both themes (1:1). Children of tooltips, and of every inverted surface, now keep the surface's fill. Badges, status dots and switch knobs keep theirs.
- **Current row in the sidebar and the command palette:** the page icon took the zone ink on that zone's tint (orange 1.72:1, coral 2.93:1, teal 2.63:1). The icon now stays ink (16.3–17.4:1), and the zone shows in the bar and the tint. DESIGN.md and §4 of this record described the zone-ink icon; DESIGN.md is updated.
- **Faded icons:** the keys table's change-group chevron (2.40:1 light, 2.79:1 dark) and a swap arrow in the admin users group menu. Icons never rest faded; hover-only icons start at `opacity-0` and keep that behaviour.

Left as they are:
- **The brand cursor "_":** it takes the zone colour as part of the logotype.
- **The token list's series keys:** the palette's orange and teal, named by the label beside them; they are identity marks like the zone squares.
- **Status dots on the subscriptions page:** reported by the first pass, but they were visible all along as goblin's ink rings. The check now counts a mark's outline as well as its fill.

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Probe, final full pass (34 page variants, both themes; rest at 1440 and 390px, 2,976 controls hovered, every dropdown, the palette) | 0 findings |
| Browser acceptance, full suite (the glyph check now in every route audit; the new hover and dropdown spec) | 431 passed, 57 skipped (22 of them the new spec on the phone project, which has no hover), 0 failed |
| Shared-controls spec (every shared control in every state, with the glyph check) | 28 passed |
| Frontend unit tests (vitest, all 451 files) | 3,742 passed, including `OpsMeter.spec.ts` (a tick over the fill is marked) |
| Type check and lint (the changed files; the new e2e files type-check on their own) | clean |
| Fork guard | every invariant ok, including "every audited route fails on a glyph that vanishes into what is behind it", "hovered and opened controls keep their arrows, icons and text" and "a meter tick over the fill takes the paper colour"; frontend guard specs 25 files, 328 tests. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |

## 18. The guide's own colours for signals, and no axis titles (2026-12-05)

The owner answered the three open questions from §16 and §17:
- "Is 60年代：サイケデリック the Showa palette you meant?" "yes". The palette in §14 is confirmed.
- "Did 'related parameters' mean the system readings?" "轴标题 in diagrams, if you mean the part i was talking about diagrams. those are taking too much space". The axis titles in charts take too much room.
- "Is green acceptable on the ops bars?" "see japanese color guide again".

**What the guide says (fetched again on 5 December 2026).** The 60s palette is exactly five swatches: `#FFF1D6 #F9A03F #E84A5F #6A4C93 #2A9D8F`. None of them is green. The guide has greens only in other eras' palettes: avocado `#A3A847` in アボカドとマスタード, `#43AA8B` in レトロサーフ, `#00E436` in クラシックゲーム, `#05FFA1` in ヴェイパーウェイヴ. Its FAQ files mustard under the 70s ("70年代はオレンジ、マスタード、ブラウン"), and its advice section says "時代を混ぜると印象がぼやけがちです" (mixing eras tends to blur the impression). The guide says nothing about status colours. So the leaf green and the mustard warning were both outside the guide. The crimson was already close to the coral's deep step (OKLCH hue 25° against the coral's 17°).

**Decision: every signal is a step of a 60s swatch.**

Final values, on the white paper of §19 (they were first worked out on the cream and moved with the paper):

| Signal | White (light) | Black (dark) | Source |
|---|---|---|---|
| good (meters only) | `#21978a` fill 3.6:1, icon `#017469` 5.7:1, soft `#ddefed` | `#2a9d8f` (the swatch) 6.3:1, soft `#09231f` | teal |
| warning | `#c97704` fill 3.4:1, text `#975904` 5.6:1, soft `#feeedc` | `#f9a03f` (the swatch) 10.1:1, soft `#37230e` | orange |
| critical | `#b3001b` fill 7.2:1, text `#9c0018` 8.7:1, soft `#fbe2e5`, label on fill white | `#e84a5f` (the swatch) 5.6:1, text `#ff6575` 7.4:1, soft `#331015` | coral |

- On white the orange is too light for a fill to hold 3:1 (2.07:1), and the teal only just clears it (3.32:1) but falls under 3:1 against its own soft band. Both are deepened in OKLCH, keeping hue and chroma, until a fill holds 3.4:1 on white and 3:1 against its soft band. Mixing with black instead turned the orange brown.
- On black the swatches work as printed. Only the coral's text step is lightened, to 7.4:1.
- Separation, from the dataviz validator: on white every pair is ΔE ≥ 20.3, and ≥ 12.8 under protan and deutan simulation. On black every pair is ≥ 20.2, and ≥ 8.9 under simulation.
- On white the coral swatch would itself hold 3.77:1. It still isn't used for critical, because it sits 14.2 from the deep orange for full colour vision, below the floor of 15, and 6.3 under deutan simulation. The set it replaces failed: leaf green and crimson were 4.1 apart for deuteranopes. On black, salmon and mustard were 13.2 apart even for full colour vision, below the floor of 15. Keeping the salmon beside the new orange would have failed the same way (10.9), which is why dark critical moved to the coral.
- The validator's lightness band is for chart series and does not apply here. On black the orange sits above it.
- **Trade-off.** Signals now share hues with the apps (orange), money (coral) and connect (teal) zones. In light mode they differ by step: the zones are the swatches and the signals their deep steps (the teal only slightly). In dark mode warning and good are the zone colours. This was already true of critical and the money zone, which share the coral. What separates them is placement: a signal always comes with its icon and word on the thing that needs attention, and zone inks only mark navigation.
- "OK stays ink" holds: teal fills only the healthy end of a judged meter and colours the healthy chip's icon (`--ag-good-ink`, new).

**Decision: no axis titles.** §13 dropped the rotated unit titles only on plots narrower than 480px. Now `utils/chartTheme.ts` turns off every axis title on every chart at every width. The unit moves somewhere that costs no room:
- **the ticks:** the account spend trend now reads `¥7`, `¥5.6` …; the revenue chart's ticks read `¥2,400` when one currency is plotted; the monitor's `%` and `ms` were already there;
- **the heading:** "Token 使用趋势";
- **the legend:** "错误率（左轴 %）", "首 Token P50（右轴）".

Effects:
- The account trends' shared gutter is now a fixed 56px, so both plots keep one start line. Each plot gains 24px (531 to 555px at 1440).
- The revenue chart still has two y axes, as before (an upstream chart). With the titles gone, the `¥` ticks tell the money axis from the plain order counts on the right.
- `comparisonScales()` no longer takes a unit.
- `TIGHT_CHART_WIDTH` is gone.

**Files:** `ag-system.css` §1 (signal tokens, new `--ag-good-ink`) and §18 (the healthy chip's icon); `useAgChartPalette.ts` (fallbacks); `utils/chartTheme.ts`, `components/charts/trendComparison.ts`, `TokenUsageTrend.vue`, `components/user/dashboard/UserDashboardCharts.vue`, `components/admin/payment/DailyRevenueChart.vue`; the specs `chartTheme.spec.ts`, `trendComparison.spec.ts` and `UserDashboardCharts.spec.ts`; DESIGN.md (front matter tokens, Overview, Signals, Data, Meters, Don't); CUSTOMIZATIONS.md; three new fork-guard invariants.

## 19. Paper stays white and black (2026-12-05)

The owner: "the basic background color however should stay either black or white, you previously changed to yellow or black, which misunderstood the color guide".

What went wrong: §14 read the guide's first swatch, the cream `#FFF1D6`, as the paper and made it the dark-mode ink too. Every page, card and inverted surface (primary buttons, selected choices, tooltips) became cream in light mode, and cream on black in dark mode. The guide's palettes list a light base swatch first, but that doesn't make it a background. The owner wants only the accents.

What changed:
- **Paper and ink:** white `#ffffff` and black, swapped in dark mode (`goblin.css`), so every inverted surface is black or white again.
- **Derived greys:** ink 2 and 3 are shares of the ink, so they come out neutral by themselves: `#474747` (9.3:1) and `#6b6b6b` (5.3:1), `#b8b8b8` and `#949494` on black. Rule soft is `#d1d1d1` / `#2e2e2e`. Paper 2 and the grid go back to their pre-§14 values: `#f5f5f5` / `#0f0f0f` and `#ebebeb` / `#1f1f1f`.
- **Zone tints:** 12% of each accent over white: `#e5f3f2`, `#edeaf2`, `#fef4e8`, `#fce9ec`. Ink on any tint is ≥ 17.7:1. Dark tints were already over black and are unchanged.
- **Signals:** recomputed against white (the table in §18). Critical's label on fill is white.
- **Zone inks and series:** unchanged. On white the validator passes the series: worst CVD ΔE 8.9 (deutan, teal and coral) and normal-vision ΔE ≥ 20.2 for every pair. Its one warning is the orange's contrast (2.07:1), relieved by legends, dashes and tables as before. Teal now clears 3:1 (3.32:1).
- **Arcade maze:** white again, like the paper.
- **Tests and guard:** the chart palette fallbacks, the colour assertions in `chartTheme.spec.ts`, `portal-themes.spec.ts`, `portal-controls.spec.ts` and `arcade-rankings.spec.ts`, and the fork-guard invariant (now "paper stays white; the Showa palette supplies accents only").
- **Docs:** DESIGN.md says so in the front matter, Overview and Colors, with a new "Don't tint the background".

Verification of §18 and §19 together (final code, white paper; Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 451 files) | 3,742 passed |
| Type check and lint (the changed files) | clean |
| Browser acceptance, full suite (every route in light and dark at 390 and 1440px: axe contrast, doubled edges, the glyph check; the hover and dropdown spec) | 431 passed, 57 skipped, 0 failed |
| Shared-controls spec | 28 passed |
| Glyph probe, full pass (34 page variants including the ops page in its good, warning and critical states, both themes; rest at 1440 and 390px, 2,976 controls hovered, every dropdown, the palette) | 0 findings |
| Fork guard | every invariant ok, including the four new or changed ones: paper stays white, the meters' teal, the deepened orange, and no axis titles. Frontend guard specs: 25 files, 328 tests. The Go step cannot run on this PC (no Go toolchain); the backend is unchanged |
| Plot width | the account page's two trends gained 24px each at 1440px (531 to 555px); the revenue and monitor charts lost the title columns on both sides |

## 20. A refresh button that says so, and a top bar without boxes (2026-12-05)

The owner: "Finally, I want you to redesign the refresh button and also in the top bar I'm not too sure if you really need those boxes and then after you make these changes give me an interactive HTML to test it before shipping".

**Refresh button.** Before, the product had three refresh designs:
- the account page's square framed icon, set apart in the corner of the refresh card;
- the ops toolbar's grey icon, which read as disabled;
- the admin chart toolbar's framed square.

None of them said what it does, and the countdown sat apart from the button. One component, `components/common/RefreshButton.vue`, now serves the account page, its plans card, the admin chart toolbar and the ops toolbar:
- **Look:** the word 刷新 beside its icon, with no frame. Hover takes the inset outline every control uses; focus takes the 2px outline.
- **Loading:** the icon turns (not under reduced motion), the word reads 刷新中 and `aria-busy` is set. Nothing fades, which follows §17.
- **Automatic refresh:** a 2px ink line under the word runs down to the next refresh, `--ag-refresh-left` being the share of the interval left. It disappears while the page is hidden or the interval is off. The seconds stay in the caption or status beside it ("29秒后刷新", "剩余 29s"), so the browser tests that read those still apply. The title names them as well ("刷新（29秒后自动刷新）").
- **Disabled:** only where a second click would duplicate the load (ops, plans, admin charts). The account page keeps its queue of one more refresh, so its button stays pressable while loading. Hover shows nothing on a disabled button.
- **Left alone:** upstream list pages keep their framed 刷新 buttons, which match the toolbars they sit in. The monitor's auto-refresh dropdown is a setting, not a refresh button.

**Top bar.** Before, three things were framed: the search box, the Ctrl K hint nested inside it, and the plan summary. The cash sat unframed behind a full-height rule. Now:
- **Tools:** search is its icon with "Ctrl K" as a muted caption; notices, currency and language are bare icons and words. `.ag-header-action` loses its frame (goblin's `border-color` rule had been painting even its "transparent" border), and the framed variant is gone.
- **Readouts:** the plan and the cash are two-line readouts, a 12px caption over a 15px figure. The plan's caption carries the extra-plans count. The cash's caption carries 冻结金额, and the duplicate card icon is gone, since the currency button beside it uses the same icon.
- **Divider:** one 1px ink rule, 24px tall, parts the tools from the account. It is the ink colour because a hairline mark needs 3:1 under §17.
- **Phones:** below 640px both readout lines drop to the 12px floor, the extra-plans note moves to the popover, and the plan readout narrows to 40vw. The logo, both readouts and the avatar then stay on one row; the first try wrapped them and cut the cash to "¥700….".
- **Kept:** the avatar, the one filled tile, still opens the account menu.

**Test bench.** `docs-local/redesign-review/top-bar-test-bench.html`, one self-contained file of about 2.6MB that opens offline:
- **What it holds:** the app's compiled CSS and markup, captured from the before and after review builds. Each page is the real sidebar, header and only the cards under test, rendered in a frame at a true screen width (1440, 1280, 1024 or 390), so the breakpoints behave as in the app.
- **What it simulates:** the plan popover, the account and language menus, refresh and its loading, the intervals and countdown, a hidden page, slow refresh and ops auto refresh. It has three pages (用量与余额, 运维监控, 仪表盘), both themes and a before/after switch.
- **Fonts:** only the 17 Noto Sans SC slices its text needs, plus Jost.
- **Rebuild it:** `node bench-capture.mjs`, then `node bench-build.mjs` (scripts beside it). `bench-test.mjs` drives it through 28 checks.

Two fixes came out of the checks:
- **The button's name.** It first carried the seconds ("Refresh (auto refresh in 29s)"). Fourteen browser tests that look for a button named exactly "Refresh" failed, and a screen reader would have heard a new name every second. The name is now the visible word (刷新, or 刷新中 while loading), and the seconds sit only in the tooltip.
- **The divider's spacing.** Its first margins left 14px either side, off the ladder. It now stands 15px clear.

Verification (final code, Windows, local synthetic data):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 452 files) | 3,746 passed, including the new `RefreshButton.spec.ts` (states, the line's share, the tooltip, the stable name, the pass-through `disabled`) |
| Type check and lint (the changed files) | clean |
| Browser acceptance, full suite | 430 passed, 57 skipped, 1 failed: the hover test on /keys (light) timed out waiting for the page to load, before any check ran. Run again on its own, both /keys hover tests passed. The earlier run's ops timeout was the same kind |
| Shared-controls spec | 28 passed |
| Glyph probe | full pass (2,976 controls hovered, both themes) 0 findings before the two fixes; rest-only pass after them 0 findings |
| Spacing audit (after, 25 pages at 1440 and 390px) | every font size on the golden ladder; header actions 39px with 9px gaps and 15px either side of the rule; no wrapped button labels |
| Fork guard | every invariant ok, including five new ones (the shared button and its three uses, the boxless header); frontend guard specs 26 files, 332 tests. The Go step cannot run on this PC (no Go toolchain) |
| Test bench (`bench-test.mjs`) | 28 of 28 checks: refresh, loading, the line running down, intervals, hidden page, plans card, admin toolbar, ops auto refresh, the plan popover and account menu, theme, phone width, the before version; no page errors |

## 21. The account page's own analysis, and a health band you can read (2026-12-05)

The owner, 5 December:
- "in our usage and balance, it seems that you have gotten rid of a lot of diagram and key information that would have benefited our user to see directly which API key and how much are they using, their own balance and their own analysis. Not only should we not get rid of that, but also we should boost that so that users have more velocity to twist those and then understand how they can better manage their own currency or balances."
- "the health status in the operational monitor is a little bit too blank … we should not just have the blank space underneath the health bar … and also it's not entirely clear which is the concrete non-opacity actual state and which is the part that is empty and to be loaded."
- Also: a message from another agent about an updated feature will follow, to be reflected in the design.

**What had been removed: nothing.** The current 用量与余额 page against the build from before the redesign (`before-dist`):
- **Still there:** every section of the original. Balance, plans, the range figures, the 30-day summary, platforms, the spend and token trends, models, groups, the API key table, stability, current activity and recent errors.
- **Moved, not lost:** 当前速率 (RPM, TPM) into the overview's live figures, and Token构成 into 所选范围.
- **Where the impression came from:** most likely the test bench of §20. Its 用量与余额 view showed only the cards under test (the control row and the plans card), and read like a stripped page. The bench now shows whole pages.

**Boost: the user's own money analysis.**
- **How long your balance lasts** (`UserDashboardRunway.vue`, in the balance card):
  - The balance divided by a daily pace the user picks: the selected range's average, the last 30 days, or today.
  - It shows the days left and the date the balance runs out, on a bar from 0 to 90 days. Lines sit at a week and a month: under a week fills in the alert colour, under a month in warning, longer in good.
  - The pace is remembered on the device. A note says the estimate uses actual spend, which includes subscription allowance.
- **Where the money goes** (`UserDashboardSpendExplorer.vue`, after the selected range):
  - One ranked list, split by key, model or group, and measured by spend, calls or tokens.
  - Each row shows a share bar, the share, the figure and cost per call. Models and groups also show what the account price saved against the standard price.
  - The head totals what was paid, the standard price and the saving (25% in the fixtures).
  - Rows past eight fold into one. A key opens its details below the key list, and the page scrolls to them.
  - It uses data the page already loads (key activity, models, groups, range stats). No new request.

**The health band.**
- **The bar holds only the reading.** The pale state ranges used to fill the track behind the score, so the empty part looked half-loaded. They now sit in a strip under the track (`OpsMeter.vue`): a 3px line per state, with the range the score is in 7px tall. The track is a solid fill, then plain paper.
- **Under the bar, what the score is made of** (得分构成):
  - The backend's own formula (`service/ops_health_score.go`), recomputed from the readings on the page: request errors 35%, first-token latency 35%, storage 12%, CPU and memory 9%, background jobs 9%.
  - Each part shows its weight, its 0–100 bar in the state colour, its score and the reading behind it.
  - With readings consistent with a score of 79, the parts are 78, 81, 100, 80 and 50, and weighted they give 79.
  - Idle traffic has no score, so a line says so.
- **Beside it,** up to four findings (was three). When fewer than three need attention, 离阈值最近 lists the readings nearest their configured limits, as the share of the way there. SLA counts the share of its error budget used.
- The two columns of the band now end within about 80px of each other in every state.

## 22. PR 52's CC Switch import and account notices, in this design (2026-12-05)

The owner, 5 December: "Later you will receive a message from another agent about some updated feature that you need to also reflect in our design." The message was PR 52 ("Add verified CC Switch imports and personal usage notices", head `703267535`, every check passed). It came with a design handoff (`artifacts/ag-service-delivery-20261204/ui-designer-handoff-20261205.md`):
- Design the API key page's import entry, the import dialog, and the account notices on 用量与余额 and 我的订阅.
- Cover desktop and phone, light and dark, and every state.
- Reuse its logic and wording, and keep its seven boundaries.

**How it came in.**
- **Source:** PR 52's diff from GitHub (`gh pr diff 52`, identical to head `703267535`), applied to this worktree, uncommitted. PR 52's own checkout was not touched.
- **Left out:** its vue-i18n 11.4.16 → 11.4.25 security bump (`package.json`, `pnpm-lock.yaml`). Installing it here would change the `node_modules` this worktree shares with the main checkout. It arrives when PR 52 merges.
- **Merged by hand:** `UserDashboardStats.vue` (the notices sit right after the overview, where PR 52 puts them) and `views/user/DashboardView.vue` (PR 52's threshold and dismissal lines, identical to the PR).
- **Unchanged:** both components' scripts, apart from the icon and refresh-button imports. Only their templates were redrawn, with styles in `ag-system.css` §20.

**The design** (rules in DESIGN.md, "Import into CC Switch" and "Account notices"):
- **Entry:** 导入到 CCS names its key in its label and tooltip; closing the dialog returns focus to it.
- **Dialog:** the key named and masked at the top, then four numbered steps in the order they decide each other: 目标应用, 地区／线路, the key's 默认模型, and 导入预览. The preview is a ruled list of what will be handed over; until it is complete it is a dashed frame.
- **Scope notes:** what Claude Desktop or a composite group cannot do sits behind a 3px ink rule, in body type.
- **Notices:** one row per notice, each with a title and its signal on the icon, then 充值 first.

**What changed from PR 52's own layout, and why.**
- **The failure moved to the footer.** PR 52's alert closed the scrolling body. On a phone it sat below the fold while 打开 CC Switch showed greyed out, with no reason in view, and the handoff says a design must not hide why a control is disabled. It now sits right above that button, and `e2e/service-delivery-layout.spec.ts` checks it stays in view at 390px.
- **One message for a missing route.** 无线路 said the same sentence twice, under the route and in the alert. It now says it once.
- **The roles are in the preview.** The Claude roles chosen are handed over with the import, but PR 52's preview left them out. They are now listed, for Claude Code only. Desktop takes no roles, and its rows disappear.
- **Every notice row has a title.** The pools-and-fallback notice gained one (额度池与余额兜底).
- **New wording, factual only:** `ccSwitchImport.previewPending`, `previewProtocol`, `previewEndpoint` and `previewRole`, and `serviceNotices.policyTitle`, in Chinese and English.

**The seven boundaries, kept.**

| Boundary (handoff) | How the design keeps it |
|---|---|
| 1. Imports rest on real permission | PR 52's checks and its recheck before the handoff are unchanged. 刷新模型 stays available, and the reason for a disabled import stays in view. |
| 2. The key stays masked; no deep link in the preview | The key line shows only the masked key. The preview lists the application, protocol, endpoint and models. The unit and browser specs check that the full key never appears in the dialog. |
| 3. Claude Code and Desktop are separate targets | They are separate choices. Desktop's limits are ruled apart, and roles appear only for Claude Code. |
| 4. Composite groups import Codex only | Codex is the only app offered, with its note ruled apart. |
| 5. Notices do not change billing | The notices only display PR 52's state. Each plan's allowance stays its own, and stale or unknown data sits in the dashed frame. |
| 6. Available and frozen funds | They are listed on separate lines, with no double deduction (PR 52's rule). |
| 7. A wallet charge is not proof of fallback | It is shown as information, with PR 52's note, never as a fallback. |

**Product and backend suggestions** (not in this design; the handoff asks for them to be listed apart):
- **Record why a wallet charge happened.** A usage row could say whether it was a subscription fallback or a wallet-only request. Then 近期钱包扣款 could say "fallback" when that is true, instead of only "a charge". Today the ledger has no such field, so the notice rightly claims nothing.
- **A wallet-only daily spend series.** It would let the balance runway (§21) count only wallet money. Today it estimates from actual spend, which includes subscription allowance, and its note says so.

**Not verified here** (the handoff's own limit):
- A real CC Switch or Desktop install and its protocol handler.
- The import confirmation and a Desktop restart.
- Real streaming through the chosen route.

The browser checks use synthetic data and capture the hand-off link.

Found by the checks and fixed:
- **The bench's capture missed the profile.** The profile requests carry `?timezone=…`, so the capture's patterns now end in `*`.
- **The bench's scrolling.** Opening a key's details also scrolled the bench page, sliding the sticky controls over the app screen, where they caught the click meant for the ops toolbar's 刷新. The bench now scrolls inside the app screen only, and scales the screen to fit under its controls.

Verification of §21 and §22 together (final code, Windows, local synthetic data). From the PR 52 integration on, every heavy job ran through `scripts/video/tools/safe_run.py`, as `DEV-FOLDER.md` requires, with no hardware-error events. The earlier runs of this round were not wrapped.

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 459 files) | 3,803 passed. This includes PR 52's specs (import dialog, `ccswitchImport`, `serviceNotices`, both notice specs), the two new layout specs, and the runway and explorer specs. |
| Type check, lint (143 changed files), production build | clean |
| Browser acceptance, full suite (506) | 448 passed, 57 skipped, 1 failed: `dark /subscription` timed out loading, before its checks, while the bench capture ran beside it. Run again on their own, the subscription theme checks passed 12 of 12. |
| PR 52's browser spec and the new layout spec | PR 52's ten cases passed in the full suite. The layout spec (12 cases, phone and desktop, light and dark) checks the entry's name, focus returning to it, and the failure in view at 390px. It also audits the open dialog, its failure and the notices: text contrast, single rules, glyphs and no sideways scroll. 12 passed. |
| Shared-controls spec | 28 passed. A first run lost two trace files to a run started beside it, which cleared `test-results`; run alone, all 28 passed. |
| Glyph probe | 0 findings: 2,998 controls hovered; 136 page, theme and width states at rest. |
| Spacing audit (after, 25 pages at 1440 and 390px) | Every font size is on the ladder; header actions are 39px with 9px gaps; no button label wraps. |
| Fill and toggle probes | No card ends in more than 17px of blank space; no segment wraps or runs uneven. |
| Fork guard | 137 checks ok, including PR 52's seven and four new ones (failure in the footer, roles in the preview, the entry's name, a title on every notice). Frontend guard specs: 36 files, 415 tests. The Go step cannot run on this PC (no Go toolchain). |
| Test bench (`bench-test.mjs`) | 51 of 51 checks, 18 of them new: the import dialog (entry, steps, roles, Desktop, failure in the footer, refresh, 390px, Escape and focus, the composite key) and the notices on both pages. No page errors. |

## 23. Only the reading is coloured (2026-12-05)

The owner, 5 December: "One of the health status bars that you are showing me has leaked colorization that should be fixed as well, so we should fix that before shipping."

**The leak.** It was on the 健康状况 bar, from §21's strip under the track:
- The strip's range lines were in their state colours: coral 0–60, orange 60–90, teal 90–100.
- At a score of 79, the orange line ran on to 90, under the empty part of the bar, so the fill seemed to leak past the reading.
- The coral line sat under the fill, showing a state the score was not in.
- Every other bar on the page was clean: solid fill, empty track, ticks only. Close-ups of all 32 meters on 运维监控, in both themes, confirmed it.

**The fix: colour belongs to the reading.**
- **The strip is gone** (`OpsMeter.vue`; its `zones` prop is removed). The fill is the only colour in or under a bar. Where a state begins is a tick, with its number under it.
- **The ranges are named in ink** under the scale: 严重 0–59 · 风险 60–89 · 健康 90–100 (`ops-health-legend`). The range the score is in is bold. Its words are the chip's own.
- **Numbers stay ink.** The 得分构成 scores and the TTFT ladder values over their limit were also printed in signal colours, with no icon: colour leaking from the bar into the number. They are now ink, like the score 79 above them. Their bars carry the state, and each card's chip names it with its icon.
- **Unchanged:** the system rows' "⚠ 83.4%" keeps its colour, because it carries the icon.
- **A rule for every meter** (DESIGN.md, "Meters and readings"): nothing outside the fill takes a state colour, and a number takes a signal colour only together with its icon.

Verification (final code, Windows, local synthetic data; every heavy job through `safe_run.py`, no hardware-error events):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 459 files) | 3,803 passed. `OpsMeter.spec.ts` now checks that only the fill is coloured; `OpsDashboardHeader.spec.ts` checks the legend and its current range. |
| Type check, lint (changed files), production build | clean |
| Browser acceptance, full suite (510) | 453 passed, 57 skipped, 0 failed |
| Shared-controls spec | 28 passed |
| Glyph probe, 运维监控 (`--pages /admin/ops`, full hover sweep, both themes, 1440 and 390px) | 0 findings |
| Close-ups of the ops meters after the fix | The only colour in or under any bar is its fill. The scores and ladder values are ink. |
| Spacing audit (after, 25 pages at 1440 and 390px) | Every font size is on the ladder; no button label wraps. |
| Fork guard | 137 checks ok (the strip invariant is replaced by the legend's); frontend guard specs 36 files, 415 tests. The Go step cannot run on this PC. |
| Test bench (recaptured and rebuilt) | 51 of 51 checks, including the legend and the absence of coloured ranges. |

Release order (5 December, agreed with the PR 52 session, which is the single release owner):
- PR 52 was squash-merged as main `0fa974b3`. Its tree is identical to the tested head `703267535`, and its parent is `9994e3e85`, the commit this worktree sits on.
- This redesign stays uncommitted until the owner approves it. It will then be reconciled file by file onto the released main, in a separately prepared checkout with its own dependencies: main's vue-i18n 11.4.25, plus `@fontsource-variable/noto-sans-sc` 5.3.1.
- That checkout is so the shared `node_modules` junction is never reinstalled, and the dirty design tree is not rebased.
- Full integrated CI runs before the PR 52 session ships the UI PR.

## 24. Usage Town: your own town at a glance, everyone else anonymous (2026-12-05)

The owner, 5 December: "final job before shipping is to coordinate with 627a7bbe-fa17-4e46-b668-b5a21cbd6afc session to help finalise design of the hamlet interface for users, the idea is to make sure that we set up the system so that users are visually identifiable to themselves but anonymous to each other (no personal info or names are shown) to headlessly interact."

**Who does what.** The town engine session (thread 627a7bbe, worktree `usage-town-20261205`, branch `feat/usage-town-20261205`) owns `backend/**`, `town/**`, `frontend/public/town-viewer/**`, `docs/fork/USAGE-TOWN*.md` and `docs/fork/usage-town-fixtures/**`. This session owns `frontend/src/**`, `frontend/e2e/town.spec.ts` and the shared `CUSTOMIZATIONS.md` and `tools/fork-guard.sh`. The contract is `docs/fork/USAGE-TOWN-API.md`. The PR 52 session is the single release owner; both commits ship in one release after the owner's approval, with integrated CI.

**Identity: yours at a glance, everyone else anonymous.**
- **Your town** is the solid seal (ink square, paper characters), 你的小镇 over its name, 你的… on the region map and in the dealings (bold), and ink lines to its neighbours. Its picture on the dashboard card is kept privately and served only to you.
- **Every other town** is an outlined seal with a generated name, its tier and its condition. There is no account name, email or id; no homes count (a size bucket only); no amounts; and strangers' dealings are dated by the day.
- **The engine guarantees it on the server** (confirmed by the engine session, with tests):
  - every town's public id is a random UUID, never derived from a user id;
  - the name stem comes from an HMAC of the user id under the server secret;
  - the region and journal never carry user ids, emails or user names;
  - the picture endpoint reads only the signed-in customer's own row.
- **The page checks it in a browser** (`e2e/town.spec.ts`): exactly one town on the map says 你的; the page text contains no email, user name or address; a stranger's tooltip shows no 你的.
- **"Headlessly interact":** each town's official deals with its neighbours on their own (relief and trade, 邻里往来). The customer only watches; nothing on the page acts on another town.

**Decisions made with the engine session.**
- **Viewer path.** The viewer lives at `/town-viewer/viewer.js`, not `/town/`: a `town` folder would be served instead of the `/town` page on a fresh load. The fork guard fails if `frontend/public/town` exists.
- **Camera controls.** Inkline's own toolbar was appended to `<body>` unstyled, and showed as "平移旋转−1.0×+⌂" at the bottom of the page. The engine removed it and added a camera API: `zoomIn`, `zoomOut`, `turn(±1)`, `overview`, `camera()` and an `onCamera` callback. AG's own toolbar sits inside the stage's bottom-left corner; a button at its limit is disabled, and touch screens get 39px buttons. 看全镇 moved from the header into the toolbar. The toolbar leads with pause/play, because the town moves on its own and moving content must be stoppable (WCAG 2.2.2); under reduced motion it starts paused, and a theme switch keeps the choice.
- **Pictures.** The card picture is always the whole town (`picture(…, 'overview')`), wherever the customer has moved the camera. The PNG export keeps the customer's own view.
- **Sidebar.** 用量小镇 is gated by `GET /api/v1/town/state`, one row read checked with the other extensions per signed-in customer. It stays hidden while unknown and when off.
- **Dashboard cost.** The card calls `GET /api/v1/town` once per visit. The engine confirmed that this asks for a tick only while the town is catching up, and that such requests coalesce.

**Fixes from real renders** (the engine's viewer, 3 scenarios × 2 themes × desktop and phone):
- When the side column was taller, the stage did not stretch with its card: a box with an aspect ratio aligns to the start in a grid. It now stretches; the viewer's ResizeObserver follows.
  - Stretching it at first broke the framing. With a stretched height (771px), the automatic width followed the 16:10 ratio, so the stage was 1,234px wide, clipped by its 682px card. The viewer framed the town for the wide canvas, and the visitor saw only its left part.
  - The stage's width now stays the card's (`width: 100%`, the card's column `minmax(0, 1fr)`); a ResizeObserver on the mount measures 680 × 771.
  - The engine also made its viewer frame the town as soon as the element has a size, and refit on every resize until the visitor moves the camera.
- On a phone, the granary scale printed "0" and "7天" into each other ("07天"). The "0" is gone.
- Map names could cover a neighbour's seal or cross the map's frame. Names are now placed by `placeLabels()` (`components/town/town.ts`): the first side of the seal that covers no other seal or name and stays on the board. The customer's own always shows; a neighbour's with no room keeps its name in its tooltip. Tooltips turn inward near the edges.

**For the engine session** (sent 5 December):
- in dark mode, the land grid lines and the ground, road, kerb and water greys are hard-coded light colours, so the dark town reads as a negative; palette keys are requested;
- on a 390px phone the whole-town fit lands at 0.3×, under the 0.35 minimum zoom.

**The fork guard lines for the engine's files**, added in the integration checkout where those files exist (they fail in this tree):

```
require_text backend/migrations/903_fork_usage_town.sql "CREATE TABLE IF NOT EXISTS town_usage_daily" "usage town keeps its own permanent ledger"
require_text backend/internal/town/service.go "TOWN_ENABLED" "usage town stays off unless TOWN_ENABLED=true"
require_text backend/internal/town/views.go "sizeOf(t.Summary.Homes)" "region shows other towns by size bucket only"
require_text backend/internal/server/routes/user.go "h.Town.Register" "town routes stay behind sign-in"
require_text town/package.json "patches/pixi.js@8.23.0.patch" "viewer keeps Pixi's no-eval patch for AG's CSP"
require_text town/src/viewer.ts "pixi.js/unsafe-eval" "viewer runs without eval under AG's CSP"
require_text frontend/public/town-viewer/NOTICE "Sandro Maglione" "shipped viewer carries Inkline's NOTICE"
```

**Upkeep.** The owner asked the engine session on 5 December for upkeep that grows with size: "the bigger a colony … the more demanding it should be to maintain it". The engine's law: a town eats u·S^1.5 a day (in points since the change below); an unfed town gives up homes from its edges until it is the size its spending can carry, then rebuilds when fed. The page shows it as follows:
- **粮仓** keeps its days figure. Its bar is now the grain against the cap: 120 days of upkeep for the town the spend has earned. A tick marks a week of today's upkeep, and one line gives the store, the daily upkeep, the date it runs out and any aid in yuan.
- **保有** is a new card: the share of the earned town kept up, filled in the condition's colour, with ticks at 85% (hungry → famine) and 40% (famine → ruin). A line says whether the last 30 days' spending can keep the whole town, with a warning and its icon when it cannot.
  - With no spending at all, the line says the town lives on its stores; once the stores are gone, it says the town is shrinking.
- **Before the first day of use** the granary shows only how it fills, and 保有 is hidden.
- **The dashboard card** adds 保有 once the town has shrunk.
- **The journal** words `shrank` (homes, and buildings when any fell, with what stands and the share kept) and `regrew`. Aid is ¥ of grain in the journal and in the region news.

**Two later owner requests, passed on by the engine session (5 December, evening):**
- **Dark mode.** The owner: "darkmode is basically too hard to see with naked eye, it needs redesign".
  - Checked here: the page itself read clearly in dark mode. The 3D drawing was the problem: on AG's black paper the walls were the ground's colour (1:1 contrast), with thin white outlines and dark roofs.
  - The engine drew a contrast-checked dusk: a dark grey island on the black page; walls, lit walls and roofs at 2.2, 3.2 and 4.7:1 against the ground; lit windows.
  - Dark pages now pass `theme: 'dark'` and no palette of ours (`townLook()` in `components/town/town.ts`). The fork guard holds it.
- **Points replace yuan.** The owner: showing yuan "has reverse effect"; the unit should be "more neutral and less money driven", and the one idea users need is that "as long as they run it and use it, the village will grow".
  - The engine coined points from activity, tokens and spend, with diminishing returns: 6 for any day of use, about 20 on a typical day; coming back on more days counts for more than using more on one. Growth, the granary, upkeep and aid are all in points, and the tier thresholds keep their numbers.
  - The page's growth card opens with 持续使用 AG，你的小镇就会成长 (19px), with the numbers under it: points so far and today's, the tier bar, points to the next tier.
  - The granary reads in days, since a hamlet's daily points are hundredths. Aid shows as days of food in the journal and the news.
  - The unit's name is one locale key, `town.unit`. 算粮 / "grain" held the place until the owner chose **工分** ("工分 is good").
  - The owner then asked that the town hall and every council term follow "historically standing terms from the Great Proletarian Cultural Revolution in China". The page uses the period's administrative names, and none of its campaign vocabulary:
    - halls 队部 (team office), 大队部 (brigade office), 镇委 and 市委 (town and city committees). 镇革委会/市革委会 were used first, then replaced: in mainland China they can read as making light of that decade (owner: "good call"). 公社 was avoided too, as the institution of the Great Leap famine;
    - council sessions 碰头会; the public fund 公积金.
    - The page takes the hall names from its own locale by tier index; the engine aligns its `tier.seat` words.
  - Beside 工分 and commune-era halls, 饥荒 would point at the Great Famine, so the empty-granary state reads 断粮, which is what it means. The officials (组长/村书记/镇长/市长) stay as the owner chose them.
  - No ¥ is left on the town page. The owner then dropped 金库 too (5 December, following this session's recommendation): balance and top-ups are already on 用量与余额, and the engine removes `vault` from the API. The fork guard fails on any ¥ in the town page, card or wording.

**公积金 and 碰头会** (owner, through the engine session: the official visibly tends the town's problems, and the unit does more than feed it):
- **公积金 replaces 金库** under 保有. It shows the fund in 工分 (the points the granary cannot hold), the last 30 days' spending, and the last 碰头会 with how many things the official did at it. The note says what the fund pays for (repairs, upgrades, parks, paving and help for neighbours), and that the granary stays food only.
- **One journal line per huddle**, from the engine's closed lists:
  - actions: reopen, buy, sell, merge, close, upgrade; `wait` counts as still waiting;
  - grouped by action, building and good ("卖出 4 处农场的小麦"); four are named, then "等 N 项";
  - then parks, paving and homes that rose, the 工分 drawn, and how many places are still waiting.
  - The engine's three real huddles are test fixtures.
- **The stage note** now explains the markers: the official holds a 碰头会 every few hours to deal with the "!" and upgrade arrows. It does not promise every marker clears, since some are natural waits (crops growing, a mine worked out).

**The look of the period.** The owner, 5 December: "now the naming and terms from the 1960s - 1970s that we coined together (the Cultural Revolution, etc.) should now follow up with new redesign of the whole hamlet build into a China-specific villages or city-scapes."
- **The art direction is a published board**, `docs-local/redesign-review/town-period-look.html`, drawn in the town's ink-line isometric style. It shows:
  - a commune village: brick and adobe homes under grey tile, the 大队部 courtyard with its loudspeaker pole and blackboard, round granaries, a threshing floor with haystacks, the 供销社, a 礼堂 with a stepped front, paddy and wheat, and a poplar road with electric poles;
  - each hall and home tier, the period palette for day and dusk, what every building id becomes, and a three-phase build plan for the engine (colour and trees, set pieces, city streets).
- **The page side is done.** Every building and good carries its period name, with ids unchanged: 供销社, 礼堂, 碾坊, 馒头坊, 粮站, 农具厂, 纺织社, 羊圈, 卫生室, 卫生院, 派出所, 建筑队, 木器社, 伐木队, 林场, 腌腊坊; goods 馒头 and 农具.
- **The 3D models are the engine's.** The board was sent to the engine session to build in phases.
- **Left out, as with the words:** portraits, slogans, flags, stars and writing; European and imperial forms; anything that suggests collective hunger.
- **Phase 1, colour and trees, adopted** (engine `ag-town-6`): grey tile, brick, lime and earth; poplars, willows and bamboo; no flags. The page passes today's weather to the viewer at mount and on refresh (`setWeather`), so rain and snow fall on the stage. The real day's weather is the town's only climate, and the overlay stays out of the card picture.
- **Sent to the engine for phase 2:** homes still read as tall European townhouses (make them low and wide); the silo cone colour; lanterns, the fountain (a 水井) and benches (石桌石凳); a too-pale light theme on snow days.

**Weather, the official and neighbours** (the engine's phase 0, `ag-town-5`; built to its contract and tested on its real journals):
- **Weather:** a blackboard line, 今日 雪 · 明日 晴. A drought, flooding or typhoon adds a warning chip with its icon; only the icon takes the signal colour.
- **The official:** named with this term's temperament in the stage note, e.g. 村书记（精明）; `termBegan` reads 新任组长上任，是个急性子。
- **Disasters:** named plainly; the copy rules were agreed with the engine.
  - Never 自然灾害: beside 工分 and 大队部 it reads as 三年自然灾害.
  - Never linked to food or the granary, which disasters cannot touch.
  - Lost crops read 补种. Example: 霜冻：19 块地要补种；早有准备，损失较小。
- **Neighbours:**
  - Barter reads 与桑湖屯互换：用羊毛 10 换来农具 10。 Help is planks or stone, never food: 向桑湖屯伸出援手，送去木板 8。 A relation change: 因互通有无，与桑湖屯的关系变为相识。
  - A line under 邻里往来 lists the neighbours with their relation level.
  - On the map, the customer's links are dashed when strained and doubled when twinned, and a neighbour's tooltip adds the level.
- **Huddles** gain repairs (修好民居), rebuilding, markers the official missed (漏看了 1 处), and slips (1 处出了差错).

Verification (5 December, Windows, synthetic data; every heavy job through `safe_run.py`, no hardware-error events):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 464 files) | 3,851 passed (final state). Town tests in `components/town/__tests__/*`, `views/user/__tests__/TownView.spec.ts` and the sidebar spec run on the engine's 12 fixtures, including its three real huddles; 15 with the phase-0 journals |
| Type check, lint (town files), locale keys, production build | clean |
| `e2e/town.spec.ts` (phone and desktop) | 20 passed: identity and anonymity, dusk and paper, theme switch, pause and reduced motion, camera limits, map tooltips, famine signals, founding, sidebar and card, switched off |
| Browser suite, full (before the points change; the town spec re-run after) | 474 passed, 57 skipped, 1 page-load timeout on `dark /key-usage` that passed 4 of 4 alone |
| Glyph probe, all review pages including `/town` (rest, hover, dropdowns; both themes; 1440 and 390px) | 0 findings; `/town` re-probed after the points change: 0 |
| Spacing audit (26 pages, 1440 and 390px) | every font size and control on the ladder; no wrapped label |
| Fork guard (static) | 145 checks ok, ten of them for the town (including no ¥ on the town page and dusk on dark pages) |
| Renders with the engine's final viewer (village, famine, hamlet × light, dark × desktop, phone) | 12 of 12 ready, nothing on `<body>`, no console errors, card picture kept; the whole town framed (0.3–0.5× desktop, 0.2–0.3× phone) |
| Test bench (recaptured and rebuilt; the account page now shows the town card, its picture inlined) | 51 of 51 checks |

**Review.** The local review server serves a synthetic town: `1 Open NEW design - customer.cmd`, then 用量小镇. To switch scenario, open `/__town/village`, `/__town/famine` or `/__town/hamlet`. The viewer is copied from the engine's build into `after-dist/town-viewer/`.

## 25. Menus that stay on screen, no version "i", and the release onto v0.2.27 (2026-12-06)

Owner, through the release coordinator: phone "toggle views are blocked and cut on the edges", reproduced "not only in user pages throughout the toggles but also in other pages", with "local views, no login" and local sample data. For the rollout, "remove the sub2api version information mini icon 'i' on the admin top left bar altogether". The coordinator's audit (`artifacts/narrow-view-audit-20261206/UI-SESSION-HANDOVER.txt`) covered 48 routes and 216 layout cases.

**What was wrong** (audit coordinates on the redesign build):
- Column and filter menus were absolute panels (`right-0 w-48`) hung from a small toolbar button. At 390px, Users' columns opened at x = −36 and its filters at x = −87; Groups at −85; Subscriptions at −78. At 320px, API keys opened at −66. The start of every label was off screen, and no z-index could help.
- The Users filter list (4 filters, 18 custom attributes) was 898px tall on an 844px screen, with no scroll of its own.
- `Select` turned upward only when the other side held the whole list, and never shrank. A 358px list ran 83px below a 480px screen, also in the Create Group dialog.
- The date picker, right-aligned from the tablet up, opened at x = −15 at 768px.

**One placement for everything that opens from a control:**
- `placeFloatingPanel` (`utils/floatingPanel.ts`) is pure geometry, used by `useFloatingPanel` (`composables/useFloatingPanel.ts`).
  - The panel keeps 12px from each edge of the visual viewport, or the safe area where that is larger.
  - It lines up with its trigger and moves inward rather than being squeezed. It opens below, above if only that fits, else on the roomier side, and its height is capped to the room there.
  - Too short a band on both sides: it covers the trigger and stays on screen.
- The composable writes the position straight to the panel's style. It places it on open, and again on scroll (any container), resize, rotation, visual-viewport changes (zoom, on-screen keyboard) and size changes of the trigger or the content. A trigger out of sight hides its panel.
- `FloatingMenu.vue` teleports the menu to body. An outside press or Escape closes it, returning focus to the trigger; Escape never reaches a dialog around it. The menu stops click propagation, so the pages' own outside-click handlers keep it open while columns are ticked. Arrow keys, Home and End move through the items; Tab leaves where the menu was opened.
- **Moved onto it:**
  - the column menus of Users, Groups, Subscriptions, Usage (admin and customer) and API keys;
  - the Users filter menu, and the users table's usage-sort and group-replace menus, which a table's scroll box used to clip;
  - the Accounts auto-refresh menu, `AutoRefreshButton` and `LocaleSwitcher` (also inside the header's account menu).
  - Toggles became `menuitemcheckbox` and `menuitemradio`, and triggers carry `aria-expanded`.
- **`Select`** uses the composable directly, with at least its trigger's width (200px minimum). Its column layout keeps the search row while the options scroll, and its old positioning code is gone. **`DateRangePicker`** is teleported and placed from 641px up. On phones it stays `goblin.css`'s bottom sheet, now above the home indicator. Keyboard users land inside it and leave it with Tab.
- **Left alone:**
  - Accounts' tools menu already used the older helper with scroll and resize updates.
  - Hover tooltips are pointer-only.
  - Settings' tab strip scrolls sideways on purpose, as the audit asked.

**Long data.** In the checks, a 70-character sample address made the users table's frozen email column wide enough to hide every scrolling column at 1024px: the frozen columns overlapped by 37px. The coordinator: keep the long fixture and fix reachability. In a table cell the address now stops at min(18rem, 33vw) with an ellipsis, and the full address is in its title. That leaves a 134px band between the frozen columns at 1024px. Phone cards keep the whole address.

**The version "i".** It had already gone from the redesign's sidebar on 4 December. On the integrated tree it is confirmed absent: no `<VersionBadge` in the app, and no spacing or focus stop left under `AG_>`. The sidebar spec and a new fork-guard check hold it. `VersionBadge.vue` stays, unused, for upstream merges.

**Onto v0.2.27 and the engine.**
- The redesign and Town UI were moved off the design worktree, which stays untouched, into a fresh checkout of main `c75e71a7e` (v0.2.27, PR 54) with its own dependencies: main's vue-i18n 11.4.25 plus `@fontsource-variable/noto-sans-sc` 5.3.1, installed from the frozen lockfile.
- 156 files main had not touched were copied. 33 files main had also changed were three-way merged against PR 52's base `0fa974b31`, all clean. So PR 53's discovery errors and key-read timeouts, and v0.2.27's account, risk-control, group and usage changes, are kept.
- The branch was then fast-forwarded onto the engine's commits, ending at `b30446bc4`, so the release branch can fast-forward to the UI commits.
- The engine's seven fork-guard invariants went in, with sixteen more for the menus, the long address and the badge.
- `frontend/.eslintignore` skips the generated `public/town-viewer/`, so `pnpm lint --fix` can never rewrite the shipped viewer.

**Town, final art** (engine `ag-town-7`):
- All three phases of the period look, adopted on the real page: 16 renders (hamlet, village, town and city × light and dark × desktop and phone) are ready with no console errors, and the card keeps its picture.
- The stage note now reads 这里的事务由…打理: 镇上 named one tier, and read wrongly for a village or a city.
- The engine's fixtures, regenerated under `ag-town-7`, replace the test copies.
- Optional, not blocking: the smaller workshops keep recoloured shapes, and park lawns stay pale at dusk.

Verification (6 December, Windows, sample data only, no login; every heavy job through `safe_run.py`, no hardware-error events):

| Check | Result |
|---|---|
| Frontend unit tests (vitest, all 468 files) | 3,894 passed. New: `floatingPanel.place.spec.ts` (10 geometry cases, the audit's Users, filter and short-select cases among them), `FloatingMenu.spec.ts` (5: body, look, outside press, Escape and focus, keys); `Select.spec.ts` placement rewritten (6) |
| Type check, lint, production build | clean; lint 0 errors (one upstream warning); the build carries `fonts/NotoSansSC-LICENSE.txt` and `town-viewer/` with LICENSE and NOTICE |
| Browser suite, full (phone and desktop projects) | 519 passed, 0 failed, 97 skipped: 77 are the phone project's copies of checks the desktop project sizes itself (floating menus 40, hover sweep 22, dashboard widths 10, WeChat dialog 5); 20 are `portal-controls`, which needs the local test server, and there passed 28 of 28 |
| `e2e/floating-menus.spec.ts` | 40 of 40: eight toolbar menus × four theme and language pairs × six widths × three heights (also resized while open); selects at 360×480 and 360×640 and in the Create Group dialog; the date picker at seven sizes; the users table's sort and group menus. 611 measured panels, none past the 12px inset (the coordinator re-checked `geometry.jsonl`) |
| Town renders with `ag-town-7` (hamlet, village, town, city × light, dark × desktop, phone) | 16 of 16 ready, no console errors, the card keeps its picture |
| Glyph probe, all review pages (rest, hover, dropdowns; both themes; 1440 and 390px) | 0 findings in 140 cases (35 pages, `/town` among them); 3,140 controls hovered |
| Spacing audit | 26 pages at 1440 and 390px: every font size, control, padding, icon and gap on the golden ladder; 0 outliers (the pre-redesign build had them); 0 wrapped labels |
| Test bench (recaptured from the final build) | 51 of 51 scripted checks |
| Fork guard (static) | 168 checks ok; 153 on the first commit alone |

**Evidence.** `artifacts/ag-ui-release-20261206/`: `narrow-view/` (every measured box in `geometry.jsonl`, screenshots at the audit's sizes) and `town/` (the 16 renders, with pages, stages, cards and pictures). The review build `docs-local/redesign-review/after-dist` is built from the release tree; the previous one is kept as `after-dist-20261205`.
