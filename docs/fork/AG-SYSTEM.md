# AG_> system: Carbon's and Atlassian's logic in the face of AG_>

- **Date:** 2026-12-24 (Europe/London)
- **Branch:** `design/ag-system-20261224`, started from `origin/main` `3f5aa46fd`
- **Rules:** [`/DESIGN.md`](../../DESIGN.md). **Identity:** [`AG-VISUAL-IDENTITY.md`](AG-VISUAL-IDENTITY.md). This file says why and how.

## 1. What the owner asked for

1. Follow the logic of Carbon's and Atlassian's spacing "and stick to this logic and fully further redesign" the interface of 23 December. "Do not invent, stick to the rules."
2. The result: "a fully perfect UIUX system without missing details" and "a design overview of AG_> as our visual identity".
3. While the work ran: the sign-in page more symmetrical (Email and Password sat "in awkward left corner"), and the earth of the landing page rotating, glitching in ASCII, sharper, with planned lines between London, Amsterdam, Los Angeles, Shanghai, Osaka and Singapore.

## 2. What was wrong on 23 December

The composition was right: one axis, equal rooms. The space was not:

- **Everything touched.** A page was one frame from top to bottom. All rooms were 1px apart in black, so nothing said what belonged to what (Atlassian: proximity; Carbon: relationships).
- **Everything weighed the same.** One line weight, one gap, one size of band. A button could be 1,112px wide.
- **Empty boxes.** The quarter opposite a control was drawn although nothing was in it.
- **A scale of its own.** Type 12, 15, 19, 24, 31, 39, 50 and leftovers of a golden ladder. 109 spaces were on no scale, 29 breakpoints and 25 times were written by hand.
- **Words in the middle of fields,** which both systems refuse.

## 3. What changed

- **One file of numbers** (`ag-tokens.css`): Carbon's space, size, type and motion tokens; Atlassian's page grid, dialog widths and focus ring. Tailwind's names point to them. A test fails on any other number.
- **A page is a stack.** `.ag-set` frames its children and spaces them: 16, 32 or 48px. `.ag-part` holds a title with what it names. `.ag-sheet` is one framed thing alone.
- **Two lines.** Ink for frames and controls, soft (`--ag-wall`, Carbon's `border-subtle`) for walls inside.
- **Free controls and buttons.** Toolbars, filters and page buttons are controls with space, no longer rooms.
- **Published states.** Hover, press, focus, chosen, off, error, loading, empty.
- **Published recipes** for forms (8, 24, 32, 48), tables (48, 64), dialogs (400 to 968) and tabs.

The composition of 23 December, the owner's dated wishes and everything a page does stay.

## 4. How the sources were read

Six readers collected the rules from the live pages, the site sources and the published packages; two checkers read the numbers again. Where the two systems differ, Carbon decides (its buttons, fields and dialogs are square). Where neither says anything, the rule of 23 December stays. The differences that AG_> keeps on purpose are listed in `DESIGN.md`, "Sources, and where AG_> differs".

## 5. How it was built and checked

Builders changed the pages by area. Nine reviewers who had not built them looked at every page, dialog and state again, and repaired what they found. Rules that several pages needed went into the shared stylesheets, not into the pages.

**What must not have changed was compared by script with the interface of 23 December, on the same made-up data:** the requests of 161 account and group forms, 438 steps of buying, paying and managing orders, all saved settings, every price text, and every code block and copied text of the setup guides. All are equal.

**Faults older than this work, found on the way and repaired:**

- After typing into a field with a hint, the next tap on a phone was lost.
- A lost answer could make and charge a batch image job twice.
- Platform quotas could be saved empty after a failed read, which would have deleted every limit of a user.
- The channel monitor called old data healthy.
- Failed reads said "no data" in charts, lists and dialogs.

**The last run** (24 December 2026, made-up data only):

| Check | Result |
|---|---|
| Unit tests | 5,018 pass |
| Browser tests, desktop and phone | the complete suite, result in the pull request |
| Types, lint, production build | clean |
| `tools/fork-guard.sh --static-only` | all checks pass |
| Chrome, Firefox and WebKit, 61 pages at 1440 and 390px, compared box by box | no difference that a reader sees |

**Not checked:** real providers of payment and sign-in, a real iPhone and Safari itself, screen readers.
