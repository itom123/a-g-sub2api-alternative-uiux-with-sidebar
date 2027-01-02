// Package ask sends one prompt to our own gateway, like any customer, and reports exactly what came back.
//
// A reply that did not arrive is never a wrong answer. Do therefore names every way in which a request can end.
package ask

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync/atomic"
	"time"
)

// API is the wire format. Claude and DeepSeek answer on messages, GPT on responses.
type API string

const (
	Messages  API = "messages"
	Responses API = "responses"
)

// Request is one prompt. It never offers tools.
type Request struct {
	BaseURL   string // ends before /v1
	Key       string
	Model     string
	API       API
	Effort    string // empty sends none
	Prompt    string
	MaxTokens int           // output limit, with thinking
	Timeout   time.Duration // for the whole request
	// Stop looks at the text so far, at most every 100 ms. When it says true the text is complete for us. Do then waits
	// up to Grace for the natural end, which brings the token counts, and cuts the reply after that.
	Stop  func(text string) bool
	Grace time.Duration
}

type Status string

const (
	OK         Status = "ok"         // the model finished, or Stop was reached
	Refused    Status = "refused"    // the provider or the model refused
	Timeout    Status = "timeout"    // our limit, or a gateway timeout
	Connection Status = "connection" // no answer, or the stream ended without its last event
	Busy       Status = "busy"       // rate limit or overload
	Rejected   Status = "rejected"   // another client error, for example an unknown model
	Failed     Status = "failed"     // another server error
	Cut        Status = "cut"        // the output limit was reached
	Empty      Status = "empty"      // finished without any text
	Cancelled  Status = "cancelled"  // the caller stopped
)

// Usage holds the counts that the provider reports. Input includes cached input. Thinking is nil if it was not reported.
type Usage struct {
	Input    int  `json:"input"`
	Output   int  `json:"output"`
	Thinking *int `json:"thinking,omitempty"`
}

type Reply struct {
	Text      string
	Status    Status
	Code      int    // the HTTP status, when it was not 200
	Detail    string // for the administrator; never the key, an address or text from the provider
	Model     string // the model name in the reply
	RequestID string
	Usage     Usage
	Took      time.Duration
}

const (
	maxLine  = 4 << 20
	maxBytes = 16 << 20
	agent    = "ag-model-check"
	// Without own instructions the gateway fills in a long coding prompt for GPT accounts.
	instructions = "You are a helpful assistant."
)

// Do sends the prompt once. It does not try again and does not follow redirects.
func Do(ctx context.Context, client *http.Client, r Request) (reply Reply) {
	started := time.Now()
	defer func() { reply.Took = time.Since(started) }()
	run, cancel := context.WithTimeout(ctx, r.Timeout)
	defer cancel()

	req, err := newRequest(run, r)
	if err != nil {
		return Reply{Status: Failed, Detail: "the request could not be built"}
	}
	c := *client
	c.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	res, err := c.Do(req)
	if err != nil {
		reply.Status, reply.Detail = ended(ctx, run)
		return reply
	}
	defer func() { _ = res.Body.Close() }()
	reply.RequestID = res.Header.Get("X-Request-Id")
	if res.StatusCode != http.StatusOK {
		reply.Status, reply.Code, reply.Detail = statusOf(res.StatusCode), res.StatusCode, fmt.Sprintf("HTTP %d", res.StatusCode)
		return reply
	}

	s := stream{reply: &reply, stop: r.Stop}
	var graceOver atomic.Bool
	s.full = func() { time.AfterFunc(r.Grace, func() { graceOver.Store(true); cancel() }) }
	err = s.read(io.LimitReader(res.Body, maxBytes))
	reply.Text = s.text.String()
	switch {
	case s.stopped && (err != nil || graceOver.Load()):
		// We have the whole text. What came after it does not matter.
		reply.Status = OK
	case reply.Status != "":
	case err != nil:
		reply.Status, reply.Detail = ended(ctx, run)
	default:
		reply.Status, reply.Detail = Connection, "the stream ended without its last event"
	}
	if reply.Status == OK && strings.TrimSpace(reply.Text) == "" {
		reply.Status = Empty
	}
	return reply
}

func newRequest(ctx context.Context, r Request) (*http.Request, error) {
	message := []map[string]string{{"role": "user", "content": r.Prompt}}
	body := map[string]any{"model": r.Model, "stream": true}
	path := "/v1/messages"
	switch r.API {
	case Messages:
		body["messages"], body["max_tokens"] = message, r.MaxTokens
		if r.Effort != "" {
			body["thinking"] = map[string]string{"type": "adaptive"}
			body["output_config"] = map[string]string{"effort": r.Effort}
		}
	case Responses:
		path = "/v1/responses"
		body["input"], body["max_output_tokens"], body["instructions"], body["store"] = message, r.MaxTokens, instructions, false
		if r.Effort != "" {
			body["reasoning"] = map[string]string{"effort": r.Effort}
		}
	default:
		return nil, errors.New("unknown API")
	}
	data, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(r.BaseURL, "/")+path, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "text/event-stream")
	req.Header.Set("User-Agent", agent)
	req.Header.Set("Authorization", "Bearer "+r.Key)
	if r.API == Messages {
		req.Header.Set("Anthropic-Version", "2023-06-01")
	}
	return req, nil
}

// ended says why a request stopped without a result. The error text can hold an address, so it is not passed on.
func ended(caller, run context.Context) (Status, string) {
	switch {
	case caller.Err() != nil:
		return Cancelled, "stopped by the caller"
	case errors.Is(run.Err(), context.DeadlineExceeded):
		return Timeout, "no complete reply within the time limit"
	}
	return Connection, "the connection failed"
}

func statusOf(code int) Status {
	switch {
	case code == http.StatusRequestTimeout || code == http.StatusGatewayTimeout || code == 524:
		return Timeout
	case code == http.StatusTooManyRequests || code == http.StatusServiceUnavailable || code == 529:
		return Busy
	case code >= 400 && code < 500:
		return Rejected
	}
	return Failed
}

// event has the fields that we need from the events of both formats.
type event struct {
	Type    string `json:"type"`
	Message struct {
		Model string `json:"model"`
		Usage usage  `json:"usage"`
	} `json:"message"`
	Delta json.RawMessage `json:"delta"` // an object in messages, a string in responses
	Usage usage           `json:"usage"`
	Error struct {
		Type string `json:"type"`
		Code any    `json:"code"`
	} `json:"error"`
	Response struct {
		Model   string `json:"model"`
		Usage   usage  `json:"usage"`
		Details struct {
			Reason string `json:"reason"`
		} `json:"incomplete_details"`
		Error struct {
			Code any `json:"code"`
		} `json:"error"`
	} `json:"response"`
}

type usage struct {
	Input       int `json:"input_tokens"` // in responses this includes cached input, in messages it does not
	CacheRead   int `json:"cache_read_input_tokens"`
	CacheCreate int `json:"cache_creation_input_tokens"`
	Output      int `json:"output_tokens"`
	Details     struct {
		Thinking  *int `json:"thinking_tokens"`
		Reasoning *int `json:"reasoning_tokens"`
	} `json:"output_tokens_details"`
}

type stream struct {
	reply   *Reply
	text    strings.Builder
	stop    func(string) bool
	full    func()
	asked   time.Time
	stopped bool
}

// read takes events until the last one, an error or the end of the stream. Each data line of our gateway is a whole event.
func (s *stream) read(body io.Reader) error {
	lines := bufio.NewScanner(body)
	lines.Buffer(nil, maxLine)
	for lines.Scan() {
		data, ok := strings.CutPrefix(lines.Text(), "data:")
		var e event
		if !ok || json.Unmarshal([]byte(data), &e) != nil {
			continue
		}
		if s.handle(e) {
			return nil
		}
	}
	return lines.Err()
}

// handle reports true after the last event.
func (s *stream) handle(e event) bool {
	end := func(status Status, detail string) bool {
		s.reply.Status, s.reply.Detail = status, detail
		return true
	}
	switch e.Type {
	case "message_start":
		s.reply.Model = e.Message.Model
		s.count(e.Message.Usage)
	case "content_block_delta":
		var delta struct{ Text string }
		if json.Unmarshal(e.Delta, &delta) == nil {
			s.add(delta.Text)
		}
	case "message_delta":
		s.count(e.Usage)
		var delta struct {
			Reason string `json:"stop_reason"`
		}
		if json.Unmarshal(e.Delta, &delta) == nil {
			switch delta.Reason {
			case "refusal":
				return end(Refused, "the model refused")
			case "max_tokens", "model_context_window_exceeded":
				return end(Cut, "the output limit was reached")
			}
		}
	case "message_stop":
		return end(OK, "")
	case "response.output_text.delta":
		var text string
		if json.Unmarshal(e.Delta, &text) == nil {
			s.add(text)
		}
	case "response.refusal.delta":
		return end(Refused, "the model refused")
	case "response.completed", "response.incomplete", "response.failed":
		s.reply.Model = e.Response.Model
		s.count(e.Response.Usage)
		switch {
		case e.Type == "response.completed":
			return end(OK, "")
		case e.Response.Details.Reason == "max_output_tokens":
			return end(Cut, "the output limit was reached")
		case e.Response.Details.Reason == "content_filter":
			return end(Refused, "the provider refused")
		}
		return end(errorStatus(fmt.Sprint(e.Response.Error.Code)))
	case "error":
		return end(errorStatus(e.Error.Type + " " + fmt.Sprint(e.Error.Code)))
	}
	return false
}

func errorStatus(code string) (Status, string) {
	for _, word := range []string{"overloaded", "rate_limit", "slow_down", "capacity"} {
		if strings.Contains(code, word) {
			return Busy, "the provider is busy"
		}
	}
	for _, word := range []string{"policy", "content_filter", "safety"} {
		if strings.Contains(code, word) {
			return Refused, "the provider refused"
		}
	}
	return Failed, "the provider reported an error"
}

func (s *stream) add(text string) {
	if s.stopped {
		return
	}
	_, _ = s.text.WriteString(text)
	if s.stop != nil && time.Since(s.asked) > 100*time.Millisecond {
		s.asked = time.Now()
		if s.stop(s.text.String()) {
			s.stopped = true
			s.full()
		}
	}
}

// count keeps the latest figures. Later events of a reply repeat some counts and leave out others.
func (s *stream) count(u usage) {
	if input := u.Input + u.CacheRead + u.CacheCreate; input > 0 {
		s.reply.Usage.Input = input
	}
	if u.Output > 0 {
		s.reply.Usage.Output = u.Output
	}
	for _, n := range []*int{u.Details.Thinking, u.Details.Reasoning} {
		if n != nil {
			s.reply.Usage.Thinking = n
		}
	}
}
