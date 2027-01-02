package service

// What the weekly model check (internal/modelcheck) needs from the accounts and from Telegram. It is a customer of the
// gateway: nothing here changes how a customer's request is answered.

import (
	"bytes"
	"cmp"
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/gin-gonic/gin"
)

const (
	modelCheckMaxLoad     = 50   // percent of an account's requests at once
	modelCheckMaxWeek     = 90.0 // percent of the week's allowance
	modelCheckMaxFiveHour = 80.0
)

// ModelCheckHasRoom says whether at least one account that may answer the model for this group is half free and not near
// a limit. The test waits otherwise, so that customers come first.
func ModelCheckHasRoom(ctx context.Context, accounts AccountRepository, load *ConcurrencyService, groupID int64, model string) (bool, error) {
	list, err := accounts.ListModelAvailabilityCandidates(ctx, &groupID, domain.ConcretePlatformIDs(), false)
	if err != nil {
		return false, err
	}
	var free []AccountWithConcurrency
	known := false
	for i := range list {
		a := &list[i]
		if a.IsSyntheticUITest() || CompositeAccountClaimStrength(a, model) == CompositeClaimNone {
			continue
		}
		known = true
		if a.IsSchedulableForModelWithContext(ctx, model) && !modelCheckNearLimit(a) {
			free = append(free, AccountWithConcurrency{ID: a.ID, MaxConcurrency: a.EffectiveLoadFactor()})
		}
	}
	if len(free) == 0 {
		// No account has this model: waiting would not help. The gateway then says so by itself.
		return !known, nil
	}
	return modelCheckQuiet(ctx, load, free)
}

// modelCheckQuiet says whether at least one of the accounts is half free.
func modelCheckQuiet(ctx context.Context, load *ConcurrencyService, accounts []AccountWithConcurrency) (bool, error) {
	loads, err := load.GetAccountsLoadBatch(ctx, accounts)
	if err != nil {
		return false, err
	}
	for _, a := range accounts {
		if l := loads[a.ID]; l == nil || l.WaitingCount == 0 && l.LoadRate < modelCheckMaxLoad {
			return true, nil
		}
	}
	return false, nil
}

func modelCheckNearLimit(a *Account) bool {
	pace, known := weeklyPaceOf(a, time.Now())
	return known && (pace.used >= modelCheckMaxWeek || pace.fiveHour >= modelCheckMaxFiveHour)
}

// TellAdmins sends a message to every linked administrator who gets alerts. It reports how many were reached.
func (s *TelegramService) TellAdmins(ctx context.Context, render func(lang string) string) int {
	if !s.AdminAlertsActive(ctx) {
		return 0
	}
	rt := s.runtime(ctx)
	site := s.siteName(ctx)
	return s.sendToAdmins(ctx, rt, func(lang string) string { return telegramNoticeText(site, render(lang)) })
}

// ModelCheckAccount is an account as the model check sees it. Only administrators see any of it.
type ModelCheckAccount struct {
	ID       int64
	Name     string
	Platform string
	Plan     string // what the provider calls the subscription; empty for an API key
	Serving  bool   // customers may be sent to it
	Broken   bool   // the gateway switched it off after an error
}

// ModelCheckGateway lets the model check ask one given account. A request takes the same way to the provider as a
// customer's, but no account is chosen and nothing is billed.
type ModelCheckGateway struct {
	Accounts AccountRepository
	Load     *ConcurrencyService
	OpenAI   *OpenAIGatewayService
	Generic  *GatewayService
}

// List returns the active accounts, in the order of their numbers, and a function that says which models an account
// answers. An account that gets no customers yet is in the list: it is best tested before it does.
func (g *ModelCheckGateway) List(ctx context.Context) ([]ModelCheckAccount, func(id int64, model string) bool, error) {
	all, err := g.Accounts.ListActive(ctx)
	if err != nil {
		return nil, nil, err
	}
	list, byID := []ModelCheckAccount{}, map[int64]*Account{}
	for i := range all {
		a := &all[i]
		if a.IsSyntheticUITest() || a.Platform == PlatformAntigravity || a.IsCodexCLIOnlyEnabled() {
			continue // these accounts do not take our requests
		}
		byID[a.ID] = a
		list = append(list, modelCheckAccount(a))
	}
	slices.SortFunc(list, func(a, b ModelCheckAccount) int { return cmp.Compare(a.ID, b.ID) })
	return list, func(id int64, model string) bool {
		return CompositeAccountClaimStrength(byID[id], model) != CompositeClaimNone
	}, nil
}

func modelCheckAccount(a *Account) ModelCheckAccount {
	return ModelCheckAccount{
		ID: a.ID, Name: a.Name, Platform: a.Platform, Plan: a.GetCredential("plan_type"), Serving: a.Schedulable && a.Status == StatusActive, Broken: a.Status == StatusError,
	}
}

// Find returns an account in any state.
func (g *ModelCheckGateway) Find(ctx context.Context, id int64) (ModelCheckAccount, error) {
	a, err := g.Accounts.GetByID(ctx, id)
	if err != nil {
		return ModelCheckAccount{}, err
	}
	return modelCheckAccount(a), nil
}

// HasRoom says whether the account may be tested now: it works, it is half free and not near a limit.
func (g *ModelCheckGateway) HasRoom(ctx context.Context, id int64, model string) (bool, error) {
	a, err := g.Accounts.GetByID(ctx, id)
	if err != nil {
		return false, err
	}
	usable := *a
	usable.Schedulable = true // a test does not need the switch for customers
	if !usable.IsSchedulableForModelWithContext(ctx, model) || modelCheckNearLimit(a) {
		return false, nil
	}
	return modelCheckQuiet(ctx, g.Load, []AccountWithConcurrency{{ID: id, MaxConcurrency: a.EffectiveLoadFactor()}})
}

// Client returns an HTTP client whose requests all go to this account.
func (g *ModelCheckGateway) Client(id int64) *http.Client {
	return &http.Client{Transport: modelCheckTransport{g, id}}
}

type modelCheckTransport struct {
	*ModelCheckGateway
	id int64
}

// RoundTrip hands the request to the gateway's own code inside this process and streams its answer back.
func (t modelCheckTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	body, err := io.ReadAll(req.Body)
	_ = req.Body.Close()
	if err != nil {
		return nil, err
	}
	ctx := req.Context()
	account, err := t.Accounts.GetByID(ctx, t.id)
	if err != nil {
		return nil, err
	}
	slot, err := t.Load.AcquireAccountSlot(ctx, account.ID, account.Concurrency)
	if err != nil {
		return nil, err
	}
	if !slot.Acquired {
		return modelCheckStatus(req, http.StatusServiceUnavailable), nil
	}

	in := req.Clone(ctx)
	in.Header.Del("Authorization")
	in.RemoteAddr = "127.0.0.1:0"
	in.Body, in.ContentLength = io.NopCloser(bytes.NewReader(body)), int64(len(body))
	read, write := io.Pipe()
	out := &modelCheckWriter{header: http.Header{}, body: write, begun: make(chan int, 1)}
	c, _ := gin.CreateTestContext(out)
	c.Request = in

	// A reader that waits for more must wake up when the request is given up, as with a real connection.
	stop := context.AfterFunc(ctx, func() { _ = write.CloseWithError(ctx.Err()) })
	failed := make(chan error, 1)
	go func() {
		defer stop()
		defer slot.ReleaseFunc()
		err := func() (err error) {
			defer func() {
				if r := recover(); r != nil {
					err = errors.New("the gateway stopped unexpectedly")
					slog.Error("model_check_forward_panic", "account", t.id, "recover", r)
				}
			}()
			return t.forward(ctx, c, account, body)
		}()
		// The error of the gateway stays here: its text can hold what the provider said.
		failed <- err
		_ = write.Close()
	}()

	answer := func(code int) *http.Response {
		return &http.Response{StatusCode: code, Status: http.StatusText(code), Proto: "HTTP/1.1", ProtoMajor: 1, ProtoMinor: 1, Header: out.sent, Body: read, ContentLength: -1, Request: req}
	}
	select {
	case code := <-out.begun:
		return answer(code), nil
	case err := <-failed:
		select {
		case code := <-out.begun: // it wrote and ended at once
			return answer(code), nil
		default:
		}
		_ = read.Close()
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		// Nothing was written: the gateway would now try another account. This test has only this one.
		var upstream *UpstreamFailoverError
		if errors.As(err, &upstream) && upstream.StatusCode >= 400 {
			return modelCheckStatus(req, upstream.StatusCode), nil
		}
		return modelCheckStatus(req, http.StatusBadGateway), nil
	case <-ctx.Done():
		_ = read.Close()
		return nil, ctx.Err()
	}
}

// forward picks the code path by the account's provider, as the request handlers do.
func (g *ModelCheckGateway) forward(ctx context.Context, c *gin.Context, account *Account, body []byte) error {
	SetOpenAIClientTransport(c, OpenAIClientTransportHTTP)
	if strings.HasSuffix(c.Request.URL.Path, "/responses") {
		_, err := g.OpenAI.Forward(ctx, c, account, body)
		return err
	}
	native := account.Platform == PlatformAnthropic || !account.RequiresOpenAIProtocolChain() && (account.IsAnthropicProtocol() || account.IsAdaptiveAPIProtocol())
	if !native {
		_, err := g.OpenAI.ForwardAsAnthropic(ctx, c, account, body, "", "")
		return err
	}
	parsed, err := ParseGatewayRequest(NewRequestBodyRef(body), PlatformAnthropic)
	if err != nil {
		return err
	}
	_, err = g.Generic.Forward(ctx, c, account, parsed)
	return err
}

func modelCheckStatus(req *http.Request, code int) *http.Response {
	return &http.Response{StatusCode: code, Status: http.StatusText(code), Proto: "HTTP/1.1", ProtoMajor: 1, ProtoMinor: 1, Header: http.Header{}, Body: http.NoBody, Request: req}
}

// modelCheckWriter passes on what the gateway writes, as it comes.
type modelCheckWriter struct {
	header http.Header
	sent   http.Header // the header as it was at the first byte
	body   *io.PipeWriter
	begun  chan int
	once   sync.Once
}

func (w *modelCheckWriter) Header() http.Header { return w.header }

func (w *modelCheckWriter) WriteHeader(code int) {
	w.once.Do(func() { w.sent = w.header.Clone(); w.begun <- code })
}

func (w *modelCheckWriter) Write(b []byte) (int, error) {
	w.WriteHeader(http.StatusOK)
	return w.body.Write(b)
}

func (w *modelCheckWriter) Flush() { w.WriteHeader(http.StatusOK) }

// CloseNotify is asked for by gin. The request's context says when the reader has left.
func (w *modelCheckWriter) CloseNotify() <-chan bool { return make(chan bool) }
