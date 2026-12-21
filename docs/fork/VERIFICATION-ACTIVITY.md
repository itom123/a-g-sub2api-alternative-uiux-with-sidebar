# Activity-preserving release verification

Authenticated release probes must not count as customer activity. A December 2026
Town atlas acceptance sweep authenticated as each customer and consequently updated
`users.last_active_at`. Database reads were read-only, but HTTP authentication still
performed the normal activity write.

The JWT middleware advertises `X-AG-Activity-Tracking: signed-opt-out-v1`, including
on anonymous 401 responses. Verification tools must check that response before
making any authenticated probe. If the header is absent, stop; older servers ignore
unknown token claims and would still record activity.

Host-signed, short-lived verification JWTs set `suppress_activity_tracking: true`.
The middleware checks the token signature, expiry, account state, token version,
session binding and database role normally, then skips only the activity touch.
Login and refresh tokens omit this claim. Client request headers cannot suppress
activity. This claim does not make GET handlers or background workers read-only.

The repair procedure recovers only the timestamp column from a pre-probe backup,
matches each row's exact known probe timestamp, and preserves any value that has
since changed. It journals the old values and verifies that every other field on
each repaired user is unchanged. Never restore an old database over current data
to repair an activity timestamp.

Regression coverage: `TestJWTAuth_VerificationActivityTracking` and
`TestJWTAuth_AnonymousVerificationPreflight`, alongside the existing JWT suite.
