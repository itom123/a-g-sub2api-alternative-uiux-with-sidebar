// Package retryhint publishes explicit origin business-rejection hints.
package retryhint

import (
	"math"
	"strconv"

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
