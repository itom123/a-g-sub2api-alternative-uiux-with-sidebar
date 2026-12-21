# Glaud processing on UK-02

AG owns accounts, access decisions, preferences and PostgreSQL recording receipts. Its customer API sends individual operations over an authenticated SSH forward. The adapter verifies a one-minute, single-use HMAC proof covering the destination workspace, method, route, upload offset, idempotency key, language and body digest. UK-02 keeps recordings in a dedicated directory, under an opaque worker ID generated once for each AG workspace. Its engine uses the installed Whisper and diarization runner. A customer session, Telegram proof, URL or API key cannot authenticate to the adapter.

## Operator prerequisites

See the [membership import and restored-database rehearsal](MEMBERSHIP-IMPORT.md) for identity reconciliation. Use the AG branch containing both fork migrations and rehearse those migrations under the production deployment contract. Set up an isolated pilot workspace with a verified AG owner. Preserve the active and revoked states from the current legacy inventory when preparing any private import. Ordinary GitHub auto-deploy rejects new migration inventories. The legacy website integration is retired; preserve its private recordings and original retention timestamps until the reviewed account/data reconciliation is complete.

The supported worker is 64-bit Linux, Python 3.11+ with `fcntl`, systemd user services, and the existing Glaud GPU runner under the worker account's home. All processing sources, prompts, assets and regression fixtures are bundled in `deploy/glaud/worker/` in this AG repository and ship with the reviewed AG release. The modules were transferred byte-for-byte from the previously tested worker baseline (`db2c86838503d118`); the adapter imports them from `worker/app`. No kuschonink repository clone or website authentication service is required. Only the private AG adapter, engine and retention units below run; do not launch the compatibility module's legacy HTTP server or Telegram polling.

## Install the UK-02 pilot

These commands use the dedicated worker account and assume `AG_SOURCE` points at a verified checkout of this AG release. Provision a service-specific 32-byte random key in each host's protected secret store. Supply the same lowercase hex value to both processes as `GLAUD_WORKER_KEY`. For the UK-02 systemd adapter only, install the key in `~/.config/glaud-ag/adapter.env`, mode 0600. A first installation can generate that file directly into the protected directory.

```sh
umask 077
install -d -m 700 "$HOME/.config/glaud-ag" "$HOME/glaud-ag" "$HOME/.config/systemd/user"
python3 - <<'PY'
from pathlib import Path
import secrets
dest = Path.home() / '.config/glaud-ag/adapter.env'
with dest.open('x') as stream:
    stream.write('GLAUD_WORKER_KEY=' + secrets.token_hex(32) + '\n')
PY
install -d -m 700 "$HOME/glaud-ag/worker"
cp -R "$AG_SOURCE/deploy/glaud/worker/." "$HOME/glaud-ag/worker/"
install -m 600 "$AG_SOURCE/deploy/glaud/adapter.py" "$HOME/glaud-ag/adapter.py"
install -m 644 "$AG_SOURCE"/deploy/glaud/systemd/* "$HOME/.config/systemd/user/"
systemctl --user daemon-reload
systemctl --user enable --now glaud-ag-adapter.service glaud-ag-engine.service glaud-ag-retention.timer
systemctl --user is-active glaud-ag-adapter.service glaud-ag-engine.service glaud-ag-retention.timer
```

Install the AG copy of the key using the existing protected configuration process over the authenticated SSH connection. Keep it out of package manifests, URLs, arguments, chat and logs. For rotation, stop admission, replace the protected value on both hosts, restart the dedicated adapter and reload AG's environment, then verify a signed read. The engine and retention units require no key. Their data, queue, completion markers, temporary files and lock state all live under `~/glaud-ag/data`. The global GPU lock still coordinates this engine with other Glaud processing. Notes and Telegram polling have no consumer in the pilot.

## Connect the AG host

On UK-01-M2, the existing `uk-02-linux` SSH profile authenticated directly to UK-02 Linux and forwarded a request to an existing loopback listener during preflight. Both dedicated adapter ports were free. Use a supervised, restricted TCP forward with host-key verification. The following is the foreground command for a dedicated launchd job with `RunAtLoad` and `KeepAlive`.

```sh
/usr/bin/ssh -NT -o BatchMode=yes -o StrictHostKeyChecking=yes -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
  -L 127.0.0.1:19220:127.0.0.1:19220 uk-02-linux
```

Set `GLAUD_WORKER_URL=http://127.0.0.1:19220` and the protected key in the AG service environment. Leave `GLAUD_ENABLED` unset until the migration, SMTP, approval and isolated owner-pilot gates are ready. Then set `GLAUD_ENABLED=true` for the approved rollout. The apex redirected to the panel at `https://api.getag.org/glaud` during preflight. UK-01 also received a guarded 401 over a strict-key SSH TCP forward to the existing UK-02 loopback service. The SG general AG handler allowed 256 MB, and the historical `/glaud/*` worker handler had a separate 4,194,304-byte cap. AG media goes to `/api/v1/glaud/*` on the usual panel backend. Its proxy accepts 64 KiB JSON and precisely 4,194,304 bytes per binary request. The native path does not use a public UK-02 port or the historical reverse tunnel. Verify the exact full-size boundary through the public AG edge when its new release is active.

## Lifecycle, recovery and acceptance

- UK-02's persistent hourly timer runs `adapter.py cleanup`. It expires original files seven days after processing, complete results after thirty, and abandoned uploads after 24 hours. The adapter checks a result's original expiry before returning it. Cleanup discards GPU completion events after the engine has committed job state. AG reconciles metadata, actual bytes, upload reservations and account-purge receipts every minute. It also reconciles after creating, completing, cancelling or deleting an item.
- Keep the dedicated engine, adapter and forward running during an account purge. The worker tombstones the workspace first. A claimed or queued job yields a busy response. The panel retries until processing has ended and the worker has removed the workspace and returned confirmation. An unexpected reboot preserves request replay tracking and job/upload checkpoints.
- `worker-unavailable` requires checking the AG configuration, UK-01 forward and UK-02 adapter. A 401 from the private adapter indicates a signature, clock or replay failure. `receipt-pending` means the worker may have committed successfully before PostgreSQL could store its receipt. Retry upload initiation with the original idempotency key or inspect its current offset/job ID. A later reconciliation reads the worker's full inventory. `systemctl --user list-timers glaud-ag-retention.timer` and `~/glaud-ag/data/retention-last.json` show the latest cleanup schedule and receipt.
- For rollback, pause new admission, keep preserving Glaud state, and stop the new adapter, engine and forward only when queued operations are settled. The scheduler can continue retention across an application rollback. Return the panel to its prior verified release under its normal deployment contract. Keep new tables additive so unrelated live account writes remain intact.

## Repeatable verification

Run `python3 -B deploy/glaud/test_adapter.py -v` with `PYTHONPATH` containing the pinned `deploy/glaud/worker/app` and `deploy/glaud/worker/tests` directories. This creates separate temporary workspaces, signs requests, restarts the adapter mid-upload, checks cross-account denial, verifies the three exports and advances the retention clock. For a real GPU pass, set `GLAUD_TEST_GPU=1` and select `MediaTest.test_recording_pipeline`. That test requires `espeak-ng` and `ffmpeg`, and creates then deletes synthetic speech in a temporary directory under the worker account's home.

From `backend/`, run `go test ./internal/handler -run TestGlaudMedia`. The PostgreSQL/adapter integration test also requires a local disposable database in `GLAUD_TEST_DATABASE_URL`, a loopback-forwarded disposable adapter in `GLAUD_TEST_WORKER_URL`, and its temporary key in `GLAUD_TEST_WORKER_KEY`. It creates a unique PostgreSQL schema, applies both migration files, checks raw media routes through the real Go transport, verifies reservation and job metadata, then tests grant enforcement and durable purge receipts.

On 3 December 2026 the isolated UK-02 GPU accepted a 4,981,482-byte generated voice recording in two chunks, completed transcription in 18 seconds, and returned one utterance. The test renamed its speaker, retrieved text, Markdown and DOCX, enforced account isolation and expiry, and purged its temporary workspace. The separate Go-to-worker SSH test read real PostgreSQL receipts and both empty and busy purge states. These exercises used ephemeral ports, keys and synthetic data. Production activation, real owner login and inbox delivery, the public AG upload route, mainland client acceptance and legacy decommissioning require their respective rollout receipts.
## Production rollout — 4 December 2026

The native Glaud application is live at `https://getag.org/glaud`, which redirects
into the AG panel. Migrations 901 and 902 were rehearsed on a fresh private
production-database restore, then applied through the reviewed migration command.
The controller subsequently completed its normal restored-copy canary and
activation. Existing account, API-key and subscription counts were preserved.

The dedicated UK-02 adapter, engine, hourly cleanup timer and private AG forward
are running. The old personal-site pages and APIs are removed, and its legacy
app, engine and reverse-tunnel intake are disabled. The original personal runner
and archive remain separate. Deployment no longer requires a personal-site
checkout: install the bundled AG worker sources above.

A generated 4,992,078-byte recording completed the public AG upload in two chunks,
real GPU transcription, speaker renaming, and TXT/Markdown/DOCX exports. The
check verified account isolation, refusal of administrator routes to ordinary
accounts, immediate access denial after revocation and preserved preferences
after recording deletion. Its temporary accounts, sessions, recording and worker
workspaces were removed; both account purges have worker confirmations. These
were ordinary fixture sessions issued by the application's auth service;
Turnstile and real-owner authentication were kept enabled. Owner password/TOTP,
actual inbox delivery and a mainland client remain separate acceptance checks.

The privately reviewed migration inventory recorded a historical capacity of
10, one linked active owner and two inactive legacy identities. That capacity
is provenance only; it no longer restricts membership. Keep private mappings
and secrets on the hosts. No real approval mail was sent by the rollout tests.

## Access management

Glaud administration uses the ordinary AG administrator browser session. There
is no additional Glaud password, authenticator prompt or verification timeout.
The normal AG login and MFA policy remains in effect, and machine credentials
cannot use these routes.

Glaud is an internal extension of existing AG accounts. It has no public email
code sign-in route or login-page promotion. ClawHub has a separate mandatory
approval grant. See [internal extension access](../../docs/fork/EXTENSION-ACCESS.md)
for both request flows and their backend authorization boundaries.

Any existing AG account may apply. Pending retries preserve their place;
declined or revoked users may submit a fresh application immediately. A new
application has a new revision so an old administrator action cannot decide it.
The admin API exposes only current members or pending applications, with
server-side email/username search and pagination. Revoked and declined history
is not a list option. Revocation removes the member from the list and denies
workspace access, while retaining preferences until account deletion.

There is no membership or waiting-list population cap. Processing queues,
per-account and global storage limits, file limits and automatic retention
remain independent. Approval is saved before attempting the approval email;
failed delivery can be retried without another grant. Refusal sends no email.
