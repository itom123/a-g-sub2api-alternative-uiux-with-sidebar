# town: 用量小镇's engine and viewer

AG's Usage Town, built on a vendored copy of [Inkline Town](https://github.com/SandroMaglione/inkline-town)
(`inkline/`, Apache-2.0, see `inkline/UPSTREAM.md`). Plan: `../docs/fork/USAGE-TOWN.md`. API and
viewer contract: `../docs/fork/USAGE-TOWN-API.md`.

```sh
npx pnpm@10.17.1 install --ignore-scripts   # applies patches/pixi.js@8.23.0.patch
npx pnpm@10.17.1 typecheck
npx pnpm@10.17.1 test                       # engine tests (about 30 s)
npx pnpm@10.17.1 build                      # engine → backend/internal/town/engine, viewer → frontend/public/town-viewer
node scripts/journey.ts 4242                # a customer's journey (growth, a year's decline, the return), saves in output/journey
```

- `src/engine.ts`: advances one town (growth, seat, upkeep's fall and rebuilding, neighbours'
  goods). Same input, same town.
- `src/points.ts`: the town's own unit: points for each day of use (use first, then tokens and
  spend with diminishing returns), so a town grows with using AG rather than with money.
- `src/upkeep.ts`: the law of upkeep in points (U(S) = u·S^1.5, the granary, the decline that slows
  as a town shrinks, regrowth) and `maintain`, which runs it over a ledger; AG's Go service runs the
  same law.
- `src/mayor.ts`: the official, derived from Inkline's balance bot (`AG:` marks every change).
- `src/weather.ts`: the day's weather by area (East China's year, in spells), how it changes growth,
  and the disasters it brings (fire, storm, flood, frost, pests).
- `src/temperament.ts`: the official's temperament (实干 … 抠门): what it notices, its mistakes, what
  it keeps back from the fund, fire watches, preparation, rebuilding, dealings with neighbours.
- `inkline/src/render/pixi3d/assets/period.ts` (AG, inside the vendored renderer): the period look's
  materials by building and home, the repaint of Inkline's bright accents, and the hints the
  viewer sets (willows by water, frost from the day's weather). Every vendored edit is marked
  `AG change:`.
- `src/chance.ts`: the engine's only chance, a pure function of whole numbers (the Go service
  computes the same).
- `src/tiers.ts`: the ladder. `src/names.ts`: stems and names.
- `src/rules.ts`: fed and collapse rule patches (no fire, sickness or theft of the town's own making,
  fires lit by the weather spread gently, the day's weather patches, ranks set by AG).
- `src/cli.ts`: the engine as a command for the Go service (`advance`, `describe`, `name`).
- `src/viewer.ts`: the browser viewer (`mountTown`, with `theme: "dark"` and `darkPalette`): the town as
  2:1 pixel art, the policy line's works on open land, pixel weather, AG's glitch on a saved change.
- `src/policy.ts`: a town's 大方针 from its founding official's temperament, and the works it plans as
  development is earned (all three sectors). `src/reveal.ts`: the saved-change glitch.
- Renderer (inside `inkline/`, AG's files): `pixel-art.ts` and `pixel-style.ts` (the pixel pass and the
  material surfaces), `assets/commune*.ts` (architecture families, people, vehicles, crews, land),
  `assets/landmarks.ts` (planned works). References: `../docs/fork/HAMLET-TOWN-ARCHITECTURE-REFERENCES.md`.

Bump `ENGINE_VERSION` in `src/cli.ts` whenever the same input could give a different town.
Node 22.18 or later runs the TypeScript directly (tests, scripts); the built engine runs on any
Node that supports ES modules.
