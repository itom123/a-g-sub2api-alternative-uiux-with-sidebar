"""Pinned official SDKs with MockTransport; no provider network or paid calls."""
import importlib.metadata
import json
import time

import anthropic
import httpx2 as httpx
import openai

results = []
for name, module, version, package in [
    ("anthropic-python", anthropic, "2.20.0", "anthropic"),
    ("openai-python", openai, "3.66.0", "openai"),
]:
    assert importlib.metadata.version(package) == version
    for stop in (False, True):
        requests = []

        def send(request):
            assert request.url.host == "fixture.test"
            requests.append(1)  # Never retain request/credential/payload objects.
            headers = {"retry-after": "1", "retry-after-ms": "25"}
            if stop:
                headers["x-should-retry"] = "false"
            return httpx.Response(429, headers=headers, json={"type": "error", "error": {
                "type": "rate_limit_error", "code": "synthetic_quota", "message": "synthetic quota exhausted"}})

        with httpx.Client(transport=httpx.MockTransport(send)) as transport:
            cls = module.Anthropic if name.startswith("anthropic") else module.OpenAI
            client = cls(api_key="synthetic-only", base_url="https://fixture.test", max_retries=1, http_client=transport)
            started = time.monotonic()
            try:
                if name.startswith("anthropic"):
                    client.messages.create(model="synthetic", max_tokens=1, messages=[{"role": "user", "content": "fixture"}])
                else:
                    client.chat.completions.create(model="synthetic", messages=[{"role": "user", "content": "fixture"}])
                raise AssertionError("fixture always rejects")
            except module.APIStatusError as error:
                assert error.status_code == 429
                assert error.response.headers["retry-after"] == "1"
            assert len(requests) == (1 if stop else 2)
            results.append(dict(client=name, version=version, x_should_retry_false=stop, requests=len(requests),
                elapsed_ms=round((time.monotonic() - started) * 1000, 3), status=429,
                transport="in-memory MockTransport; no network", retry_after_retained=True))
print(json.dumps({"verdict": "pass", "results": results}))
