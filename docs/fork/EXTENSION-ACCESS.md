# Internal extension access

Glaud and ClawHub are optional features for existing AG accounts. They do not
provide a public account system or an alternative sign-in. The ordinary AG
login, including its normal MFA policy, is the only entry. The old Glaud email
login routes and public-settings flag are removed, including their frontend
entry and calls.

Signed-in users can open each sidebar entry to apply for that feature. Each
feature has its own grant: approval for one does not approve the other. Until
approved, its page shows application state and cannot load business data.
Refused and revoked users can apply again. Core API-key, usage, profile and
billing pages are outside this approval scope.

Glaud uses its current membership store and versioned requests. Its admin page
lists only current members and pending applications. There is no member cap.

ClawHub uses the existing `openclaw_user_policy` and access-request tables. An
absent policy now denies access. A create application approved by an admin
atomically grants feature access; historical one-use lifecycle tickets cannot
bypass a missing or revoked grant. Existing explicit grants remain valid.
Decisions and revocations lock the target account in the same order. Revocation
also closes old pending create applications, so an old decision cannot grant
access after removal. A new application receives a fresh request ID.

Only lifecycle/application routes are available before ClawHub approval. All
business routes, including inventories, creation, gateway credentials and
connections, pass the same authorization middleware and require a revocable
browser session. Native gateway proxy and certificate authorization also join
the current grant; existing proxy session supervision rechecks that condition.
The admin fleet view includes current ClawHub members, including accounts that
have not created a workspace, so access can be removed before provisioning.

No migration or historical SQL checksum change is required. In particular,
migration 251's historical default is preserved in the ledger; current runtime
authorization supersedes its original missing-policy fallback.
