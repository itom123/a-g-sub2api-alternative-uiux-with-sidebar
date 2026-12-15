# Managed Harness v1 verification

Use the [managed contract](HARNESS-MANAGED-V1.md), [wire supplement](HARNESS-MANAGED-V1-WIRE.md) and [synthetic fixture](HARNESS-MANAGED-V1.fixture.json) together. These are reproduction instructions. Record the revision, commands, test names, skips, failures and environment for each run. A result from a different revision cannot establish the outcome for the version under review.

Use only synthetic identities, keys, PINs, quotas and upstream responses. Where a parser requires a UUID, supply a fixed synthetic UUID in the test adapter. Preserve the fixture's exact signed bytes. Employee and request IDs are UUIDs, device IDs are 32 lowercase hexadecimal characters and group IDs are positive JavaScript-safe integers.

## Prepare an isolated test environment

Use the repository's Go toolchain and dependencies. For offline checks, have the required dependencies and tools available locally before starting. Use a disposable test shell. The following PowerShell settings direct update and pricing requests to loopback and disable Go module downloads in that shell.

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

Some clients use their own transport and may attempt background update requests. These settings and a sample of TCP connections cannot prove network isolation, including DNS or UDP. Use an independently isolated environment if the run must have no external traffic.

## Backend checks

Run these commands from `backend`. The proof-vector test compares the public fixture's exact signing bytes and signature. Keep the fixture unchanged when testing an implementation.

~~~text
go test -p 1 ./internal/harness -run '^TestHarnessSharedPublicProofVector$' -v -count=1
go test -p 1 ./internal/pkg/desktopkeys -run '^TestVerifiedCutoverRequiresPastWholeUTCSeconds$' -v -count=1
go test -p 1 ./internal/service -run '^(TestDesktopCatalogRevisionExpiryAndManagedIntegrity|TestDesktopChannelSelectsMappedAccountsAndHidesEmployeeRates)$' -v -count=1
go test -p 1 ./internal/harness ./internal/desktop ./internal/server/middleware ./internal/server/routes ./cmd/server -count=1
go test -p 1 ./internal/service ./internal/handler -run 'TestHarness|TestDesktop|Test.*Image|TestOrdinaryPinned' -count=1
go test -p 1 ./internal/service -run 'TestDesktop(Image|Models|Composite|Native)' -count=1 -timeout 120s
go test -p 1 ./internal/desktop -run 'TestOldDesktopGrantCannotDiscoverImagesAfterRefresh|TestDesktopImage' -count=1 -timeout 120s
go test -p 1 -tags=unit ./internal/service -run '^TestEndpointIsolationFinalAccountMapping$' -v -count=1
golangci-lint run --timeout=30m
~~~

For a focused lint comparison, use `golangci-lint run --timeout=15m --new-from-rev=<base-commit> ./internal/service ./internal/harness ./internal/desktop` with the actual comparison commit substituted. Record that base and the packages checked. This narrower result covers only new findings in those packages.

### Opt-in PostgreSQL checks

Use an absolute path to a local PostgreSQL binary directory containing `initdb`, `postgres` and `pg_ctl`. The following tests create temporary clusters on random loopback ports and register cleanup. They use miniredis for Redis operations. Neither variable takes an application DSN. Run from `backend` in the same test shell after replacing the placeholder.

~~~powershell
$env:HARNESS_TEST_PG_BIN = '<absolute PostgreSQL bin directory>'
$env:DELIVERY_TEST_PG_BIN = $env:HARNESS_TEST_PG_BIN
go test -p 1 ./internal/harness -run '^TestHarnessLifecycleIsolatedPostgres$' -v -count=1 -timeout 120s
go test -p 1 ./internal/harness -run '^TestManagedImageCatalogueIsolatedPostgres$' -v -count=1 -timeout 120s
go test -p 1 ./internal/harness -run '^TestManagedPrivacyBoundaryHTTPPostgresOnce$' -v -count=1 -timeout 120s
go test -p 1 ./internal/desktop -run '^TestDeliveryV1IsolatedPostgres$' -v -count=1 -timeout 120s
~~~

The first three tests skip without `HARNESS_TEST_PG_BIN`. The delivery test skips without `DELIVERY_TEST_PG_BIN`. Build tags alone do not opt in. Check the verbose output for each named test. A package can succeed when a required test skipped or the filter selected no tests.

The migration test uses a separate integration harness with Docker, PostgreSQL and Redis containers. It requires the corresponding images. If Docker is unavailable, the harness can skip locally and fail in CI. From `backend`, run the following only with those prerequisites.

~~~text
go test -p 1 -tags=integration ./internal/repository -run '^TestDesktopMigrationsBootstrapAndUpgrade$' -v -count=1
~~~

### What to verify

- Check owner isolation, concurrent browser decisions, single-use redemption, refresh rotation and replay. Verify that two independently approved installations share one employee PIN and one key quota. Reconcile owner-only usage by device and include unattributed traffic through the same key.
- Check the [assignment rules](HARNESS-MANAGED-V1.md#key-assignment) in `TestHarnessLifecycleIsolatedPostgres/strict_age_and_verified_cutover_boundaries`. Check that a key aged exactly 720 hours and 5 minutes fails the default rule. A key created exactly five minutes after a verified cutoff fails the exception. Verify that each check passes one second beyond its boundary. Also check manual keys, missing or mismatched migration records and withdrawal of a cutoff before a pending edit is saved.
- In `TestDeliveryV1IsolatedPostgres`, check `automatic_keys_require_atomic_registration` and `shared_limits_follow_the_reviewed_assignment`. A renamed registered key must stay excluded. A similar name on a manual key cannot establish issuance or ownership.
- Exercise the shared ten-attempt PIN limit, per-device attempt counts, reset followed by explicit sign-in, device revocation, employee pause and resume, stale approvals, replacement under the same key ID and retirement with an unusable key.
- Check privacy on successful responses, funding and provider errors, fragmented event streams and diagnostic headers. In managed `GET /v1/models`, verify `pricing.status` is `hidden` and `pricing.rates` is empty even when public pricing is visible. Distinguish hidden rates from the assigned key's quota. Reject private fields without discarding valid model content. Check that request-specific image restrictions leave cached key and group policy unchanged.
- Compare advertised image entries with the name accepted by the Images parser **before** account mapping. A mapping to `gpt-image-2` alone cannot make an invalid public alias usable. Check native OAuth models, explicit composite image and any-endpoint routes, exact and prefix mappings, wildcard ACLs, ambiguous ownership, unsupported native Gemini routes and separation of chat and image models.
- Verify managed `/device/models` against employee and group image permissions independently. Enabling managed image scope requires renewed pairing. Old personal grants must retain their previous scope through refresh, both at the root and in a bound wallet. Preserve pinned chat metadata.

## Web and build checks

Run from `frontend` with Node.js 24 and pnpm 9 (for example, 9.15.9) and dependencies matching the lockfile.

~~~text
pnpm run typecheck
pnpm run lint:check
pnpm exec vitest run src/stores/__tests__/harness.spec.ts src/components/harness/__tests__/HarnessInbox.spec.ts src/api/__tests__/harness.limits.spec.ts --maxWorkers=1 --minWorkers=1
pnpm exec vitest run src/components/admin/user/__tests__/UserDesktopDevicesModal.spec.ts src/views/user/__tests__/KeysView.spec.ts --maxWorkers=1 --minWorkers=1
pnpm exec vitest run src/views/user/__tests__/HarnessView.limits.spec.ts src/components/keys/__tests__/BulkEditKeysModal.spec.ts --maxWorkers=1 --minWorkers=1
pnpm exec vitest run src/views/auth/__tests__/DesktopAuthorizeView.spec.ts src/router/__tests__/desktop-route.spec.ts src/i18n/__tests__/localeKeyCompleteness.spec.ts --maxWorkers=1 --minWorkers=1
pnpm exec vitest run src/views/user/__tests__/AirwallexPaymentView.spec.ts src/views/user/__tests__/AirwallexPaymentView.lifecycle.spec.ts src/views/user/__tests__/StripePaymentView.spec.ts src/views/user/__tests__/stripeLazyLoading.spec.ts --maxWorkers=1 --minWorkers=1
pnpm run test:payment-isolation
pnpm run build
~~~

For a focused lint check of the Harness and authorization changes, the following command covers a subset of the full lint run.

~~~text
pnpm exec eslint src/App.vue src/api/harness.ts src/components/harness src/stores/harness.ts src/stores/__tests__/harness.spec.ts src/views/user/HarnessView.vue src/i18n/locales/en/harness.ts src/i18n/locales/zh/harness.ts src/navigation/zones.ts
~~~

Use isolated, synthetic identities to verify that missing or malformed admission, ordinary accounts, administrators without admission and users without the required membership cannot open management, start polling or trigger request expiry. Withdraw access during an inbox read and after pairing approval. Check that no late response restores access, no credential is released and signed self-retirement remains available. Verify that switching accounts in a second tab cannot redirect a pending read or write to that account.

Check that two independent browser stores converge on the same approval and redemption state. Closing a dialog must leave the decision pending. Expired actions must be disabled. An account change must clear old requests and discard late responses. Check recovery from capability errors and initially unchecked, group-specific personal image consent.

Verify that fractional USD limits retain their original values for comparison. Replacing a key must block stale submissions. Bulk edits must leave assigned limits for individual review and retry only unrelated failures.

The build runs the locale check, TypeScript, Vite and `node tools/check-payment-isolation.mjs`. The guard follows the static graph from bootstrap, login, personal desktop authorization, password reset and Harness. Both payment SDKs must stay out of those eager imports and remain reachable from their payment routes. The guard removes the build manifest on success. If running `pnpm exec vite build` separately, run the guard against that fresh manifest. For isolated UI acceptance, `PORTAL_UI_ACCEPTANCE=1` skips Vite's type-checking plugin and public settings injection. Run type checking separately for that mode.

After the frontend build, run the embedded asset check from `backend`.

~~~text
go test -p 1 -tags=embed ./internal/web -run '^TestPrivateBuildAssetsNeverReachStaticOrSPAFallback$' -v -count=1
~~~

From the repository root, `bash tools/fork-guard.sh --static-only` checks static fork invariants. Record behavioural tests separately.

## Evidence limits

Synthetic broker, HTTP, SQL and store checks do not establish packaged desktop behaviour. A manifest check cannot show what a real browser requested. Verify native protected storage, PIN and engine gating, DSH and plugin privacy, Windows and macOS packaging, desktop reconnect timing, background browser throttling and English and Chinese layouts on desktop and mobile separately.

These checks cannot establish paid-provider generation, live configuration, secret provisioning, production migration or rollout. They do not establish forced cancellation of work already accepted upstream. Report untested cases, skipped checks and failures explicitly.
