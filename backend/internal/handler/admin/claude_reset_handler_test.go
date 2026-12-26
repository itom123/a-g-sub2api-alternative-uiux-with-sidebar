package admin

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type claudeResetHandlerStub struct {
	key   string
	calls int
}

func (s *claudeResetHandlerStub) Query(context.Context, int64) (*service.ClaudeResetCredits, error) {
	return &service.ClaudeResetCredits{Credits: []service.ClaudeResetCredit{}}, nil
}

func (s *claudeResetHandlerStub) Redeem(_ context.Context, _ int64, key string) (*service.ClaudeResetOutcome, error) {
	s.calls++
	s.key = key
	if key == "" {
		return nil, service.ErrIdempotencyKeyRequired
	}
	return &service.ClaudeResetOutcome{Outcome: "reset", Cleared: []string{"five_hour"}}, nil
}

func TestClaudeResetHandlerRedeemContract(t *testing.T) {
	gin.SetMode(gin.TestMode)
	stub := &claudeResetHandlerStub{}
	h := &AccountHandler{claudeResetCredits: stub}
	r := gin.New()
	r.POST("/accounts/:id/claude/reset-credits/redeem", h.RedeemClaudeResetCredit)

	req := httptest.NewRequest(http.MethodPost, "/accounts/1/claude/reset-credits/redeem", nil)
	req.Header.Set("Idempotency-Key", "same-operation")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	require.Equal(t, http.StatusOK, w.Code)
	require.Equal(t, "same-operation", stub.key)
	require.Contains(t, w.Body.String(), `"outcome":"reset"`)

	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/accounts/1/claude/reset-credits/redeem", nil))
	require.Equal(t, http.StatusBadRequest, w.Code)
	require.Contains(t, w.Body.String(), "IDEMPOTENCY_KEY_REQUIRED")

	w = httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/accounts/abc/claude/reset-credits/redeem", nil))
	require.Equal(t, http.StatusBadRequest, w.Code)
	require.Equal(t, 2, stub.calls)
}

type couponRecovererStub struct{ ids []int64 }

func (s *couponRecovererStub) RecoverAfterCoupon(_ context.Context, id int64) bool {
	s.ids = append(s.ids, id)
	return false
}

type claudeResetOutcomeStub struct {
	claudeResetHandlerStub
	outcome service.ClaudeResetOutcome
}

func (s *claudeResetOutcomeStub) Redeem(context.Context, int64, string) (*service.ClaudeResetOutcome, error) {
	return &s.outcome, nil
}

func TestClaudeResetHandlerRestoresOnlyAfterAFreshReset(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, tc := range []struct {
		outcome service.ClaudeResetOutcome
		want    []int64
	}{
		{service.ClaudeResetOutcome{Outcome: service.ClaudeResetOutcomeReset}, []int64{18}},
		{service.ClaudeResetOutcome{Outcome: service.ClaudeResetOutcomeReset, Replayed: true}, nil},
		{service.ClaudeResetOutcome{Outcome: service.ClaudeResetOutcomeUnknown}, nil},
		{service.ClaudeResetOutcome{Outcome: service.ClaudeResetOutcomeAlreadyUsed}, nil},
	} {
		renewal := &couponRecovererStub{}
		h := &AccountHandler{claudeResetCredits: &claudeResetOutcomeStub{outcome: tc.outcome}, usageRenewal: renewal}
		r := gin.New()
		r.POST("/accounts/:id/claude/reset-credits/redeem", h.RedeemClaudeResetCredit)
		w := httptest.NewRecorder()
		r.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/accounts/18/claude/reset-credits/redeem", nil))
		require.Equal(t, http.StatusOK, w.Code)
		require.Equal(t, tc.want, renewal.ids)
		require.NotContains(t, w.Body.String(), `"account"`)
	}
}
