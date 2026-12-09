package town

import (
	"encoding/json"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// QueueCommand queues an order to the customer's own town: POST /api/v1/town/commands
// {"key": "<idempotency key>", "command": {"edit"|"switch"|"policy"|"handback"|"repair": ...}}.
// It answers the order as queued (or as it already stands, for a key used before); the town applies it at its next
// call, and GET /api/v1/town/commands (and the town's page) then shows it applied or refused with the reason.
func (h *Handler) QueueCommand(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	var body struct {
		Key     string          `json:"key"`
		Command json.RawMessage `json:"command"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		response.BadRequest(c, "Invalid town command")
		return
	}
	v, err := h.svc.QueueCommand(c.Request.Context(), id, body.Key, body.Command)
	if err != nil {
		dealingFailed(c, err)
		return
	}
	response.Success(c, v)
}

// Commands are the customer's recent orders to their town and what became of them: GET /api/v1/town/commands
func (h *Handler) Commands(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	list, err := h.svc.Commands(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "town commands unavailable")
		return
	}
	response.Success(c, list)
}
