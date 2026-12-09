# Hamlet Town: campaigns and events (stage 5, engine ag-town-21)

Owner, 8–9 December 2026: "事件 should now be included, it should directly reference from what happened in the
Cultural Revolution such as 游行 大批斗 集会 etc. so that events are depicted in the cities and it should now have
ideology influence, it should also have conflicts with other towns too in this regard, beyond just resource conflict;
事件 will have real influence on cities and users". On 批斗会: "it is supposed to be and should introduce casualty,
loss of population and jail system".

The principle: harm is never a benefit. Events can cost order, approval and labour; harm does not award goods or
usage points. The separate 大寨 land-improvement effect shortens crop ripening, as described below. No event changes
earned 工分, the account balance or the usage ledger; paid responses use the town's public fund. Deaths are permanent.

## The county's campaigns (运动)

Waves of two to six weeks rise and fall over the county, drawn from the region and the day like the weather
(`town/src/events.ts`, `campaignOn`): a 2 × 2 block of weather areas shares its waves, each area meeting them up to
four days apart. Each wave has a theme: 破四旧, 清理阶级队伍, 斗批改, 上山下乡, 农业学大寨, or 抓革命促生产 (a wave
that calms things).

Each town has its 热度 (fervour, 0–100) and 派性 (alignment, −100 保守 … +100 造反). Every day 热度 moves toward the
wave's pull (harder in a city, under a zealous leader; damped while a 工宣队 is stationed) and 派性 toward the leader's
leaning; both move toward the towns it is linked with. The leader is the official, by temperament (a hasty or showy
official is zealous, a soft-hearted one protective), or the player's own stance (积极, 稳妥, 保护) while they hold 事件.

## Events

At most two a day, drawn heaviest first, by 热度 and the wave's theme:

| Event | What it does |
|---|---|
| 游行 parade | 热度 up; a fifth of the works stand for the day; a little fear |
| 集会 rally | 热度 up more; a third of the works stand for the day |
| 批斗会 struggle session | names one to three people by role (a technician, a teacher, a doctor, a former cadre, a “black category” household); each is released, injured, detained or killed; their sites stop; approval falls; a former cadre taken in a hot campaign brings the radicals into the hall |
| 大字报 posters | 热度 up; the factions draw apart |
| 破四旧 | park statues and fountains taken down |
| 串联 visitors | eat the town's food; 派性 spreads along the links |
| 夺权 seizure | the radicals (a hasty or showy official) take the hall for the rest of the term |
| 武斗 fighting | buildings damaged, works nearby stopped, injuries and sometimes deaths |
| 上山下乡 | a city sends youths away; a village takes a few in |
| 工宣队 team | 热度 down; works the campaign stopped reopen; the 牛棚 empties faster |
| 农业学大寨 | the farms stand a day for terraces; the land ripens a little sooner (up to five steps) |

The heavy events (批斗会, 武斗, 夺权) ask for an answer, each with its stated cost:

| Answer | Cost | Effect |
|---|---|---|
| 积极参加 Join in | — | 热度 up; harm worse |
| 抓革命促生产 Keep production going | — | less harm |
| 保护技术骨干 Protect the skilled | — | the skilled are spared at a 批斗会; seen as 保守 |
| 调停 Mediate | 15 points | far less harm; may hold the hall |
| 请求工宣队 Send for a team | 30 points | 热度 falls, a team arrives; holds the hall |

Points come from the public fund (公积金). Under 自动 the official answers at once, by temperament; a cost it cannot
pay becomes 抓革命促生产. Under 亲自 an event waits for the player until the end of the next day, then the official
answers.

## The 牛棚, casualties and 平反

Detainees leave their homes: they do not work, and they eat a unit of the town's food a day. A crowded 牛棚 (more
than six) or an unfed one adds deaths. They come out when their term is served (longer under a zealous leader), as a
wave ebbs, while a team is stationed, or by 平反, which the player orders at 12 points of the public fund for each
person. Each death and detention is counted in the town's losses, kept for good.

A site a campaign stopped carries the mark (`stopped`, with its reason and the day it reopens): the official never
reopens it, and a player's order to reopen it is refused (`campaign`). It reopens with the campaign, a team or 平反.

The town's rules feel it too: its base mood falls a point for every ten of 热度 and with people held, its disorder
rises with 热度, and land improved by 大寨 ripens sooner (`withIdeology`). The engine and the viewer run the same.

## Between towns

The region (`backend/internal/town/ideology.go`) hands each town, for its next call, the pull of its linked towns
(their mean 派性 and 热度, friends counting more) and the day's raids. Once a day, each linked pair's relation moves
by its ideological day: alike and hot, closer; far apart and hot, further apart.

- 断交: a strained pair (below −50) on opposite sides with both towns at 热度 40 or more breaks off: no aid, gifts,
  barter or relief, by officials or customers (`severed`).
- 武斗 between towns: a badly strained pair (below −65), both at 热度 55 or more, alignments 60 apart, may clash on a
  day; both towns take a raid as hard as the other runs hot.

A raid arriving after the town settled that day makes the idle town a candidate for the next worker tick, without
waiting for new usage or an hour of ordinary production. Under 亲自 it waits for an answer; under 自动 the official
answers and pays once. A raid first stored just before midnight remains owed on the following day, even if the next
region write no longer draws it. Region input writes lock the town row and retain unhanded raids; an advance never
overwrites those inputs.

`agIdeology.raided` keeps up to 256 (`RAIDS_KEPT`) `{id, day}` records by the region's original raid ID, for the day handed and the
next. `summary.ideology.raided` lists those IDs for worker dispatch. Repeated inputs, including an after-midnight
retry, do not repeat a raid or keep the worker spinning. No-op raids are acknowledged too. This does not repeat the
day's natural draw, custody, food or casualties. Linked-town influence remains a daily pull: a changed input after
settlement affects the next settlement. The earlier unpublished `{day, ids}` draft format is not a live-save format.

## On the page

- 运动, beside 谁来管: the wave and its theme, the 热度 meter, the 派性 track, who answers, what waits (with the
  answers and their costs), the 牛棚 and 平反, the casualties, today's events in plain words, and the player's stance.
- 谁来管: the 事件 switch is open.
- The inspector says why a campaign stopped a site and when it reopens, and offers no restart.
- The journal names each event, its answer and what it cost.
- 邻里互助 and the county map mark 断交 and 敌对 pairs; the map shows each town's leaning as a pip at its seal and
  today's events as a red banner (a gathering) or smoke (fighting); the world atlas shows the same, and its signs
  tell all twelve levels apart (the four of old, then the city's frame with a mark: a dot, a bar, a cross, corner
  ticks, a cluster, a tower, a dome, a stepped crown).
- The town shows the day's events where they happen: crowds before the hall with red banners, small flags and
  armbands, the 批斗会's stage, the 牛棚 with its fenced yard, a 大字报 board, columns marching along the roads, a
  barricade with smoke, members at the terraces. Banners, flags, armbands, placards and posters are shapes only, never
  writing and never a star.

## Adoption and release checks

- Existing saves adopt the current day's campaign, without replaying historical years of events or casualties.
  The engine and save writer are 21; writer 20 refuses writer-21 saves and is a read-only rollback target.
- Migration 907 adds nullable `towns.ideology_inputs` and widens the existing command-kind constraint. It does not
  rewrite saves or the permanent usage ledger. Verify it twice on a disposable PostgreSQL copy, preserve existing
  commands and migration ledgers, and rehearse old-gateway compatibility before the guarded production rollout.
  Migrations 903–906 must not be replayed.
- Check actual current-day adoption, summary/save agreement, permanent-loss counters, shared facility quotas,
  private command scope and cross-town map privacy. Repeated raids and repeated answer keys must not charge or
  apply physical effects twice. Test same-day reload and compiled old-save upgrades as well as fresh towns.
- Render event families through the real viewer in WebGPU and WebGL: crowds, columns, stage, custody shed,
  posters, barricade and terraces. Verify phone framing, all turns, export, clearing and lifecycle, with the existing
  40 ms mean-frame budget. Synthetic event histories are renderer fixtures, not evidence of naturally occurring
  customer events.
- A merged PR or package is not live acceptance. Verify the immutable package, controller, loaded listener,
  current public assets on both origins, private authorization and activity invariance, preserved saved towns and
  subsequent real usage through a later natural poll. Never restore an old database or strip the writer guard.
