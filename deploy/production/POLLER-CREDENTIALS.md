# Private GitHub credential for the existing poller

Existing mechanism checked: github_api already reads GITHUB_TOKEN, and its
HTTP errors retain a numeric status. The poller now reports an actual401 as
`github-token-rejected-expired-revoked-or-invalid`, without exception detail,
request headers or response body. Other dispositions and every activation gate
stay unchanged. Rejected credentials stop releases, not customer serving.

`poller_launch.py` is an inactive loader template. It reads one owned0600 real
file from an owned0700 directory, checks no symlink/unsafe ancestor, opens with
O_NOFOLLOW and verifies inode/metadata before and after the bounded read. It
execs the same isolated Python/current-tools poller with the value only in the
GITHUB_TOKEN environment. The value is absent from argv and the launch plist.
All loader failure output is fixed. Installation is a separate reviewed host
change; merging these templates cannot supply or activate a credential.

`credential_files.py` provides a first-install/rollback file transaction, not a
job reloader. The operator must hold the existing poller lock and unload its
idle launch job first. It requires absent loader/credential/new backup paths,
the exact original private plist hash, private state and safe real parents.
Only ProgramArguments changes in the plist. Originals and private hash receipt
are retained with0600/0700 permissions; token bytes never enter a receipt.
Every rollback path is validated before any restore. Unknown/newer state stops
without overwriting it. Full install/job rollback and gate launcher are part of
the separately approved host plan, not automatic production CLI behavior here.

The poller's immediate subprocesses may inherit its environment. They run with
the same uid and can already read the private file. Canary tools and the
backend receive their existing minimal allowlist, excluding GITHUB_TOKEN.
Controller/adapter/poller receipts serialize explicit fields, not environments.
No env dump, shell xtrace or exception repr is introduced. This is the reviewed
source boundary, not a promise about arbitrary future tools or same-uid memory.

The owner chooses a fine-grained read-only token and expiry through a secure
prompt with the lead, never in chat or the repo. Record the agreed expiry and
rotate at least seven days earlier in the operational plan/reminder.401 can
mean expiry, revocation or invalid credentials; the status deliberately does
not pretend to distinguish these. No automatic renewal or anonymous fallback.

POSIX CI tests real file modes/ownership, O_NOFOLLOW under a symlink race,
isolated exec/argv, file install/rollback and unknown-state refusal. Synthetic
values stay inside private ephemeral fixtures. Windows skips those OS-specific
tests; status/redaction tests still run. No token/API, job control or inference.
