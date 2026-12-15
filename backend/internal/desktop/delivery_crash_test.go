package desktop

import (
	"bufio"
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

func TestDeliveryHelperProcess(t *testing.T) {
	if os.Getenv("AG_DELIVERY_TEST_HELPER") != "1" {
		return
	}
	dsn := os.Getenv("AG_DELIVERY_TEST_DSN")
	if !regexp.MustCompile(`^host=127\.0\.0\.1 port=[0-9]+ user=postgres dbname=postgres sslmode=disable connect_timeout=2$`).MatchString(dsn) {
		t.Fatal("invalid isolated helper endpoint")
	}
	db, err := sql.Open("postgres", dsn)
	require.NoError(t, err)
	db.SetMaxOpenConns(12)
	t.Cleanup(func() { _ = db.Close() })
	var valid int
	err = db.QueryRow("SELECT COUNT(*) FROM desktop_delivery_test_marker WHERE nonce=$1", os.Getenv("AG_DELIVERY_TEST_MARKER")).Scan(&valid)
	if err != nil || valid != 1 {
		t.Fatal("isolated fixture marker mismatch")
	}
	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	addr := os.Getenv("AG_DELIVERY_TEST_REDIS")
	if !strings.HasPrefix(addr, "127.0.0.1:") {
		t.Fatal("invalid isolated cache")
	}
	cache := redis.NewClient(&redis.Options{Addr: addr, MaxRetries: -1})
	t.Cleanup(func() { _ = cache.Close() })
	lab := connectDeliveryLab(t, client, db, cache, nil)
	gate := os.Getenv("AG_DELIVERY_TEST_GATE")
	relative, err := filepath.Rel(os.TempDir(), gate)
	if err != nil || !filepath.IsAbs(gate) || strings.HasPrefix(relative, "..") {
		t.Fatal("invalid private gate path")
	}
	phase := os.Getenv("AG_DELIVERY_TEST_PHASE")
	lab.store.hook = func(stage string) error {
		if stage == phase {
			if err := os.WriteFile(gate, []byte(stage), 0600); err != nil {
				return err
			}
			select {} // Parent kills this actual process at the recorded durable boundary.
		}
		return nil
	}
	fmt.Println("DELIVERY_READY " + lab.server.URL)
	select {}
}

type deliveryChild struct {
	url  string
	kill func()
}

func startDeliveryChild(t *testing.T, dsn, addr, marker, phase, gate string) deliveryChild {
	t.Helper()
	command := exec.Command(os.Args[0], "-test.run=^TestDeliveryHelperProcess$", "-test.timeout=60s") // #nosec G702 -- Re-executes only the running test binary with fixed argv, without a shell or request input.
	hideDeliveryCommand(command)
	command.Env = append(os.Environ(), "AG_DELIVERY_TEST_HELPER=1", "AG_DELIVERY_TEST_DSN="+dsn, "AG_DELIVERY_TEST_REDIS="+addr, "AG_DELIVERY_TEST_MARKER="+marker, "AG_DELIVERY_TEST_PHASE="+phase, "AG_DELIVERY_TEST_GATE="+gate)
	stderr, err := os.Create(filepath.Join(t.TempDir(), "helper-stderr.log"))
	require.NoError(t, err)
	command.Stderr = stderr
	stdout, err := command.StdoutPipe()
	require.NoError(t, err)
	require.NoError(t, command.Start())
	var once sync.Once
	kill := func() { once.Do(func() { _ = command.Process.Kill(); _ = command.Wait(); _ = stderr.Close() }) }
	t.Cleanup(kill)
	ready := make(chan string, 1)
	go func() {
		scan := bufio.NewScanner(stdout)
		for scan.Scan() {
			line := scan.Text()
			if strings.HasPrefix(line, "DELIVERY_READY ") {
				ready <- strings.TrimPrefix(line, "DELIVERY_READY ")
				return
			}
		}
		ready <- ""
	}()
	select {
	case url := <-ready:
		require.True(t, strings.HasPrefix(url, "http://127.0.0.1:"))
		return deliveryChild{url: url, kill: kill}
	case <-time.After(8 * time.Second):
		t.Fatal("isolated helper startup timeout")
		return deliveryChild{}
	}
}
func awaitDeliveryGate(t *testing.T, gate string) {
	t.Helper()
	deadline := time.Now().Add(6 * time.Second)
	for {
		if _, err := os.Stat(gate); err == nil {
			return
		}
		if time.Now().After(deadline) {
			t.Fatal("private server boundary not reached")
		}
		time.Sleep(10 * time.Millisecond)
	}
}
func postDeliveryChild(ctx context.Context, l *deliveryLab, url, path string, value any) deliveryHTTPResult {
	raw, err := json.Marshal(value)
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, url+path, bytes.NewReader(raw))
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := l.http.Do(request)
	if err != nil {
		return deliveryHTTPResult{err: err}
	}
	defer func() { _ = response.Body.Close() }()
	body, err := io.ReadAll(response.Body)
	return deliveryHTTPResult{status: response.StatusCode, body: body, err: err}
}
func runDeliveryHardCrashAcceptance(t *testing.T, client *dbent.Client, db *sql.DB, dsn string) {
	marker := nonce()
	_, err := db.Exec("CREATE TABLE IF NOT EXISTS desktop_delivery_test_marker(nonce TEXT PRIMARY KEY)")
	require.NoError(t, err)
	_, err = db.Exec("INSERT INTO desktop_delivery_test_marker(nonce) VALUES($1)", marker)
	require.NoError(t, err)
	for _, phase := range []string{"prepared_before_commit", "allocated_before_commit", "allocated_after_commit", "runtime_after_publish", "active_after_commit"} {
		t.Run("actual_server_kill_"+phase, func(t *testing.T) {
			l := newDeliveryLab(t, client, db)
			old := deliveryOldSession(t, l, false)
			in := l.prepareInput(t, true)
			var prepared *deliveryView
			operation := "ack"
			if phase == "prepared_before_commit" {
				operation = "prepare"
			} else {
				prepared = l.prepare(t, in)
			}
			restore := saveDeliveryJournal(t, deliveryJournal{Input: deliveryControl(in), View: prepared})
			gate := filepath.Join(t.TempDir(), "boundary")
			child := startDeliveryChild(t, dsn, l.cache.Addr(), marker, phase, gate)
			requestBody := any(deliveryControl(in))
			if operation == "prepare" {
				requestBody = in
			}
			result := make(chan deliveryHTTPResult, 1)
			go func() {
				result <- postDeliveryChild(t.Context(), l, child.url, "/api/v1/desktop/delivery/v1/"+operation, requestBody)
			}()
			awaitDeliveryGate(t, gate)
			if phase == "runtime_after_publish" {
				proof := deliveryProof(in.Secret, prepared.GrantID, "access", accessPrefix, 31)
				require.Equal(t, 401, l.model(t, proof), "published-but-not-active runtime cannot invoke a model")
				require.Zero(t, l.dispatched.Load())
			}
			child.kill()
			response := <-result
			require.Error(t, response.err, "hard exit must lose the HTTP response")
			l.restart(t)
			saved := restore()
			deliveryOldValid(t, l, old)
			if operation == "prepare" {
				require.Equal(t, 1, l.count(t))
				status, _ := l.post(t, "/api/v1/desktop/delivery/v1/status", saved.Input)
				require.Equal(t, 404, status)
				require.Equal(t, 200, l.model(t, old.AccessToken))
				return
			}
			active := l.ack(t, saved.Input)
			require.NotNil(t, active.Session)
			require.Equal(t, 2, l.count(t), "restart must not add a second root for the same receipt")
			var allRows int
			require.NoError(t, db.QueryRow("SELECT COUNT(*) FROM api_keys").Scan(&allRows))
			require.Equal(t, 2, allRows, "uncommitted keys roll back without orphan rows")
			require.Equal(t, 200, l.model(t, active.Session.AccessToken))
			require.Equal(t, int32(1), l.dispatched.Load())
			l.cancel(t, saved.Input)
			require.Equal(t, 1, l.count(t))
			deliveryOldValid(t, l, old)
		})
	}
}
