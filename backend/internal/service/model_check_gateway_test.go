//go:build unit

package service

import (
	"context"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/ask"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const (
	modelCheckGPT = `data: {"type":"response.created","response":{"id":"r","model":"gpt-6.3-astra","status":"in_progress","output":[]}}

data: {"type":"response.output_text.delta","delta":"12, 7, 300"}

data: {"type":"response.completed","response":{"id":"r","model":"gpt-6.3-astra","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"12, 7, 300"}]}],"usage":{"input_tokens":20,"output_tokens":9,"output_tokens_details":{"reasoning_tokens":4},"total_tokens":29}}}

`
	modelCheckClaude = `event: message_start
data: {"type":"message_start","message":{"id":"m","type":"message","role":"assistant","model":"claude-opus-5-6","content":[],"usage":{"input_tokens":20,"output_tokens":1}}}

event: content_block_start
data: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}

event: content_block_delta
data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"12, 7, 300"}}

event: content_block_stop
data: {"type":"content_block_stop","index":0}

event: message_delta
data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":9}}

event: message_stop
data: {"type":"message_stop"}

`
)

type modelCheckSlots struct {
	stubConcurrencyCache
	full     bool
	taken    []int64
	released chan int64
}

func (c *modelCheckSlots) AcquireAccountSlot(_ context.Context, id int64, _ int, _ string) (bool, error) {
	c.taken = append(c.taken, id)
	return !c.full, nil
}

func (c *modelCheckSlots) ReleaseAccountSlot(_ context.Context, id int64, _ string) error {
	c.released <- id
	return nil
}

func (c *modelCheckSlots) GetAccountsLoadBatch(_ context.Context, accounts []AccountWithConcurrency) (map[int64]*AccountLoadInfo, error) {
	loads := map[int64]*AccountLoadInfo{}
	for _, a := range accounts {
		loads[a.ID] = &AccountLoadInfo{AccountID: a.ID, LoadRate: 100 / a.MaxConcurrency}
	}
	return loads, nil
}

// modelCheckHouse has an OpenAI subscription (1), a Claude API account (2) and an OpenAI account that gets no customers (3).
func modelCheckHouse(answer string, status int) (*ModelCheckGateway, *httpUpstreamRecorder, *modelCheckSlots) {
	upstream := &httpUpstreamRecorder{resp: &http.Response{StatusCode: status, Header: http.Header{"Content-Type": {"text/event-stream"}, "X-Request-Id": {"up-1"}}, Body: io.NopCloser(strings.NewReader(answer))}}
	openai := func(id int64, serving bool) *Account {
		return &Account{ID: id, Name: "openai", Platform: PlatformOpenAI, Type: AccountTypeOAuth, Concurrency: 3, Status: StatusActive, Schedulable: serving,
			Credentials: map[string]any{"access_token": "token-of-the-account", "chatgpt_account_id": "x", "plan_type": "plus"}}
	}
	repo := &modelCheckActive{mockAccountRepoForPlatform: &mockAccountRepoForPlatform{accountsByID: map[int64]*Account{
		1: openai(1, true),
		2: {ID: 2, Name: "claude", Platform: PlatformAnthropic, Type: AccountTypeAPIKey, Concurrency: 3, Status: StatusActive, Schedulable: true,
			Credentials: map[string]any{"api_key": "key-of-the-account", "base_url": "https://api.anthropic.com"}},
		3: openai(3, false),
	}}}
	slots := &modelCheckSlots{released: make(chan int64, 4)}
	cfg := &config.Config{}
	return &ModelCheckGateway{
		Accounts: repo, Load: NewConcurrencyService(slots),
		OpenAI:  &OpenAIGatewayService{cfg: cfg, httpUpstream: upstream},
		Generic: &GatewayService{cfg: cfg, httpUpstream: upstream, rateLimitService: &RateLimitService{}},
	}, upstream, slots
}

type modelCheckActive struct{ *mockAccountRepoForPlatform }

func (r *modelCheckActive) ListActive(context.Context) (list []Account, _ error) {
	for _, id := range []int64{3, 1, 2} {
		list = append(list, *r.accountsByID[id])
	}
	return list, nil
}

func modelCheckAsk(model string, api ask.API) ask.Request {
	return ask.Request{BaseURL: "http://account", Model: model, API: api, Effort: "low", Prompt: "Give me random numbers.", MaxTokens: 4000, Timeout: 20 * time.Second}
}

// The request goes to the given account and to no other one, and its answer comes back like the answer to a customer.
func TestModelCheckAsksTheGivenAccount(t *testing.T) {
	for _, c := range []struct {
		account          int64
		model            string
		api              ask.API
		answer, url      string
		header, want     string
		effort, thinking string
	}{
		{1, "gpt-6.3-astra", ask.Responses, modelCheckGPT, "chatgpt.com", "Authorization", "Bearer token-of-the-account", "reasoning.effort", "4"},
		{3, "gpt-6.3-astra", ask.Responses, modelCheckGPT, "chatgpt.com", "Authorization", "Bearer token-of-the-account", "reasoning.effort", "4"},
		{2, "claude-opus-5-6", ask.Messages, modelCheckClaude, "api.anthropic.com", "X-Api-Key", "key-of-the-account", "output_config.effort", ""},
	} {
		g, upstream, slots := modelCheckHouse(c.answer, http.StatusOK)
		got := ask.Do(t.Context(), g.Client(c.account), modelCheckAsk(c.model, c.api))
		require.Equal(t, ask.OK, got.Status, got.Detail)
		require.Equal(t, "12, 7, 300", got.Text)
		require.Equal(t, 9, got.Usage.Output)
		require.Len(t, upstream.requests, 1)
		require.Contains(t, upstream.lastReq.URL.Host, c.url)
		values := upstream.lastReq.Header[c.header]
		if len(values) == 0 {
			values = upstream.lastReq.Header[strings.ToLower(c.header)] // some headers are sent in lower case
		}
		require.Equal(t, []string{c.want}, values)
		require.Equal(t, c.model, gjson.GetBytes(upstream.lastBody, "model").String())
		require.Equal(t, "low", gjson.GetBytes(upstream.lastBody, c.effort).String())
		require.Equal(t, []int64{c.account}, slots.taken)
		require.Equal(t, c.account, <-slots.released)
	}
}

// What a customer would not notice, because another account would answer, is a failure here.
func TestModelCheckAccountThatCannotAnswer(t *testing.T) {
	for status, want := range map[int]ask.Status{http.StatusServiceUnavailable: ask.Busy, http.StatusUnauthorized: ask.Rejected, http.StatusInternalServerError: ask.Failed} {
		g, _, slots := modelCheckHouse(`{"error":{"message":"secret words of the provider"}}`, status)
		got := ask.Do(t.Context(), g.Client(1), modelCheckAsk("gpt-6.3-astra", ask.Responses))
		require.Contains(t, []ask.Status{want, ask.Failed}, got.Status)
		require.NotContains(t, got.Detail, "secret")
		require.EqualValues(t, 1, <-slots.released)
	}
	g, upstream, slots := modelCheckHouse(modelCheckGPT, http.StatusOK)
	slots.full = true
	require.Equal(t, ask.Busy, ask.Do(t.Context(), g.Client(1), modelCheckAsk("gpt-6.3-astra", ask.Responses)).Status)
	require.Empty(t, upstream.requests)
	require.Equal(t, ask.Connection, ask.Do(t.Context(), g.Client(99), modelCheckAsk("gpt-6.3-astra", ask.Responses)).Status)
}

// An answer that stops in the middle must not hold the test for ever.
func TestModelCheckGivesUpOnASilentAccount(t *testing.T) {
	g, upstream, slots := modelCheckHouse("", http.StatusOK)
	read, write := io.Pipe()
	upstream.resp.Body = read
	go func() {
		_, _ = io.WriteString(write, modelCheckGPT[:strings.Index(modelCheckGPT, "data: {\"type\":\"response.completed")])
	}()
	req := modelCheckAsk("gpt-6.3-astra", ask.Responses)
	req.Timeout = 300 * time.Millisecond
	began := time.Now()
	require.Equal(t, ask.Timeout, ask.Do(t.Context(), g.Client(1), req).Status)
	require.Less(t, time.Since(began), 5*time.Second)
	_ = write.CloseWithError(errors.New("gone"))
	require.EqualValues(t, 1, <-slots.released)
}

func TestModelCheckListsAccounts(t *testing.T) {
	g, _, _ := modelCheckHouse("", http.StatusOK)
	list, answers, err := g.List(t.Context())
	require.NoError(t, err)
	require.Equal(t, []ModelCheckAccount{
		{ID: 1, Name: "openai", Platform: PlatformOpenAI, Plan: "plus", Serving: true},
		{ID: 2, Name: "claude", Platform: PlatformAnthropic, Serving: true},
		{ID: 3, Name: "openai", Platform: PlatformOpenAI, Plan: "plus"},
	}, list)
	require.True(t, answers(1, "gpt-6.3-astra"))
	require.False(t, answers(1, "claude-opus-5-6"))
	require.True(t, answers(2, "claude-opus-5-6"))
	require.False(t, answers(99, "claude-opus-5-6"))

	room := func(id int64) bool {
		ok, err := g.HasRoom(t.Context(), id, "gpt-6.3-astra")
		require.NoError(t, err)
		return ok
	}
	require.True(t, room(1))
	require.True(t, room(3), "an account without customers can be tested")
	later := time.Now().Add(time.Hour)
	repo, ok := g.Accounts.(*modelCheckActive)
	require.True(t, ok)
	repo.accountsByID[1].RateLimitResetAt = &later
	require.False(t, room(1))
	repo.accountsByID[3].Concurrency = 1
	g.Load = NewConcurrencyService(&modelCheckSlots{})
	require.False(t, room(3), "every place of the account is taken")

	repo.accountsByID[1].Status = StatusError
	found, err := g.Find(t.Context(), 1)
	require.NoError(t, err)
	require.Equal(t, ModelCheckAccount{ID: 1, Name: "openai", Platform: PlatformOpenAI, Plan: "plus", Broken: true}, found, "switched off: no customers, whatever its switch says")
	_, err = g.Find(t.Context(), 99)
	require.Error(t, err)
}
