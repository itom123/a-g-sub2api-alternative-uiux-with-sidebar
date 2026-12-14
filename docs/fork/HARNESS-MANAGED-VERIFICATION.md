# Managed Harness verification and integration entry

The managed wire is frozen in HARNESS-MANAGED-V1-WIRE.md. Tests use only synthetic identities, keys, PINs, quotas and upstream data. Fixture labels such as fixture-employee-a describe examples; the desktop lead's sample adapter substitutes a fixed synthetic UUID where a production UUID parser is exercised. Production identifiers remain typed UUIDs/32-hex/safe integers.

## Reproduce the isolated service test

Prerequisites: the repository's Go toolchain/dependencies and local PostgreSQL server binaries (the directory containing initdb, postgres and pg_ctl). The test does not accept an application DSN, use an existing database, or require production Redis/provider credentials.

From backend on PowerShell:

~~~powershell
$env:HARNESS_TEST_PG_BIN = '<local PostgreSQL bin directory>'
go test -p 1 ./internal/harness -run TestHarnessLifecycleIsolatedPostgres -count=1 -timeout 120s
~~~

Use the project's safe_run.py wrapper on the owner's Windows machine, as for other heavy Go checks. PostgreSQL is started in a fresh temporary directory on a random loopback port and stopped by test cleanup. Redis protocol/nonce/TTL operations use miniredis from the existing Go test dependencies. This entry is a broker/Gin/SQL integration fixture, not a running production-like web instance or a packaged desktop acceptance test.

The lifecycle covers owner isolation, two approved installations sharing one employee key/PIN, concurrent browser decisions converging, one-time redemption, typed private quota, owner-only device usage reconciliation, refresh rotation/replay, shared ten-attempt PIN lock, approved reset followed by explicit sign-in, single-device revocation, employee pause/resume, stale approved requests after revocation, same-key-ID secret replacement, and retirement with an unusable key.

Other relevant commands from backend:

~~~text
go test -p 1 ./internal/harness ./internal/desktop ./internal/server/middleware ./internal/server/routes ./cmd/server -count=1
go test -p 1 ./internal/service ./internal/handler -run 'TestHarness|TestDesktop|Test.*Image|TestOrdinaryPinned' -count=1
golangci-lint run --timeout=30m
~~~

Public proof-vector tests verify the fixture's exact signed bytes/signature. Image catalog tests cover native OAuth without explicit mapping, API-key aliases, images/any endpoint routes, wildcard ACLs, unavailable/ambiguous ownership, excluded native Gemini protocol and chat/image separation. Cached API-key/group policy is not mutated by a restricted request. Pinned chat metadata is preserved while image entries require explicit scope. Provider/funding/fragmented SSE errors and diagnostic headers use employee-safe output.

## Web checks

From frontend, use the package-manager version compatible with the existing lockfile (pnpm 9.15.9):

~~~text
pnpm exec vue-tsc --noEmit
pnpm exec eslint src/App.vue src/api/harness.ts src/components/harness src/stores/harness.ts src/stores/__tests__/harness.spec.ts src/views/user/HarnessView.vue src/i18n/locales/en/harness.ts src/i18n/locales/zh/harness.ts src/navigation/zones.ts
pnpm exec vitest run src/stores/__tests__/harness.spec.ts src/components/harness/__tests__/HarnessInbox.spec.ts src/views/auth/__tests__/DesktopAuthorizeView.spec.ts src/router/__tests__/desktop-route.spec.ts src/i18n/__tests__/localeKeyCompleteness.spec.ts --maxWorkers=1 --minWorkers=1
pnpm exec vite build
~~~

Two independent Pinia/browser instances converge to approval/consumed success; closing a popup does not decide it; expiry reappears with actions disabled. Account changes discard old-owner responses and clear inbox/dialog state. Capability failures retry without persisting or exposing service errors. Existing personal image consent defaults remain unchecked and scoped to selected groups.

## Evidence boundaries

These checks do not verify actual paid-provider generation, native desktop key storage/PIN gating/DSH privacy, native OS packaging, real desktop-to-web reconnect timing, multi-browser background timer behaviour, production secret provisioning, migration/rollout on a live host, or forced cancellation of already accepted upstream work. Those are separate private integration/release gates owned by the existing desktop lead or deployment operator. This PR remains disabled for managed mode until its server-side group/pepper configuration is deliberately supplied.

No deployed group, credential or provider is changed by these tests. Existing personal grants/history and the original dirty dashboard checkout are preserved. No full private desktop/supervisor branch is imported; the new public migration 908 is independent of the old private administrator experiment.

## 2026-12-14 image alias and payment-isolation follow-up

The desktop lead reported two failures against web revision 302b82cc: an OpenAI account mapping `studio-picture -> gpt-image-2` appeared in the personal image catalog for both an OpenAI group and a Composite group without an explicit images route, but the Images parser rejected that public name before account mapping. The new regression independently reproduced both failures before the fix. Discovery now calls the existing compatible-Images model validator on the effective pre-account name. Gateway validation, account mappings and live groups are unchanged. Native `gpt-image-2` and explicit Composite `poster-studio -> gpt-image-2` routes remain available; account aliases and routes whose upstream name is itself an invalid account alias are excluded.

The service tests retain a valid-name ambiguity/explicit-route positive control and cover exact/prefix images/any routes, finite and wildcard ACLs and chat separation. The signed managed `/device/models` integration uses the real catalog with temporary PostgreSQL/miniredis, confirms the same filtering and independent employee/group image gates, then confirms that adding employee image scope invalidates the old session and requires pairing again. Personal old-grant tests check root and bound-wallet discovery before and after refresh; enabled groups never silently add consent.

The authorization-page payment requests had a separate cause. Although `AirwallexPaymentView` imports its SDK only after a valid payment recovery snapshot, manual chunking merged it and its tracker into the eager shared vendor. The prior `vendor-misc-BffK60Bl.js` was preloaded by `index.html` and contained both `static.airwallex.com` and `checkout.airwallex.com`. The entire `@airwallex/` namespace now has a dedicated lazy vendor chunk, as Stripe already did. Actual payment views and SDK initialization/checkout lifecycle are preserved.

The production manifest guard follows static dependencies of bootstrap, login, personal desktop authorization, password reset and Harness pairing/reset management. All five roots exclude both payment SDK chunks; inspection of their built static chunks also found neither Airwallex domain. Payment routes retain dynamic access to their SDKs. This protects both anonymous and signed-in authorization paths at the bundle boundary. It is build-graph evidence, not a fresh real-browser network trace. `pnpm build` now runs this guard after Vite; its five Node oracle tests reject transitive/shared or authorization-only leakage and broken payment reachability.

The previous head's CI had 20 successful checks and one stale `fork-guard` assertion expecting the pre-image route list. The guard now requires the exact narrow list including consented Images, both current-consent checks and the catalog validation boundary; it also runs the image service and old-grant behavioral files. This preserves the guard's security purpose. No native desktop build, unrelated resilience fixture or production setting is changed.

### Focused reproduction and explicit outbound blocking

Before isolated Go/app experiments, set application-specific update/pricing destinations as well as generic proxy variables. A generic HTTP(S) proxy alone does not cover clients that build their own transport:

~~~powershell
$env:UPDATE_PROXY_URL = 'http://127.0.0.1:1'
$env:PRICING_REMOTE_URL = 'http://127.0.0.1:1/blocked-pricing.json'
$env:PRICING_HASH_URL = 'http://127.0.0.1:1/blocked-pricing.sha256'
$env:SECURITY_PROXY_FALLBACK_ALLOW_DIRECT_ON_ERROR = 'false'
$env:HTTP_PROXY = 'http://127.0.0.1:1'
$env:HTTPS_PROXY = 'http://127.0.0.1:1'
$env:ALL_PROXY = 'http://127.0.0.1:1'
$env:NO_PROXY = '127.0.0.1,localhost,::1'
$env:GOTOOLCHAIN = 'local'
$env:GOPROXY = 'off'
$env:GOSUMDB = 'off'
~~~

From backend, through the Windows safe runner where applicable:

~~~text
go test -p 1 ./internal/service -run 'TestDesktop(Image|Models|Composite|Native)' -count=1 -timeout 120s
go test -p 1 ./internal/desktop -run 'TestOldDesktopGrantCannotDiscoverImagesAfterRefresh|TestDesktopImage' -count=1 -timeout 120s
go test -p 1 ./internal/harness -run '^TestManagedImageCatalogueIsolatedPostgres$' -count=1 -timeout 120s
golangci-lint run --timeout=15m --new-from-rev=302b82ccafdcacaa8bffcb5866d397774c53caf8 ./internal/service ./internal/harness ./internal/desktop
~~~

The managed command requires the opt-in absolute `HARNESS_TEST_PG_BIN` described above. It starts a fresh loopback cluster; it neither reuses an operator's database nor instantiates update/pricing/upstream clients. For frontend use `pnpm test:payment-isolation`, TypeScript/ESLint, and the existing Airwallex payment/lifecycle, Stripe payment/lazy-loading and DesktopAuthorizeView specs (43 tests). A production `vite build` plus `node tools/check-payment-isolation.mjs` checks the real graph; `PORTAL_UI_ACCEPTANCE=1` permits the separately typechecked isolated build. From the repository root, `bash tools/fork-guard.sh --static-only` verifies the static fork invariants.

Follow-up results: the focused Go regressions and signed managed PostgreSQL test pass; 43 payment/authorization tests and five graph-oracle tests pass; TypeScript, changed-file ESLint, production Vite graph validation and static fork guard pass. Pinned golangci-lint v2.14.0 reports zero new issues for the three changed Go packages relative to 302b82cc. Safe-run jobs reported zero WHEA events. These bounded checks supplement the earlier full checks; they do not repeat native integration or paid-provider acceptance.

No paid call is made by these tests. The lead's earlier 120/122 and filtered 120/120 receipts are attributed personal-client experiments, not reruns of this revision or native managed acceptance. Early exploratory runs had unrelated outbound update traffic; later sampled zero external TCP connections do not prove DNS/UDP isolation. The explicit settings above avoid relying on that sampling. Frozen business/wire/fixture/desktop-prompt hashes are unchanged. Full native integration and production rollout remain separate gates.
