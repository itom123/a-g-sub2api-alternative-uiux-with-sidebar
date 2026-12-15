# Managed Harness v1 — frozen wire supplement

The v1 transport and DTOs were frozen on 14 December 2026. Read this supplement with the [managed contract](HARNESS-MANAGED-V1.md) and [synthetic fixture](HARNESS-MANAGED-V1.fixture.json). Personal AG_> identity, OAuth client_id=ag-desktop, signing domain and storage keys remain unchanged.

## Negotiation and credentials

Base B = /api/v1/harness/managed/v1. GET B/capabilities is anonymous and returns the flat capabilities object in the fixture. Require protocol=1, client_protocol_min<=1 and enabled=true. A 404, disabled response or unsupported protocol must not convert an installed personal identity, discard an existing valid personal grant, or silently fall back to personal owner APIs. Features describe the server implementation; they are not an employee's image permission or evidence of upstream availability. Build compatibility uses the integer client_protocol, not a speculative desktop semantic version.

Five opaque token namespaces each contain a prefix plus 43 unpadded base64url characters (256 random bits): hgi1. invitation, hgp1. request poll secret, hgd1. device enrolment credential, hga1. employee access credential, hgr1. rotating refresh credential. They are distinct from personal tokens and AG keys. Store device/private-key and refresh material using the platform's protected credential mechanism. Never persist a PIN or put credentials into URLs, renderer state, DSH, plugin arguments, logs or analytics.

Access lasts 10 minutes. Refresh has an absolute 30-day lifetime and rotates on use; a previously used refresh token with valid installation proof revokes that session. Sign in with the PIN after refresh expiry. Device registration survives ordinary employee sign-out until revoked or superseded. Key replacement/security revision needs renewed owner pairing, not PIN sign-in alone.

All device successes are flat JSON, not AG's browser data envelope. Owner successes use existing {code:0,data:...} wrapping (apiClient unwraps it). Managed errors are {code:"MANAGED_...",message:"MANAGED_..."} with only the contract allowlist. Gateway errors use OpenAI-compatible {error:{code,type,message}} with a generic safe managed code. Transport/rate-limit failures from shared middleware may use AG's normal envelope: normalize by the allowlist and never display unknown server messages. Successful model content is model output, not an account DTO.

## Installation proof

Every device operation except challenge also needs proof, including pairing and poll operations before enrolment. Owner JWT routes and anonymous capabilities do not use device proof.

1. Generate/preserve a separate Ed25519 managed installation keypair. public_key is the 32 public bytes as unpadded base64url.
2. device_id = lowercase hex of the FIRST 16 bytes of SHA-256(public bytes), exactly 32 characters.
3. POST B/device/challenge with {"device_id":"..."} and no owner token. Receive {"nonce":"<43 base64url chars>","expires_in":60}.
4. Sign the exact UTF-8 bytes below, with LF separators and NO final LF:
   AG Harness managed v1
   METHOD
   exact escaped URL path
   nonce
   lowercase SHA-256 hex of the EXACT transmitted body bytes
5. Send X-Harness-Device, X-Harness-Nonce and X-Harness-Signature (64-byte Ed25519 signature in unpadded base64url). Each header occurs once. The nonce is server-issued, one-use and expires in 60 seconds. A retry obtains a new nonce and signs again.

GET bodies are empty bytes; POST empty operations use the two bytes {} with application/json. Do not reserialize a signed body, add query parameters/content encoding, rewrite path escapes, send duplicate credentials or use alternate paths. The gateway proof signs /v1/... itself, not B/device/... . The fixture's public signature vector is synthetic and verifies without exposing any private runtime credential.

## Device operations and exact bodies

| Method / path after B/device | Authorization | JSON body |
| --- | --- | --- |
| POST /challenge | none | {device_id} |
| POST /pair-start | none + installation proof | {invitation,public_key,client_protocol:1,alias,hostname,os,app_version} |
| POST /pair-status | none + installation proof | {request_id,poll_token} |
| POST /pair-redeem | none + installation proof | {request_id,poll_token} |
| POST /pin-set | Bearer hgd1 + proof | initial {pin}; reset {pin,request_id,poll_token} |
| POST /pin-signin | Bearer hgd1 + proof | {pin} |
| POST /pin-reset | Bearer hgd1 + proof | {} |
| POST /refresh | none + installation proof | {refresh_token} |
| POST /lock | Bearer hgd1 + proof | {} |
| POST /signout | Bearer hgd1 + proof | {} |
| POST /disconnect | Bearer hgd1 + proof | {} |
| POST /heartbeat | Bearer hgd1 + proof | {} |
| GET /policy | Bearer hgd1 + proof | empty bytes |
| GET /quota | Bearer hga1 + proof | empty bytes |
| GET /models | Bearer hga1 + proof | empty bytes |

os is exactly windows or macos. Alias/hostname are optional-content strings up to 80 Unicode code points, app_version a nonempty string up to 40; trim outer whitespace and forbid control/format characters. JSON fields remain present. Unknown fields and a second JSON value are rejected. Managed control bodies are bounded to 16 KiB. PIN is exactly eight ASCII digits, a string preserving zeros.

pair-start and pin-reset return {request_id,poll_token,matching_code,expires_at,interval:5}. The request expires five minutes after its invitation/reset creation. Poll no faster than five seconds. pair-status also polls a pin_reset request and returns {request_id,state,expires_at,server_time}. States: pending, approved, consumed, denied, expired, cancelled (invited is owner-side before pair-start). Approval creates no employee model session.

pair-redeem is a single atomic transition from approved to consumed and returns {protocol:1,mode:"managed",employee_id,employee_name,device_id,alias,device_token,group_id,group_name,pin_set}. Keep that employee fixed. A lost redeem response requires a new invitation/pair approval; do not assume a consumed request can issue a second device credential.

pin-set returns {ok:true}, without access/refresh tokens. First setup is atomic across approved devices. A reset needs an approved pin_reset poll secret for this employee and the requesting still-valid device. Owner reset approval immediately locks the previous PIN and revokes all employee sessions. After setting the new PIN, perform normal pin-signin. Other still-approved computers use the same new PIN. No reset re-enrols/revives a revoked device or widens image permission.

pin-signin and refresh return {mode:"managed",protocol:1,employee_id,employee_name,device_id,alias,group_id,group_name,access_token,refresh_token,expires_at,refresh_expires_at}. There is no owner ID, key secret, balance, subscription, personal User DTO or employee selector.

policy and heartbeat return {protocol:1,employee_id,employee_name,device_id,alias,group_id,group_name,pin_set,pin_locked,images,security_version,policy_version,server_time}. images is the employee's explicit permission; catalogue/group availability remains independently enforced. A pause, revocation or stale key/security epoch returns the relevant safe error instead of an authoritative active-policy payload.

quota is exactly the allowlisted shape and limited/window-only/unlimited examples in the fixture. It represents ONE assigned key shared by all this employee's devices. Do not sum duplicate device copies. Null total limit/remaining with unlimited=false means time-window-only restrictions. Unknown/network-failed quota is unavailable, never a fabricated zero or unlimited allowance.

models returns {group_id,source:"authenticated_group_catalogue",chat_models:string[],image_models:string[],max_reasoning_effort,observed_at,availability:"configured_not_live_verified"}. Lists can be empty. Group IDs are positive JSON integers within JavaScript's safe range; employee/request IDs are UUID strings; device IDs are 32 lowercase hex; model IDs are exact case-preserving strings, including arbitrary authorized aliases. Never infer provider availability from a model prefix.

Endpoint/image capability comes from this authenticated group/account/route/ACL catalogue. max_reasoning_effort comes from the group's policy and can be empty (no extra group ceiling). Per-model effort options/other optional metadata use authenticated metadata where supplied, then the existing explicitly sourced client model index for that exact ID; unknown aliases get no invented reasoning controls or guessed provider. Do not use the local index to add an unlisted model. Do not silently reduce or replace a requested effort/model.

## Gateway and personal images

A managed hga1 bearer with installation proof may use ONLY:
- GET /v1/models
- POST /v1/chat/completions
- POST /v1/images/generations

Deny /v1/usage, /usage, root aliases, /v1/models/:id, /v1/responses, edits/uploads/videos, panel/owner APIs and personal desktop endpoints. The raw assigned AG key is substituted only inside the server's normal authentication/routing/billing chain. Trusted employee/device attribution is server context, never a client-supplied identity header. If image permission is absent, downstream request-local group policy also disables image generation AFTER alias mapping; cached owner/group objects remain untouched.

Images v1 is one still: {model,prompt,n:1,size,response_format:"b64_json",quality?}. size is 1024x1024, 1536x1024 or 1024x1536. Prompt is nonblank, at most 4000 Unicode code points, no NUL. quality is absent, auto, low, medium or high. No files, edits, streams, extra options or automatic retries. Managed gateway request bodies are bounded to 16 MiB; successful non-stream responses 32 MiB; incomplete/oversized SSE frames fail closed rather than leaking partial error content. Existing normal group/ACL/key quota/provider selection and usage settlement remain authoritative.

Personal /v1/models keeps {object:"list",data:[...]}. Explicitly consented usable image entries carry supported_endpoints:["/v1/images/generations"], supports_image_generation:true and output_modalities:["image"]. No explicit image grant means no image catalog entries/endpoint access and no hidden chat-tool image access. Personal authorization offers an initially unchecked image checkbox per selected eligible group. Old grants must be actively renewed using a new consent/PKCE flow; refresh never expands rights. Do not sign out or discard a usable existing installation when the server lacks the image capability. Keep chat-model and image-tool selection separate. Pinned chat manifests preserve their existing text metadata; scoped image metadata is added only for permitted actual catalog entries.

## Owner web, sync and offline state

Owner routes require the current JWT browser session, private admission and the live group membership described below. The browser sends `X-Harness-Owner` with the initiating account ID on reads and writes. POSTs require a match with the JWT. Older GET clients may omit this header. A supplied GET binding must be a single exact match before the server reads owner data or expires requests. Existing optional site step-up policy still applies. GET /owner/state returns employees with nested devices, own eligible key choices, inbox/audit, observed_at and usage_from. GET /owner/requests returns {requests,server_time}. POST operation bodies are defined in frontend/src/api/harness.ts; all edits/decisions use optimistic version checks. No /admin/* route is exposed to customers.

The authenticated `/auth/me` data and completed sign-in responses include `harness_owner` only when true. The browser keeps this signal in memory and discards it on logout, account change, access denial or a failed profile refresh. Anonymous capabilities describe protocol support only. They cannot grant owner access.

Only an admitted owner browser with a current positive signal polls its server inbox every five seconds and on initial, focus and visibility refresh. First approval/denial wins; other browsers show the authoritative state. Approved-unredeemed requests expire; consumed requests show success. Closing a popup means later, never consent. Background throttling may delay delivery but cannot extend server expiry. A browser logging into another account clears requests/dialogs and drops late old-account responses.

Heartbeat every 60 seconds while connected; presence older than 180 seconds is stale. This display threshold never grants offline inference authority: every new model request checks current device/employee/key state on the server. The desktop must gate new work immediately on an authoritative pause/revoke/reauthorization/reset error and must not keep an active managed session beyond 180 seconds without successful policy contact. Already accepted upstream work is not automatically replayed or double billed; this release does not promise forced cancellation of an already accepted stream.

Lock immediately gates local engine/credentials/IPC. Sign-out clears local employee access/refresh state but keeps approved installation identity. Disconnect immediately removes usable local authority and queues only a protected, purpose-limited revocation retry when offline. For lock/sign-out, flush pending server retirement BEFORE allowing a new PIN sign-in, so a delayed retirement cannot kill the newly issued session. For disconnect, display revocation pending until acknowledgement, retain only encrypted retry authority, and never display successful server revocation merely because local data was cleared. Retries acquire new proof nonces and cannot add permission. Key replacement requires new owner pairing on every affected device.

Employee/key quota is aggregate. Owner-only 30-day device usage derives from trusted harness-v1/<employee_uuid>/<device_id> usage correlation. Other calls through that same key are explicitly unattributed; device usage plus unattributed reconciles to that period's assigned-key usage. Lifetime quota and period usage are distinct measurements. No duplicate quota allocation occurs.

## Deployment gate

Managed admission requires `HARNESS_MANAGED_OWNER_IDS`, `HARNESS_MANAGED_GROUP_ID` and a stable `HARNESS_MANAGED_PIN_PEPPER` of at least 32 bytes. The private owner list accepts comma-separated, unique positive decimal account IDs in the JavaScript safe integer range. Whitespace, leading zeroes, invalid entries or an oversized list disable admission. The active owner must also have explicit membership in the configured active, exclusive Composite group with standard billing. Missing configuration denies new access. With the database and proof service available, existing installations retain challenge and proof-bound lock, sign-out and disconnect.

All serving instances must load the same private configuration at startup. Replacing one instance cannot withdraw permission on another. Keep managed access disabled on any rollback version that lacks these checks. Loss or rotation of the server-only pepper requires an owner-controlled PIN reset. Never include this secret in a client or repository.

The server depends on the managed schema migrations, TLS, accurate clocks and Redis. Proof nonce operations fail closed when Redis is unavailable. The [key assignment rules](HARNESS-MANAGED-V1.md#key-assignment) can restrict first assignment independently of ordinary API use. Protocol support alone does not establish deployment, client availability or live provider success.
