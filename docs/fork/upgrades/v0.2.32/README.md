# AG integration of v0.2.32

The annotated tag 69ce9fee02985b1ca604213b8584bbbc689b5654 resolves to
998890b2d8841464191cea06a297b27d39adb2f6. The merge starts at
57b449e41ec53d5dafcef682b6f484447eb70af5 and includes v0.2.31.
See coverage-detail.json and the three path lists for the 115 overlapping
paths and the full inventory. No upstream path was deleted or renamed.

## Service lifecycle

The production controller needs one listening PID. The upstream supervisor
retains a duplicate listener while the worker serves. The production packager
sets main.controllerManaged=true at link time, so the ordinary launch wrapper
and restored-copy canaries keep standalone startup. No host setting changes.
The Linux resilience builds exercise the same mode. Ordinary Unix builds
retain the upstream supervisor and inherited listener. Only standalone mode
prebinds with the existing bounded retry and runs early cleanup synchronously
before releasing the socket. Both modes use the fork's idempotent two-phase
cleanup including Desktop, Glaud, Telegram, engagement and billing work.
Preserve the five-second production default and legacy SHUTDOWN_GRACE_SECONDS.
The controller, backup, activation, lock, and rollback policies remain intact.

## Hook review

- Cache snapshot 30 includes sharing, Ultrafast and 8K pricing. Preserve
  subscription-first and wallet overflow settlement, the official Sol price
  overlay, operator overrides, CNY payments, quotas and usage attribution.
  The new Kimi and GLM fallback rates apply where configured rates are absent.
- Keep AG context-window and capacity errors alongside deterministic client
  error handling and configured passthrough. Gemini interactions use existing
  gateway middleware. Video read for API-key accounts remains opt-in.
- Keep AG branding, icons, locale resources, mobile layouts and separate
  admin/account menus. Simple mode applies both channel visibility flags.
  Preserve quota errors without expiring the admin session, tab ownership,
  private Harness admission and the newer successful balance snapshot.
- Keep the private build asset block and the missing-asset cache policy.
  Dashboard, Ops, OpenClaw, WeChat, Telegram and payment isolation remain
  subject to fork guard, browser and restored-copy acceptance.
- New defaults include 86400 seconds of image result retention, no service
  drain delay, five seconds of stop time and 600 seconds for supervised
  reloads. MiniMax mainland joins the default upstream allowlist.
- The strict CI suite adds two quota-response tests and nine profile tests.
  Keep exact file membership and require every case to pass.

## Migration and release

All 339 prior migration files retain their bytes. The sole addition is
253_group_image_price_8k.sql (SHA-256
50556891b462e123d40c02d5f1cacc41de52ad07e17b1732cd8834e2b2ea5cec).
It adds a nullable decimal(20,8) column and comment without backfill.
Verify any existing column's type, precision, nullability and default first.
Regenerate Ent and Wire from the merged source. Require a fresh host-only
backup and private restore, the supported exact-list migrator, ledger and
business-data comparisons and both binaries' canaries before reviewed apply.
Use bounded lock and statement timeouts. Keep the additive schema on rollback.
Require the ordinary zero-pending canary, activation window, committed receipts,
listener identity and complete public asset verification after release.
