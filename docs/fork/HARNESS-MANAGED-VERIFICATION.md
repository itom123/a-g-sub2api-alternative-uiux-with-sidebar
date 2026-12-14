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
