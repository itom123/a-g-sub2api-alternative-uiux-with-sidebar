# Engagement (积极度)

Owner, 10 December 2026: the Usage Town game was retired as a failed internal beta
([USAGE-TOWN-SUNSET.md](USAGE-TOWN-SUNSET.md)); its engagement computation became an automatic, statistical estimate
of every customer's spending habits and the chance of their next top-up. Administrators only: `/admin/engagement`
(sidebar: 客户 › 积极度).

Owner, 26 December 2026: the figures were wrong, every customer read as active. The activity, top-up and profile
models were rebuilt (`engagement-forecast-3`). What was wrong:

| Defect | Cause | Now |
|---|---|---|
| Every customer was "thriving", even one who never used AG | the state came from the retired game's upkeep law, whose reserve of points lasts up to 120 days | the state is read off the forecast and the customer's own past four weeks |
| Gifts, compensation and corrections counted as top-ups | every administrator's credit was a top-up | only the code of a paid order is a top-up |
| Weeks before online payment opened taught the model that nobody pays | they were training days | they are left out |
| The 30-day top-up amount was far too low | each customer's first top-up only | every top-up in the 30 days |
| Rebuilt balances drifted | affiliate transfers were missing | every recorded move is read |
| Intervals were too narrow and nobody checked | the simulation's own spread was shown | intervals are widened by what past forecasts missed by, and their record is on the page |

Code: `backend/internal/engagement` (the handler is mounted at `/api/v1/admin/engagement`), page
`frontend/src/views/admin/EngagementView.vue` with `components/admin/engagement/*`, client
`frontend/src/api/admin/engagement.ts`, locales `engagement.ts`.

## Data

| Source | What it gives | Window |
|---|---|---|
| `town_usage_daily` (the permanent ledger, ingested every minute) | each Shanghai day's requests, tokens and spend | all days |
| `usage_logs` | spend by day split by what paid (`billing_type` 0 = balance), the days on which each hour saw use, spend by model and by client (User-Agent product) | 90 days (retention) |
| `redeem_codes` of type `balance` and `admin_balance`, status used | balance moves. A `PAY-` code is a paid order: the only top-up. Another code, an administrator's credit or a deduction moves the balance and nothing else | all |
| `user_affiliate_ledger` transfers | balance moves | all |
| `user_subscriptions` | whether a subscription covers the customer, and until when | all |
| `users` | balance, status, opening date | now |

Customers are live (`deleted_at` null), non-administrator accounts with status `active` that have any use, balance move
or balance. All amounts are in balance units (the page shows yuan through `formatCny`).

## The statistical model

Every forecast, the backtest and the training rows are read off one timeline per customer (`customer.go`): what was
known when each day began, and what the day brought. Past balances are rebuilt backwards from today's.

1. **Activity** (`activity.go`): will the customer use AG on a day? A daily logistic regression on
   - `rate`: the log odds of their recent days of use, each day counting half of the one three days after it, pulled
     towards the population by about one day of evidence;
   - `idle`: the square root of the days since the last use;
   - `paid`: whether they ever paid (a top-up or a subscription).

   It replaces BG/BB (Fader, Hardie and Shang 2010), which gives each customer one rate for life and so noticed a change
   late.
2. **Top-ups** (`topup.go`): does the customer pay on a day of use? People pay when they come to use AG, so only days of
   use are asked (every recorded top-up day was one). A daily logistic regression on
   - `frequency`: their own top-up days per day of use, starting from half a top-up in six days;
   - `burn`: what the balance paid per day lately (half-life seven days);
   - `balance`: what is left when the day begins.

   Three inputs are what the events carry, at about ten events each.
3. **The regression** (`logit.go`) is the same for both: a ridge penalty (λ = 2 on standardised inputs) and a covariance
   that is robust to one customer's days resembling each other (the clustered sandwich of Liang and Zeger 1986, with the
   prior's precision in its middle). Fewer than eight events, or eight non-events, or three customers fit the base rate
   only.
4. **Amounts** (`sampler.go`): a day's spend is drawn from the customer's own days of use (half-life seven days), a
   top-up from their own top-ups, each with a small share of everyone's. The weights themselves are drawn by the Bayesian
   bootstrap (Rubin 1981), so a thin history gives a wide forecast. No distribution is assumed.
5. **Simulation** (`forecast.go`): 100 draws of both regressions' coefficients, 20 paths each (10 above 300 customers), 30
   days in 24-hour steps from now. On each day the customer comes or not; on a day of use they top up or not, as often as
   the path brings it, and spend; the balance pays its share while it lasts. The draws are the same for every customer, so
   sums over customers keep what their errors have in common. The seed is the customer and the day: unchanged data give
   unchanged figures.
6. **Intervals** (`intervals.go`): the simulation expects the coming weeks to look like the last ones, so its own 80%
   intervals are too narrow. The backtest measures how far past them the truth fell and every spend interval is moved out
   by that much: conformalised quantiles (Romano, Patterson and Candès 2019), each end on its own, on the log scale, growing
   with the square root of the days ahead. A forecast counts half as much for every two weeks it is older (Barber, Candès,
   Ramdas and Tibshirani 2023), so the intervals narrow by themselves as use settles.

### The state (`state.go`)

| State | Rule, in this order |
|---|---|
| 未启用 `not_started` | never used AG |
| 流失 `lapsed` | under an even chance of any use within 30 days |
| 沉睡 `quiet` | under an even chance of any use within 7 days |
| 新客 `new` | less than seven days of own past before the last seven |
| 降温 `cooling` | the last seven closed days' mean spend fell below 0.7 of the four weeks before, at least 80% certain |
| 升温 `rising` | it rose above 1/0.7 of them, at least 80% certain |
| 平稳 `steady` | everyone else |

The certainty is the Bayesian bootstrap's over both spans, which assumes nothing about how uneven the days are. `score` is
the share of the coming seven days the customer is expected to use AG on, 0–100.

### The profile (`profile.go`)

Every label is a recorded fact or carries its evidence; without enough of it, it says so.

- **Payer**: a subscription in force, top-ups, or not yet paid.
- **Segment**: payer × state, in the state's own words: 付费 · 升温, 付费 · 平稳或新客, 付费 · 降温, 付费 · 沉睡或流失, 试用 · 在用 (cooling included:
  they still come), 试用 · 沉睡或流失, 未启用. It says what a follow-up is for.
- **Value class**: ABC by expected 30-day spend: A the first 80%, B the next 15%, C the rest.
- **Rhythm**: workdays or weekends when one side sees a tenth more days of use with 90% certainty (Beta posteriors, at
  least 21 days known); else any day.
- **Main client, main models, busiest hours** (by days on which the hour saw use, not by requests).

### What the retired engine still gives (`kept.go`)

工分 (points), the ladder (level 0–11) and continuity (qualifying weeks, commitment 0–4, tenure) are unchanged from the engine
(`ag-town-21`), checked against its frozen answers on every test run, and shown as indicators. The upkeep law is gone:
nothing reads a customer's state from a store of points any more.

## Validation

Once a day, and whenever a refit is asked for, the forecasts are made again as they would have been on each of the last 45
days with a closed week after it, every model refitted to the days before (rolling origin), and scored:

- **Seven-day chances** (use, top-up): Brier score against the earlier weeks' base rate, as a skill. Customers' weeks
  overlap and resemble each other, so the skill's 90% interval resamples whole customers. AUC, and events forecast against
  events seen.
- **80% intervals** one to four weeks ahead: how often the truth fell inside the simulation's own, and inside the widened
  one with each margin learned only from what was known by then.

The page states the skill with its interval, also when the interval reaches below zero. Above 200 customers an even sample
is replayed; the models still learn from everyone.

Against the old model on the same past days (26 December 2026, 30 cutoffs): the seven-day activity chance has 22% less
squared error, a difference whose 90% interval excludes zero. The seven-day top-up chance has 14% less, also clear of zero;
given the cleaned payments the old top-up model does as well, so that gain is the data's, not the form's. The old state
called every past customer-day "thriving".

## Automation

`engagement.Service` starts with the server and needs nothing switched on (`ENGAGEMENT_DISABLED=true` stops it; the page
then says so):

- every minute: ingest new usage into the ledger (under advisory lock `0x41477477`, the key the town's ticks held), read
  balances, moves, subscriptions and the ledger, and recompute every customer's forecast;
- every 15 minutes, at start and on a new day: re-read the usage window and refit both regressions;
- on a new day: the backtest;
- `POST /api/v1/admin/engagement/refresh` recomputes at once (`?refit=1` refits and backtests too), at most every ten
  seconds.

Nothing is stored except the ledger; forecasts live in memory and are recomputed after a restart.

## API (administrators only; the handler checks the role itself, `Cache-Control: private, no-store`)

- `GET /api/v1/admin/engagement/overview`: `computed_at`, `ledger_through`, `paths`, `summary`, `model` (both regressions
  with standard errors, the backtest, windows, `version`) and `customers` (sorted by the seven-day top-up chance).
- `GET /api/v1/admin/engagement/customers/:id`: one customer with the spend path, 60 days of history (requests, spend,
  balance spend, points, top-ups), hours, models, clients and every balance move with its source.
- `POST /api/v1/admin/engagement/refresh`.

## Limits

- A small population makes every parameter uncertain. The priors, ridge and shrinkage keep them sensible, and the backtest
  says how much the model adds. Read figures as probabilities, not promises.
- Seven-day top-up chances have run about one and a half times too high in the backtest.
- A subscription in force is assumed to renew. The effect of a promotion cannot be known ahead.
- An offline payment credited by an administrator is not seen as a top-up: no record tells it from a gift.
- A change of state needs evidence: about one in nine histories that change by chance alone is still flagged.
- `ModelVersion` (`engagement-forecast-3`) names the model's form: change it with the inputs or the law.

## Dashboard interface

The page, navigation and document title are **积极度 / Engagement**.

1. Four figures: customers expected to top up within 7 days, top-up amount and spend over 30 days with their 80% intervals,
   balances that run out within 7 days.
2. Two pairs of twins: the top-up outlook (7 or 30 days; the curve counts distinct customers, the figure beside their sum
   counts payments) beside the seven states, and the spend share (added up from the largest customer down) beside the segments.
3. The customers: filters 全部, 可能充值, 余额告急, 需要回访, 可转化; search; the way of paying and value class under the address; the
   state with the days of use expected this week; the chance's interval and reasons in its tooltip.
4. A customer opens in a dialog with four views: 预测, 画像, 余额, 指标.
5. 模型与可靠性, folded: the backtest with its intervals, the method, both regressions' coefficients ± standard error and the
   manual refit.

A forecast's chance stops at <1% and >99%: it is never certain. Population figures stay independent of the table's filters. Failed reads keep the last overview and offer a retry.

Reference patterns were selected through **awesome-design-md** from the pinned
[VoltAgent collection](https://github.com/VoltAgent/awesome-design-md/tree/dd50aa80080529ed23ef8e5a908e3fbd298ce625):
[Linear](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/linear.app/DESIGN.md)
for restrained hierarchy and progressive disclosure, and
[Mixpanel](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/mixpanel/DESIGN.md)
for large tabular figures, fine rules and analytics grouping. These are third-party analyses by getdesign.md, not
affiliated with those brands. AG's own `DESIGN.md` determines typography, square corners, black/white surfaces,
zone accents and semantic signals; no reference fonts, brand assets or marketing compositions are copied.
