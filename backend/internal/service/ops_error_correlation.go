package service

import (
	"context"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/Wei-Shaw/sub2api/internal/pkg/requestcorrelation"
	"go.uber.org/zap"
)

// correlationErrorFields contains metadata only. Never add error bodies,
// headers, prompts, client addresses or credentials to this event.
func correlationErrorFields(entry *OpsInsertErrorLogInput, storedID int64) []zap.Field {
	if entry == nil || requestcorrelation.CanonicalEdgeID(entry.EdgeID) == "" {
		return nil
	}
	fields := []zap.Field{
		zap.String("component", "ops.error.correlation"),
		zap.String("edge_id", requestcorrelation.CanonicalEdgeID(entry.EdgeID)),
		zap.String("request_id", entry.RequestID),
		zap.String("client_request_id", entry.ClientRequestID),
		zap.Time("ops_error_created_at", entry.CreatedAt),
		zap.Int("status_code", entry.StatusCode),
	}
	if storedID > 0 {
		fields = append(fields, zap.Int64("ops_error_log_id", storedID))
	}
	return fields
}

func logOpsErrorCorrelation(ctx context.Context, entry *OpsInsertErrorLogInput, storedID int64) {
	if fields := correlationErrorFields(entry, storedID); len(fields) > 0 {
		// The existing sink's filtering, queue, retention and best-effort storage
		// policy apply. A missing/expired system log is not an ops-row EdgeID.
		logger.FromContext(ctx).Warn("ops error correlation", fields...)
	}
}
