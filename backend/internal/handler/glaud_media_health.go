package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"io"
	"net/http"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/gin-gonic/gin"
)

type glaudWorkerLimits struct {
	UserStorage  int64 `json:"user_storage_bytes"`
	TotalStorage int64 `json:"total_storage_bytes"`
	MaxJobs      int   `json:"max_saved_jobs"`
	MaxFile      int64 `json:"max_file_bytes"`
	Chunk        int   `json:"chunk_bytes"`
	Unfinished   int   `json:"max_unfinished_uploads"`
	Active       int   `json:"max_active_jobs"`
	MinFree      int64 `json:"min_free_bytes"`
	SourceDays   int   `json:"source_days"`
	ResultDays   int   `json:"result_days"`
}
type glaudAggregateUsage struct {
	Used       int64 `json:"used_bytes"`
	Reserved   int64 `json:"reserved_bytes"`
	Recordings int   `json:"recordings"`
}
type glaudLiveHealth struct {
	Engine      *bool                `json:"engine_running"`
	LastCleanup *time.Time           `json:"last_cleanup_at"`
	Usage       *glaudAggregateUsage `json:"usage"`
	Limits      *glaudWorkerLimits   `json:"limits"`
}
type glaudHealth struct {
	Configured     bool       `json:"worker_configured"`
	Reachable      bool       `json:"worker_reachable"`
	LastReconciled *time.Time `json:"last_reconciled_at"`
	PendingPurges  int        `json:"pending_purges"`
	glaudLiveHealth
}

// Health must be registered behind the same mandatory, session-bound Glaud
// administration assurance as the access queue. This endpoint exposes aggregates.
func (h *GlaudMediaHandler) Health(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if role, ok := middleware.GetUserRoleFromContext(c); !ok || role != "admin" {
		response.Forbidden(c, "Glaud administration required")
		return
	}
	out := glaudHealth{Configured: h.client != nil}
	var ts sql.NullTime
	ctx := c.Request.Context()
	if err := h.db.QueryRowContext(ctx, `SELECT (SELECT max(observed_at) FROM glaud_media_usage),
        (SELECT count(*) FROM glaud_workspace_purges WHERE confirmed_at IS NULL)`).Scan(&ts, &out.PendingPurges); err != nil {
		response.Error(c, http.StatusServiceUnavailable, "Recording receipts are unavailable")
		return
	}
	if ts.Valid {
		out.LastReconciled = &ts.Time
	}
	if out.Configured {
		probe, cancel := context.WithTimeout(ctx, 5*time.Second)
		defer cancel()
		r, err := h.workerRequest(probe, "service", http.MethodGet, "health", nil, "", "", "")
		if err == nil {
			defer func() { _ = r.Body.Close() }()
			var live glaudLiveHealth
			if r.StatusCode == http.StatusOK && json.NewDecoder(io.LimitReader(r.Body, 4096)).Decode(&live) == nil &&
				live.Usage != nil && live.Limits != nil && live.Limits.Chunk > 0 {
				out.Reachable = true
				out.glaudLiveHealth = live
			}
		}
	}
	response.Success(c, out)
}
