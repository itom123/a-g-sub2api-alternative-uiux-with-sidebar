// Package retryhint publishes explicit auth-quota retry hints.
package retryhint

import (
	"math"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
)

// Stop applies only while the caller still owns the HTTP response headers.
// It does not change a status, body, Retry-After, or schedule a later request.
func Stop(c *gin.Context) bool {
	if c == nil || c.Writer == nil || c.Writer.Written() {
		return false
	}
	c.Header("x-should-retry", "false")
	return true
}

// ResetMilliseconds converts an already-known positive reset delay without
// overflow. Callers must not pass a guessed/default backoff as reset metadata.
func ResetMilliseconds(c *gin.Context, seconds int64) {
	if c == nil || c.Writer == nil || c.Writer.Written() || seconds <= 0 || seconds > math.MaxInt64/1000 {
		return
	}
	c.Header("retry-after-ms", strconv.FormatInt(seconds*1000, 10))
}

// StopWithReset stops the current call and uses only supplied reset metadata.
// An absent or invalid timestamp does not become a guessed retry deadline.
func StopWithReset(c *gin.Context, resetAt string) {
	stopWithResetAt(c, resetAt, time.Now())
}

func stopWithResetAt(c *gin.Context, resetAt string, now time.Time) {
	if !Stop(c) {
		return
	}
	reset, err := time.Parse(time.RFC3339, resetAt)
	if err != nil || !reset.After(now) || reset.Sub(now) == time.Duration(math.MaxInt64) {
		return
	}
	seconds := math.Ceil(reset.Sub(now).Seconds())
	if seconds > 0 && seconds <= float64(math.MaxInt64/1000) {
		ResetMilliseconds(c, int64(seconds))
	}
}
