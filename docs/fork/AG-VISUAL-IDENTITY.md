# AG_> visual identity

The design overview of AG_>. The same content as pictures: `frontend/e2e/identity.html`, 21 sheets drawn with the product's own components and tokens, so they cannot differ from the product. The full rules are in [`/DESIGN.md`](../../DESIGN.md); how the system was made is in [`AG-SYSTEM.md`](AG-SYSTEM.md).

## The idea

**Ink on paper.** Black on white, or white on black. Colour is a guest: four inks tell where you are, three signals tell what needs you.

**One axis.** Every page is composed on its middle line. Rooms are halves, thirds or quarters. What stands on the left has a twin on the right.

**Space speaks.** What belongs together touches. What is separate stands apart. The distance does the work that labels and lines did before.

## Mark

- **The mark** is the A and the g of AG STUDIO, from the owner's master file (`frontend/src/components/brand/agMark.ts` holds its paths and the file's checksum). It is never redrawn and never put in a tile. It is ink on paper or paper on ink, nothing else.
- **The wordmark** is `AG_>`: a prompt that waits. The cursor `_` takes the colour of the zone you are in. On public pages it is ink.
- **The glitch** belongs to the mark: for half a second, every four to seven seconds, it slips, blinks and turns into signs. The earth of the landing page glitches on the same clock. Nothing else in the product does.
- One of the two is enough: where the mark stands large, the wordmark is not written beside it.

## Colour

| Ink | On paper | On black | Use |
|---|---|---|---|
| Ink | `#000000` | `#ffffff` | words, frames, main actions |
| Paper | `#ffffff` | `#000000` | every surface |
| Paper 2 | `#f5f5f5` | `#0f0f0f` | table heads, tabs that wait |
| Wall | 18% ink | 18% ink | lines between rooms |

| Zone | On paper | On black | Where |
|---|---|---|---|
| Teal | `#2a9d8f` | `#2a9d8f` | Connect 接入, Upstream 上游 |
| Orange | `#f9a03f` | `#dc8227` | Apps 应用 |
| Purple | `#6a4c93` | `#8a6cbb` | Usage 用量, Monitor 监控 |
| Coral | `#e84a5f` | `#e84a5f` | Wallet 钱包, Revenue 营收 |

Core pages have no zone colour; their squares are ink. The four accents are a Showa palette of the 1960s, chosen by the owner on 5 December 2026.

| Signal | On paper | On black | Meaning |
|---|---|---|---|
| ▲ Warning | `#c97704` | `#f9a03f` | somebody should look |
| ✕ Critical | `#b3001b` | `#e84a5f` | somebody must act |
| Good | `#21978a` | `#2a9d8f` | the fill of a judged meter, and nothing else |

**Ink acts. Zone inks guide. Signals alert.** A zone ink is a square, a bar or a line in a chart, never a word and never a button. A signal always has a mark and a word.

## Type

One family: JetBrains Mono, with Noto Sans SC for Chinese. Two weights: 400 reads, 600 names.

| Role | Size / line | Use |
|---|---|---|
| Display | 54 / 64 | the one main figure |
| Hero | 42 / 50 | a public headline |
| Figure | 32 / 40 | a figure in a half |
| Heading | 28 / 36 | a figure in a quarter |
| Title | 20 / 28 | pages, parts, dialogs |
| Subtitle | 16 / 24 | rooms, sections; reading text on phones |
| Body | 14 / 20 | everything that is read |
| Caption | 12 / 16 | labels, times, notes |

## Space

2 4 8 12 16 24 32 40 48 64 80 96 160. One relationship, one space:

- **touching** (one soft line): rooms of one picture;
- **8**: a mark and its word, a label and its field, controls of one set;
- **16**: a title and what it names, a toolbar and its list;
- **24**: one field and the next, the inside of a room;
- **32**: one section and the next, two columns of fields, the page's margin;
- **48**: a new part, the last field and its buttons.

## Composition

- **A page** is a stack of framed sections on one axis, at most 1232px wide.
- **The star**, a frame inside the frame, holds the one main figure.
- **A list** is its controls, then its rows in one frame.
- **A form** is twin columns under a title, its buttons on the axis.
- **A sheet** (sign-in, consent, a payment's state) is one frame alone in the window.

## Icons, data, motion

- **Icons** are drawn on 24 units with square caps and a stroke of 1.5. They are 16px beside 14px words. An icon acts or tells a state; a title has no ornament.
- **Series** in charts: purple, orange, teal, coral, in this order, each with its own dash or pattern and its value in words. A fifth is ink. Charts of one time stand one above the other.
- **Motion** answers: 70ms for a surface, 110ms for a fade, 150 to 240ms for something that opens. Controls never grow, lift or slide. Who asks for less motion gets none.

## The earth

The picture of the landing page (`frontend/src/components/home/networkGlobe.ts`): the land as about twelve thousand dots, one a degree, larger where the light falls; a band of signs that reads the land from pole to pole; six cities (London, Amsterdam, Los Angeles, Shanghai, Osaka, Singapore) and the lines between them. The cities and lines are planned by hand. They show no status, no address and no order of importance. Land: Natural Earth, public domain.

Where a graphics card helps, the ground and the air are drawn by it (`home/earth/`, owner, 26 December 2026). The rules of that picture:

- **Points and signs only**, in the inks of the page, on white paper as on black. No glow, no gradient, no photograph.
- **Every part is a body in the space of the earth**, in one projection; what lies behind the earth is hidden by it.
- **What moves, moves for a reason:** the sun stands where it really is, clouds and wind go at the speed they had, a wave runs from what set it off.
- **Orange is a city by night, red burns now, teal is a line, a wave or the wind.** On the live status the earth keeps to ink, because there colours are signals.
- **Incognito:** it shows nothing measured from us or from anybody. Strikes fall in the open sea only, never near a coast or a city.

- **Two voices on one grid:** a sign of our ASCII takes half a square and is the grain, a sign of EVA Matisse takes a whole one and says what is there: the name of a country, fire, water, 衝撃波. Never under 12 pixels.

The slogans on it are title cards on the plans of Evangelion (`journey/cards.ts`). The earth and its slogans are the one place with a Mincho.

## Words

- **Short.** No label that the layout already says. Sentence case.
- **Exact.** A button says what happens (Create key, Delete key). An error says what to do (Enter an amount above 0).
- **Honest.** What costs money, deletes or gives access is said before it happens. Old or missing data is never called good.

## Never

A cream or grey page. A round corner. A shadow. A gradient. A fifth accent. Two unequal columns. A box in a box. A number for a space that is not on the scale. The old block logo in a black square.
