package town

import (
	"errors"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/gin-gonic/gin"
)

// registerDealings adds the neighbourly dealings (邻里互助, see dealings.go) to the signed-in group.
func (h *Handler) registerDealings(g *gin.RouterGroup) {
	g.GET("/dealings", h.Dealings)
	g.POST("/dealings/aid", h.Aid)
	g.POST("/dealings/gift", h.Gift)
	g.POST("/dealings/offers", h.Offer)
	g.POST("/dealings/offers/:id/:answer", h.Answer)
}

func dealingsRequestKey(c *gin.Context) (string, bool) {
	key := c.GetHeader("Idempotency-Key")
	if !requestKeyPattern.MatchString(key) {
		response.BadRequest(c, "a 16-64 character Idempotency-Key is required")
		return "", false
	}
	return key, true
}

// dealingFailed answers a dealing that did not happen: 409 with the rule's reason (and when it opens
// again) for one the rules refuse, 500 otherwise.
func dealingFailed(c *gin.Context, err error) {
	var refused *DealingError
	if errors.As(err, &refused) {
		var meta map[string]string
		if refused.Next != nil {
			meta = map[string]string{"next": refused.Next.UTC().Format(time.RFC3339)}
		}
		response.ErrorWithDetails(c, http.StatusConflict, "dealing refused", refused.Reason, meta)
		return
	}
	response.InternalError(c, "dealing unavailable")
}

// dealingsAfter answers a dealing with the panel as it stands after it.
func (h *Handler) dealingsAfter(c *gin.Context, id int64) {
	view, err := h.svc.Dealings(c.Request.Context(), id)
	if err != nil {
		response.InternalError(c, "dealings unavailable")
		return
	}
	response.Success(c, view)
}

// Dealings is the dealings panel: GET /api/v1/town/dealings
func (h *Handler) Dealings(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	h.dealingsAfter(c, id)
}

// Aid sends grain from the public fund to a hungry neighbour: POST /api/v1/town/dealings/aid {to, days}
func (h *Handler) Aid(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	var body struct {
		To   string  `json:"to" binding:"required"`
		Days float64 `json:"days"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		response.BadRequest(c, "to is required")
		return
	}
	if body.Days == 0 {
		body.Days = aidLeast
	}
	key, ok := dealingsRequestKey(c)
	if !ok {
		return
	}
	if err := h.svc.SendAid(c.Request.Context(), id, body.To, body.Days, key); err != nil {
		dealingFailed(c, err)
		return
	}
	h.dealingsAfter(c, id)
}

// Gift sends a neighbour some goods: POST /api/v1/town/dealings/gift {to, good, amount}
func (h *Handler) Gift(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	var body struct {
		To     string `json:"to" binding:"required"`
		Good   string `json:"good" binding:"required"`
		Amount int    `json:"amount" binding:"required"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		response.BadRequest(c, "to, good and amount are required")
		return
	}
	key, ok := dealingsRequestKey(c)
	if !ok {
		return
	}
	if err := h.svc.SendGift(c.Request.Context(), id, body.To, GoodAmount{Good: body.Good, Amount: body.Amount}, key); err != nil {
		dealingFailed(c, err)
		return
	}
	h.dealingsAfter(c, id)
}

// Offer offers a neighbour a barter: POST /api/v1/town/dealings/offers {to, give: {good, amount}, want: {good, amount}}
func (h *Handler) Offer(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	var body struct {
		To   string     `json:"to" binding:"required"`
		Give GoodAmount `json:"give"`
		Want GoodAmount `json:"want"`
	}
	if err := c.ShouldBindJSON(&body); err != nil {
		response.BadRequest(c, "to, give and want are required")
		return
	}
	key, ok := dealingsRequestKey(c)
	if !ok {
		return
	}
	if _, err := h.svc.OfferBarter(c.Request.Context(), id, body.To, body.Give, body.Want, key); err != nil {
		dealingFailed(c, err)
		return
	}
	h.dealingsAfter(c, id)
}

// Answer settles an open barter: POST /api/v1/town/dealings/offers/:id/accept|decline|withdraw
func (h *Handler) Answer(c *gin.Context) {
	id, ok := h.user(c)
	if !ok {
		return
	}
	key, ok := dealingsRequestKey(c)
	if !ok {
		return
	}
	if err := h.svc.AnswerOffer(c.Request.Context(), id, c.Param("id"), c.Param("answer"), key); err != nil {
		dealingFailed(c, err)
		return
	}
	h.dealingsAfter(c, id)
}
