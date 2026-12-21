package uploadsink

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

func testConfig() Config {
	return Config{Edge: "edge-test", Path: "/upload", MaxBytes: 8 * MiB,
		IdleTimeout: 120 * time.Second, AbsoluteTimeout: 600 * time.Second,
		BytesPerSecond: 2 * MiB, StateCapacity: 32,
		BrowserSlots: 1, ProbeSlots: 1, BrowserRate: MiB, ProbeRate: MiB,
		RequestsPerHour: 6, ActivePerIdentity: 1, BusyRetrySeconds: 2,
		AllowedOrigins: []string{"https://dashboard.invalid"},
		Keys: map[string]Key{
			"browser-v1": {bytes.Repeat([]byte{0x62}, 32), "browser", ""},
			"probe-a-v1": {bytes.Repeat([]byte{0x70}, 32), "probe", "vantage-a"},
			"probe-b-v1": {bytes.Repeat([]byte{0x71}, 32), "probe", "vantage-b"},
		}}
}

func claims(aud, nonce string) Claims {
	now := time.Now().Unix()
	c := Claims{1, "probe-a-v1", aud, "edge-test", "vantage-a", nonce, now, now + 60, 8 * MiB, 6}
	if aud == "browser" {
		c.KeyID, c.Subject = "browser-v1", "opaque-user"
	}
	return c
}

func makeToken(t *testing.T, c Config, q Claims) string {
	t.Helper()
	token, err := Sign(q, c.Keys[q.KeyID].Secret)
	if err != nil {
		t.Fatal(err)
	}
	return token
}

func serve(t *testing.T, c Config) (*Sink, *httptest.Server) {
	t.Helper()
	s, err := New(c)
	if err != nil {
		t.Fatal(err)
	}
	ts := httptest.NewServer(s)
	t.Cleanup(ts.Close)
	return s, ts
}

func request(t *testing.T, ts *httptest.Server, token, origin string, body io.Reader) (*http.Response, []byte) {
	t.Helper()
	r, err := http.NewRequest("POST", ts.URL+"/upload", body)
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("Authorization", "Bearer "+token)
	r.Header.Set("Content-Type", "application/octet-stream")
	if origin != "" {
		r.Header.Set("Origin", origin)
	}
	resp, err := ts.Client().Do(r)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatal(err)
	}
	return resp, b
}

func TestTokenBindingAndExpiry(t *testing.T) {
	c := testConfig()
	valid := claims("probe", "nonce-1")
	if _, err := verify(makeToken(t, c, valid), c.Edge, c.Keys, time.Now(), c.MaxBytes, c.RequestsPerHour); err != nil {
		t.Fatal("valid token rejected")
	}
	cases := map[string]func(*Claims){
		"edge":        func(q *Claims) { q.Edge = "other-edge" },
		"audience":    func(q *Claims) { q.Audience = "browser" },
		"vantage":     func(q *Claims) { q.Subject = "vantage-b" },
		"expiry":      func(q *Claims) { q.ExpiresAt = q.IssuedAt - 1 },
		"future":      func(q *Claims) { q.IssuedAt += 100; q.ExpiresAt += 100 },
		"lifetime":    func(q *Claims) { q.ExpiresAt = q.IssuedAt + 901 },
		"size":        func(q *Claims) { q.MaxBytes = 9 * MiB },
		"quota":       func(q *Claims) { q.MaxRequests = 7 },
		"empty_nonce": func(q *Claims) { q.Nonce = "" },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			q := valid
			mutate(&q)
			if _, err := verify(makeToken(t, c, q), c.Edge, c.Keys, time.Now(), c.MaxBytes, c.RequestsPerHour); err == nil {
				t.Fatal("invalid token accepted")
			}
		})
	}
	token := makeToken(t, c, valid)
	parts := strings.Split(token, ".")
	parts[1] = strings.Repeat("A", len(parts[1]))
	if _, err := verify(strings.Join(parts, "."), c.Edge, c.Keys, time.Now(), c.MaxBytes, c.RequestsPerHour); err == nil {
		t.Fatal("forged signature accepted")
	}
	delete(c.Keys, valid.KeyID)
	if _, err := verify(token, c.Edge, c.Keys, time.Now(), c.MaxBytes, c.RequestsPerHour); err == nil {
		t.Fatal("revoked key accepted")
	}
}

func TestAdmissionCapsAndReservedPools(t *testing.T) {
	c := testConfig()
	s, err := New(c)
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	probe := claims("probe", "first")
	browser := claims("browser", "second")
	releaseP, code := s.admit(probe, "token-p", now)
	if releaseP == nil {
		t.Fatal(code)
	}
	if f, _ := s.admit(probe, "token-p", now); f != nil {
		t.Fatal("same token got a second slot")
	}
	other := probe
	other.Subject = "vantage-b"
	if f, _ := s.admit(other, "token-other", now); f != nil {
		t.Fatal("probe pool exceeded one slot")
	}
	releaseB, code := s.admit(browser, "token-b", now)
	if releaseB == nil {
		t.Fatal("probe starved browser reservation:", code)
	}
	if s.pools["probe"].active != 1 || s.pools["browser"].active != 1 {
		t.Fatal("two reserved pools not active")
	}
	releaseP()
	releaseB()
	for i := 1; i < 6; i++ {
		f, code := s.admit(probe, fmt.Sprintf("renewed-%d", i), now.Add(time.Duration(i)*time.Minute))
		if f == nil {
			t.Fatal(code)
		}
		f()
	}
	if f, code := s.admit(probe, "renewed-7", now.Add(59*time.Minute)); f != nil || code != "hourly_limit" {
		t.Fatal("token renewal bypassed subject quota", code)
	}
	f, code := s.admit(probe, "renewed-8", now.Add(time.Hour))
	if f == nil {
		t.Fatal("oldest admission should expire", code)
	}
	f()
	if f, code := s.admit(probe, "renewed-9", now.Add(time.Hour+time.Second)); f != nil || code != "hourly_limit" {
		t.Fatal("rolling-hour boundary allowed a burst", code)
	}
}

func TestStateCapacityFailsClosed(t *testing.T) {
	c := testConfig()
	c.StateCapacity = 4
	s, _ := New(c)
	for i := 0; i < 2; i++ {
		q := claims("probe", fmt.Sprintf("nonce-%d", i))
		q.Subject = fmt.Sprintf("opaque-%d", i)
		f, code := s.admit(q, q.Nonce, time.Now())
		if f == nil {
			t.Fatal(code)
		}
		f()
	}
	q := claims("browser", "new-nonce")
	if f, code := s.admit(q, "new-token", time.Now()); f != nil || code != "state_capacity" {
		t.Fatal("state capacity did not fail closed", code)
	}
	ts := httptest.NewServer(s)
	defer ts.Close()
	r, b := request(t, ts, makeToken(t, c, q), "https://dashboard.invalid", strings.NewReader("test"))
	if r.StatusCode != 503 || r.Header.Get("Retry-After") != "30" || !bytes.Contains(b, []byte("state_capacity")) {
		t.Fatal("state pressure did not return explicit retryable 503")
	}
	if r.Header.Get("Access-Control-Expose-Headers") != "Retry-After" || r.Header.Get("Access-Control-Allow-Origin") != "https://dashboard.invalid" {
		t.Fatal("browser cannot inspect overload and retry metadata")
	}
}

func TestConfiguredPoolsQuotasAndBusyResponse(t *testing.T) {
	c := testConfig()
	c.BrowserSlots = 2
	c.BrowserRate, c.ProbeRate = MiB/2, 3*MiB/2
	c.RequestsPerHour = 3
	s, ts := serve(t, c)
	q := claims("browser", "configured")
	q.MaxRequests = 3
	now := time.Now()
	f1, code := s.admit(q, "token-1", now)
	if f1 == nil {
		t.Fatal(code)
	}
	defer f1()
	other := q
	other.Subject = "other-user"
	f2, code := s.admit(other, "token-2", now)
	if f2 == nil {
		t.Fatal("configured second browser slot unavailable", code)
	}
	defer f2()
	third := q
	third.Subject = "third-user"
	r, b := request(t, ts, makeToken(t, c, third), "https://dashboard.invalid", strings.NewReader("test"))
	if r.StatusCode != 429 || r.Header.Get("Retry-After") != "2" || !bytes.Contains(b, []byte("pool_busy")) {
		t.Fatal("busy pool did not return explicit queue hint")
	}
	if r.Header.Get("Access-Control-Expose-Headers") != "Retry-After" || r.Header.Get("Access-Control-Allow-Origin") != "https://dashboard.invalid" {
		t.Fatal("browser cannot inspect busy-pool queue hint")
	}
	if s.pools["browser"].rate != MiB/2 || s.pools["probe"].rate != 3*MiB/2 {
		t.Fatal("configured rates lost")
	}
	probe := claims("probe", "quota-config")
	probe.MaxRequests = 3
	for i := 0; i < 3; i++ {
		f, code := s.admit(probe, "same-probe-token", now)
		if f == nil {
			t.Fatal(code)
		}
		f()
	}
	if f, code := s.admit(probe, "same-probe-token", now); f != nil || code != "hourly_limit" {
		t.Fatal("configured lower quota ignored", code)
	}
}

func TestSizeEncodingAndCORSGates(t *testing.T) {
	c := testConfig()
	_, ts := serve(t, c)
	q := claims("probe", "size")
	q.MaxBytes = 64
	token := makeToken(t, c, q)
	for _, streaming := range []bool{false, true} {
		var body io.Reader = bytes.NewReader(make([]byte, 65))
		if streaming {
			body = io.NopCloser(body) // No Content-Length: chunked overflow.
		}
		r, b := request(t, ts, token, "", body)
		if r.StatusCode != 413 || !bytes.Contains(b, []byte("size_limit")) {
			t.Fatalf("streaming=%v status=%d", streaming, r.StatusCode)
		}
	}
	for _, tc := range []struct {
		aud, origin string
		status      int
	}{
		{"probe", "https://dashboard.invalid", 403},
		{"browser", "", 403},
		{"browser", "https://hostile.invalid", 403},
		{"browser", "https://dashboard.invalid", 200},
	} {
		r, _ := request(t, ts, makeToken(t, c, claims(tc.aud, "cors")), tc.origin, strings.NewReader("sample"))
		if r.StatusCode != tc.status {
			t.Fatalf("aud=%s origin case status=%d", tc.aud, r.StatusCode)
		}
		if tc.status == 200 && r.Header.Get("Access-Control-Allow-Origin") != tc.origin {
			t.Fatal("browser CORS missing")
		}
		if tc.status != 200 && r.Header.Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("denied audience got CORS permission")
		}
	}
	r, _ := http.NewRequest("OPTIONS", ts.URL+"/upload", nil)
	r.Header.Set("Origin", "https://dashboard.invalid")
	r.Header.Set("Access-Control-Request-Method", "POST")
	r.Header.Set("Access-Control-Request-Headers", "authorization, content-type")
	resp, err := ts.Client().Do(r)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 204 || resp.Header.Get("Access-Control-Allow-Credentials") != "" {
		t.Fatal("preflight policy incorrect")
	}
}

func TestAggregatePacing(t *testing.T) {
	c := testConfig()
	_, ts := serve(t, c)
	var wg sync.WaitGroup
	statuses := make(chan int, 2)
	start := time.Now()
	for _, aud := range []string{"browser", "probe"} {
		wg.Add(1)
		go func(aud string) {
			defer wg.Done()
			origin := ""
			if aud == "browser" {
				origin = "https://dashboard.invalid"
			}
			r, _ := request(t, ts, makeToken(t, c, claims(aud, "paced")), origin, bytes.NewReader(make([]byte, 128*1024)))
			statuses <- r.StatusCode
		}(aud)
	}
	wg.Wait()
	close(statuses)
	for status := range statuses {
		if status != 200 {
			t.Fatal(status)
		}
	}
	if time.Since(start) < 125*time.Millisecond {
		t.Fatal("two reserved streams exceeded aggregate byte ceiling")
	}
}

func TestAllowedBrowserOriginCanReadEarlyErrors(t *testing.T) {
	c := testConfig()
	_, ts := serve(t, c)
	q := claims("browser", "early-errors")
	q.MaxBytes = 64
	valid := makeToken(t, c, q)
	for _, tc := range []struct {
		token, media string
		size, status int
	}{
		{"invalid-token", "application/octet-stream", 1, 401},
		{valid, "application/octet-stream", 65, 413},
		{valid, "application/json", 1, 415},
	} {
		r, _ := http.NewRequest("POST", ts.URL+"/upload", bytes.NewReader(make([]byte, tc.size)))
		r.Header.Set("Authorization", "Bearer "+tc.token)
		r.Header.Set("Origin", "https://dashboard.invalid")
		r.Header.Set("Content-Type", tc.media)
		resp, err := ts.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != tc.status || resp.Header.Get("Access-Control-Allow-Origin") != "https://dashboard.invalid" || resp.Header.Get("Access-Control-Expose-Headers") != "Retry-After" {
			t.Fatalf("browser error is opaque: status=%d", resp.StatusCode)
		}
	}
}

func TestHistogramBoundaries(t *testing.T) {
	h := newHistogram()
	for _, d := range []time.Duration{0, time.Millisecond, 2 * time.Millisecond, 100 * time.Millisecond, 121 * time.Second} {
		h.add(d)
	}
	if h.Counts[0] != 2 || h.Counts[1] != 1 || h.Counts[2] != 1 || h.Counts[7] != 1 {
		t.Fatal(h.Counts)
	}
}

func TestEarlyRejectionDoesNotWaitForBody(t *testing.T) {
	c := testConfig()
	_, ts := serve(t, c)
	// Headers advertise a body, but send none. A 401 must arrive without
	// waiting for receive-idle or trying to drain an unauthenticated upload.
	status, result := rawUpload(t, ts, "invalid-token", nil)
	if status != 401 || result.Code != "token_denied" {
		t.Fatalf("status=%d code=%s", status, result.Code)
	}
	for _, encoding := range []string{"gzip", "zstd"} {
		r, _ := http.NewRequest("POST", ts.URL+"/upload", strings.NewReader("synthetic"))
		r.Header.Set("Authorization", "Bearer "+makeToken(t, c, claims("probe", "encoding")))
		r.Header.Set("Content-Type", "application/octet-stream")
		r.Header.Set("Content-Encoding", encoding)
		resp, err := ts.Client().Do(r)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != 415 {
			t.Fatal("compressed body accepted")
		}
	}
}

func rawUpload(t *testing.T, ts *httptest.Server, token string, send func(net.Conn)) (int, Result) {
	t.Helper()
	conn, err := net.DialTimeout("tcp", strings.TrimPrefix(ts.URL, "http://"), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(3 * time.Second))
	fmt.Fprintf(conn, "POST /upload HTTP/1.1\r\nHost: sink.invalid\r\nAuthorization: Bearer %s\r\nContent-Type: application/octet-stream\r\nContent-Length: 100\r\n\r\n", token)
	if send != nil {
		go send(conn)
	}
	resp, err := http.ReadResponse(bufio.NewReader(conn), &http.Request{Method: "POST"})
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var result Result
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		t.Fatal(err)
	}
	return resp.StatusCode, result
}

func TestRealSocketIdleAndAbsoluteDeadlines(t *testing.T) {
	// Local isolated stdlib server, no production target or network fault injector.
	for _, absolute := range []bool{false, true} {
		t.Run(fmt.Sprint(absolute), func(t *testing.T) {
			c := testConfig()
			c.IdleTimeout = 80 * time.Millisecond
			c.AbsoluteTimeout = 300 * time.Millisecond
			_, ts := serve(t, c)
			var sender func(net.Conn)
			if absolute {
				sender = func(conn net.Conn) {
					for i := 0; i < 20; i++ {
						if _, err := conn.Write([]byte{0}); err != nil {
							return
						}
						time.Sleep(25 * time.Millisecond)
					}
				}
			}
			status, result := rawUpload(t, ts, makeToken(t, c, claims("probe", "deadline")), sender)
			expect := "idle_timeout"
			if absolute {
				expect = "absolute_timeout"
			}
			if status != 408 || result.Code != expect || result.Complete || !result.Capped || result.PoolBytesPerSecond != c.ProbeRate {
				t.Fatalf("status=%d code=%s", status, result.Code)
			}
			if absolute && result.Bytes < 3 {
				t.Fatal("progress did not reset idle deadline before absolute deadline")
			}
		})
	}
}

func TestPayloadNotReturnedLoggedOrStored(t *testing.T) {
	t.Chdir(t.TempDir())
	c := testConfig()
	var observed bytes.Buffer
	var observedMu sync.Mutex
	c.Observe = func(r Result) {
		observedMu.Lock()
		defer observedMu.Unlock()
		json.NewEncoder(&observed).Encode(r)
	}
	_, ts := serve(t, c)
	payload := "SYNTHETIC_PRIVATE_BODY_DO_NOT_PERSIST_74d1"
	q := claims("probe", "privacy")
	q.Subject = "vantage-a"
	token := makeToken(t, c, q)
	r, b := request(t, ts, token, "", strings.NewReader(payload))
	if r.StatusCode != 200 {
		t.Fatal(r.StatusCode)
	}
	observedMu.Lock()
	combined := string(b) + observed.String()
	observedMu.Unlock()
	for _, secret := range []string{payload, token, q.Subject, q.Nonce, "Authorization", "127.0.0.1"} {
		if strings.Contains(combined, secret) {
			t.Fatal("sensitive data escaped metadata-only boundary")
		}
	}
	entries, err := os.ReadDir(".")
	if err != nil || len(entries) != 0 {
		t.Fatal("sink created a file")
	}
	var result Result
	if json.Unmarshal(b, &result) != nil || !result.Complete || result.Bytes != int64(len(payload)) ||
		!result.Capped || result.PoolBytesPerSecond != c.ProbeRate {
		t.Fatal("discard result mismatch")
	}
}
