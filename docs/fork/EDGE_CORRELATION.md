# Origin edge-attempt correlation

`X-AG-Edge-Id` identifies one incoming HTTP attempt. It is separate from the
origin `request_id`, the server-minted `client_request_id`, and any task or
idempotency key. No authentication, routing, billing or retry decision uses it.

The origin accepts a single canonical UUID from the immediate socket peer only:
loopback, or an explicitly configured `server.trusted_proxies` IP/CIDR. It never
uses X-Forwarded-For, X-Real-IP or the legacy forwarded-IP compatibility setting
for this decision. Invalid/multiple/untrusted values are removed before handlers
run. A malformed trust list fails closed for non-loopback peers. UUID versions
are unrestricted. Accepted IDs are normalized and echoed in the response header.

**Activation gate:** inventory every public route that can reach the origin
through SG, JP or direct entry before merging or activating T2. Correlated API
routes must overwrite client-supplied IDs with one fresh UUID per incoming
attempt and preserve it through private proxies. Other public gateway routes
must explicitly strip the header and supply no substitute. No public path may
forward a client value unchanged. Bind the complete route inventory and Set/strip
operations to each deployed configuration receipt. A trusted loopback peer alone
does not establish public-edge provenance. Strip-only paths make no edge-support
correlation promise.

Request-scoped logs carry `edge_id`, including access and body-read diagnostics.
Middleware sets the accepted response header once for both success and error
responses, including streams. An absent accepted ID has no response edge header;
the origin never mints a substitute. Individual error writers, native bodies,
HTTP codes and SSE frames remain unchanged. Native JSON error-body annotation is
a separate deferred proposal. Parser/TLS rejections before the application handler
cannot acquire this correlation header.

## Ops persistence without a migration

The async ops entry carries the trusted ID. Only after successful error-log
recording, a metadata-only `ops.error.correlation` warning records `edge_id`,
origin request/client IDs, the error's creation timestamp and status. A single
insert can also include its returned ops error row ID. Batch events join on the
existing origin IDs and creation timestamp. No body, prompt, credential, header
collection or client address is copied into this event.

The existing `OpsSystemLogSink` stores this metadata in **ops_system_logs.extra**.
There is no `edge_id` column on ops_error_logs. Its error_body and upstream_errors
storage and consumers retain their existing semantics; neither ID column is
repurposed, and no migration is added.

Availability follows the existing logger/sink configuration and bounded
best-effort queue: filtering, queue drops, storage errors or shutdown can lose an
event. Retention is the configured system-log retention, which can differ from
ops error retention; expiration can remove the correlation before its error row.
Do not interpret a missing event as proof that no request ran. Search system logs
by the edge ID in extra, then join using the stored origin IDs/timestamp. A
dedicated indexed ops-error column would require a separate migration-path release.

## Verification

Unit tests cover peer trust, spoofed forwarding headers, UUID/multiple-value
rejection, one response header, unchanged success/error/SSE bytes and actual system-log
sink serialization of the metadata. H14 uses the real app and a named Caddy
mint/overwrite listener, plus direct trusted/untrusted peers, native rejections
before provider execution, actual system-log/error-row persistence, and JSON/SSE
successes with byte-identical baseline bodies. Older main's absent origin fields are an
explicit current defect; candidate assertions are always strict. No paid provider
call is needed.
