package desktop

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"testing"
	"time"

	"database/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/stretchr/testify/require"
)

func (l *deliveryLab) image(t *testing.T, token string) int {
	t.Helper()
	request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, l.server.URL+"/v1/images/generations", strings.NewReader(`{"n":1,"model":"gpt-image-2","prompt":"synthetic squares","size":"1024x1024","quality":"low","response_format":"b64_json"}`))
	require.NoError(t, err)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer "+token)
	response, err := l.http.Do(request)
	require.NoError(t, err)
	defer func() { _ = response.Body.Close() }()
	return response.StatusCode
}
func runDeliveryMoreAcceptance(t *testing.T, client *dbent.Client, db *sql.DB) {
	t.Run("image_renewal_preserves_old_chat_and_scope", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, true)
		require.Equal(t, 403, l.image(t, old.AccessToken))
		require.Zero(t, l.dispatched.Load())
		in := l.prepareInput(t, true)
		view := l.prepare(t, in)
		proof := deliveryProof(in.Secret, view.GrantID, "access", accessPrefix, 31)
		require.Equal(t, 401, l.image(t, proof))
		require.Zero(t, l.dispatched.Load())
		active := l.ack(t, in)
		require.Equal(t, 403, l.image(t, old.AccessToken))
		require.Equal(t, 200, l.image(t, active.Session.AccessToken))
		require.Equal(t, int32(1), l.dispatched.Load())
		for i := 0; i < 3; i++ {
			l.ack(t, in)
		}
		require.Equal(t, int32(1), l.dispatched.Load(), "ACK retries never dispatch or bill")
		require.Equal(t, 403, l.image(t, active.Session.Wallets[0].AccessToken), "unselected wallet image scope never expands")
		l.cancel(t, in)
		deliveryOldValid(t, l, old)
		require.Equal(t, 200, l.model(t, old.AccessToken))
		require.Equal(t, int32(2), l.dispatched.Load())
	})
	t.Run("ack_recovery_after_access_deadline_uses_saved_refresh", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		prepared := l.prepare(t, in)
		journal := saveDeliveryJournal(t, deliveryJournal{Input: deliveryControl(in), View: prepared})
		l.dropResponse(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		live, err := read(t.Context(), l.redis, prepared.GrantID)
		require.NoError(t, err)
		live.AccessEnd = time.Now().Unix() - 1
		raw, err := json.Marshal(live)
		require.NoError(t, err)
		require.NoError(t, l.redis.Set(t.Context(), deliveryRuntimeKey(prepared.GrantID), raw, time.Until(time.Unix(live.Expires, 0))).Err())
		l.restart(t)
		saved := journal()
		ack := l.ack(t, saved.Input)
		require.Nil(t, ack.Session)
		require.True(t, ack.InitialRefreshUsable)
		initialRefresh := deliveryProof(saved.Input.Secret, saved.View.GrantID, "refresh", refreshPrefix, 31)
		status, body := l.post(t, "/api/v1/desktop/token", map[string]any{"grant_type": "refresh_token", "refresh_token": initialRefresh})
		require.Equal(t, 200, status)
		var renewed session
		require.NoError(t, json.Unmarshal(body, &renewed))
		require.Equal(t, 200, l.model(t, renewed.AccessToken))
		require.Equal(t, 1, l.count(t))
		require.Equal(t, int32(1), l.keys.creates.Load())
	})
	t.Run("prepared_and_allocated_transaction_rollbacks", func(t *testing.T) {
		for _, stage := range []string{"prepared_before_commit", "allocated_before_commit"} {
			t.Run(stage, func(t *testing.T) {
				l := newDeliveryLab(t, client, db)
				old := deliveryOldSession(t, l, false)
				in := l.prepareInput(t, true)
				l.store.hook = func(point string) error {
					if point == stage {
						return errors.New("synthetic transaction abort")
					}
					return nil
				}
				var status int
				if stage == "prepared_before_commit" {
					status, _ = l.post(t, "/api/v1/desktop/delivery/v1/prepare", in)
				} else {
					l.prepare(t, in)
					status, _ = l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
				}
				require.Equal(t, 503, status)
				require.Equal(t, 1, l.count(t))
				deliveryOldValid(t, l, old)
				var total int
				require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM api_keys").Scan(&total))
				require.Equal(t, 1, total, "rolled-back allocation leaves no row/tombstone")
				l.store.hook = nil
				if stage == "prepared_before_commit" {
					status, _ = l.post(t, "/api/v1/desktop/delivery/v1/status", deliveryControl(in))
					require.Equal(t, 404, status)
				} else {
					require.Equal(t, "active", l.ack(t, in).Phase)
					require.Equal(t, 2, l.count(t))
				}
			})
		}
	})
}
