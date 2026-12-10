package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/pkg/logger"
	"github.com/stretchr/testify/require"
	"go.uber.org/zap"
	"go.uber.org/zap/zapcore"
	"go.uber.org/zap/zaptest/observer"
)

const correlationFixtureID = "110e8400-e29b-11d4-a716-446655440000"

func TestOpsErrorCorrelationOnlyAfterSuccessfulPersistenceAndPreservesBodies(t *testing.T) {
	for _, fail := range []bool{false, true} {
		t.Run(map[bool]string{true: "failed", false: "stored"}[fail], func(t *testing.T) {
			core, events := observer.New(zap.WarnLevel)
			ctx := logger.IntoContext(context.Background(), zap.New(core))
			repo := &opsRepoMock{BatchInsertErrorLogsFn: func(_ context.Context, inputs []*OpsInsertErrorLogInput) (int64, error) {
				require.Equal(t, "plain fixture", inputs[0].ErrorBody)
				require.Equal(t, `{"error":"fixture"}`, inputs[1].ErrorBody)
				if fail {
					return 0, errors.New("fixture database failure")
				}
				return int64(len(inputs)), nil
			}}
			svc := NewOpsService(repo, nil, nil, nil, nil, nil, nil, nil, nil, nil, nil)
			entries := []*OpsInsertErrorLogInput{
				{RequestID: "origin-a", ClientRequestID: "client-a", EdgeID: correlationFixtureID, ErrorBody: "plain fixture"},
				{RequestID: "origin-b", ClientRequestID: "client-b", EdgeID: correlationFixtureID, ErrorBody: `{"error":"fixture"}`},
			}
			err := svc.RecordErrorBatch(ctx, entries)
			if fail {
				require.Error(t, err)
				require.Zero(t, events.Len())
				return
			}
			require.NoError(t, err)
			require.Equal(t, 2, events.Len())
			for _, event := range events.All() {
				fields := event.ContextMap()
				require.Equal(t, correlationFixtureID, fields["edge_id"])
				require.Equal(t, "ops.error.correlation", fields["component"])
				require.NotEmpty(t, fields["request_id"])
				require.NotEmpty(t, fields["client_request_id"])
				require.NotContains(t, fields, "error_body")
				require.NotContains(t, fields, "client_ip")
			}
		})
	}
}

func TestOpsCorrelationSinkPersistsExistingExtraWithOriginIDs(t *testing.T) {
	done := make(chan *OpsInsertSystemLogInput, 1)
	repo := &opsRepoMock{BatchInsertSystemLogsFn: func(_ context.Context, inputs []*OpsInsertSystemLogInput) (int64, error) {
		done <- inputs[0]
		return int64(len(inputs)), nil
	}}
	sink := NewOpsSystemLogSink(repo)
	sink.batchSize = 1
	sink.flushInterval = 10 * time.Millisecond
	sink.Start()
	defer sink.Stop()
	entry := &OpsInsertErrorLogInput{RequestID: "origin-fixture", ClientRequestID: "client-fixture", EdgeID: correlationFixtureID, CreatedAt: time.Now().UTC(), StatusCode: 502, ErrorBody: "never-copy-this-body"}
	encoder := zapcore.NewMapObjectEncoder()
	for _, field := range correlationErrorFields(entry, 42) {
		field.AddTo(encoder)
	}
	sink.WriteLogEvent(&logger.LogEvent{Time: time.Now().UTC(), Level: "warn", Component: "ops.error.correlation", Message: "ops error correlation", Fields: encoder.Fields})
	select {
	case stored := <-done:
		require.Equal(t, entry.RequestID, stored.RequestID)
		require.Equal(t, entry.ClientRequestID, stored.ClientRequestID)
		var extra map[string]any
		require.NoError(t, json.Unmarshal([]byte(stored.ExtraJSON), &extra))
		require.Equal(t, correlationFixtureID, extra["edge_id"])
		require.EqualValues(t, 42, extra["ops_error_log_id"])
		require.NotContains(t, stored.ExtraJSON, "never-copy-this-body")
	case <-time.After(2 * time.Second):
		t.Fatal("correlation event not persisted")
	}
	require.Empty(t, correlationErrorFields(&OpsInsertErrorLogInput{EdgeID: "client-forged"}, 0))
}
