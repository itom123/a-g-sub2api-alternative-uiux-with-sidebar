package service

import (
	"bytes"
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

// A conversation can change from Claude or DeepSeek to GPT. OpenAI refuses the
// whole request when it holds a thinking signature of another model.
func TestForwardAsAnthropic_ChatGPTGetsNoForeignThinkingSignatures(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const answer = `data: {"type":"response.created","response":{"id":"resp_1","model":"gpt-6.3-astra","status":"in_progress"}}

data: {"type":"response.output_item.added","output_index":0,"item":{"id":"msg_1","type":"message","role":"assistant"}}

data: {"type":"response.output_text.delta","output_index":0,"content_index":0,"delta":"done"}

data: {"type":"response.completed","response":{"id":"resp_1","model":"gpt-6.3-astra","status":"completed","output":[],"usage":{"input_tokens":9,"output_tokens":2,"total_tokens":11}}}

`
	upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: http.StatusOK,
		Header: http.Header{"Content-Type": []string{"text/event-stream"}}, Body: io.NopCloser(strings.NewReader(answer))}}
	svc := &OpenAIGatewayService{cfg: &config.Config{}, httpUpstream: upstream}
	account := &Account{ID: 1, Name: "chatgpt", Platform: PlatformOpenAI, Type: AccountTypeOAuth, Concurrency: 1,
		Credentials: map[string]any{"access_token": "oauth-token", "chatgpt_account_id": "chatgpt-acc"}}
	body := []byte(`{"model":"gpt-6.3-astra","max_tokens":64,"stream":true,"messages":[
		{"role":"user","content":"first"},
		{"role":"assistant","content":[{"type":"thinking","thinking":"deepseek","signature":"b7eb6c1e-0000-4000-8000-0123456789ab"},{"type":"text","text":"one"},{"type":"tool_use","id":"toolu_1","name":"look","input":{}}]},
		{"role":"user","content":[{"type":"tool_result","tool_use_id":"toolu_1","content":"found"}]},
		{"role":"assistant","content":[{"type":"thinking","thinking":"claude","signature":"CAQSsignedbyclaude"},{"type":"text","text":"two"}]},
		{"role":"user","content":"last"}]}`)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", bytes.NewReader(body))

	_, err := svc.ForwardAsAnthropic(context.Background(), c, account, body, "", "gpt-6.3-astra")
	require.NoError(t, err)
	require.Contains(t, recorder.Body.String(), "done")

	sent := gjson.ParseBytes(upstream.lastBody)
	require.Empty(t, sent.Get(`input.#(type=="reasoning")#`).Array())
	require.NotContains(t, sent.Raw, "0123456789ab")
	require.NotContains(t, sent.Raw, "CAQSsignedbyclaude")

	// The rest of the conversation stays complete and in order.
	var turns []string
	for _, item := range sent.Get("input").Array() {
		turns = append(turns, item.Get("content.0.text").String()+item.Get("name").String()+item.Get("output").String())
	}
	require.Equal(t, []string{"first", "one", "look", "found", "two", "last"}, turns[1:], "after the gateway's own hint")
}
