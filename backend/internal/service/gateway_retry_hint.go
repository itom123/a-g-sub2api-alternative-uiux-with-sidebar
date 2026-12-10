package service

import (
	"errors"
	"math"
	"time"

	pkgerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/Wei-Shaw/sub2api/internal/pkg/retryhint"
	"github.com/gin-gonic/gin"
)

// ApplyOriginBillingRetryHint is called only at actual billing-eligibility
// rejections, never at inflight reservations or generic error writers.
func ApplyOriginBillingRetryHint(c *gin.Context, err error) {
	applyOriginBillingRetryHintAt(c, err, time.Now())
}

func applyOriginBillingRetryHintAt(c *gin.Context, err error, now time.Time) {
	// Subscription daily limits reset at calendar midnight. Platform daily and
	// weekly limits reset at midnight/Monday. Subscription week/month and
	// platform month are anchored rolling periods, so keep today's retries.
	fixedQuota := errors.Is(err, ErrDailyLimitExceeded) ||
		errors.Is(err, ErrUserPlatformDailyQuotaExhausted) ||
		errors.Is(err, ErrUserPlatformWeeklyQuotaExhausted)
	if !fixedQuota && !errors.Is(err, ErrInsufficientBalance) {
		return
	}
	if !retryhint.Stop(c) || !fixedQuota {
		return
	}
	metadata := pkgerrors.FromError(err).Metadata
	reset, parseErr := time.Parse(time.RFC3339, metadata["window_resets_at"])
	if parseErr != nil || !reset.After(now) {
		return
	}
	if reset.Sub(now) == time.Duration(math.MaxInt64) {
		return // time.Sub saturated; the actual delay is not representable.
	}
	// Use only the existing positive reset metadata. In particular, do not
	// convert billingErrorDetails' fallback 60 seconds into a reset promise.
	seconds := math.Ceil(reset.Sub(now).Seconds())
	if seconds > 0 && seconds <= float64(math.MaxInt64/1000) {
		retryhint.ResetMilliseconds(c, int64(seconds))
	}
}
