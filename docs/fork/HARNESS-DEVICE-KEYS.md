# Managed device keys

This extension uses the existing [v1 transport and installation proof](HARNESS-MANAGED-V1-WIRE.md). Routes below are relative to `/api/v1/harness/managed/v1`. The owner API still requires current private admission and group membership. Owner mutations still require step-up.

## Compatibility

| Desktop | Service | Existing approved installation | New pairing or replacement |
| --- | --- | --- | --- |
| v1 | v1 | Existing policy | Original protocol |
| v1 | Device keys | Existing policy and quota | Upgrade the desktop. Pair start returns HTTP 409 with `MANAGED_DEVICE_KEY_UPGRADE_REQUIRED` |
| Device keys | v1 | Use the existing policy and quota | Upgrade the service first |
| Device keys | Device keys | Preserve existing authorization until a deliberate replacement | Use the device key flow below |

Require enabled protocol 1 and `features.device_keys_v2 === true` before beginning a new pairing. Never retry without this feature. Pending approvals from an earlier protocol require a new invitation. A personal installation cannot count as an employee.

## Scope and lifecycle

- The owner creates an employee with `key_mode: "dedicated"`, the approved `group_id`, name, team, status, images and version 0. Omit `key_id`. Optional `limits` uses all four numeric fields from the existing limits editor. Zero disables an individual cap. Optional `expires_at` is an absolute RFC3339 timestamp.
- The employee has one fixed accounting row for all device generations. It cannot authorize an ordinary bearer request. The general key editor, bulk group changes and direct status changes cannot turn it into one. Usage settlement keeps the same accounting ID across rotations. Existing hand-assigned keys remain separately usable as before. Their original scopes and consumption continue to govern any associated devices. Retiring a device never revokes a hand-assigned key.
- To replace one installation, add `replace_device_id` and its current `replace_version` to the owner invitation. Show the target and check the new installation and matching code before approval. Reuse the signing identity when available. A new unbound installation after reinstall can replace the target. A different enrolled installation cannot take over. A denial, expiry, conflict or transaction failure leaves the prior authorization intact.
- Add `device_key_version: 2` to the signed pair-start body with `client_protocol: 1`. Redeeming an approval creates a unique server-side key, binds the installation and retires the previous generation and sessions atomically. The enrolment response still carries only the device credential and v1 metadata. If delivery is uncertain, check the original request status. For approved or consumed requests send the original poll proof with `recover: true` and a fresh signed challenge. Only the same unexpired request and current installation can recover the original credential.
- An optional monthly reminder has no effect on access. Lock and sign-out end sessions. Disconnect, employee removal or owner revocation permanently retire the corresponding credentials. Retain authorization and usage history. Each new generation is attributed in the server-derived usage session ID. The stable local profile belongs to the trusted service origin, managed mode and employee UUID. Never use names or installation IDs to transfer local history. The desktop must protect and preserve this data across reinstall and unlock it only for the verified subject. The service cannot reconstruct deleted local files.

## Signed reads

Use bodyless GET with no query and the existing proof. Device responses are flat JSON and private to that installation.

- `/device/binding` takes the installation credential. After an ambiguous authorization failure, coalesce one check for the failed generation. Its four fields are `version: 2`, `employee_id`, `device_id` and `state`. Only a matching signed `retired` result proves permanent retirement. Ignore delayed results for a previous binding. Preserve local history. Other results are `active`, `paused`, `reauthorize` and `access_unavailable`. Session expiry, an unavailable service, proof errors or an unknown credential cannot establish retirement.
- `/device/allowance` takes the signed employee session. It returns version 2, employee/device/group IDs, `key_mode` (dedicated or legacy), `scope: "employee_key"`, `shared_across_devices: true`, USD currency, numeric used, observed_at and windows. Optional fields are limit, remaining, expires_at and issued_at. Each configured window has name (5h, 1d or 7d), limit, used, remaining and a reset time (`resets_at`) when known. Dates use RFC3339. Zero remaining is explicit. Omit absent fields. Never expose owner funding or credentials.
- Only a signed-in, proof-verified `/device/allowance` response can include `history_locator_v1`. It is the lowercase SHA-256 hex of UTF-8 `JSON.stringify(["employee-v1", priorDeviceID, employeeUUID, groupID])` for the single direct predecessor. An approved, consumed, targeted replacement must retire the active prior authorization in the same transaction, with unchanged owner, employee, group and security version. An unchanged installation ID needs no hint. Missing, ambiguous or rewritten transaction evidence, including after a logical restore, can suppress the field. Older services omit it.
- This optional locator grants no access and cannot prove physical continuity. Prefer the protected local ownership mapping. Only the desktop main process may use the hint after verifying the trusted origin, current binding, employee, group and local ownership and decryption. Discard stale responses. Never log or display the locator, search for alternatives, overwrite unresolved files or restore an old credential.
- A known exhausted employee cap returns HTTP 429 with `MANAGED_LIMIT_REACHED` before forwarding a model POST. Other private downstream errors remain redacted. No catalogue update grants access. The normal signed catalogue describes configured models with optional vendor fields. Its observation and quote freshness cannot force a periodic sync or invalidate ongoing work. Model discovery is an explicit user action. Preserve selections and favorites within the verified profile.

## Migration and rollback

1. Verify temporary PostgreSQL bootstrap, populated upgrade, restart, concurrent redemption, retired credential rejection, and the built bilingual web flow. Require compatible desktop releases and a separate deployment review.
2. Apply additive migration 912 after 911 through the normal migration runner. Preserve the existing shared managed signing configuration across instances. Existing employee rows default to legacy and existing devices and sessions retain null generations. No label inference, data backfill or new operator secret is required. The database rejects new unscoped registrations even from an older writer. During a mixed rollout, new enrolment may be unavailable. Keep it closed until all writers support the extension.
3. For rollback, stop new managed issuance, retain the migration, triggers, retirement history, accounting rows and signing configuration, and use a compatible build. A pre-extension build cannot safely serve dedicated authorizations. If an application rollback to that build is unavoidable, disable managed admission across all instances before switching and keep it disabled until the compatible version is restored. Existing personal access remains separate. Never drop the guards, re-enable retired rows or restore a pre-revocation database to resume access.
