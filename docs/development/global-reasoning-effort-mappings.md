# Global reasoning effort mappings

The administrator can configure **System settings → Gateway → Global reasoning effort mappings** using the same type/model and requested/forwarded value fields as the group editor. Enable the policy, add rules, drag or move them into order, and save in that section. Existing and future groups inherit the saved list without copying rules into their records.

Rules apply to the existing Anthropic/OpenAI reasoning-policy paths, including Composite account pools, Responses, Chat Completions, the Messages bridge, and Responses WebSocket turns. Other provider-specific reasoning protocols are unchanged. Defaults are disabled with an empty list; this feature does not silently enable reasoning on requests that omit effort.

## Evaluation

1. Select an explicit group exception using the existing group matching order (exact, then longer prefix/suffix, then catch-all).
2. If no group exception matches, scan the global rules from top to bottom and use the first match, regardless of match type specificity.
3. Apply exactly one mapping, then the group's ceiling or denial policy. A mapping to `deny` rejects the request.

Model scopes follow the model name available at the existing policy boundary, just like group mappings. HTTP handlers match the requested model; the Messages bridge applies the policy to its converted upstream model. WebSocket follow-up frames inherit the session model when it is omitted. Unknown or omitted effort stays untouched; the latest active Responses `configuration_update` is included without rewriting superseded history.

For example, scope `prefix: gpt-6.2` with `none → low` repairs unsupported `none` for matching requests. Some GPT models support `none`, so avoid an indiscriminate `gpt` scope unless deliberately changing their behavior. `low` enables reasoning and can affect latency and tokens.

The Messages bridge previews native `output_config.effort=none` against the resolved model before validation and then applies policy once to the converted body. This allows a configured `none → low` mapping to take effect instead of rejecting it before conversion. Other invalid raw fields and model suffixes still fail; explicit disabled thinking keeps its precedence.

## Storage and API

- Admin-only `GET` / `PUT /api/v1/admin/settings/reasoning-effort` use `{ "enabled": false, "mappings": [] }`.
- Persisted in the existing settings store under `global_reasoning_effort_settings`; no schema migration or group backfill.
- At most 64 mappings, validated with the existing effort and exact/prefix/suffix model rules. Validation failures do not overwrite the saved policy.
- Each process caches the validated snapshot for up to 30 seconds. Saving refreshes the same process immediately. Each request and WebSocket session retains an immutable snapshot so retries and ongoing sessions do not observe changing rule order.
- A settings read or decode failure returns an unavailable error instead of bypassing configured rules. Saving this section does not change unrelated system settings.

To roll back the feature's behavior, disable the policy and save; existing WebSocket sessions retain their snapshot until reconnecting. An older application binary ignores the new settings key. No production setting is modified by installing the source change itself.
