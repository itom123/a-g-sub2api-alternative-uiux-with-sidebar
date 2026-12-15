package desktop

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"database/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func deliveryOldSession(t *testing.T, l *deliveryLab, bind bool) *session {
	t.Helper()
	verifier := nonce()
	code, err := l.b.authorize(t.Context(), 45, 31, digest(verifier), callback, 7)
	require.NoError(t, err)
	old, err := l.b.exchange(t.Context(), code, verifier, callback)
	require.NoError(t, err)
	if bind {
		linked, linkErr := l.b.bindWallet(t.Context(), old.Wallets[0].AccessToken, 7)
		require.NoError(t, linkErr)
		old.Wallets[0].KeyID = linked
	}
	return old
}
func deliveryOldValid(t *testing.T, l *deliveryLab, old *session) {
	t.Helper()
	_, err := l.b.resolve(t.Context(), old.AccessToken)
	require.NoError(t, err)
	for _, wallet := range old.Wallets {
		if wallet.KeyID == 0 {
			continue
		}
		_, err = l.b.resolve(t.Context(), wallet.AccessToken)
		require.NoError(t, err)
	}
}
func (l *deliveryLab) restart(t *testing.T) {
	l.server.Close()
	store := NewDeliveryStore(l.client)
	store.enabled = true
	l.store = store
	l.b = New(l.redis, l.keys).WithDeliveryStore(store)
	l.openServer(t)
}
func (l *deliveryLab) dropResponse(t *testing.T, path string, value any) {
	t.Helper()
	upstreamURL := l.server.URL
	result := make(chan error, 1)
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		request, err := http.NewRequestWithContext(r.Context(), http.MethodPost, upstreamURL+path, r.Body)
		if err != nil {
			result <- err
			w.WriteHeader(500)
			return
		}
		request.Header.Set("Content-Type", "application/json")
		response, err := l.http.Do(request)
		if err != nil {
			result <- err
			w.WriteHeader(500)
			return
		}
		raw, err := io.ReadAll(io.LimitReader(response.Body, 32768))
		_ = response.Body.Close()
		if err == nil && (response.StatusCode != 200 || len(raw) == 0) {
			err = errors.New("synthetic upstream did not finish a successful response")
		}
		result <- err
		hijacker, ok := w.(http.Hijacker)
		if !ok {
			return
		}
		connection, _, err := hijacker.Hijack()
		if err == nil {
			_ = connection.Close()
		}
	}))
	defer proxy.Close()
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	request, err := http.NewRequestWithContext(t.Context(), http.MethodPost, proxy.URL, bytes.NewReader(raw))
	require.NoError(t, err)
	request.Header.Set("Content-Type", "application/json")
	response, err := l.http.Do(request)
	if response != nil {
		_ = response.Body.Close()
	}
	require.Error(t, err)
	require.Nil(t, response)
	select {
	case err = <-result:
		require.NoError(t, err)
	case <-time.After(3 * time.Second):
		t.Fatal("loopback response drop did not complete")
	}
}

type deliveryJournal struct {
	Input deliveryInput `json:"input"`
	View  *deliveryView `json:"view"`
}

func saveDeliveryJournal(t *testing.T, value deliveryJournal) func() deliveryJournal {
	t.Helper()
	key := sha256.Sum256([]byte("SYNTHETIC TEST CLIENT STORE ONLY"))
	block, err := aes.NewCipher(key[:])
	require.NoError(t, err)
	gcm, err := cipher.NewGCM(block)
	require.NoError(t, err)
	nonceBytes := make([]byte, gcm.NonceSize())
	_, err = rand.Read(nonceBytes)
	require.NoError(t, err)
	raw, err := json.Marshal(value)
	require.NoError(t, err)
	encrypted := gcm.Seal(nonceBytes, nonceBytes, raw, []byte("synthetic-delivery-journal-v1"))
	file := filepath.Join(t.TempDir(), "client-journal")
	require.NoError(t, os.WriteFile(file, encrypted, 0600))
	require.False(t, bytes.Contains(encrypted, []byte(value.Input.Secret)))
	return func() deliveryJournal {
		data, err := os.ReadFile(file)
		require.NoError(t, err)
		clear, err := gcm.Open(nil, data[:gcm.NonceSize()], data[gcm.NonceSize():], []byte("synthetic-delivery-journal-v1"))
		require.NoError(t, err)
		var restored deliveryJournal
		require.NoError(t, json.Unmarshal(clear, &restored))
		return restored
	}
}
func (l *deliveryLab) state(t *testing.T, in deliveryInput) *deliveryView {
	t.Helper()
	status, raw := l.post(t, "/api/v1/desktop/delivery/v1/status", deliveryControl(in))
	require.Equal(t, 200, status, string(raw))
	var view deliveryView
	require.NoError(t, json.Unmarshal(raw, &view))
	return &view
}
func (l *deliveryLab) expire(t *testing.T, id string) {
	t.Helper()
	_, err := l.sql.Exec("UPDATE desktop_delivery_receipts SET ack_deadline=$2 WHERE id=$1", id, time.Now().Unix()-1)
	require.NoError(t, err)
}
func (l *deliveryLab) cancel(t *testing.T, in deliveryInput) {
	t.Helper()
	status, body := l.post(t, "/api/v1/desktop/delivery/v1/cancel", deliveryControl(in))
	require.Equal(t, 200, status, string(body))
}

type deliveryHTTPResult struct {
	status int
	body   []byte
	err    error
}

func (l *deliveryLab) postConcurrent(ctx context.Context, path string, value any) deliveryHTTPResult {
	raw, err := json.Marshal(value)
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, l.server.URL+path, bytes.NewReader(raw))
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	req.Header.Set("Content-Type", "application/json")
	response, err := l.http.Do(req)
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	return deliveryHTTPResult{status: response.StatusCode, body: body, err: err}
}
func runDeliveryAcceptance(t *testing.T, client *dbent.Client, db *sql.DB) {
	t.Run("lost_prepare_restart_zero_keys", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		restore := saveDeliveryJournal(t, deliveryJournal{Input: deliveryControl(in)})
		l.dropResponse(t, "/api/v1/desktop/delivery/v1/prepare", in)
		require.Zero(t, l.count(t))
		require.Zero(t, l.keys.creates.Load())
		l.restart(t)
		restored := restore()
		status := l.state(t, restored.Input)
		require.Equal(t, "pending", status.Phase)
		require.Nil(t, status.Session)
		// The code is consumed, but the receipt identity recovers the same pending row.
		repeated := l.prepare(t, in)
		require.Equal(t, status.GrantID, repeated.GrantID)
		saved := saveDeliveryJournal(t, deliveryJournal{Input: restored.Input, View: status})
		again := saved()
		active := l.ack(t, again.Input)
		require.NotNil(t, active.Session)
		expected := deliveryProof(again.Input.Secret, again.View.GrantID, "access", accessPrefix, 31)
		require.Equal(t, expected, active.Session.AccessToken)
		require.Equal(t, 1, l.count(t))
	})
	t.Run("lost_ack_restart_keeps_old_session_and_groups", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, true)
		require.Equal(t, 2, l.count(t))
		in := l.prepareInput(t, true)
		prepared := l.prepare(t, in)
		journal := saveDeliveryJournal(t, deliveryJournal{Input: deliveryControl(in), View: prepared})
		l.dropResponse(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, 3, l.count(t))
		require.Zero(t, l.dispatched.Load())
		deliveryOldValid(t, l, old)
		l.restart(t)
		saved := journal()
		active := l.ack(t, saved.Input)
		require.NotNil(t, active.Session)
		require.Equal(t, prepared.GrantID, active.GrantID)
		require.Equal(t, 3, l.count(t))
		require.Equal(t, int32(3), l.keys.creates.Load())
		require.Equal(t, 200, l.model(t, active.Session.AccessToken))
		require.Equal(t, int32(1), l.dispatched.Load())
		l.cancel(t, saved.Input)
		require.Equal(t, 2, l.count(t))
		deliveryOldValid(t, l, old)
		require.Equal(t, 401, l.model(t, active.Session.AccessToken))
	})
	t.Run("pending_timeout_prunes_without_keys", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, false)
		l.prepare(t, in)
		l.expire(t, in.ID)
		require.Equal(t, "expired", l.state(t, in).Phase)
		status, _ := l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, 410, status)
		require.NoError(t, l.b.SweepDeliveries(t.Context()))
		require.Zero(t, l.count(t))
		require.Zero(t, l.keys.creates.Load())
		_, err := db.Exec("UPDATE desktop_delivery_receipts SET retain_until=$2 WHERE id=$1", in.ID, time.Now().Unix()-1)
		require.NoError(t, err)
		require.NoError(t, l.b.SweepDeliveries(t.Context()))
		var rows int
		require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM desktop_delivery_receipts WHERE id=$1", in.ID).Scan(&rows))
		require.Zero(t, rows)
	})
	t.Run("stranded_allocation_timeout_closes_and_reclaims", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, false)
		in := l.prepareInput(t, true)
		prepared := l.prepare(t, in)
		l.store.hook = func(stage string) error {
			if stage == "allocated_after_commit" {
				return errors.New("synthetic crash prefix")
			}
			return nil
		}
		status, _ := l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, 503, status)
		require.Equal(t, 2, l.count(t))
		require.Equal(t, 401, l.model(t, deliveryProof(in.Secret, prepared.GrantID, "access", accessPrefix, 31)))
		l.store.hook = nil
		l.expire(t, in.ID)
		require.NoError(t, l.b.SweepDeliveries(t.Context()))
		require.Equal(t, 1, l.count(t))
		deliveryOldValid(t, l, old)
		status, _ = l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, 410, status)
	})
	t.Run("concurrent_ack_one_root_no_model_attempt", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		const requests = 8
		results := make(chan deliveryHTTPResult, requests)
		var wg sync.WaitGroup
		for i := 0; i < requests; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				results <- l.postConcurrent(t.Context(), "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
			}()
		}
		wg.Wait()
		close(results)
		var keyID int64
		for result := range results {
			require.NoError(t, result.err)
			require.Equal(t, 200, result.status, string(result.body))
			var view deliveryView
			require.NoError(t, json.Unmarshal(result.body, &view))
			require.NotNil(t, view.Session)
			if keyID == 0 {
				keyID = view.Session.KeyID
			}
			require.Equal(t, keyID, view.Session.KeyID)
		}
		require.Equal(t, 1, l.count(t))
		require.Equal(t, int32(1), l.keys.creates.Load())
		require.Zero(t, l.dispatched.Load())
	})
	t.Run("cancel_wins_after_allocation_before_publish", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, false)
		in := l.prepareInput(t, true)
		prepared := l.prepare(t, in)
		entered := make(chan struct{})
		release := make(chan struct{})
		l.store.hook = func(stage string) error {
			if stage == "allocated_after_commit" {
				close(entered)
				<-release
			}
			return nil
		}
		result := make(chan deliveryHTTPResult, 1)
		go func() {
			result <- l.postConcurrent(t.Context(), "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		}()
		select {
		case <-entered:
		case <-time.After(5 * time.Second):
			t.Fatal("allocation barrier not reached")
		}
		l.cancel(t, in)
		close(release)
		response := <-result
		require.NoError(t, response.err)
		require.Equal(t, 409, response.status)
		require.Equal(t, 1, l.count(t))
		deliveryOldValid(t, l, old)
		exists, err := l.redis.Exists(t.Context(), deliveryRuntimeKey(prepared.GrantID)).Result()
		require.NoError(t, err)
		require.Zero(t, exists)
		require.Equal(t, 401, l.model(t, deliveryProof(in.Secret, prepared.GrantID, "access", accessPrefix, 31)))
	})
	t.Run("cancel_before_prepare_and_wrong_secret", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		l.cancel(t, in)
		status, _ := l.post(t, "/api/v1/desktop/delivery/v1/prepare", in)
		require.Equal(t, 409, status)
		require.Zero(t, l.count(t))
		var rows int
		require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM desktop_delivery_receipts").Scan(&rows))
		require.Zero(t, rows)
		actual := l.prepareInput(t, true)
		l.prepare(t, actual)
		wrong := deliveryControl(actual)
		wrong.Secret = nonce()
		status, _ = l.post(t, "/api/v1/desktop/delivery/v1/cancel", wrong)
		require.Equal(t, 404, status)
		require.Equal(t, "active", l.ack(t, actual).Phase)
	})
	t.Run("active_cache_loss_never_restores_initial_hashes", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, false)
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		active := l.ack(t, in)
		require.NoError(t, l.redis.Del(t.Context(), deliveryRuntimeKey(active.GrantID)).Err())
		status, _ := l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
		require.Equal(t, 503, status)
		view := l.state(t, in)
		require.Equal(t, "active", view.Phase)
		require.False(t, view.RuntimeAvailable)
		exists, err := l.redis.Exists(t.Context(), deliveryRuntimeKey(active.GrantID)).Result()
		require.NoError(t, err)
		require.Zero(t, exists)
		l.cancel(t, in)
		require.Equal(t, 1, l.count(t))
		deliveryOldValid(t, l, old)
	})
	t.Run("refresh_then_ack_does_not_replay_old_proofs", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		first := l.ack(t, in)
		fresh, err := l.b.change(t.Context(), first.Session.RefreshToken, false)
		require.NoError(t, err)
		again := l.ack(t, in)
		require.Nil(t, again.Session)
		require.False(t, again.InitialRefreshUsable)
		require.True(t, again.RuntimeAvailable)
		require.Equal(t, 401, l.model(t, first.Session.AccessToken))
		require.Equal(t, 200, l.model(t, fresh.AccessToken))
		require.Equal(t, 1, l.count(t))
		require.Equal(t, int32(1), l.keys.creates.Load())
		// Ordinary revoke also closes durable receipt authorization.
		_, err = l.b.change(t.Context(), fresh.RefreshToken, true)
		require.NoError(t, err)
		require.Equal(t, "cancelled", l.state(t, in).Phase)
	})
	t.Run("wallet_lost_reply_and_committed_unpublished_link", func(t *testing.T) {
		for _, failure := range []bool{false, true} {
			t.Run(fmt.Sprint(failure), func(t *testing.T) {
				l := newDeliveryLab(t, client, db)
				in := l.prepareInput(t, true)
				l.prepare(t, in)
				active := l.ack(t, in)
				wallet := active.Session.Wallets[0]
				input := ginWallet(wallet.AccessToken, wallet.GroupID)
				if failure {
					l.store.hook = func(stage string) error {
						if stage == "wallet_after_commit" {
							return errors.New("synthetic lost publication")
						}
						return nil
					}
					status, _ := l.post(t, "/api/v1/desktop/token", input)
					require.Equal(t, 503, status)
					l.store.hook = nil
				} else {
					l.dropResponse(t, "/api/v1/desktop/token", input)
				}
				require.Equal(t, 2, l.count(t))
				l.restart(t)
				status, _ := l.post(t, "/api/v1/desktop/token", input)
				require.Equal(t, 200, status)
				require.Equal(t, 2, l.count(t))
				require.Equal(t, int32(2), l.keys.creates.Load())
				l.cancel(t, in)
				require.Zero(t, l.count(t))
			})
		}
	})
	t.Run("quota_failure_pending_cap_and_eligibility", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, false)
		l.cfg.APIKeyCreate.MaxActivePerUser = 1
		receipts := []deliveryInput{}
		for i := 0; i < deliveryPendingLimit; i++ {
			in := l.prepareInput(t, true)
			l.prepare(t, in)
			receipts = append(receipts, in)
		}
		require.Equal(t, 1, l.count(t))
		require.Equal(t, int32(1), l.keys.creates.Load())
		full := l.prepareInput(t, true)
		status, _ := l.post(t, "/api/v1/desktop/delivery/v1/prepare", full)
		require.Equal(t, 429, status)
		status, body := l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(receipts[0]))
		require.Equal(t, 403, status)
		require.Contains(t, string(body), "DESKTOP_DEVICE_LIMIT")
		require.Equal(t, 1, l.count(t))
		deliveryOldValid(t, l, old)
		l.cfg.APIKeyCreate.MaxActivePerUser = 2
		require.Equal(t, "active", l.ack(t, receipts[0]).Phase)
		require.Equal(t, 2, l.count(t))
		l.groups.groups[31].AllowImageGeneration = false
		status, _ = l.post(t, "/api/v1/desktop/delivery/v1/ack", deliveryControl(receipts[1]))
		require.Equal(t, 403, status)
		deliveryOldValid(t, l, old)
	})
	t.Run("cleanup_failure_is_durable_and_redacted", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		old := deliveryOldSession(t, l, false)
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		active := l.ack(t, in)
		ddl := fmt.Sprintf(`CREATE FUNCTION delivery_test_fail_delete() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.id=%d AND NEW.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'RAW_OWNER_BALANCE_9137.42'; END IF; RETURN NEW; END $$; CREATE TRIGGER delivery_test_fail_delete BEFORE UPDATE ON api_keys FOR EACH ROW EXECUTE FUNCTION delivery_test_fail_delete();`, active.Session.KeyID)
		_, err := db.Exec(ddl)
		require.NoError(t, err)
		t.Cleanup(func() {
			_, _ = db.Exec("DROP TRIGGER IF EXISTS delivery_test_fail_delete ON api_keys; DROP FUNCTION IF EXISTS delivery_test_fail_delete()")
		})
		l.cancel(t, in)
		require.Equal(t, 2, l.count(t))
		require.Equal(t, 401, l.model(t, active.Session.AccessToken))
		deliveryOldValid(t, l, old)
		var pending bool
		require.NoError(t, db.QueryRow("SELECT cleanup_pending FROM desktop_delivery_receipts WHERE id=$1", in.ID).Scan(&pending))
		require.True(t, pending)
		_, err = db.Exec("DROP TRIGGER delivery_test_fail_delete ON api_keys; DROP FUNCTION delivery_test_fail_delete()")
		require.NoError(t, err)
		_, err = db.Exec("UPDATE desktop_delivery_receipts SET retain_until=$2 WHERE id=$1", in.ID, time.Now().Unix()-1)
		require.NoError(t, err)
		cache := &issuanceInvalidations{}
		keys := service.NewAPIKeyService(l.repo, deliveryUsers{}, l.groups, nil, nil, cache, l.cfg)
		sweeper := New(l.redis, keys).WithDeliveryStore(l.store)
		// Suppress the prune after tombstoning to force a late rollback.
		_, err = db.Exec(`CREATE FUNCTION skip_prune() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
 CREATE TRIGGER skip_prune BEFORE DELETE ON desktop_delivery_receipts FOR EACH ROW EXECUTE FUNCTION skip_prune()`)
		require.NoError(t, err)
		t.Cleanup(func() {
			_, _ = db.Exec("DROP TRIGGER IF EXISTS skip_prune ON desktop_delivery_receipts; DROP FUNCTION IF EXISTS skip_prune()")
		})
		require.ErrorIs(t, sweeper.SweepDeliveries(t.Context()), deliveryUnknown)
		require.Equal(t, 2, l.count(t))
		require.Zero(t, cache.deletes.Load())
		require.Zero(t, cache.publishes.Load())
		require.NoError(t, db.QueryRow("SELECT cleanup_pending FROM desktop_delivery_receipts WHERE id=$1", in.ID).Scan(&pending))
		require.True(t, pending)
		_, err = db.Exec("DROP TRIGGER skip_prune ON desktop_delivery_receipts; DROP FUNCTION skip_prune()")
		require.NoError(t, err)
		require.NoError(t, sweeper.SweepDeliveries(t.Context()))
		require.ErrorIs(t, db.QueryRow("SELECT cleanup_pending FROM desktop_delivery_receipts WHERE id=$1", in.ID).Scan(&pending), sql.ErrNoRows)
		require.NoError(t, sweeper.SweepDeliveries(t.Context()))
		require.Equal(t, int32(1), cache.deletes.Load())
		require.Equal(t, int32(1), cache.publishes.Load())
		require.Equal(t, 1, l.count(t))
		deliveryOldValid(t, l, old)
	})
	t.Run("rollback_namespace_and_strict_control_dto", func(t *testing.T) {
		l := newDeliveryLab(t, client, db)
		in := l.prepareInput(t, true)
		l.prepare(t, in)
		active := l.ack(t, in)
		_, err := l.redis.Get(t.Context(), keyName(active.GrantID)).Result()
		require.ErrorIs(t, err, redis.Nil)
		// A server with no delivery store cannot authorize a receipt runtime.
		noStore := New(l.redis, l.keys)
		_, err = noStore.resolve(t.Context(), active.Session.AccessToken)
		require.ErrorIs(t, err, errInvalid)
		status, body := l.post(t, "/api/v1/desktop/delivery/v1/status", map[string]any{"delivery_id": in.ID, "delivery_secret": in.Secret, "extra": "PRIVATE_OWNER_BALANCE_9137.42"})
		require.Equal(t, 400, status)
		require.NotContains(t, string(body), "PRIVATE_OWNER")
	})
}
func ginWallet(token string, gid int64) map[string]any {
	return map[string]any{"grant_type": "wallet", "access_token": token, "group_id": gid}
}
