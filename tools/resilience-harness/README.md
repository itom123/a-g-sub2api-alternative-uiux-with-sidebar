# Phase 1 synthetic resilience harness

This is a release gate for request **uploads and delivery**, in addition to health
checks. It performs destructive network tests only inside an ephemeral
GitHub-hosted Ubuntu runner. It never contacts production or a paid provider.
No repository secrets are required. Do not run it on Shanghai, an edge or origin.

The workflow runs the **same candidate harness** against frozen current-main and
candidate (PR merge) app commits, for SG-shaped and JP-shaped proxy configurations.
Every lane builds the real gateway. The oracle requires successful requests to
produce exactly one provider execution, a complete protocol response, one real
app usage row, the fixture's token counts, and a nonzero synthetic balance debit.
An incomplete/rejected upload must produce none of those effects. HTTP status or
`/health` alone cannot satisfy a case. No model invocation leaves the fixture.

## Isolation and topology

```
client namespace -- netem -- edge namespace -- netem -- frontend namespace
                           Caddy 2.11.7                Caddy 2.11.7
                           3 loopback TCP receivers          |
                                                      origin namespace
                                                      real Sub2API -> fake provider
                                                             |
                                                      disposable Postgres/Redis
```

Only documentation-range addresses (RFC 5737), loopback and `.test` names appear
in configs. Namespaces have **no default route**. The origin has a management
veth to the runner's disposable database services. Caddy uses an ephemeral test
certificate verified by the clients, never a global TLS-verification bypass.
The app DB/user, bootstrap user, upstream fixture credential and client API keys
are random at runtime. SQL seeding occurs before the final app process starts,
avoiding asynchronous account-import probes and stale scheduler caches.

`topology.py` names the modeled configs **edge** and **frontend**. Verdicts include
both runtime hashes and normalized semantic hashes (ephemeral certificate paths
are replaced before hashing). Main/candidate semantic drift fails comparison.
Public/ordinary frontend ceilings remain 16 KiB and read-idle remains 60 seconds.
The proposed **private** frontend 32 KiB ceiling is a separate listener. SG/JP
retry, active/passive health and JP flush settings follow the measured configuration;
there is no POST retry matcher or request buffer. The frontend proxy target is
changed solely to the synthetic origin.

The three TCP receivers model the forwarding interfaces, **not SSH framing,
multiplexing, recovery or head-of-line behavior**. No claim about SSH recovery or
client task resumption follows from this Phase 1 gate. The frontend's TLS header
probe listeners and origin's h2c support are explicit test extensions: the ordinary
edge-to-frontend path is HTTP/1.1, as in the measured deployment.

Caddy is pinned to [v2.11.7](https://github.com/caddyserver/caddy/releases/tag/v2.11.7),
archive SHA256 `727b91701a392de6ebc5027509f548bf39979e5216340d0faed8fa5e69c84f8b`.
The workflow additionally checks the release's SHA512 checksum. Pins were verified
against the official release API asset digest and
[checksum manifest](https://github.com/caddyserver/caddy/releases/download/v2.11.7/caddy_2.11.7_checksums.txt).
Action versions are full commit pins. No other existing workflow is changed.

## Case definitions and expected-current behavior

| Case | Fault / observation | Required oracle |
| --- | --- | --- |
| H01 | Anthropic messages, OpenAI chat and Responses, JSON and SSE | Complete fixture response; exactly one execution, app usage row and balance debit; 11 input/7 output tokens |
| H02 | Header padding below and above 16/32/64 KiB, each hop, h1/h2 | Below effective limit succeeds; above it rejects with zero execution/billing. Go h1's extra parser read allowance is accounted for. Public/ordinary frontend 16 KiB; private variant 32 KiB; app 64 KiB |
| H03 | Chunked, gzip, zstd, short/long Content-Length | Valid framing/compression succeeds once; truncated or overdeclared bodies do not execute/bill |
| H05 | Public body pause and long-haul forwarding pause after exactly 16,384 body bytes; 30/60/90/120 s | 30 s succeeds; exact 60 s is an explicitly coherent success/rejection race; longer stalls reject without execution/billing. Long-haul pause metrics verify the offset and actual duration |
| H07 | Abrupt pre-admission close at 0, 16,384 and **162,396 of 808,100 synthetic bytes** | No execution, provider usage, app usage or debit |
| H15 | One TLS application-data record is only partially sent, with 64 more ciphertext bytes every 10 s for 50 s | Kernel TCP ACK counter must advance at least three times; record remains incomplete; bounded failure and zero execution/billing |
| HR1 | Frontend started with relative `Caddyfile`, admin off, no watch; SIGUSR1 while SSE bytes and a slow upload are in flight | Both finish intact, one provider execution and app usage row per platform; same PID; next request observes the 32 KiB config and new logging; source-reload/success and grace-start events |

Both network legs use independently scoped `tc netem` delay/jitter. H05 uses
**pauses**, not an asserted diagnosis of packet loss: the public client stops
writing; the long-haul receiver stops forwarding body bytes. A configured
long-haul pause can end early when the frontend terminates the request; the
effective duration and that termination are reported. There is no blackhole,
loss/reordering, reconnect, crash or ledger/replay coverage claim in this first
Phase 1 subset. Other profiles and H04/H06/H08–H14 are outside this subset.
Ledger/replay work is on hold; the helper/resumable-upload track is cancelled.

Long-haul pauses publish a start record before waiting and an end record per
case/flow. A completed client explicitly cancels its remaining paused writer;
the relay fences those bytes and records the actual end before the next case.
This prevents a 90/120-second planned pause from losing its evidence when the
request terminates around 60 seconds, or overwriting another case's record.

H15 uses Python's TLS MemoryBIO to extract a genuine encrypted record, writes only
its prefix, then samples **TCP acknowledgements**, not merely successful socket
writes. It does not send a plaintext trickle. If TLS framing or TCP ACK visibility
is unavailable, it fails the evidence check instead of passing a surrogate.
These local fixture ACKs distinguish complete record progress from encrypted byte
progress; they establish nothing about a customer's historical network path.

H02 uses a hash-pinned hyper-h2/HPACK protocol client for h2. Its decoded header
list exactly matches the declared byte budget. Repeated small padding fields
compress into one HEADERS frame, verified in each verdict; that isolates the
aggregate list ceiling from Go's separate oversized-CONTINUATION guard and client
header caps. h1 padding is split into sub-limit fields and its actual wire header
bytes are reported. Every expected header rejection must return **431** (and
negotiate h2 for h2); generic transport/GOAWAY failures do not pass. Per-hop
observations record the actual h1 status line, the client-rendered h2 display line
and `:status` (HTTP/2 has no wire status line), and a normalized response-body class
such as `go-431-literal`, `html-431` or `json-error`. The direct probe target and its
configured ceiling establish the fixture's rejecting hop; this is not attribution
of a historical customer screenshot.

H05 keeps the client's receive side active during an upload pause. It reports
whether response headers were received, status/body class, and client-observed
termination relative to the pause. Edge/frontend Caddy error logs delete the
entire request and response-header objects **before encoding**. Only normalized
error classes, status and timing anchors enter verdicts; raw error logs stay in
the owned temporary tree and are removed. These events can distinguish a local
client-body read deadline from a downstream failure or an upstream HTTP error
passed through without invoking the edge error handler. A candidate P3 matcher
still needs its own direct test; a generic 504 never proves safe 408 wording.
The diagnostic logger includes only `http.log.error` at DEBUG, because stock
Caddy logs handler failures below 500 (including 499) at DEBUG. It does not enable
general proxy debug logging, and all header objects are deleted before writing.

Stock Caddy does not expose a pending body Read's entry timestamp. That value and
termination relative to it are explicitly **null**, with a reason. Handler start
(error timestamp minus handler duration), client complete-record send time and
last TCP ACK advance are separate observable anchors, never renamed Read start.
H15 records error-owner/type evidence and time since the complete-record/ACK
anchors. `read_idle_timeout` is a configured timer candidate inferred from the
controlled config and socket error, not a directly observed internal timer hook.

HR1 is a separate frontend listener in the same isolated namespace. Both Caddyfile
versions are validated before the expensive cases run and have semantic/runtime
hashes. The actual invocation is `caddy run --config Caddyfile --adapter caddyfile`
from the fixture directory. Version 1 has the 16 KiB ceiling; version 2 adds the
filtered site log and raises only this private fixture to 32 KiB. A 24 KiB header
probe rejects before reload and succeeds with the new marker afterward. The
signal is sent only after the SSE client has received bytes and the other client
has paused after 16,384 upload bytes; both must still be in flight.

The HR1 oracle also counts per provider protocol and per app billing group, so
one missing execution cannot hide behind a duplicate execution of the other
request. Verdicts capture Caddy's source-reload/success messages and grace-start
event, time until the new config is active, and when old sockets are observed
drained. Stock Caddy does not emit an exact old HTTP server Shutdown-complete
timestamp; that value stays null rather than being equated with request or socket
completion. SIGUSR1 is never sent to a production process by this harness.
The signal anchor is captured immediately before the signal syscall, after the
candidate file write. Per-client completion times are also reported relative to
that anchor; reload-success time is distinct from request and socket drain.

HR2 runs three frontend variants after HR1: current (no retries), a positive
control with only `lb_try_duration 20s` / `lb_try_interval 250ms`, and F1 with
those fields plus `lb_retry_match { expression false }`. The native adapted
load-balancing objects must exactly match the reviewed values; their hashes
are included. No response-status retry is enabled. Dial errors can retry all
methods; the explicit false matcher excludes every post-connection retry.

New POST JSON, POST SSE and counted GET requests arrive every 400 ms, spanning
the closed-listener interval. Every client makes exactly one attempt. Current
must expose a 502 gap for all three kinds, with no execution/billing for those
failures. F1 and the positive control must deliver every new request intact,
with exactly one execution. Each POST has a runtime-generated synthetic API
key and a content tag that survives chat conversion; execution, provider usage,
app usage, tokens and debit reconcile **per request**, then against the balance.
The GET counter has no model usage row because it performs no inference.

An already admitted POST is held before response headers; all three variants
must return its error with exactly one execution. An admitted GET is held
before headers on its first execution. Current and F1 must return its error
with one execution; the duration/interval-only positive control must retry it
and return success with two executions. This is a deliberate synthetic side
effect, showing why the false matcher matters. A separate Anthropic SSE stream
has a planned natural duration of 30 s and must have delivered a data event
before SIGTERM. Its cut, partial bytes, usage and cut time relative to SIGTERM
are reported as a known defect; they cannot be counted as completed delivery.

HR2 starts the same real app build with a CI-only counted GET handler. The
instrumented binary is built separately from a **runner-temp copy** of backend;
the workspace tree must hash identically before/after. The ordinary binary must
not contain `/_fixture/`, while the HR2 binary must contain it. Original-tree,
main-file, handler and binary hashes and positive/negative controls are retained.
The regular cases use the untouched binary. Before starting the HR2 binary,
ordinary edge/frontend/HR1 proxies are stopped; only the explicit HR2 frontend
allowlist reaches the fixture in the default-route-free namespace. Neither this
build nor route is used by production-package workflows.

The real app receives SIGTERM after the wrapper's modeled 2 s post-swap delay,
runs its unchanged 5 s HTTP Shutdown and deferred cleanup, exits, then a new
process starts. Actual exit/start/healthy times and PID changes are retained.
This is a warm same-build restart, with a synthetic swap marker; cold migrations,
binary replacement and the production supervisor are outside its evidence.

Every case includes `expected_current`, `known_defect`, observations, independent
oracle deltas and named assertions. Known defects (unexplained parser/idle errors
and absent correlated recovery) remain visible while their **current behavior**
passes. An expected-current label never disables execution/billing assertions.
Later PRs must revise a specific expectation with lead review. Exact-60-second
race results may differ between lanes; both must still reconcile with the oracle.

The fake provider implements controllable rejection status, pre-response delay,
per-event delay and mid-SSE disconnect via a namespace-loopback control endpoint.
It records complete-receive execution, final usage emission, completion and
cancellation counts. Its rejection and truncated-stream oracles have local tests.
Controllable failures are available for later SSE backpressure/cancellation tests;
the Phase 1 matrix does not claim all such scenarios are integrated yet.

## Running and evidence

Open a PR touching `backend/**`, `deploy/**`, this directory or the workflow, or
manually dispatch **Resilience harness** after the workflow is on the default
branch. Four lanes run in parallel. The initial estimate is 15–22 minutes per
lane including build, with a 24-minute job cap; use hosted timing as evidence.
The eight H05 cases are bounded and sequential to keep the execution/billing
oracle unambiguous. The full namespace test is intentionally unavailable locally
on Windows. The dedicated workflow installs the hash-pinned Python requirements
into an isolated target directory. After installing `requirements.txt` into an
isolated Python environment, lightweight local fixture/oracle checks are:

```
python -m unittest discover -s tools/resilience-harness -p 'test_*.py' -v
```

On the owner's Windows workstation, run that command through the project's
`scripts/video/tools/safe_run.py`; nested Python must be windowless. No Linux
VM, desktop or workload is installed on the workstation by this harness.

Only allowlisted synthetic verdict JSON is uploaded, retained **7 days**. Raw
app logs are discarded; filtered temporary Caddy errors are normalized then removed.
Runtime request files, certificates, credentials
and response files are removed with the owned temporary tree. Header values,
payloads, customer identifiers and production inventory never enter artifacts.
Missing lanes, failed cases or changed config/case coverage fail comparison.
CI cleanup terminates only processes and namespaces created by that job.

Merging is a customer release: CI, fork-guard and this harness must pass, followed
by lead review and separate owner approval. This PR neither changes production
timeouts/headers nor grants permission to merge or deploy.

## Auth-only quota extension

Existing AG auth quota decisions, ErrorPassthroughRule and the four SDK retry
defaults were checked before this extension. The smaller change uses only two
existing auth middlewares plus one helper; it adds no tracing or error body.

Forty cases (ten per Messages/chat/Responses/Gemini grammar) join the unchanged
75 baseline cases: **115 per lane**. Positives are total key quota at its actual
comparison and auth subscription-daily429. Negative controls are stale total
status without an exhausted quota, anchored subscription week, rolling key day,
uncovered platform daily/weekly, invalid401, balance403 and allowlist404. All
require zero provider attempts, execution, usage and charge, with unchanged
native status/body. Real synthetic subscription rows are seeded at runtime;
these cases create no provider accounts. Four pinned in-memory SDK controls
prove only stop-current-call behavior, with no pinned Claude Code build claim.

Platform quota checks and in-request recheck races are explicitly outside this
auth-only patch. The broader T2/P3 correlation and delivery diagnostics are not
ported here; P3 remains a separate held design.

## HR3 graceful-handover profile

Existing AG mechanisms checked: the real server Shutdown and Wire cleanup
callbacks, existing job cancellation/join, and F1's dial-only retry. The default
`baseline` profile retains all 115 cases. The separate `handover` profile adds
three cases in each main/candidate ? SG/JP lane, with its own comparison artifacts.

HR3-grace600 admits a 305 s SSE (periodic protocol events), a 512 KiB upload
paused for 30 s after 16 KiB, and 30 new JSON/SSE attempts. Both predecessor and
successor use the real app; the successor is spawned immediately after TERM.
The candidate must preserve both in-flight tasks, with one execution and one
usage/charge each, zero new 502s, natural predecessor exit and initialization
under 15 s. HR3-grace5 visibly reproduces the long-stream cut. Frozen main's
cut and startup race are explicit expected-current defects, never an excuse
for a candidate failure.

The CI-only overlay also attaches an inert metadata job to TokenRefresh's real
refreshLoop and Stop WaitGroup. It is not a replacement scheduler: cancellation
and join are the app's. The oracle rejects an old/new overlap or missing jobs.
This proves one joinable job only; unjoined services remain disclosed in the
[cleanup inventory](../../docs/fork/GRACEFUL_RESTART.md). Normal app binaries
contain no fixture route; overlays use only a disposable runner-temp copy,
with original/modified source and binary hashes. No raw app logs are uploaded.

HR3-adoption separately models the initial sequential wrapper refresh at grace5.
It brackets listener loss and requires a conservative listener-gap upper bound
<=10 s, including late cleanup and initialization. A busy/hung production
refresh can extend that gap; this synthetic empty-refresh fixture cannot rule
that out. The whole late phase is bounded at 15 s including resource closure.
The immutable wrapper contract from #106 is checksum-verified and named in each
HR3 verdict. HR3 models its TERM/spawn ordering; separate host fixtures execute
Bash and cover supervisor behavior. It does not claim to execute launchd.

## Calendar-quota clock isolation

Existing AG calendar semantics were checked first: subscriptions use the app's
configured StartOfDay; platform quotas use StartOfDay/StartOfWeek, while the
subscription-week and API-key day controls are rolling. The harness now sets
one explicit `--app-timezone` in both config and TZ (default UTC, preserving
the former effective setting) and records it in every report.

Before the first request for each distinct calendar fixture, reseed its
exhausted DB usage in the current app-zone window. Do this after pre-request
settling; never alter an app cache or API-key row. If local midnight is within
300 s, first wait across it (at most 301 s, including a one-second margin),
then seed. The 300 s guard covers the 205 s client timeout plus SQL/settling
margin. Assert that the case remained in the same calendar day. Fixed weekly
fixtures are also reseeded so a Sunday-to-Monday run remains valid; rolling
controls keep their original anchors. All 40 cases, 429 assertions, body checks,
retry-hint expectations and zero-provider/usage/charge oracles remain intact.
A 503 is still a failure. Fake-clock tests cover non-UTC midnight, a UTC boundary
that is irrelevant in the app zone, a stalled clock, missing rows and Monday.

HR3's synthetic TCP relay has an explicit 400 s per-direction idle bound;
baseline retains 190 s. The old 190 s wait for a next request truncated a
continuing response in the red run 48902099422. A focused scaled relay control
reproduces that cutoff and verifies complete delivery with the longer bound;
the 305 s hosted stream assertion remains mandatory.

The candidate harness also models planned unit P7-JP-health: JP active checks
request exactly GET `/`, served by a static 200 at the frontend; SG still checks
`/health`. Both app-source lanes and profiles use this proposed JP block:
15 s `try_duration` (previously 3 s), 10 s health interval (unchanged),
10 s health timeout (previously 3 s), 3 health failures (previously 2), and
1 health pass (previously 2). JP's GET/HEAD retry matcher, 20 s passive failure
window, 2 passive failures, default 3 s dial timeout and 180 s response-header
timeout remain unchanged. The SG block is byte-identical to the prior config.
Config tests pin both blocks. No baseline assertion encodes the old JP 3 s
try window; HR2's separate F1 20 s dial-only retry remains unchanged.
This is a proposed production fix requiring its own approval and receipt,
not a claim that it is live. Filtered fixture health/error classes
and signal-relative request timing remain in the public-path HR3 report. The
red JP adoption result is retained as before evidence; no direct-path
substitute, disabled health check or 503 waiver is used. In particular, the
old-profile JP adoption's 20/30 failed new attempts remain before evidence;
the new profile must deliver all 30, with exactly one execution and charge each.

HR2 observes listener closure for up to 12 s (the app's 10 s early-stop bound
plus 2 s margin), stopping if the old process exits. A socket sample that races
with process exit is not accepted as proof of a pre-exit close. The close and
all three request kinds arriving in the closed-listener interval are still
mandatory. The former 1.5 s observation missed the existing scheduled-test
runner's 3 s Stop wait during the first seconds of a minute. Reports add the
signal's second of the minute and the measured early-stop log duration; no
raw lifecycle log is uploaded. Fake pollers cover a 3.04 s close, no close and
exit before/during observation. This changes observation only, not the app,
the load cadence, the five-second grace or any delivery/billing assertion.
