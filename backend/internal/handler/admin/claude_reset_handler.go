package admin

import (
	"context"
	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"strconv"
	"time"
)

type claudeResetReader interface {
	Query(context.Context, int64) (*service.ClaudeResetCredits, error)
	Redeem(context.Context, int64, string) (*service.ClaudeResetOutcome, error)
}

func (h *AccountHandler) SetClaudeResetCreditService(s *service.ClaudeResetCreditService) {
	h.claudeResetCredits = s
}

type couponRecoverer interface {
	RecoverAfterCoupon(context.Context, int64) bool
}

func (h *AccountHandler) SetUsageRenewalRecoveryService(s *service.UsageRenewalRecoveryService) {
	h.usageRenewal = s
}

// claudeResetRedeemResponse adds the restored account row, so the list shows it at work.
type claudeResetRedeemResponse struct {
	*service.ClaudeResetOutcome
	Account *AccountWithConcurrency `json:"account,omitempty"`
}

func (h *AccountHandler) ClaudeResetCredits(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid account ID")
		return
	}
	if h.claudeResetCredits == nil {
		response.Error(c, 503, "Claude reset service unavailable")
		return
	}
	status, err := h.claudeResetCredits.Query(c.Request.Context(), id)
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	response.Success(c, status)
}

// RedeemClaudeResetCredit consumes the upstream next reset credit. The request has
// no body: the server picks the grant; the Idempotency-Key header identifies one
// operator confirmation and replays its outcome.
func (h *AccountHandler) RedeemClaudeResetCredit(c *gin.Context) {
	id, err := strconv.ParseInt(c.Param("id"), 10, 64)
	if err != nil || id <= 0 {
		response.BadRequest(c, "Invalid account ID")
		return
	}
	if h.claudeResetCredits == nil {
		response.Error(c, 503, "Claude reset service unavailable")
		return
	}
	result, err := h.claudeResetCredits.Redeem(c.Request.Context(), id, c.GetHeader("Idempotency-Key"))
	if err != nil {
		response.ErrorFrom(c, err)
		return
	}
	body := claudeResetRedeemResponse{ClaudeResetOutcome: result}
	if result.Outcome == service.ClaudeResetOutcomeReset && !result.Replayed && h.usageRenewal != nil {
		// The coupon is spent: a closed browser must not leave the account stopped.
		ctx, cancel := context.WithTimeout(context.WithoutCancel(c.Request.Context()), 10*time.Second)
		defer cancel()
		if h.usageRenewal.RecoverAfterCoupon(ctx, id) {
			if account, err := h.adminService.GetAccount(ctx, id); err == nil {
				row := h.buildAccountResponseWithRuntime(ctx, account)
				body.Account = &row
			}
		}
	}
	response.Success(c, body)
}
