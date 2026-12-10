# Deferred proposal: IDs in native JSON error bodies

This optional follow-up preserves the body-annotation implementation separately
from T2-core. It has no merge or activation approval. Keep it draft until the
owner chooses whether displaying the ID in origin error text justifies the
broader writer surface; public edge errors already carry the approved edge ID.

The shared helper annotates complete JSON object errors at existing JSON/Data
write sites with origin request_id and ag_edge_id. It keeps native fields and
HTTP codes, passes success responses through Gin unchanged, and does not buffer
streams or rewrite SSE frames. The Data helper removes an old Content-Length
when an error body gains fields. Parser/non-JSON errors remain native.

The delta is 62 mechanical writer/import updates plus the two helper/test files.
It does not replace core trust, logging or ops persistence, and adds no migration,
frontend redesign, retry rule, deployment or stored-body wrapper.

Helper unit tests cover native Anthropic/OpenAI/Gemini/panel grammars, exact JSON
numbers, origin-owned IDs replacing upstream values, success/SSE bytes and
Content-Length. T2-core H14 verifies headers and grammar, not these deferred body
fields. Additional endpoint-level body acceptance, full CI/harness, newest-main
rebase, lead review and a separate owner decision remain necessary before ready.
