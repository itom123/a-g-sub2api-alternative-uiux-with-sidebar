package desktop

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type interopFault struct {
	mu                  sync.Mutex
	stage, action, drop string
	release             chan struct{}
	hits                map[string]int
	dropped             int
}

func (f *interopFault) unblock() {
	if f.release != nil {
		close(f.release)
		f.release = nil
	}
}

func (f *interopFault) point(stage string) error {
	f.mu.Lock()
	f.hits[stage]++
	if stage != f.stage {
		f.mu.Unlock()
		return nil
	}
	action, release := f.action, f.release
	f.stage = "" // Each fault is consumed once.
	f.mu.Unlock()
	if action == "error" {
		return errors.New("synthetic delivery fault")
	}
	if action == "block" {
		select {
		case <-release:
		case <-time.After(time.Minute):
			return errors.New("synthetic fault gate expired")
		}
	}
	return nil
}

func interopLab(t *testing.T) (*deliveryLab, *httptest.Server, <-chan struct{}) {
	t.Helper()
	db, _ := deliveryTestDatabase(t)
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	require.NoError(t, client.Schema.Create(t.Context()))
	user, err := client.User.Create().SetEmail("interop@example.invalid").SetPasswordHash("SYNTHETIC_ONLY").SetUsername("Synthetic interop account").SetBalance(9137.42).Save(t.Context())
	require.NoError(t, err)
	_, err = db.Exec("UPDATE users SET id=45 WHERE id=$1", user.ID)
	require.NoError(t, err)
	for id, platform := range map[int64]string{31: service.PlatformComposite, 7: service.PlatformOpenAI} {
		group, err := client.Group.Create().SetName("Synthetic " + platform).SetPlatform(platform).SetAllowImageGeneration(true).Save(t.Context())
		require.NoError(t, err)
		_, err = db.Exec("UPDATE groups SET id=$1 WHERE id=$2", id, group.ID)
		require.NoError(t, err)
	}
	for _, file := range []string{"909_fork_desktop_delivery_receipts.sql", "910_fork_desktop_devices.sql"} {
		schema, err := os.ReadFile(filepath.Join("..", "..", "migrations", file))
		require.NoError(t, err)
		_, err = db.Exec(string(schema))
		require.NoError(t, err)
	}
	lab := newDeliveryLab(t, client, db)
	fault := &interopFault{hits: map[string]int{}}
	lab.store.hook = fault.point
	stop := make(chan struct{})
	var once sync.Once
	mux := http.NewServeMux()
	jsonReply := func(w http.ResponseWriter, status int, body any) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		w.WriteHeader(status)
		_ = json.NewEncoder(w).Encode(body)
	}
	decode := func(w http.ResponseWriter, r *http.Request, body any) bool {
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 2048))
		decoder.DisallowUnknownFields()
		if decoder.Decode(body) != nil {
			jsonReply(w, 400, map[string]string{"error": "FIXTURE_INVALID"})
			return false
		}
		return true
	}
	mux.HandleFunc("POST /__fixture/issue", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Challenge string `json:"code_challenge"`
			Redirect  string `json:"redirect_uri"`
			Images    bool   `json:"images"`
		}
		if !decode(w, r, &in) {
			return
		}
		verifier := ""
		if in.Challenge == "" {
			verifier = nonce()
			in.Challenge = digest(verifier)
		}
		if in.Redirect == "" {
			in.Redirect = callback
		}
		images := []int64{}
		if in.Images {
			images = []int64{31}
		}
		code, err := lab.b.authorizeWithImages(r.Context(), 45, 31, in.Challenge, in.Redirect, []int64{7}, images)
		if err != nil {
			jsonReply(w, 400, map[string]string{"error": "FIXTURE_INVALID"})
			return
		}
		jsonReply(w, 200, map[string]any{"code": code, "code_verifier": verifier, "redirect_uri": in.Redirect, "synthetic_only": true})
	})
	mux.HandleFunc("GET /__fixture/counts", func(w http.ResponseWriter, r *http.Request) {
		var total, active, deleted, receipts int
		err := db.QueryRowContext(r.Context(), "SELECT COUNT(*),COUNT(*) FILTER(WHERE deleted_at IS NULL),COUNT(*) FILTER(WHERE deleted_at IS NOT NULL) FROM api_keys WHERE user_id=45").Scan(&total, &active, &deleted)
		if err == nil {
			err = db.QueryRowContext(r.Context(), "SELECT COUNT(*) FROM desktop_delivery_receipts").Scan(&receipts)
		}
		if err != nil {
			jsonReply(w, 503, map[string]string{"error": "FIXTURE_UNAVAILABLE"})
			return
		}
		fault.mu.Lock()
		defer fault.mu.Unlock()
		jsonReply(w, 200, map[string]any{"key_rows": total, "active_keys": active, "deleted_keys": deleted, "create_calls": lab.keys.creates.Load(), "receipts": receipts, "model_dispatches": lab.dispatched.Load(), "fault_hits": fault.hits, "responses_dropped": fault.dropped})
	})
	mux.HandleFunc("POST /__fixture/fault", func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Stage  string `json:"stage"`
			Action string `json:"action"`
			Drop   string `json:"drop_response_path"`
		}
		if !decode(w, r, &in) {
			return
		}
		stages := map[string]bool{"": true, "prepared_before_commit": true, "allocated_before_commit": true, "allocated_after_commit": true, "runtime_after_publish": true, "active_after_commit": true}
		paths := map[string]bool{"": true, "/api/v1/desktop/delivery/v1/prepare": true, "/api/v1/desktop/delivery/v1/ack": true, "/api/v1/desktop/token": true}
		if !stages[in.Stage] || !paths[in.Drop] || in.Action != "" && in.Action != "error" && in.Action != "block" {
			jsonReply(w, 400, map[string]string{"error": "FIXTURE_INVALID"})
			return
		}
		fault.mu.Lock()
		fault.unblock()
		fault.stage, fault.action, fault.drop = in.Stage, in.Action, in.Drop
		if in.Action == "block" {
			fault.release = make(chan struct{})
		}
		fault.mu.Unlock()
		jsonReply(w, 200, map[string]bool{"armed": true})
	})
	mux.HandleFunc("POST /__fixture/release", func(w http.ResponseWriter, _ *http.Request) {
		fault.mu.Lock()
		fault.unblock()
		fault.mu.Unlock()
		jsonReply(w, 200, map[string]bool{"released": true})
	})
	mux.HandleFunc("POST /__fixture/sweep", func(w http.ResponseWriter, r *http.Request) {
		if lab.b.SweepDeliveries(r.Context()) != nil {
			jsonReply(w, 503, map[string]string{"error": "FIXTURE_UNAVAILABLE"})
			return
		}
		jsonReply(w, 200, map[string]bool{"swept": true})
	})
	mux.HandleFunc("POST /__fixture/expire", func(w http.ResponseWriter, r *http.Request) {
		var in deliveryInput
		if !decode(w, r, &in) {
			return
		}
		result, err := db.ExecContext(r.Context(), "UPDATE desktop_delivery_receipts SET ack_deadline=$3 WHERE id=$1 AND secret_hash=$2 AND phase IN ('pending','activating')", in.ID, digest(in.Secret), time.Now().Unix()-1)
		if err != nil {
			jsonReply(w, 503, map[string]string{"error": "FIXTURE_UNAVAILABLE"})
			return
		}
		n, err := result.RowsAffected()
		if err != nil || n != 1 {
			jsonReply(w, 404, map[string]string{"error": "FIXTURE_UNKNOWN"})
			return
		}
		jsonReply(w, 200, map[string]bool{"expired": true})
	})
	mux.HandleFunc("POST /__fixture/stop", func(w http.ResponseWriter, _ *http.Request) {
		fault.mu.Lock()
		fault.unblock()
		fault.mu.Unlock()
		jsonReply(w, 202, map[string]bool{"stopping": true})
		once.Do(func() { close(stop) })
	})
	mux.HandleFunc("GET /api/v1/desktop/capabilities", func(w http.ResponseWriter, r *http.Request) {
		jsonReply(w, 200, map[string]any{"enabled": true, "delivery_receipts_v1": lab.b.DeliveryReady(r.Context()), "delivery_ack_timeout_seconds": 300})
	})
	target, err := url.Parse(lab.server.URL)
	require.NoError(t, err)
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.Transport = &http.Transport{Proxy: nil}
	proxy.ErrorHandler = func(w http.ResponseWriter, _ *http.Request, _ error) {
		jsonReply(w, 503, map[string]string{"error": "FIXTURE_UNAVAILABLE"})
	}
	mux.Handle("/", proxy)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fault.mu.Lock()
		drop := r.URL.Path == fault.drop && fault.drop != ""
		if drop {
			fault.drop = ""
			fault.dropped++
		}
		fault.mu.Unlock()
		if !drop {
			mux.ServeHTTP(w, r)
			return
		}
		// Finish the actual handler and consume all bytes, then close the real
		// client socket before delivering any response byte (not merely late EOF).
		recorder := httptest.NewRecorder()
		mux.ServeHTTP(recorder, r)
		hijacker, ok := w.(http.Hijacker)
		if !ok {
			return
		}
		connection, _, err := hijacker.Hijack()
		if err == nil {
			_ = connection.Close()
		}
	}))
	t.Cleanup(func() { fault.mu.Lock(); fault.unblock(); fault.mu.Unlock(); server.Close() })
	return lab, server, stop
}

// Opt-in, long-lived entry point for A's native desktop interop driver. No
// production DSN/config/OAuth session is accepted. Stop cleanly via HTTP.
func TestDeliveryInteropLab(t *testing.T) {
	if os.Getenv("AG_DELIVERY_INTEROP") != "1" {
		return
	}
	_, server, stop := interopLab(t)
	if ready := os.Getenv("AG_DELIVERY_INTEROP_READY_FILE"); ready != "" {
		relative, err := filepath.Rel(os.TempDir(), ready)
		if err != nil || !filepath.IsAbs(ready) || relative == ".." || len(relative) >= 3 && relative[:3] == ".."+string(filepath.Separator) {
			t.Fatal("ready file must stay inside the private test temporary directory")
		}
		raw, err := json.Marshal(map[string]any{"url": server.URL, "pid": os.Getpid(), "synthetic_only": true})
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(ready, raw, 0600))
		t.Cleanup(func() { _ = os.Remove(ready) })
	}
	fmt.Println("DELIVERY_INTEROP_READY " + server.URL)
	select {
	case <-stop:
	case <-time.After(20 * time.Minute):
	}
}

func TestDeliveryInteropControls(t *testing.T) {
	lab, server, _ := interopLab(t)
	post := func(path string, value any) (int, []byte, error) {
		raw, err := json.Marshal(value)
		if err != nil {
			return 0, nil, err
		}
		response, err := lab.http.Post(server.URL+path, "application/json", bytes.NewReader(raw))
		if err != nil {
			return 0, nil, err
		}
		defer func() { _ = response.Body.Close() }()
		body, err := io.ReadAll(response.Body)
		return response.StatusCode, body, err
	}
	status, raw, err := post("/__fixture/issue", map[string]bool{"images": true})
	require.NoError(t, err)
	require.Equal(t, 200, status)
	var issued struct {
		Code     string `json:"code"`
		Verifier string `json:"code_verifier"`
		Redirect string `json:"redirect_uri"`
	}
	require.NoError(t, json.Unmarshal(raw, &issued))
	in := deliveryInput{ID: "00000000000000000000000000000001", Secret: nonce(), Code: issued.Code, Verifier: issued.Verifier, Redirect: issued.Redirect}
	status, raw, err = post("/api/v1/desktop/delivery/v1/prepare", in)
	require.NoError(t, err)
	require.Equal(t, 200, status)
	require.Zero(t, lab.count(t))
	var pending deliveryView
	require.NoError(t, json.Unmarshal(raw, &pending))
	_, _, err = post("/__fixture/fault", map[string]string{"drop_response_path": "/api/v1/desktop/delivery/v1/ack"})
	require.NoError(t, err)
	_, _, err = post("/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
	require.Error(t, err)
	status, raw, err = post("/api/v1/desktop/delivery/v1/ack", deliveryControl(in))
	require.NoError(t, err)
	require.Equal(t, 200, status)
	var active deliveryView
	require.NoError(t, json.Unmarshal(raw, &active))
	require.Equal(t, "active", active.Phase)
	require.Equal(t, 1, lab.count(t))
	status, _, err = post("/api/v1/desktop/delivery/v1/cancel", deliveryControl(in))
	require.NoError(t, err)
	require.Equal(t, 200, status)
	require.Zero(t, lab.count(t))
	response, err := lab.http.Get(server.URL + "/__fixture/counts")
	require.NoError(t, err)
	defer func() { _ = response.Body.Close() }()
	var counts struct {
		Dropped int `json:"responses_dropped"`
		Created int `json:"create_calls"`
	}
	require.NoError(t, json.NewDecoder(response.Body).Decode(&counts))
	require.Equal(t, 1, counts.Dropped)
	require.Equal(t, 1, counts.Created)
	status, _, err = post("/__fixture/stop", map[string]bool{})
	require.NoError(t, err)
	require.Equal(t, 202, status)
}
