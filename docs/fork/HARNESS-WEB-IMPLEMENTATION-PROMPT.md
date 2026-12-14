# Web/API implementation track

Implement the contract in `HARNESS-MANAGED-V1.md` and its synthetic fixture on the isolated web branch based on current origin/main. Publish a reviewable pushed PR; do not merge or deploy. The parent owns this track. Preserve the dirty customer-dashboard checkout and the desktop lead's working trees.

Own only web/API/schema/contract/tests: a customer-owned Harness / 智能体工作台 application in the existing 应用 zone; employee management inside an AG user account; employee-level assigned 交响 key with several fixed-employee devices; key-only employee quota privacy; expiring owner-approved pairing and PIN reset; PIN/device/session lifecycle; all-owner-browser request synchronisation and atomic terminal states; trusted usage attribution and compatible capability negotiation.

First inspect existing AG settings, API-key quota/accounting, route middleware, private signed-device/image prerequisites and current migrations. Reuse minimal relevant source, retaining personal grants and old protocol/signing/storage identity. Keep the old administrator-only experiment separate. Do not write `desktop/` or package Windows/macOS builds. Keep model/media support honest and provider-specific.

Implement the shared wire DTO/proof document and fixture expansion before desktop integration. Coordinate exact paths, protocol revisions and test artifact hashes with the existing desktop lead. Use owner-scoped JWT/audit/rate/step-up middleware for customer actions; do not expose /admin operations. Expiry/decision/redemption/revocation and retry limits must be durable and race-safe. Employee credentials must never retrieve owner balance/subscriptions/other employees/raw keys or raw service errors.

Test owner isolation, concurrent independent browser decisions, expiry/replay, PIN/device proof and retry limits, reset purpose, same-ID key replacement, key-only limited/unlimited quotas, revocation and personal compatibility. Use AG's existing identity and design tokens. Verify current locale/type/build checks and meaningful backend tests through the safe runner. Never include credentials, desktop artifacts or private source beyond the reviewed prerequisite delta in the public commit.

Return the concrete final behaviour, implementation limitations, checks/evidence, protocol/fixture location, commit and PR URL. Link each PR immediately using the T3 linking tool. No paid provider calls or production changes. The desktop lead owns desktop integration/build scheduling.
