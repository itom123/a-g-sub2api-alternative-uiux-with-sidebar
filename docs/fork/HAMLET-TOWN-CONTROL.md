# Hamlet Town: the player's hand (stage 4, engine ag-town-20)

Owner, 8 December 2026: "users now should be allowed to change everything ... surely we should allow autopiloting
as the default, but users should be able to get involved much as possible". The official still runs every town by
default (自动); a player may take any part of it into their own hands (亲自), and may give the town orders whatever
the switches say.

## Who runs what (谁来管)

| Part | What the player holds when it is 亲自 |
|---|---|
| 建设 Building | Placing buildings, homes, roads, paving, greens and furnishings; pulling down; upgrades |
| 生产 Production | Stopping and restarting works (and closing homes) |
| 贸易 Trade | What the town sells and buys, the reserve it keeps, the two tax rates |
| 维修 Repairs | Mending what storms and floods wore down |
| 方针 Policy line | The 大方针 that plans the open land (chosen once in each level and each official's term) |
| 事件 Events | Answers to the campaign's heavy events, and the player's stance (stage 5, `HAMLET-TOWN-EVENTS.md`) |

The official never acts in a part the player holds, never pulls down or restarts what the player built or stopped
(those carry a mark), and still upgrades what the player built. While the player holds building or repairs, the
game minutes the official would have spent on them are kept for it and handed back with the part: it then builds or
mends with them. The 编制 (quota) and the homes the customer's use keeps bind a player exactly as they bind the
official: nothing a player orders can buy growth, and 工分 and the balance are never spent.

## Orders

An order is what the page's own gestures make, checked field by field by the engine (`town/src/commands.ts`):
build a kind on a cell, lay homes, roads, paving or a green, set a furnishing, pull down, upgrade, stop or restart,
mend, trade a good, set the reserve or a tax, switch a part, choose or hand back the policy line, hand a building
back. It costs the town's own coins and goods, as the official's would. Each comes back applied (or applied in part:
fewer homes than the stroke, as many as upkeep keeps) or refused with the town's own reason: short of coins or a
good, no room, locked (too few people), rank too low, over the 编制, homes not earned, the granary empty (nothing is
built, restarted or bought while it is), nothing there, not damaged, the line already chosen this level and term.

Orders queue on the server (`town_commands`, migration 906, one per idempotency key) and are applied at the town's
next engine call, oldest first, 24 at most a call; a town with orders waiting is called at once. The answers are
written in the same transaction as the save they changed, so an order is never lost or doubled.

## On the page

- 谁来管, beside the land: each part's 自动/亲自 switch, the time the official is keeping, the policy line (the
  founding official's until the player chooses one), the trade line when the player holds trade, and the last orders
  with how each went.
- 施工, from the town's header: a palette under the stage (homes, roads, paving, greens, pulling down, and every
  kind with its cost, its 编制 used of its cap, or what unlocks it). With a tool in hand the stage's taps and strokes
  become orders; an order waiting stands as a ghost where it will go until the town's next save.
- The inspector: 停工/复工, 升级, 修缮, 拆除 (asked twice) and 交还官员 for what is picked.

The administrator plays their own town the same way.
