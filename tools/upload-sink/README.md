# Upload sink

A standalone stdlib Go service that consumes synthetic upload bytes and discards
them. It has no model route, provider key, payload store or request forwarding.
This source and the deployment examples do not install or enable anything.

Run `go test ./...` here. Linux CI also runs the race detector and `go vet`.
Build with `go build -trimpath -o upload-sink ./cmd/upload-sink`, then validate a
private runtime configuration with `upload-sink --config CONFIG --check`.
Configuration and service examples are in `../../deploy/upload-sink/`.
Replace every placeholder and review the exact deployment separately.
For production, use the successful `main` workflow artifact with its source
commit and SHA256SUMS after the release gates and individual approval. A local
test build or a PR artifact is not a production release.

## Contract

`POST` the configured path with `Content-Type: application/octet-stream` and
`Authorization: Bearer TOKEN`. Encodings other than identity, query strings and
zero-length bodies are rejected. Known lengths over the token cap are rejected
before reading; unknown lengths are read up to cap + 1 to detect overflow.
`GET /healthz` reports process liveness only.

The token is `base64url(payload).base64url(signature)`, without padding.
Payload is the JSON `Claims` struct in `token.go`. Signature is HMAC-SHA256 over
the bytes `transport-probe/v1\n` followed by the encoded payload segment.
Use a random 32-byte key and a cryptographically random `jti`. All of these are
checked: version, KID, signature, audience, target edge, opaque subject, nonce,
issue/expiry times, maximum body size and maximum request count. Browser token
lifetime is at most 120 seconds; probe lifetime at most 900 seconds. Expiry is
checked on admission, so a test already uploading can finish within its absolute
deadline. New requests after expiry are rejected.

Keys are bound to an audience. Each probe key also binds one opaque vantage
subject. Browser, vantage A and vantage B use separate KIDs and key files per
target edge. Revocation removes that KID from private configuration and restarts
only this standalone sink; no API, tunnel or proxy process needs a restart.
All tokens from a removed KID then fail. Keys are read once at process startup.
Keys never belong in repository files, command arguments, output or notes.
On Unix, secret files must be regular, exactly 32 bytes and inaccessible to group
and other users. The Linux example uses systemd credential files.

Issuers must enforce authenticated per-user issuance quotas and generate opaque
subjects (for example a keyed pseudonym), rather than place user IDs or IPs in
tokens. A probe vantage receives only its short-lived token over an existing
authenticated channel, never an issuer/signing key or fleet credentials.

## Bounds and measurements

- At most 8 MiB per upload, 120 seconds between receive progress and 600 seconds
  in total. Limits can be lowered in configuration. Successful body bytes reset
  receive-idle; the absolute deadline never resets.
- Two upload slots: one reserved for browser tests, one for probes. Each subject
  and token gets at most one active upload and six admissions per rolling hour
  in the reviewed example configuration.
  Renewing a token cannot bypass its subject quota. Busy requests are rejected,
  not queued. Quotas count admitted attempts, including failed uploads.
- Aggregate read ceiling 2 MiB/s, split equally in the example configuration. A single
  pool cannot borrow the other's bandwidth. A persistent per-pool pacing clock
  prevents a fresh connection from resetting the rate budget. The limiter
  backpressures socket reads; it does not rate-limit ingress at the NIC.
- Slot counts, per-pool rates, per-identity concurrency and hourly quotas are
  explicit configuration fields. Rates must sum to at most the aggregate
  ceiling. The source allows up to 16 slots and 120 hourly admissions per
  identity; increasing the reviewed defaults requires fresh resource sizing
  and approval. Busy pools return 429 with the configured Retry-After delay
  (two seconds in the example); state saturation returns 503 and Retry-After.
- One 32 KiB body buffer per upload, bounded quota state (2048 entries in the
  example), no payload files. State saturation fails closed with 503. State is
  in memory and resets on sink restart; issuer-side quotas are still required.
- Production process accepts at most 16 connections with 5-second header and
  keepalive deadlines. Responses have a 5-second write deadline. The Linux
  example caps CPU at 10%, memory at 64 MiB and Go's soft heap limit at 48 MiB.
  Runtime RSS and CPU acceptance still require a canary measurement.

Successful and interrupted admitted attempts produce only a fixed metadata
`Result`: completion/code, bytes, elapsed milliseconds, intentional pacing time,
and a read-wait histogram. Every measurement includes `capped: true` and
`pool_bytes_per_second`, including incomplete results. The flag means a rate
ceiling was configured, not that the network reached it; do not present this as
uncapped line speed. Its bucket bounds in milliseconds are
`[1,10,100,1000,10000,60000,120000]`, plus an overflow bucket. These measure time
inside `Body.Read`, excluding intentional pacing. They observe the sink's side
of all intervening buffers and proxies; they do not locate the cause of a stall.
The observer cannot access the request, token, subject, IP, headers or payload.
There is no result database or resumable upload protocol. Failure responses can
be lost when the client has disconnected; the metadata observer still runs.

Browser tokens require an exact configured HTTPS Origin and get CORS only for
that origin. Probe tokens reject all Origin-bearing requests and receive no
CORS permission. Preflights allow only POST, Authorization and Content-Type;
cookies and credentialed CORS are not enabled.
Allowed dashboard origins also get CORS on early error replies, so expired or
invalid tokens do not look like unexplained network failures. Retry-After is
explicitly exposed to browser code. A verified probe token carrying Origin
remains rejected without CORS permission.

## Deployment boundaries

Bind a literal loopback address only. Reverse-proxy only the explicit measurement
path; never point an SDK test at an inference route. Use a matched origin sink
for measuring the additional tunnel leg. Keep API and measurement routing and
tokens distinct. Outer Caddy/proxy timeouts and limits still apply, so the
sink's 120/600 second limits do not promise those effective limits end to end.

The Caddy example changes no shared-listener limit or retry policy. Retain the
site's privacy filter (no headers, query secrets, payload or exact client IPs)
and bounded log retention. Before enabling, review exact hashes, credentials,
loopback port, API-only route scope, deployment baseline handling where relevant,
rollback, shared-listener regression tests and actual resource measurements.
