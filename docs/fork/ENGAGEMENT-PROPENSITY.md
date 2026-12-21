# Engagement (积极度)

Owner, 10 December 2026: the Usage Town game was retired as a failed internal beta
([USAGE-TOWN-SUNSET.md](USAGE-TOWN-SUNSET.md)); its mathematical engagement algorithm is kept, and the engagement
computation is turned into an automatic, statistical estimate of every customer's real-time spending habits and the
chance of their next top-up. Administrators only: `/admin/engagement` (sidebar: 客户 › 积极度).

Code: `backend/internal/engagement` (the handler is mounted at `/api/v1/admin/engagement`), page
`frontend/src/views/admin/EngagementView.vue` with `components/admin/engagement/*`, client
`frontend/src/api/admin/engagement.ts`, locales `engagement.ts`, styles `ag-system.css` §28.

## Data

| Source | What it gives | Window |
|---|---|---|
| `town_usage_daily` (the permanent ledger, ingested every minute) | each Shanghai day's requests, tokens and spend | all days |
| `usage_logs` | spend by day split by what paid (`billing_type` 0 = balance), requests by hour and weekday, spend by model | 90 days (retention) |
| `redeem_codes` of type `balance` and `admin_balance`, status used | top-ups (positive) and administrators' deductions (negative); a day whose moves add up to a credit is a top-up day, so a same-day correction cancels | all |
| `users` | balance, status, opening date | now |

Customers are live (`deleted_at` null), non-administrator accounts with status `active` that have any use, top-up or
balance. All amounts are in balance units (the page shows yuan through `formatCny`).

## The kept engagement mathematics (`kept.go`)

Unchanged from the engine (`ag-town-21`) and checked against its frozen answers on every test run:

- **工分 (points)** for a day: 0 without use, else `6 + 40·(spend ¥ / 15) + 40·(work / 5,000,000)`, where
  work = input + 4·output + 1.25·cache writes + 0.1·cache reads.
- **Ladder**: lifetime points to a level 0–11 (from 0, 150, 1,500, 15,000 … 1,000,000) and an earned scale.
- **Momentum law** (the town's upkeep law): keeping a scale S costs `U(S) = u·S^1.5` points a day from a reserve the
  customer's own points fill (at most 120 days of the earned scale's cost); an unpaid day loses `κ` of scale per point
  short, a fed day regains half the lapsed scale as far as the reserve carries 30 days. `vitality = kept ÷ earned`, and
  the condition is thriving / recovering / cooling / lapsing / lapsed / dormant (the town's thriving / recovering /
  hungry / famine / ruined / abandoned, same thresholds).
- **Continuity**: a week qualifies at 560 points beyond the daily presence grant; commitment (0–4) counts the marks
  2, 4, 8 and 12 qualifying weeks spread over enough of the calendar; tenure runs from the first qualifying week.

## The statistical model

1. **Activity and lapsing: BG/BB** (Fader, Hardie and Shang 2010). One opportunity per Shanghai day after a customer's
   first active day. While "alive" a customer uses AG on a day with probability `p ~ Beta(α, β)`; before each day an
   alive customer stops for good with probability `θ ~ Beta(γ, δ)`. The four parameters are fitted to every customer by
   penalised maximum likelihood (Nelder–Mead on log-parameters, a N(0, 3²) prior on each). A customer's history
   `(x, tₓ, n)` gives `P(alive)` and the posteriors of `p` and `θ`. Today counts once it has use. A customer who has
   never used AG is treated as if the account's opening were the first active day.
2. **Spend: gamma-gamma** (Fader, Hardie and Lee 2005). An active day spends nothing with probability z (Beta-smoothed
   towards the population's share); a paid day spends `Gamma(p, ν)` with `ν ~ Gamma(q, γ)` across customers (`q > 1`,
   so the population has a finite mean). A customer's expected paid day is `p(γ + Σs)/(p·x + q − 1)`: thin histories are
   pulled towards everyone else. Days are weighted by recency (half every 30 days) over 90 days. A lognormal was tried
   first and rejected: its tail made 30-day expectations run away on real data.
3. **Top-ups: a discrete-time hazard**, one trial per customer-day over the last 90 days, logistic in the state at the
   start of the day, fitted by ridge-penalised IRLS (λ = 2 on standardised inputs; fewer than eight top-up days fit the
   base rate only):
   - `topped_up`, `frequency` (log of (top-up days + ½) ÷ (days open + 7));
   - `overdue`: log((days since the last top-up + 1) ÷ (typical gap + 1)), the typical gap being the customer's own
     geometric mean gap (each earlier gap counting 0.7 of the one after it) pulled towards the population's as if that
     were two more gaps: some customers top up a little every day, others monthly;
   - `runway`: log(1 + balance ÷ recent daily balance spend), capped at a year (the balance is the old town's granary);
   - `idle`, `never_active`: log days since the last use (or since opening), and whether they never used AG;
   - `vitality`: the momentum law's vitality at the previous close.

   Past balances are rebuilt backwards from today's balance with the recorded top-ups, deductions and what the
   balance paid for usage. Refunds, rebates and other movements are not in those records, so a rebuilt balance is
   approximate (kept at zero or above).
4. **Simulation**: per customer, 4,000 paths (1,500 above 300 customers) of 30 days in 24-hour steps from now. Each path
   draws alive/p/θ/ν from the posteriors, then each day: an alive customer may stop (θ), is active with p, spends from
   the gamma; the balance pays its share. Until the path's first top-up, the hazard gives that day's chance from the
   path's own state, and a top-up adds the customer's typical amount (their median top-up day pulled towards the
   population's in log terms). Only the first top-up is simulated: what a top-up does to the next is not known well
   enough to chain them. The seed is the customer and the day, so a refresh over unchanged data gives the same figures.

Outputs per customer: `P(top-up)` within 1, 7 and 30 days and the curve, the median wait, the expected next top-up
(chance × typical amount), 7- and 30-day spend with 10th–90th percentiles and the day-by-day path, the chance the
balance runs out within 7 and 30 days without a top-up and the median day it does, `P(alive)`, the daily activity
chance, the expected daily spend, the balance's share, the busiest hours, weekdays and models, and the three inputs
that move the customer's odds most against an average customer-day (`effect` = coefficient × standardised input).

## Validation

Every refit backtests the hazard: at each of the last 30 days with seven days of outcome after it, the model is refitted
on the days before and its seven-day chance for every customer that day is scored against what happened (Brier score),
beside the base rate alone. The page states the score, the base rate's and the difference. The engine's frozen samples
pin the kept mathematics; BG/BB is checked to be a proper distribution over histories, its closed-form expectation, and
recovery of known parameters; the gamma-gamma and ridge fits recover known parameters; the simulator is checked for
reproducibility, coherent intervals and its response to the balance.

## Automation

`engagement.Service` starts with the server and needs nothing switched on (`ENGAGEMENT_DISABLED=true` stops it; the page
then says so):

- every minute: ingest new usage into the ledger (under advisory lock `0x41477477`, the key the town's ticks held), read
  balances, top-ups and the ledger, and recompute every customer's forecast;
- every 15 minutes, at start and on a new day: re-read the usage window and refit every population model;
- `POST /api/v1/admin/engagement/refresh` recomputes at once (`?refit=1` refits too), at most every ten seconds.

Nothing is stored except the ledger; forecasts live in memory and are recomputed after a restart.

## API (administrators only; the handler checks the role itself, `Cache-Control: private, no-store`)

- `GET /api/v1/admin/engagement/overview`: `computed_at`, `ledger_through`, `paths`, `summary`, `model` (fitted
  parameters, coefficients, backtest, windows, `version`) and `customers` (sorted by the seven-day chance).
- `GET /api/v1/admin/engagement/customers/:id`: one customer with the spend path, 60 days of history (spend, balance
  spend, points, top-ups, vitality), hours, weekdays, models, momentum, the BG/BB history, the spend posterior and the
  top-up history.
- `POST /api/v1/admin/engagement/refresh`.

## Limits

- A small population makes every parameter uncertain; the priors, ridge and shrinkage keep them sensible, and the
  backtest says how much the model adds. Read figures as probabilities, not promises.
- Administrators' credits count as top-ups (offline payments are credited that way); a gift credit looks the same.
- Vitality only varies once a customer has run through the momentum law's reserve (up to 120 days of their own
  points), so its coefficient is zero until the data shows it.
- `ModelVersion` (`engagement-propensity-2`) names the model's form: change it with the inputs or the law.

## Dashboard interface (10 December 2026)

The page, navigation and document title are **积极度 / Engagement**. Customer-facing interface copy describes activity
and forecasts without the retired feature's origin story. Historical implementation and migration records remain intact.

The surface follows the existing admin dashboard: a compact refresh toolbar, four overview figures, a cumulative
first-top-up outlook with 7/30-day controls, the six engagement states, and searchable/sortable customer insights.
The outlook sums the customer CDFs, so it represents expected distinct customers, not repeated payments or revenue.
Population figures and distributions stay independent of table filters. Model method, coefficients, backtest and the
manual refit control sit in a disclosure below the customer table. Forecasts keep their automatic update schedule.

Customer details open by pointer or keyboard and group probability, spending, balances, preferences and engagement
indicators into dashboard panels. The spend chart retains its actual line, forecast median and P10–P90 band. Both
themes use the shared chart system; the band re-reads ink when an open dialog changes theme. A customer without
history starts its forecast at zero. Failed reads preserve the last overview and offer a retry.

Reference patterns were selected through **awesome-design-md** from the pinned
[VoltAgent collection](https://github.com/VoltAgent/awesome-design-md/tree/dd50aa80080529ed23ef8e5a908e3fbd298ce625):
[Linear](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/linear.app/DESIGN.md)
for restrained hierarchy and progressive disclosure, and
[Mixpanel](https://github.com/VoltAgent/awesome-design-md/blob/dd50aa80080529ed23ef8e5a908e3fbd298ce625/design-md/mixpanel/DESIGN.md)
for large tabular figures, fine rules and analytics grouping. These are third-party analyses by getdesign.md, not
affiliated with those brands. AG's own `DESIGN.md` determines typography, square corners, black/white surfaces,
zone accents and semantic signals; no reference fonts, brand assets or marketing compositions are copied.
