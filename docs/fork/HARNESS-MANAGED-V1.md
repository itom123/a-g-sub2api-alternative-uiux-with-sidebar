# Managed Harness v1 — owner, employee and device contract

The web app is **Harness** / **智能体工作台**. The installed software remains **AG_>**. This contract preserves existing OAuth client IDs, signing domains, installation storage, personal grants and API clients.

For services advertising `features.device_keys_v2`, use [managed device keys](HARNESS-DEVICE-KEYS.md) for new pairing, employee creation, credential retirement and rollback. The manual assignment rules below continue to apply to legacy bindings.

## Authority and identity

The [v1 wire supplement](HARNESS-MANAGED-V1-WIRE.md) defines the transport and DTOs. The [synthetic fixture](HARNESS-MANAGED-V1.fixture.json) supplies the public proof vector, response examples and privacy sentinels. Protocol compatibility does not establish availability on a particular server.

Managed Harness is restricted to privately admitted AG accounts. Access requires an active account on the server's owner list and current explicit membership of the configured active, exclusive Composite group with standard billing. An administrator role, subscription or key name cannot grant access. Ordinary AG accounts and personal desktop grants keep their existing behavior.

The browser shows management and starts checking the inbox only after a positive private account response. Losing eligibility blocks owner operations, employee pairing, sign-in, refresh and new managed requests. An installation can still prove its identity to lock, sign out or disconnect.

An eligible owner manages employee profiles through their existing AG account. Each employee has one assigned key belonging to that owner. Several approved Windows or macOS installations can use the same employee key and **share its aggregate quota**. Each installation is bound to one employee, with its own cryptographic identity and independently revocable device credential. The desktop has no employee switcher. Never send the underlying AG key or the owner's web session to an employee device.

The server selects the Composite group by its configured ID. Employees choose models within their assigned group. If the group or key is unavailable, the request fails without cross-group fallback.

## Key assignment

A key can work for ordinary API calls and still be ineligible for its first assignment. The server checks the owner account, group, key status and expiry. A name cannot establish ownership or prove how a key was issued. A key listed in `desktop_issued_keys` stays excluded even after a rename. A name containing the key value also excludes that key from assignment.

Both time checks below require a known key creation time and a record for `910_fork_desktop_devices.sql` with the expected checksum and an application time no later than the database clock. The migration records the schema change. It does not establish when legacy issuance stopped.

- **Default.** An unregistered key must be **strictly older than 720 hours and 5 minutes**, measured from key creation. Equality is insufficient. This age check also applies to manually created keys, including those created after the migration.
- **Optional verified cutoff.** An unregistered key can qualify regardless of age if it was created **more than five minutes after** a verified cutoff and no more than five minutes ahead of the database clock. The cutoff must be strictly later than the migration and no later than the current time. Missing, invalid or inapplicable cutoffs leave the default age check in force.

The optional `DESKTOP_ISSUANCE_CUTOVER_AT` value must be a nonzero UTC timestamp in exactly `YYYY-MM-DDTHH:MM:SSZ` format, with whole seconds and a literal `Z`. It must represent a verified end to all legacy issuance, with combined clock error and cleanup delay confirmed to be at most five minutes.

The server reads the cutoff when constructing the assignment services. **Before any legacy writes resume during rollback, remove the override from every running assignment service.** Changing the setting alone does not update existing instances. After legacy issuance stops again, any new exception requires a newly verified cutoff.

The selector, employee edits and reactivation check eligibility. These rules leave ordinary key use unchanged. Replacing an assigned key requires renewed approval on every affected installation.

## Privacy invariant

Employee credentials grant no access to the owner panel, finances, subscriptions, other employees or raw keys. Limit employee payloads, errors, notifications, caches, model and tool context, and UI to the employee's own authorized data. Never include owner account balances, even as hidden fields.

In managed `GET /v1/models` responses, each model's `pricing.status` is `hidden`, `pricing.currency` is `USD` and `pricing.rates` is empty, regardless of public price visibility. Hidden rates do not imply free usage. The employee can still see the assigned key's shared allowance and usage. Unlimited key quota does not imply unlimited owner funding.

One employee's devices consume one key quota. A quota response is not copied into multiple balances and summed. Actual request attribution records trusted employee and device IDs from validated credentials, never from an arbitrary client identity header. A device breakdown reconciles with employee/key totals.

## Eight-digit employee PIN

The employee uses one eight-ASCII-digit PIN across their already-approved installations. Treat it as a string, preserving leading zeros. It cannot sign into AG web, enrol a new computer, choose a different employee/key/group, or restore revoked access. Every PIN operation also requires the approved installation's live cryptographic proof. This is not a standalone Internet password or a claim of Windows Hello/TPM assurance.

The verifier uses a salted adaptive hash, a server-side secret, durable per-employee and per-device attempt limits and owner-approved reset. PINs are never persisted on the desktop, exposed to the owner, recorded in logs/audit/events, or passed into DSH/plugins. Wrong-PIN counters must not reset by changing IP, browser, process or device. At most ten consecutive failed attempts before owner recovery is required. Initial PIN setup is compare-and-set: a second approved device cannot overwrite an existing PIN. A reset invalidates old employee sessions but does not approve a new/revoked installation.

## Lifecycle

- **Lock:** gate the engine, credential use, IPC and protected UI; retain the installation registration. No new metered work while locked.
- **Employee sign-out:** retire employee access/refresh sessions, retain device registration. Return through PIN sign-in, without the owner's browser on that computer.
- **Disconnect device:** revoke that installation and its grants. New owner-approved pairing is required. Other devices remain valid.
- **Pause employee:** stop new work from all that employee's devices. The owner can separately pause/revoke an individual device.
- **Assigned-key replacement/security event:** changing the key ID, key secret under the same ID, owner/group, or security revision invalidates all affected employee device grants. Renewed owner approval is mandatory. Ordinary access-token renewal is not a key replacement.
- A reset, stale policy response, restored cache, repeated approval or undo must not revive a revoked grant. Accepted upstream requests retain their original accounting; no automatic replay/rebilling.

## Pairing and cross-browser approval

The owner creates an employee-bound invitation in their own web account. The desktop uses it to create a pending pairing request, its installation public key/proof, bounded alias/hostname/OS/app-version metadata, a short visible matching code and a separate high-entropy redemption secret. The invitation routes the request to the correct owner; possession of the invitation or short code never itself grants model access.

Each supported browser signed in to the owner's account reads the same server-backed approval inbox, including outside the Harness page. Refresh on initial load, focus and return to a visible tab. Poll every five seconds while active and resume synchronization after reconnect. Older clients may lack inbox support. Local browser storage or messaging alone cannot deliver decisions across browsers. Background throttling can delay notification but cannot extend server expiry.

Request state: `pending -> approved -> consumed`, or `pending -> denied/expired/cancelled`; approved but unredeemed requests can also expire or be cancelled. Approval and redemption are separate atomic, single-use transitions. The first valid decision wins across concurrent browsers. Every other browser disables actions and displays the actual terminal result, including success when the device has paired. Closing a dialog does not approve/deny; an untouched request expires. Idempotent duplicate actions return current state, never issue a second grant. Display expiry from server time. The same inbox semantics apply to PIN-reset requests.

The owner checks the matching code and device description in their own browser. Each additional computer needs separate approval and inherits the same employee key. The owner does not sign in on the employee's computer.

## Versioned HTTP surface

Base: `/api/v1/harness/managed/v1`. Personal `/api/v1/desktop/*` stays independent. Capability negotiation must explicitly advertise managed v1 before desktop uses it. Browser responses use the existing AG response envelope; device responses use the versioned DTOs. Request bodies disallow unknown fields and are bounded. All sensitive responses are `private, no-store`.

- `GET /capabilities`: protocol version, enabled/setup status, PIN length, polling interval and supported features. No credentials or owner identifiers.
- Owner JWT routes under `/owner`: employee CRUD/pause/key assignment and limits; employee-bound invitations; employee/nested/all-device inventory and pause/revoke; request inbox and approve/deny; reset approvals; usage/audit. Owner identity always comes from the authenticated session. No caller-selected owner ID or `/admin/*` authority.
- Device routes under `/device`: challenge, pairing start/status/redeem, initial PIN setup/PIN sign-in, refresh, lock/sign-out, disconnect, PIN reset request/redeem, heartbeat/policy, models/capabilities and **key-scoped quota**. These use their dedicated device/session credentials plus installation proof, never owner JWTs.
- Managed model bearer routes: only explicit group-scoped model listing and supported inference/image endpoints. Deny `/v1/usage`, root aliases, web management, subscription/payment/profile endpoints and unimplemented media operations. Quota uses the managed endpoint above. A personal bearer must not be silently interpreted as managed or vice versa.

The [wire supplement](HARNESS-MANAGED-V1-WIRE.md) specifies operation paths, proof bytes and DTO fields. Installation proof binds the method, exact escaped path, a one-use server nonce and the digest of the exact transmitted body. Reject replay, alternate paths, query parameters, wrong installations and expired nonces. The managed signing domain is separate from the personal Ed25519 domain. Check employee, device and key security revisions and enforce independent revocation and refresh rotation.

## Required employee DTO boundary

Employee session contains protocol/mode, employee ID/display name, device ID/alias, fixed group/model capability identifiers, credential expiries and opaque scoped credentials only. No owner User object.

Quota shape: `{employee_id, scope:"employee_key", shared_across_devices:true, unlimited, used, limit:null|number, remaining:null|number, windows:[], currency:"USD", observed_at}`. Window entries describe only configured key limits. Overall unlimited is true only when no key quota/window limit applies. Unknown/stale usage must not be presented as a fresh zero. Do not serialize owner balance or subscriptions. Safe error codes are enumerated below; no raw database/provider/service message.

## Error vocabulary

`MANAGED_INVALID_REQUEST`, `MANAGED_NOT_AVAILABLE`, `MANAGED_OWNER_DENIED`, `MANAGED_PAIRING_PENDING`, `MANAGED_PAIRING_DENIED`, `MANAGED_REQUEST_EXPIRED`, `MANAGED_REQUEST_USED`, `MANAGED_REVISION_CONFLICT`, `MANAGED_DEVICE_REVOKED`, `MANAGED_EMPLOYEE_PAUSED`, `MANAGED_REAUTHORIZE_REQUIRED`, `MANAGED_PIN_REQUIRED`, `MANAGED_PIN_INVALID`, `MANAGED_PIN_LOCKED`, `MANAGED_PROOF_INVALID`, `MANAGED_SESSION_EXPIRED`, `MANAGED_LIMIT_REACHED`, `MANAGED_ACCESS_UNAVAILABLE`, `MANAGED_MODEL_UNAVAILABLE`.

Owner/session and employee/device errors use the correct audience, with no other-owner existence leakage. Funding/provider failures map to a generic employee-safe code without an account balance. A reset permission is purpose-bound and cannot be used as a pairing or inference token.

## Compatibility

Keep personal installations, identity storage, grants and history usable. Managed employee access and platform administration are separate. Personal image access requires explicit consent for the selected group. Refresh cannot expand an old grant. Adding managed image permission requires renewed device approval. Image availability and billing depend on the model, provider and applicable policy. A catalog entry alone cannot confirm successful generation.

## Acceptance gates

- Verify owner isolation across two accounts and simultaneous browsers. Check approval, denial and expiry races for a single authoritative outcome. Measure notification delay separately from server expiry.
- Pair two installations for one employee, covering Windows and macOS. Verify that quota is shared, revoking one installation leaves the other valid, pausing the employee stops both and replacing the key requires both to pair again.
- Exercise PIN setup, lockout, reset, sign-out, disconnect, refresh rotation, replay, stale state and scope restrictions. A PIN alone must never enrol a device.
- Check employee responses, errors, caches and revoked paths against the privacy sentinels in the [fixture](HARNESS-MANAGED-V1.fixture.json). Even unlimited key quota must reveal no owner funding information. Reconcile accepted usage without double charges.
- Check existing personal data and permissions, both English and Chinese interfaces and desktop and mobile management widths. Follow the [verification guide](HARNESS-MANAGED-VERIFICATION.md) and distinguish synthetic checks from native client and live service evidence.
