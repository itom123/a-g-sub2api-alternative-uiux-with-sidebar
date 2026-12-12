# Same-port wrapper handover

Existing mechanism checked: `run.sh` already exports the application's one
environment file, the backend already owns HTTP shutdown and its cleanup list,
and the controller already attests the listening process's build and inode.
This wrapper template reuses those boundaries. Installing it is a separate
reviewed host operation; merging this inactive template does not install it.

`launchd-run.sh BINARY [ARG...]` retains `set -euo pipefail`, the existing
mtime/size signature and the two-second updater-response debounce. After a
signature change it sends TERM to the old child and immediately starts the
replacement. It owns and reaps at most one draining predecessor. It signals
only PIDs present in its own Bash running-jobs table, rather than process names.

The backend must bind before initializing duplicate-work background services.
It must stop those services while the old listener is still open, then close
that listener and drain. An EADDRINUSE-only bounded retry lets the successor
wait for that listener without starting a second scheduler. This template must
not be activated against a backend that lacks that contract.

`SHUTDOWN_GRACE_SECONDS` comes from the same inherited environment as the
backend. Unset/invalid is five seconds; valid signed64-bit integers clamp to
5–600. The handover deadline is grace plus30seconds, including early-stop and
late-cleanup allowance. A survivor receives another TERM, then KILL and reaping.
The margin is an upper bound, not an assertion that cleanup needs30seconds.

A rapid second handover finishes or kills the older drainer before demoting
the current child. This can cut that older process's remaining responses; it is
logged as `drain_preempted`. If a successor crashes while the predecessor is
still draining, the wrapper stays alive to supervise it and retries the binary
currently on disk. Controller rollback atomically restores old bytes. The
recovered old build can therefore be a new PID, while the original predecessor
finishes its existing requests. The controller must attest the restored build
on the listener, not require the original predecessor PID to return.

Stopping the wrapper itself is deliberately different. TERM/INT/HUP forwards
TERM to both children, then forces survivors after about one second and ends
within the short cleanup bound. It does not wait for a ten-minute drain.
Running requests therefore get about one second on an external stop or Mac
shutdown, compared with today's five-second HTTP drain. The process-stop
budget is below five seconds; it is not five seconds of request drain.
Repeated signals never extend the deadline. The maximum foreground sleep is
two seconds, with a two-second cleanup bound, to fit the observed five-second
launchd exit timeout. No launch-agent timeout or plist change is required.
Normal process crashes still return their status to KeepAlive when no drainer
remains. Failure cleanup also stops the wrapper's owned children.

The running shell has parsed the old wrapper already. File replacement alone
does not activate this template. A separately approved quiet adoption must
refresh the old wrapper, preserving the old backend's five-second behavior for
that one transition. The existing KeepAlive job reloads the same `run.sh` and
environment. Fingerprinted wrapper/environment edits require poller baseline
adoption under the poller lock, with all unrelated baseline fields unchanged.

Tests in `tests/test_launchd_wrapper.py` use real Bash and atomic file replaces
with synthetic binaries, including all six lifecycle cases and controller
restore/fencing. Windows/MSYS executes an immutable synthetic script image to
avoid Windows denying delete-sharing on an executing script; Linux/macOS run
the script target directly. No tests use production files, ports or inference.
The rollback test's readiness oracle is synthetic. Hosted HR3 with the actual
backend, five-minute SSE/upload, scheduler and billing oracles remains a
separate mandatory rollout gate.
