// Package requestcorrelation adds origin correlation to complete JSON errors at
// their existing write sites. It never buffers responses or rewrites SSE frames.
package requestcorrelation

import (
	"context"
	"encoding/json"
	"mime"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
)

// ErrorBody preserves the native JSON object and adds only origin-owned IDs.
// Non-object/invalid bodies stay untouched; parser errors outside the handler
// and upstream non-JSON errors cannot acquire a synthetic JSON grammar here.
func ErrorBody(ctx context.Context, body []byte) []byte {
	if ctx == nil {
		return body
	}
	requestID, _ := ctx.Value(ctxkey.RequestID).(string)
	edgeID, _ := ctx.Value(ctxkey.EdgeID).(string)
	if requestID == "" && edgeID == "" {
		return body
	}
	var object map[string]json.RawMessage
	if json.Unmarshal(body, &object) != nil || object == nil {
		return body
	}
	object["request_id"], _ = json.Marshal(requestID)
	object["ag_edge_id"], _ = json.Marshal(edgeID)
	encoded, err := json.Marshal(object)
	if err != nil {
		return body
	}
	return encoded
}

// JSON keeps success responses byte-for-byte on Gin's original renderer.
func JSON(c *gin.Context, status int, value any) {
	if status < 400 || c.Request == nil {
		c.JSON(status, value)
		return
	}
	body, err := json.Marshal(value)
	if err != nil {
		c.JSON(status, value) // Preserve Gin's render-error handling.
		return
	}
	c.Writer.Header().Del("Content-Length")
	c.Data(status, "application/json; charset=utf-8", ErrorBody(c.Request.Context(), body))
}

func AbortWithStatusJSON(c *gin.Context, status int, value any) {
	c.Abort()
	JSON(c, status, value)
}

// Data covers already-buffered native upstream JSON errors without changing
// success, non-JSON data, streaming or body receive behavior.
func Data(c *gin.Context, status int, contentType string, body []byte) {
	declaredType := contentType
	if declaredType == "" {
		declaredType = c.Writer.Header().Get("Content-Type")
	}
	mediaType, _, _ := mime.ParseMediaType(declaredType)
	if status >= 400 && c.Request != nil && (mediaType == "application/json" || strings.HasSuffix(mediaType, "+json")) {
		body = ErrorBody(c.Request.Context(), body)
		// An upstream Content-Length describes the old bytes. Gin writes this
		// complete body, so let net/http compute its correct length.
		c.Writer.Header().Del("Content-Length")
	}
	c.Data(status, contentType, body)
}
