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

Both network legs use independently scoped `tc netem` delay/jitter. H05 uses
**pauses**, not an asserted diagnosis of packet loss: the public client stops
writing; the long-haul receiver stops forwarding body bytes. A configured
long-haul pause can end early when the frontend terminates the request; the
effective duration and that termination are reported. There is no blackhole,
loss/reordering, reconnect, crash or ledger/replay coverage claim in this first
Phase 1 subset. Those profiles and H04/H06/H08–H14/H16–H19 remain later work.

H15 uses Python's TLS MemoryBIO to extract a genuine encrypted record, writes only
its prefix, then samples **TCP acknowledgements**, not merely successful socket
writes. It does not send a plaintext trickle. If TLS framing or TCP ACK visibility
is unavailable, it fails the evidence check instead of passing a surrogate.
These local fixture ACKs distinguish complete record progress from encrypted byte
progress; they establish nothing about a customer's historical network path.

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
on Windows. Lightweight local fixture/oracle checks:

```
python -m unittest discover -s tools/resilience-harness -p 'test_*.py' -v
```

On the owner's Windows workstation, run that command through the project's
`scripts/video/tools/safe_run.py`; nested Python must be windowless. No Linux
VM, desktop or workload is installed on the workstation by this harness.

Only allowlisted synthetic verdict JSON is uploaded, retained **7 days**. Raw
app/Caddy logs are discarded; runtime request files, certificates, credentials
and response files are removed with the owned temporary tree. Header values,
payloads, customer identifiers and production inventory never enter artifacts.
Missing lanes, failed cases or changed config/case coverage fail comparison.
CI cleanup terminates only processes and namespaces created by that job.

Merging is a customer release: CI, fork-guard and this harness must pass, followed
by lead review and separate owner approval. This PR neither changes production
timeouts/headers nor grants permission to merge or deploy.
