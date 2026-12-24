# AG_> composition: every page as one symmetrical frame

- **Date:** 2026-12-23 (Europe/London)
- **Branch:** `design/ag-less-is-more-20261223`, started from `origin/main` `2322d40bf`, now on `467eb0a81`
- **Rules:** [`/DESIGN.md`](../../DESIGN.md), "Composition". This file says why the rules exist and what changed.

## 1. What the owner asked for

1. A review of the last two design releases (PR 124 and PR 125). The owner was not satisfied: no principle, no basic UI logic, many problems not seen.
2. A full redesign that keeps the style. The aim is balance and a calm view: "less is more".
3. The first draft used open sections and a 62/38 split. The owner refused it the same day and asked for order "as if you are Wes Anderson shooting his movies".
4. "AVOID UNNECESSARY SECONDARY LABELS AND DESCRIPTIONS. LET THE LAYOUT DO THE EXPLAINING." This rule is in `AGENTS.md`, "Frontend".
5. After two reference pages (account page and API keys): the same for every other page, and for every tab, menu, hint and dialog.

## 2. Why the old pages felt restless

Measured on the build of `2322d40bf` with test data:

- **No common axis.** The page title, the header and the content each had their own left edge. Two columns had different widths, so the eye found no centre.
- **Boxes in boxes.** A section was a card in a card in a frame. Each box had its own padding, so edges came 1 to 3px apart.
- **Sizes that do not divide.** The golden ladder gave 39, 31, 15 and 9px. Two 39px controls and a gap do not make a row of any other element.
- **The same fact many times.** The account page showed one spend figure in up to five places. The page title was in the header and again on the page.
- **Text as a repair.** Most fields and switches had a sentence under them. The interface held 871 descriptions and hints.
- **Controls without an effect.** One page of results had page buttons. A list with one group had a group filter.

## 3. What changed

- **One frame for each page,** cut in equal rooms with shared 1px walls. A 16px module with a 4px sub-module replaces the golden ladder.
- **One grammar for forms.** `SetSection.vue` (title card, fields in twin columns, floor) and `SettingRow.vue` (name left, control right) replace cards, grey boxes and radio cards in every form and dialog.
- **One grammar for lists.** `RecordToolbar.vue`, `DataTable.vue`, `RowActions.vue` and `Pagination.vue`. Rows are 64px. Two actions, then More. On a phone, a record is a room with its actions as its floor.
- **Hints cover nothing.** `.input-hint` shows on focus or when the pointer rests: in the line of the name, in the row of the switch, or in the place of the title. A consequence stays on the page (`data-keep`).
- **Detail behind names.** Logs, administration and rare settings are behind tabs or folds. A tab says when it hides a problem.
- **State is a mark and a word.** Coloured boxes are gone. Amber and red are only for a state that needs an action.
- **Lists and menus share the wall** of the field or room they hang from (`useFloatingPanel.ts`).

## 4. How it was checked

Three tools ran on synthetic data. They are not part of the product.

- **A crawler** opened every button, tab, menu, select, switch, fold, dialog and hint, up to three levels deep, and photographed each state.
- **A measure** ran in each state: axis, mirror, margins, doubled lines, edges that almost align, heights off the module, squares that are not square, colours and type sizes outside the tokens, words that overlap, leave their room or break, raw text keys, headings said twice, thick walls and missing rooms.
- **The eye.** Each picture was opened. Most faults of taste were found this way, not by the measure.

Each area had one builder and one independent reviewer. The reviewer compared the area with the old code: every field, permission check, warning, keyboard path and request.

- **Requests are the same.** Recorded payloads of the account, group, channel, payment provider and settings forms are byte-identical before and after.
- **Prices are the same.** 31 comparisons on synthetic data, with one intended change: the price table says that a video costs so much per second, as the server bills it. It said "per call".
- **The owner's earlier wishes** (327 dated notes in the old code) were checked one by one. 30 had been broken by the redesign, in 12 groups. They are repaired, and the notes stand in the code again.

Height of a page with the same test data, in CSS pixels:

| Page | Desktop before | Desktop now | Phone before | Phone now |
|---|---|---|---|---|
| Account (用量与余额) | 3,874 | 1,429 | 7,114 | 2,047 |
| Operations (运维监控) | 4,028 | 1,599 | 7,677 | 2,623 |
| Usage records (使用记录) | 5,219 | 3,134 | 17,564 | 9,854 |
| Upstream accounts (上游账号) | 906 | 900 | 3,868 | 1,932 |
| Profile (个人资料) | 2,087 | 1,224 | | |

The last run on 24 December 2026, on `origin/main` `467eb0a81`: 4,865 unit tests and all 63 browser spec files pass (1,315 checks, none failed), and so do types, lint and the production build. Real servers, real payment and sign-in providers, Firefox, Safari and screen readers were not part of it.

## 5. Older faults that the reviews found and repaired

- Batch images: a second retry made and charged images again that the first retry had already made. Jobs of a second key could not be reached.
- Account import: a second press on the button after a partly successful import created the same accounts again.
- Groups and channels: on a slow connection, the form of one record could take the prices of another.
- Operations: a custom range always read the last 60 minutes in the request list.
- Top-up: the rate note was in dollars beside a sum in yuan.
- Model prices: the cache read price of the second tier was hidden.
- Approving the deletion of a workspace took one press. It asks first now.

## 6. Lessons

- Short samples hide faults. Look at each list with 24 rows and with one, and in a window of 1280 x 700.
- A rule in a shared file reaches places that its author did not think of. Run all browser checks after each change of a shared file.
- When old markup goes, the owner's reason beside it goes too. Move the note to the new place.
