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
Phase 1 subset. Other profiles and H04/H06/H08–H13 are outside this subset.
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

H14 adds eleven error cases and two success cases (88 total). A separate named edge listener
overwrites forged/multiple IDs with Caddy's per-request UUID, leaving the baseline
edge listener unchanged. Native chat, Responses, Messages and Gemini errors are
triggered after real authentication, before provider execution. The Messages and
direct-peer cases use the handler's missing-model error for actual ops persistence;
conflicting-field ingress rejections deliberately bypass ops error rows. Other
public grammar cases retain the conflicting-field rejection. Direct peers test
loopback/configured trust, untrusted forwarding-header
spoofs, and invalid/multiple values. Only correlation metadata and grammar verdicts
are retained. The candidate always requires correct trusted/overwritten response
headers and native error grammar, without requiring deferred body fields. An
older frozen main without origin trust/echo documents that limitation. Once the
feature exists in main, that lane also uses strict assertions.
The harness reads its disposable PostgreSQL tables to join the metadata-only
system-log event to the actual ops error row and verify edge/origin/client IDs.
Forged public, untrusted direct and legitimate trusted UUIDs are distinct; no
system-log row may carry either forbidden value. A final trusted case acts as an
async persistence barrier before the forbidden-value audit. JSON and SSE successes
compare received byte length/SHA256 with H01 Messages fixtures, including SSE
event/data framing, while checking the minted response header. Payloads stay out
of the report. The fixture explicitly enables ops monitoring for this test.
Three alternate-host cases extend the whole-run count to 91. A separate terminal
`*.alternate.test` public route strips X-AG-Edge-Id at its gateway reverse_proxy;
it neither mints nor sets a response ID. Native error uses one canonical forged
UUID, JSON success sends separate mixed-case lines plus a comma-list at once,
and SSE sends a lowercase comma-list. Every case requires no response ID, one
joined origin completion with empty edge_id, a forbidden-ID persistence audit,
and the same candidate lane's successful trusted-peer positive control. Native
error additionally requires its actual error row; JSON/SSE bytes and framing
match H01. Main without T2 is explicitly marked as lacking that origin control.

A CI-only frontend tripwire on this alternate host returns a fixed synthetic 418
if any nonempty edge header arrives. Within each of the three cases, a bodyless
direct-frontend request using the same header encoding must hit that tripwire
before the actual public-route request runs. Thus broken partial deletion cannot
pass merely because the origin rejects multiple values and reports an empty ID.
Missing or ambiguous origin completion fails; a missing best-effort system-log
event is never the absence oracle. The fixture adds no production log field and
exports no header values or payload. No new whole-case or P3 waiver is added.

The edge owns the final response header: a deferred Set replaces any origin echo
after reverse_proxy copies upstream headers. Caddy's separate error route sets
the value again because deferred operations from a failed chain do not run there.
An explicit synthetic edge-error route exercises that handle_errors path without
origin/provider execution or invented origin IDs. All four response paths (JSON,
SSE, upstream error status and edge-generated error) require exactly one canonical
UUID value; duplicate fields and comma-joined values fail. This error route exists
only on the named fixture listener and is not a production P3 wording template.
The one value must match the edge's independently logged per-request UUID and,
on upstream paths, the trusted origin's request-completion metadata. The harness
drains app stdout directly through a bounded UUID-only filter in memory; it never
writes raw app logs. Only `edge_id`, `request_id` and `client_request_id` survive.
The disposable app config selects JSON INFO output without log sampling. No
production log field is added. Successful requests have no ops error row; native
errors additionally join the existing correlation event to the real ops error row.
The named edge access logger deletes the entire request and response-header
objects before writing its temporary log. Only its UUID and status enter verdicts.
The original 4 KiB edge-error POST remains a strict delivery gate. Main/JP in
run 48601033703 logged a 502 but the client saw a reset without headers; that is
a real delivery finding, not an acceptable header-only result. A separate empty
POST is an additional control. Before the original case, hosted-only diagnostics
make 60 independent POST attempts: 0/4 KiB/64 KiB/512 KiB, five each, with the
original HTTP/1.1 Connection: close, a keep-alive control, and HTTP/2. Every outcome is retained.
Lost 502 bodies or IDs fail the gate; no best-of retry or exception is allowed.
Namespace-only tcpdump prints decoded TCP headers without -A/-X/-w. A bounded
reader retains only documentation-endpoint direction, ports, flags, sequence/ACK
numbers, lengths and times. No packet file, ciphertext, header value or payload
is exported. Capture completeness, kernel drops, runtime Caddy Go version,
client error phase and zero execution/usage/charge checks remain explicit.
Packet association runs only after capture termination and reader drain, with
decoded-line/packet totals, zero unparsed lines and a SYN for every flow required.
Immediate capture mode reduces buffering; it does not replace the final drain.
HTTP/1.1 probes record response Connection, will-close and a bounded idle read
after body completion to observe the server's own close decision. Only those
diagnostic reader views leave their socket open for that observation; the
original strict POST request/read path is unchanged. HTTP/2 sends body DATA while
flow-control permits, then reads responses/window updates and stops uploading on
response END_STREAM. Actual sent bytes and request completion are reported, so a
delivered h2 error never implies the declared body was fully uploaded. A reset
before response END_STREAM fails delivery; a later stream reset is kept separate.
Attribution and any edge remedy require review; this diagnostic change does not
alter the Caddy configuration or establish a reset's cause on its own.

### Acceptance profiles and P3-DELIVERY

CLI and manual-dispatch runs default to `--acceptance-profile p3`: every strict
delivery assertion must pass. Pull requests explicitly use `origin`, as approved
for T2. Only the unchanged `H14-edge-generated-error` close-mode POST may receive
the disposition `known_defect`, owned by **P3-DELIVERY**. All raw checks and sample
counts remain intact, including false delivery checks. A delivered original POST
also receives a review flag; one observed pass cannot silently clear the defect.

The allowance requires complete capture evidence, all 60 distinct trials, zero
execution/usage/charge, a Caddy-owned edge listener, and actual single-ID delivery
on every bodyless, keep-alive and HTTP/2 control. Lost nonempty close-mode trials
must have the attributed edge-reset signature. Unknown failures, malformed
capture lines, missing cases, forged/multiple response IDs, or failing origin
contracts stay hard failures. Blank tcpdump termination lines are counted
separately; every captured packet must still decode and every flow needs a SYN.

Lane and comparison JSON preserve `P3-DELIVERY` with counts. GitHub step summaries
show the contract result separately from **KNOWN-DEFECT**, strict delivery status,
and any original-pass review flag. Comparison revalidates the allowance and
rejects mixed profiles. The strict `p3` profile never accepts a known-defect
disposition. P3 may ship only after its reviewed candidate passes that profile;
origin-profile green is not P3 clearance. T2 still requires full CI and all three
public-entry P2 receipts before activation.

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
