package ask

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

const key = "sk-secret-of-the-test"

// serve answers every request with the given lines and keeps the last request.
func serve(t *testing.T, code int, lines ...string) (*httptest.Server, *http.Request, map[string]any) {
	t.Helper()
	var last http.Request
	body := map[string]any{}
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		last = *r
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		w.Header().Set("X-Request-Id", "r-1")
		w.WriteHeader(code)
		for _, l := range lines {
			_, _ = io.WriteString(w, l+"\n")
		}
	}))
	t.Cleanup(s.Close)
	return s, &last, body
}

func request(s *httptest.Server, api API) Request {
	return Request{BaseURL: s.URL, Key: key, Model: "m", API: api, Effort: "high", Prompt: "p", MaxTokens: 9, Timeout: 5 * time.Second}
}

func TestEveryEndOfAReply(t *testing.T) {
	text := `data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hello"}}`
	thinking := `data: {"type":"content_block_delta","delta":{"type":"thinking_delta","thinking":"secret"}}`
	gpt := `data: {"type":"response.output_text.delta","delta":"hello"}`
	for _, c := range []struct {
		name  string
		api   API
		code  int
		want  Status
		text  string
		lines []string
	}{
		{"claude finishes", Messages, 200, OK, "hello", []string{": ping", "event: x", thinking, text, `data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":5}}`, `data: {"type":"message_stop"}`}},
		{"claude refuses", Messages, 200, Refused, "", []string{`data: {"type":"message_delta","delta":{"stop_reason":"refusal"}}`}},
		{"claude is cut", Messages, 200, Cut, "hello", []string{text, `data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}`}},
		{"claude is overloaded", Messages, 200, Busy, "", []string{`data: {"type":"error","error":{"type":"overloaded_error","message":"x"}}`}},
		{"claude only thinks", Messages, 200, Empty, "", []string{thinking, `data: {"type":"message_stop"}`}},
		{"the stream breaks", Messages, 200, Connection, "hello", []string{text}},
		{"gpt finishes", Responses, 200, OK, "hello", []string{gpt, `data: {"type":"response.completed","response":{"model":"m2"}}`}},
		{"gpt refuses", Responses, 200, Refused, "", []string{`data: {"type":"response.refusal.delta","delta":"no"}`}},
		{"gpt is stopped by a filter", Responses, 200, Refused, "", []string{`data: {"type":"response.incomplete","response":{"incomplete_details":{"reason":"content_filter"}}}`}},
		{"gpt is cut", Responses, 200, Cut, "hello", []string{gpt, `data: {"type":"response.incomplete","response":{"incomplete_details":{"reason":"max_output_tokens"}}}`}},
		{"gpt fails", Responses, 200, Failed, "", []string{`data: {"type":"response.failed","response":{"error":{"code":"server_error"}}}`}},
		{"gpt is overloaded", Responses, 200, Busy, "", []string{`data: {"type":"response.failed","response":{"error":{"code":"server_is_overloaded"}}}`}},
		{"limit", Responses, 429, Busy, "", nil}, {"overload", Messages, 529, Busy, "", nil}, {"no account", Messages, 503, Busy, "", nil},
		{"gateway timeout", Messages, 504, Timeout, "", nil}, {"unknown model", Messages, 404, Rejected, "", nil}, {"server error", Messages, 500, Failed, "", nil}, {"redirect", Messages, 302, Failed, "", nil},
	} {
		s, _, _ := serve(t, c.code, c.lines...)
		got := Do(context.Background(), s.Client(), request(s, c.api))
		if got.Status != c.want || got.Text != c.text {
			t.Errorf("%s: %s %q, want %s %q", c.name, got.Status, got.Text, c.want, c.text)
		}
		if strings.Contains(got.Detail, key) || strings.Contains(got.Detail, "127.0.0.1") {
			t.Errorf("%s: the detail gives away the key or the address: %s", c.name, got.Detail)
		}
		if got.RequestID != "r-1" {
			t.Errorf("%s: request id %q", c.name, got.RequestID)
		}
	}
}

func TestTokenCounts(t *testing.T) {
	s, _, _ := serve(t, 200, `data: {"type":"message_start","message":{"model":"c","usage":{"input_tokens":3,"cache_read_input_tokens":10,"cache_creation_input_tokens":100,"output_tokens":1}}}`,
		`data: {"type":"content_block_delta","delta":{"text":"x"}}`, `data: {"type":"message_delta","delta":{},"usage":{"output_tokens":40,"output_tokens_details":{"thinking_tokens":0}}}`, `data: {"type":"message_stop"}`)
	r := Do(context.Background(), s.Client(), request(s, Messages))
	if r.Usage.Input != 113 || r.Usage.Output != 40 || r.Usage.Thinking == nil || *r.Usage.Thinking != 0 || r.Model != "c" {
		t.Errorf("messages: %+v", r)
	}
	s, _, _ = serve(t, 200, `data: {"type":"response.output_text.delta","delta":"x"}`, `data: {"type":"response.completed","response":{"usage":{"input_tokens":50,"input_tokens_details":{"cached_tokens":30},"output_tokens":7}}}`)
	r = Do(context.Background(), s.Client(), request(s, Responses))
	if r.Usage.Input != 50 || r.Usage.Output != 7 || r.Usage.Thinking != nil {
		t.Errorf("responses: %+v; cached input is part of the input, and a thinking count that was not reported stays empty", r.Usage)
	}
}

func TestWhatIsSent(t *testing.T) {
	end := []string{`data: {"type":"message_stop"}`}
	s, req, body := serve(t, 200, end...)
	Do(context.Background(), s.Client(), request(s, Messages))
	if got := fmt.Sprint(body); req.URL.Path != "/v1/messages" || req.Header.Get("Authorization") != "Bearer "+key || got != "map[max_tokens:9 messages:[map[content:p role:user]] model:m output_config:map[effort:high] stream:true thinking:map[type:adaptive]]" {
		t.Errorf("messages: %s %s", req.URL.Path, got)
	}
	s, req, body = serve(t, 200, end...)
	Do(context.Background(), s.Client(), request(s, Responses))
	if got := fmt.Sprint(body); req.URL.Path != "/v1/responses" || got != "map[input:[map[content:p role:user]] instructions:"+instructions+" max_output_tokens:9 model:m reasoning:map[effort:high] store:false stream:true]" {
		t.Errorf("responses: %s %s", req.URL.Path, got)
	}
}

// endless sends numbers until the client goes away.
func endless(t *testing.T) *httptest.Server {
	s := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		for r.Context().Err() == nil {
			_, _ = io.WriteString(w, `data: {"type":"response.output_text.delta","delta":"7 "}`+"\n\n")
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
			time.Sleep(5 * time.Millisecond)
		}
	}))
	t.Cleanup(s.Close)
	return s
}

func TestStopCutsAReplyWithoutEnd(t *testing.T) {
	s := endless(t)
	r := request(s, Responses)
	r.Stop, r.Grace = func(text string) bool { return len(text) > 40 }, 100*time.Millisecond
	got := Do(context.Background(), s.Client(), r)
	if got.Status != OK || got.Took > 2*time.Second || len(got.Text) < 40 {
		t.Errorf("%s after %s with %d signs", got.Status, got.Took, len(got.Text))
	}
}

func TestTimeLimitAndCaller(t *testing.T) {
	s := endless(t)
	r := request(s, Responses)
	r.Timeout = 100 * time.Millisecond
	if got := Do(context.Background(), s.Client(), r); got.Status != Timeout {
		t.Errorf("time limit: %s", got.Status)
	}
	ctx, stop := context.WithTimeout(context.Background(), 100*time.Millisecond)
	defer stop()
	r.Timeout = time.Minute
	if got := Do(ctx, s.Client(), r); got.Status != Cancelled {
		t.Errorf("caller: %s", got.Status)
	}
	s.Close()
	if got := Do(context.Background(), s.Client(), r); got.Status != Connection {
		t.Errorf("no server: %s", got.Status)
	}
}
