# Managed Harness v1 — owner, employee and device contract

Status: implementation contract, 13 December 2026. Web name: **Harness** / **智能体工作台**. Installed software remains **AG_>**. This contract does not rename OAuth client IDs, signing domains, installation storage, personal grants or existing API clients.

## Authority and identity

The exact integration surface is frozen in [HARNESS-MANAGED-V1-WIRE.md](HARNESS-MANAGED-V1-WIRE.md), with a synthetic public proof vector, DTOs and privacy sentinels in [HARNESS-MANAGED-V1.fixture.json](HARNESS-MANAGED-V1.fixture.json). Freeze does not mean production availability.

An existing AG customer account is the owner (the boss), not a platform administrator. The owner manages employee app profiles; each employee has exactly one assigned owner-owned AG key. Several approved Windows/macOS installations belonging to that employee share that key and its aggregate quota. Each installation is fixed to one employee and has an independently revocable cryptographic identity and device credential. No desktop employee switcher. Never ship the underlying AG key or owner web session to an employee device.

The managed application is restricted to a server-configured eligible group, initially the actual 交响 group record. Group identity is a configured ID, not an unchecked display-name match or a hardcoded global change to API access. Models remain selectable inside the assigned group. An unavailable group/key fails closed; no cross-group fallback.

## Privacy invariant

Employee credentials have no owner-panel, finance, subscription, other-employee or raw-key access. Employee payloads, errors, notifications, local cache, model/tool context and UI must contain **only the employee identity, its own device identity and assigned-key quota**. Never return the owner's account balance, even as a hidden field. Unlimited key quota is explicit; it does not mean the owner has unlimited funding. The web owner retains their private account management views.

One employee's devices consume one key quota. A quota response is not copied into multiple balances and summed. Actual request attribution records trusted employee and device IDs from validated credentials, never from an arbitrary client identity header. A device breakdown reconciles with employee/key totals.

## Eight-digit employee PIN

The employee uses one eight-ASCII-digit PIN across their already-approved installations. Treat it as a string, preserving leading zeros. It cannot sign into AG web, enrol a new computer, choose a different employee/key/group, or restore revoked access. Every PIN operation also requires the approved installation's live cryptographic proof. This is not a standalone Internet password or a claim of Windows Hello/TPM assurance.

The verifier uses a salted adaptive hash, a server-side secret, durable per-employee and per-device attempt limits and owner-approved reset. PINs are never persisted on the desktop, exposed to the owner, recorded in logs/audit/events, or passed into DSH/plugins. Wrong-PIN counters must not reset by changing IP, browser, process or device. At most ten consecutive failed attempts before owner recovery is required. Initial PIN setup is compare-and-set: a second approved device cannot overwrite an existing PIN. A reset invalidates old employee sessions but does not approve a new/revoked installation.

## Lifecycle

- **Lock:** gate the engine, credential use, IPC and protected UI; retain the installation registration. No new metered work while locked.
- **Employee sign-out:** retire employee access/refresh sessions, retain device registration. Return through PIN sign-in, without the boss's browser on that computer.
- **Disconnect device:** revoke that installation and its grants. New owner-approved pairing is required. Other devices remain valid.
- **Pause employee:** stop new work from all that employee's devices. The owner can separately pause/revoke an individual device.
- **Assigned-key replacement/security event:** changing the key ID, key secret under the same ID, owner/group, or security revision invalidates all affected employee device grants. Renewed owner approval is mandatory. Ordinary access-token renewal is not a key replacement.
- A reset, stale policy response, restored cache, repeated approval or undo must not revive a revoked grant. Accepted upstream requests retain their original accounting; no automatic replay/rebilling.

## Pairing and cross-browser approval

The owner creates an employee-bound invitation in their own web account. The desktop uses it to create a pending pairing request, its installation public key/proof, bounded alias/hostname/OS/app-version metadata, a short visible matching code and a separate high-entropy redemption secret. The invitation routes the request to the correct owner; possession of the invitation or short code never itself grants model access.

Every current-build, logged-in browser session for that owner reads the same durable approval inbox. A global Harness notification/dialog works outside the Harness page. A refreshed supported build starts synchronisation; older builds are not assumed to understand this feature. Cross-browser delivery must use the server, not only BroadcastChannel/localStorage. Bounded polling (five seconds while active), immediate initial/focus/reconnect refresh and a server-authoritative expiry are acceptable; publish the observed latency. Background-browser throttling must not relax expiry or permit late approval.

Request state: `pending -> approved -> consumed`, or `pending -> denied/expired/cancelled`; approved but unredeemed requests can also expire or be cancelled. Approval and redemption are separate atomic, single-use transitions. The first valid decision wins across concurrent browsers. Every other browser disables actions and displays the actual terminal result, including success when the device has paired. Closing a dialog does not approve/deny; an untouched request expires. Idempotent duplicate actions return current state, never issue a second grant. Display expiry from server time. The same inbox semantics apply to PIN-reset requests.

Each additional computer is approved separately and inherits the same employee key. The boss never signs into their own AG web account on an employee PC. The owner checks the matching code/device description before approval.

## Versioned HTTP surface

Base: `/api/v1/harness/managed/v1`. Personal `/api/v1/desktop/*` stays independent. Capability negotiation must explicitly advertise managed v1 before desktop uses it. Browser responses use the existing AG response envelope; device responses use the versioned DTOs. Request bodies disallow unknown fields and are bounded. All sensitive responses are `private, no-store`.

- `GET /capabilities`: protocol version, enabled/setup status, PIN length, polling interval and supported features. No credentials or owner identifiers.
- Owner JWT routes under `/owner`: employee CRUD/pause/key assignment and limits; employee-bound invitations; employee/nested/all-device inventory and pause/revoke; request inbox and approve/deny; reset approvals; usage/audit. Owner identity always comes from the authenticated session. No caller-selected owner ID or `/admin/*` authority.
- Device routes under `/device`: challenge, pairing start/status/redeem, initial PIN setup/PIN sign-in, refresh, lock/sign-out, disconnect, PIN reset request/redeem, heartbeat/policy, models/capabilities and **key-scoped quota**. These use their dedicated device/session credentials plus installation proof, never owner JWTs.
- Managed model bearer routes: only explicit group-scoped model listing and supported inference/image endpoints. Deny `/v1/usage`, root aliases, web management, subscription/payment/profile endpoints and unimplemented media operations. Quota uses the managed endpoint above. A personal bearer must not be silently interpreted as managed or vice versa.

Implementation must document exact operation paths, proof bytes and DTO fields in the machine fixture before desktop integration. Cryptographic proof must bind method, exact path, a one-use server nonce and exact body digest; reject proof replay, alternate path/query, wrong installation and expired nonce. A new managed domain may be introduced without changing the existing personal Ed25519 domain. Access/refresh material must be independently revoked/rotated and checked against durable employee/device/key-security revisions.

## Required employee DTO boundary

Employee session contains protocol/mode, employee ID/display name, device ID/alias, fixed group/model capability identifiers, credential expiries and opaque scoped credentials only. No owner User object.

Quota shape: `{employee_id, scope:"employee_key", shared_across_devices:true, unlimited, used, limit:null|number, remaining:null|number, windows:[], currency:"USD", observed_at}`. Window entries describe only configured key limits. Overall unlimited is true only when no key quota/window limit applies. Unknown/stale usage must not be presented as a fresh zero. Do not serialize owner balance or subscriptions. Safe error codes are enumerated below; no raw database/provider/service message.

## Error vocabulary

`MANAGED_INVALID_REQUEST`, `MANAGED_NOT_AVAILABLE`, `MANAGED_OWNER_DENIED`, `MANAGED_PAIRING_PENDING`, `MANAGED_PAIRING_DENIED`, `MANAGED_REQUEST_EXPIRED`, `MANAGED_REQUEST_USED`, `MANAGED_REVISION_CONFLICT`, `MANAGED_DEVICE_REVOKED`, `MANAGED_EMPLOYEE_PAUSED`, `MANAGED_REAUTHORIZE_REQUIRED`, `MANAGED_PIN_REQUIRED`, `MANAGED_PIN_INVALID`, `MANAGED_PIN_LOCKED`, `MANAGED_PROOF_INVALID`, `MANAGED_SESSION_EXPIRED`, `MANAGED_LIMIT_REACHED`, `MANAGED_ACCESS_UNAVAILABLE`, `MANAGED_MODEL_UNAVAILABLE`.

Owner/session and employee/device errors use the correct audience, with no other-owner existence leakage. Funding/provider failures map to a generic employee-safe code without an account balance. A reset permission is purpose-bound and cannot be used as a pairing or inference token.

## Implementation ownership and release boundaries

- Web/API track: isolated `feat/managed-harness-employees-20261213` from `origin/main`, web UI/API/schema/contract/tests, pushed PR. Do not edit `desktop/`, import full private desktop history, change old migrations/signature domains, merge or deploy automatically.
- Desktop lead owns `desktop/`, integration, Windows/CLIENT-01 packaging and coordination with its screenshot-fix session. Queue managed integration after current build close-out. Shared protocol/fixture changes require notifying that lead; do not run a competing desktop build.
- Reuse the reviewed device/image foundation by minimal source differences where needed; do not expose the old administrator-assignment experiment to customer sessions. Legacy personal installations, identity storage and history stay compatible.
- Media capability and billing remain model/provider-specific. 交响 membership does not prove every image provider works. Existing simulated image tests are not paid-provider evidence.
- This work authorises the web PR/push and coordinated private desktop build. It does not authorise production deployment, paid provider calls, public desktop distribution or merging unrelated work.

## Acceptance gates

Two owner accounts remain isolated. One employee uses a Windows desktop and macOS laptop with one key and independent credentials; revoking the laptop leaves the desktop valid; pausing the employee stops both; key replacement forces reapproval for both. Multiple independent owner browsers see pending requests and the same single terminal outcome under approval/denial/expiry races. PIN, reset, rotation, replay, stale-state and scope tests are required. No PIN can enrol a device. Employee responses must exclude all privacy sentinels in `HARNESS-MANAGED-V1.fixture.json`, including error/cached/revoked paths; owner quota may be unlimited without revealing account funding. Lock/sign-out/disconnect have distinct tested effects. Actual accepted usage is attributed and reconciled without double charges. Preserve personal-mode data and permissions. Validate English/Chinese, desktop/mobile management widths, Windows/macOS and explicitly label isolated/synthetic/live evidence.
