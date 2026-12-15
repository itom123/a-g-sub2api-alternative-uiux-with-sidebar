package harness

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func boundaryWriter(kind string) (*privacyWriter, *httptest.ResponseRecorder) {
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Header("Content-Type", kind)
	return &privacyWriter{ResponseWriter: c.Writer, model: "public-chat", id: "local-fixture-id", created: 100}, rec
}

func TestPrivateBoundaryProjectionPreservesContentAndKnownExtensions(t *testing.T) {
	const secret = "PRIVATE_OWNER_9137.42"
	const message = "balance is a word; $10; 汉字 🧑‍💻; event: error; {\"error\":1}"
	body := map[string]any{
		"id": secret, "model": secret, "created": 913742, "object": secret,
		"system_fingerprint": secret, "message": secret, "account": map[string]any{"balance": secret},
		"choices": []any{map[string]any{"index": 0, "finish_reason": "tool_calls", "extra": secret,
			"message": map[string]any{"role": "assistant", "content": message, "reasoning_content": "reasoning text", "refusal": "refusal text",
				"provider_specific_fields": map[string]any{"subscription": secret},
				"tool_calls":               []any{map[string]any{"id": "call-content", "type": "function", "function": map[string]any{"name": "calculate", "arguments": `{"balance":"model content"}`, "owner": secret}}},
				"audio":                    map[string]any{"id": "audio-content", "data": "YXVkaW8=", "transcript": "spoken text", "expires_at": 123, "owner": secret},
				"annotations":              []any{map[string]any{"type": "url_citation", "url_citation": map[string]any{"url": "https://example.invalid/source", "title": "source", "start_index": 0, "end_index": 7, "owner": secret}}}},
			"logprobs": map[string]any{"content": []any{map[string]any{"token": "hello", "logprob": -0.1, "bytes": []int{104}, "owner": secret}}, "owner": secret}}},
		"usage": map[string]any{"prompt_tokens": 7, "completion_tokens": 5, "total_tokens": 12, "cost": secret,
			"cost_details": map[string]any{"owner": secret}, "prompt_tokens_details": map[string]any{"cached_tokens": 3, "owner": secret},
			"completion_tokens_details": map[string]any{"reasoning_tokens": 2, "owner": secret}},
	}
	raw, err := json.Marshal(body)
	require.NoError(t, err)
	w, rec := boundaryWriter("application/json")
	require.Equal(t, -1, w.Size(), "preserve Gin's unwritten response size")
	require.False(t, w.Written())
	_, err = w.Write(raw)
	require.NoError(t, err)
	w.finish()
	require.Equal(t, http.StatusOK, rec.Code)
	require.NotContains(t, rec.Body.String(), secret)
	var result map[string]json.RawMessage
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &result))
	var parsed struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	require.NoError(t, json.Unmarshal(rec.Body.Bytes(), &parsed))
	require.Equal(t, message, parsed.Choices[0].Message.Content)
	for _, value := range []string{"local-fixture-id", "public-chat", "reasoning text", "refusal text", "calculate", "model content", "cached_tokens", "reasoning_tokens", "audio-content", "url_citation", "logprobs"} {
		require.Contains(t, rec.Body.String(), value)
	}
}

func TestPrivateBoundaryFragmentationAndTerminalMemory(t *testing.T) {
	frames := ": private comment\r\n\r\ndata: {\"type\":\"ping\"}\n\n" +
		"data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"汉字 🧑‍💻 hello\",\"reasoning_content\":\"keep reasoning\"}}]}\r\n\r\n" +
		"data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"{\\\"x\\\":\"}}]}}]}\n\n" +
		"data: {\"choices\":[{\"index\":0,\"delta\":{\"tool_calls\":[{\"index\":0,\"function\":{\"arguments\":\"1}\"}}]},\"finish_reason\":\"tool_calls\"}]}\n\n" +
		"data: {\"choices\":[],\"usage\":{\"prompt_tokens\":7,\"completion_tokens\":5,\"total_tokens\":12}}\n\ndata: [DONE]\n\n"
	var expected string
	for seed := uint64(1); seed <= 40; seed++ {
		w, rec := boundaryWriter("text/event-stream")
		random := rand.New(rand.NewPCG(seed, seed+1))
		for raw := []byte(frames); len(raw) > 0; {
			n := min(len(raw), random.IntN(64)+1)
			_, err := w.Write(raw[:n])
			require.NoError(t, err)
			raw = raw[n:]
		}
		w.finish()
		if seed == 1 {
			expected = rec.Body.String()
		}
		require.Equal(t, expected, rec.Body.String(), seed)
		require.NotContains(t, rec.Body.String(), "MANAGED_ACCESS_UNAVAILABLE")
		require.Contains(t, rec.Body.String(), "汉字 🧑‍💻 hello")
		require.Empty(t, w.pending)
	}
	w, rec := boundaryWriter("text/event-stream")
	_, err := w.Write([]byte("data: " + strings.Repeat("x", 2<<20)))
	require.Error(t, err)
	for range 100 {
		_, _ = w.Write([]byte(strings.Repeat("x", 64<<10)))
	}
	w.Flush()
	w.finish()
	require.Nil(t, w.pending)
	require.True(t, w.Written())
	require.Equal(t, 1, strings.Count(rec.Body.String(), "event: error"))
	require.JSONEq(t, string(privateError()), strings.TrimSpace(strings.TrimPrefix(rec.Body.String(), "event: error\ndata: ")))
	// A single large write containing many individually bounded frames is valid.
	w, rec = boundaryWriter("text/event-stream")
	chunk := strings.Repeat("data: {\"choices\":[{\"delta\":{\"content\":\"ok\"}}]}\n\n", 25000)
	_, err = w.Write([]byte(chunk))
	require.NoError(t, err)
	w.finish()
	require.Equal(t, 25000, strings.Count(rec.Body.String(), `"content":"ok"`))
	require.NotContains(t, rec.Body.String(), "MANAGED_ACCESS_UNAVAILABLE")
}

func TestPrivateBoundaryErrorsHeadersAndEOF(t *testing.T) {
	for _, status := range []int{402, 403, 429, 500} {
		t.Run(fmt.Sprint(status), func(t *testing.T) {
			w, rec := boundaryWriter("application/json")
			w.WriteHeader(status)
			w.WriteHeaderNow()
			_, err := w.Write([]byte(`{"message":"PRIVATE_BALANCE"}`))
			require.NoError(t, err)
			w.finish()
			require.Equal(t, 503, rec.Code)
			require.JSONEq(t, string(privateError()), rec.Body.String())
		})
	}
	for _, payload := range []string{
		`{"choices":[{"error":{"message":"PRIVATE"},"delta":{"content":"must not pass"}}]}`,
		`{"choices":[{"finish_reason":"error","delta":{"content":"must not pass"}}]}`,
		`{"type":"unknown","detail":"PRIVATE"}`,
		`{"type":"ping","account":{"balance":"PRIVATE"}}`,
	} {
		w, rec := boundaryWriter("text/event-stream")
		_, err := w.Write([]byte("data: " + payload + "\n\ndata: [DONE]\n\n"))
		require.NoError(t, err)
		w.finish()
		require.NotContains(t, rec.Body.String(), "PRIVATE")
		require.NotContains(t, rec.Body.String(), "must not pass")
		require.Equal(t, 1, strings.Count(rec.Body.String(), "event: error"))
		require.NotContains(t, rec.Body.String(), "[DONE]")
	}
	w, rec := boundaryWriter("text/event-stream")
	_, err := w.Write([]byte(`data: {"choices":[`))
	require.NoError(t, err)
	w.finish()
	require.True(t, strings.HasPrefix(rec.Body.String(), "event: error\ndata: {"))
	w, rec = boundaryWriter("application/json")
	_, err = w.Write([]byte(strings.Repeat("x", managedResponseLimit+1)))
	require.Error(t, err)
	_, _ = w.Write([]byte("ignored after failure"))
	w.finish()
	require.Nil(t, w.pending)
	require.JSONEq(t, string(privateError()), rec.Body.String())
	// Trusted server CORS survives, provider additions and replacements do not.
	rec = httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Header("Access-Control-Allow-Origin", "https://portal.invalid")
	c.Header("Vary", "Origin")
	w = newPrivacyWriter(c)
	c.Header("X-Request-Id", "PRIVATE_PROVIDER")
	c.Writer.Header()["x-provider-lowercase"] = []string{"PRIVATE_PROVIDER"}
	c.Header("Access-Control-Allow-Origin", "PRIVATE_PROVIDER")
	c.Header("Access-Control-Expose-Headers", "PRIVATE_PROVIDER")
	c.Header("Vary", "PRIVATE_PROVIDER")
	_, err = w.Write([]byte(`{"choices":[]}`))
	require.NoError(t, err)
	w.finish()
	require.Equal(t, "https://portal.invalid", rec.Header().Get("Access-Control-Allow-Origin"))
	require.Equal(t, "Origin", rec.Header().Get("Vary"))
	require.Empty(t, rec.Header().Get("X-Request-Id"))
	require.Empty(t, rec.Header().Get("Access-Control-Expose-Headers"))
	require.NotContains(t, fmt.Sprint(rec.Header()), "PRIVATE_PROVIDER")
	// Preflight errors do not use this downstream wrapper or lose their code.
	rec = httptest.NewRecorder()
	c, _ = gin.CreateTestContext(rec)
	fail(c, PINLocked)
	require.Equal(t, 429, rec.Code)
	require.Contains(t, rec.Body.String(), string(PINLocked))
}

func TestPrivateCatalogueRequiresTrustedProjection(t *testing.T) {
	for _, scope := range []*service.DesktopCatalogScope{nil, {EmployeeID: "unverified"}} {
		w, rec := boundaryWriter("application/json")
		w.path, w.catalog = "/v1/models", scope
		w.Header().Set("ETag", "private")
		_, err := w.Write([]byte(`{"object":"list","ag_catalog":{"mode":"managed","user_id":777},"data":[{"id":"x","pricing":{"status":"effective","rates":[{"amount":"PRIVATE"}]}}]}`))
		require.NoError(t, err)
		w.finish()
		require.Equal(t, http.StatusServiceUnavailable, rec.Code)
		require.Empty(t, rec.Header().Get("ETag"))
		require.Equal(t, "private, no-store", rec.Header().Get("Cache-Control"))
		require.NotContains(t, rec.Body.String(), "PRIVATE")
		require.NotContains(t, rec.Body.String(), "user_id")
	}
}

func TestPrivateBoundaryImageAndCatalogueSuccess(t *testing.T) {
	w, rec := boundaryWriter("application/json")
	w.path = "/v1/images/generations"
	_, err := w.Write([]byte(`{"created":123,"owner":{"balance":"PRIVATE"},"data":[{"b64_json":"c3ludGhldGljLXBuZw==","revised_prompt":"keep prompt","owner":"PRIVATE"}]}`))
	require.NoError(t, err)
	w.finish()
	require.Equal(t, 200, rec.Code)
	require.Contains(t, rec.Body.String(), "c3ludGhldGljLXBuZw==")
	require.Contains(t, rec.Body.String(), "keep prompt")
	require.NotContains(t, rec.Body.String(), "PRIVATE")
	w, rec = boundaryWriter("application/json")
	w.path = "/v1/models"
	_, err = w.Write([]byte(`{"object":"list","data":[{"id":"poster-studio","object":"model","owned_by":"PRIVATE","supports_image_generation":true,"supported_endpoints":["/v1/images/generations","PRIVATE"],"output_modalities":["image","PRIVATE"],"account":{"balance":"PRIVATE"}}]}`))
	require.NoError(t, err)
	w.finish()
	require.Equal(t, 200, rec.Code)
	require.NotContains(t, rec.Body.String(), "PRIVATE")
	require.Contains(t, rec.Body.String(), "poster-studio")
	require.Contains(t, rec.Body.String(), "supports_image_generation")
	require.Contains(t, rec.Body.String(), "/v1/images/generations")
}
