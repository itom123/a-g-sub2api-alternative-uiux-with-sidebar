package handler

import (
	"github.com/Wei-Shaw/sub2api/internal/pkg/ctxkey"
	"github.com/gin-gonic/gin"
)

func edgeIDFromContext(c *gin.Context) string {
	if c == nil || c.Request == nil {
		return ""
	}
	id, _ := c.Request.Context().Value(ctxkey.EdgeID).(string)
	return id
}
