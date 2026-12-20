# v0.2.30 integration and acceptance

Official stable tag `v0.2.30` (annotated object
`6d6e2ec9b296e036c91f32bcac7a61157e543ec3`) resolves to
`bbdd6de93857a7c3c1a678488f9a963ba4406896`. The starting fork main is
`d5f2b0b6d376aa3aadbc096323869aecdb2e9d07`.

`coverage-detail.json` maps the current fork delta and all overlapping upstream
paths to the prior 41 feature areas plus managed employees/devices and global
reasoning mappings. The accompanying inventories include every changed path,
including additions, deletions and changes outside registry pattern matches.
Validation remains pending until its actual receipt is recorded. Historical
acceptance is not evidence that this version has deployed.

## Conflict and behavior review

- Gateway Messages retains AG auth/routing latency hooks and subscription billing
  while adding upstream nonstream disconnect draining. Client disconnect can keep
  a concurrency slot and charge completed upstream usage for up to 1800 seconds by
  default; `0` opts out. Existing shutdown bounds and host settings remain intact.
- Gateway routes retain global reasoning policy and the scoped Desktop model
  dispatch, with upstream opt-in file staging/video-read dispatch. The new video
  bridge remains disabled globally by default; per-account/channel overrides keep
  upstream precedence. This merge does not enable it or alter saved permissions.
- Channel cache retains both the Desktop pricing failure signal and upstream's
  error-fallback signal. An unavailable cache must never imply free pricing.
- Frontend keeps the AG icon, boot frame, saved theme and title while adding the
  upstream standalone PWA manifest.
- Composite CC Switch adds Claude Code and Gemini choices in the existing verified
  route/model modal. Discovery uses the selected configured HTTPS route and current
  key, rechecks permission before handoff, and filters the client model list.
  Codex retains its authenticated manifest and HTTP-only Composite transport;
  native OpenAI keys retain explicit HTTP/WebSocket choice. No default model or
  browser-origin endpoint is substituted. The upstream key quota-reset regression
  is ported to the fork's current test selectors. Its three parameterized cases
  increase the required KeysView suite from 29 to 32; CI's exact suite-membership,
  count and all-cases-passed verifier is retained with that reviewed new count.
  Upstream channel tests use the fork's accessible icon-button labels and isolate
  unrelated pricing panels. Animation tests start a fresh fake clock after shared
  setup; all four unmount phases and the intermediate/final percentage assertions
  remain. The existing login fixture includes the already-required tab-session
  ownership callback. These fixture adjustments do not change runtime behavior.
- Upstream usage precision, per-turn WebSocket billing and disconnect changes are
  combined with subscription-first settlement, CNY notifications, AG Ops, Desktop
  credential/auth hooks and the existing global reasoning policy. Existing guards
  and new upstream tests must pass; financial behavior is a release gate.

## Database and generated sources

All 339 existing SQL files are byte-identical to current fork main. Upstream adds
or changes no migration, Ent schema or Wire input versus the integrated v0.2.29.
No production SQL is expected. The restored-copy deployment canary must verify
the actual live ledger and see zero pending migrations; source equality cannot
replace that check. Ent/Wire regeneration and both old/new business canaries are
tracked in the execution receipts.

## Delivery gates

Require final-head CI, Fork guard and Security Scan against fresh main before
merge; then require independent exact-main gates and its immutable darwin/arm64
package. Retain the existing daily activation window, locks, backoff, protected
configuration and puller/controller procedure. No clock override is authorized
by the recurring task. Release publication alone does not complete live rollout.
