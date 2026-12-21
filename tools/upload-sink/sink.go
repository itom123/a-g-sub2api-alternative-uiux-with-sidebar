package uploadsink

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

const MiB = int64(1024 * 1024)

type Config struct {
	Edge              string
	Path              string
	MaxBytes          int64
	IdleTimeout       time.Duration
	AbsoluteTimeout   time.Duration
	BytesPerSecond    int64 // Aggregate ceiling; pool rates sum to at most this.
	BrowserSlots      int
	ProbeSlots        int
	BrowserRate       int64
	ProbeRate         int64
	RequestsPerHour   int
	ActivePerIdentity int
	BusyRetrySeconds  int
	StateCapacity     int
	AllowedOrigins    []string
	Keys              map[string]Key
	Observe           func(Result) // Metadata only, called synchronously.
}

// Histogram records elapsed time spent inside Body.Read, not intentional pacing.
// It is an endpoint observation, not proof of the location of a network stall.
type Histogram struct {
	UpperBoundsMS []int64  `json:"upper_bounds_ms"`
	Counts        []uint64 `json:"counts"` // Final bucket is above the last bound.
}

func newHistogram() Histogram {
	return Histogram{[]int64{1, 10, 100, 1000, 10000, 60000, 120000}, make([]uint64, 8)}
}

func (h *Histogram) add(d time.Duration) {
	for i, n := range h.UpperBoundsMS {
		if d <= time.Duration(n)*time.Millisecond {
			h.Counts[i]++
			return
		}
	}
	h.Counts[len(h.Counts)-1]++
}

type Result struct {
	Version            int       `json:"v"`
	Edge               string    `json:"edge"`
	Code               string    `json:"code"`
	Complete           bool      `json:"complete"`
	Bytes              int64     `json:"bytes"`
	ElapsedMS          int64     `json:"elapsed_ms"`
	PacingMS           int64     `json:"pacing_ms"`
	Capped             bool      `json:"capped"`
	PoolBytesPerSecond int64     `json:"pool_bytes_per_second"`
	ReadWait           Histogram `json:"read_wait_histogram"`
}

type quota struct {
	starts []time.Time
	count  int
	active int
}

func (q *quota) prune(now time.Time) {
	i := 0
	for i < q.count && now.Sub(q.starts[i]) >= time.Hour {
		i++
	}
	copy(q.starts[:], q.starts[i:q.count])
	q.count -= i
}

// Pools reserve distinct slots: probes cannot consume browser slots or vice versa.
// A persistent virtual clock also prevents fresh tokens/connections bypassing
// pacing. The two configured pool rates cannot exceed the aggregate ceiling.
type pool struct {
	active int
	slots  int
	rate   int64
	next   time.Time
}

type Sink struct {
	c       Config
	mu      sync.Mutex
	quotas  map[string]*quota
	pools   map[string]*pool
	origins map[string]bool
}

func New(c Config) (*Sink, error) {
	if !identifier.MatchString(c.Edge) || c.Path == "" || !strings.HasPrefix(c.Path, "/") ||
		strings.ContainsAny(c.Path, "?#") || c.Path == "/healthz" ||
		c.MaxBytes < 1 || c.MaxBytes > 8*MiB || c.IdleTimeout <= 0 || c.IdleTimeout > 120*time.Second ||
		c.AbsoluteTimeout < c.IdleTimeout || c.AbsoluteTimeout > 600*time.Second ||
		c.BytesPerSecond < 2 || c.BytesPerSecond > 2*MiB || c.StateCapacity < 4 || c.StateCapacity > 8192 || len(c.Keys) == 0 {
		return nil, errors.New("invalid sink limits")
	}
	if c.BrowserSlots < 1 || c.BrowserSlots > 16 || c.ProbeSlots < 1 || c.ProbeSlots > 16 || c.BrowserSlots+c.ProbeSlots > 16 ||
		c.BrowserRate < 1 || c.BrowserRate > c.BytesPerSecond || c.ProbeRate < 1 || c.ProbeRate > c.BytesPerSecond || c.BrowserRate+c.ProbeRate > c.BytesPerSecond ||
		c.RequestsPerHour < 1 || c.RequestsPerHour > 120 || c.ActivePerIdentity < 1 ||
		c.ActivePerIdentity > 16 || c.BusyRetrySeconds < 1 || c.BusyRetrySeconds > 60 {
		return nil, errors.New("invalid pool limits")
	}
	for id, k := range c.Keys {
		if !identifier.MatchString(id) || len(k.Secret) < 32 ||
			(k.Audience != "browser" && k.Audience != "probe") ||
			(k.Audience == "probe" && !identifier.MatchString(k.Subject)) ||
			(k.Audience == "browser" && k.Subject != "") {
			return nil, errors.New("invalid signing key metadata")
		}
	}
	s := &Sink{c: c, quotas: make(map[string]*quota), pools: map[string]*pool{
		"browser": {slots: c.BrowserSlots, rate: c.BrowserRate},
		"probe":   {slots: c.ProbeSlots, rate: c.ProbeRate},
	}, origins: make(map[string]bool)}
	for _, o := range c.AllowedOrigins {
		if !validOrigin(o) {
			return nil, errors.New("invalid browser origin")
		}
		s.origins[o] = true
	}
	return s, nil
}

func digest(s string) string {
	h := sha256.Sum256([]byte(s))
	return hex.EncodeToString(h[:])
}

func (s *Sink) admit(c Claims, token string, now time.Time) (func(), string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, q := range s.quotas {
		q.prune(now)
		if q.active == 0 && q.count == 0 {
			delete(s.quotas, k)
		}
	}
	ids := []string{"t:" + digest(token), "s:" + digest(c.Audience+":"+c.Subject)}
	missing := 0
	for _, id := range ids {
		if s.quotas[id] == nil {
			missing++
		}
	}
	if len(s.quotas)+missing > s.c.StateCapacity {
		return nil, "state_capacity"
	}
	for _, id := range ids {
		q := s.quotas[id]
		if q == nil {
			continue
		}
		// Subject quota prevents unlimited token renewal bypassing the hourly cap.
		if q.count >= c.MaxRequests || q.count >= s.c.RequestsPerHour {
			return nil, "hourly_limit"
		}
		if q.active >= s.c.ActivePerIdentity {
			return nil, "token_busy"
		}
	}
	p := s.pools[c.Audience]
	if p.active >= p.slots {
		return nil, "pool_busy"
	}
	p.active++
	for _, id := range ids {
		q := s.quotas[id]
		if q == nil {
			q = &quota{starts: make([]time.Time, s.c.RequestsPerHour)}
			s.quotas[id] = q
		}
		q.starts[q.count] = now
		q.count++
		q.active++
	}
	return func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		p.active--
		for _, id := range ids {
			s.quotas[id].active--
		}
	}, ""
}

func (s *Sink) pace(ctx context.Context, audience string, n int) (time.Duration, error) {
	start := time.Now()
	s.mu.Lock()
	p := s.pools[audience]
	if p.next.Before(start) {
		p.next = start
	}
	p.next = p.next.Add(time.Duration(int64(n) * int64(time.Second) / p.rate))
	due := p.next
	s.mu.Unlock()
	t := time.NewTimer(time.Until(due))
	defer t.Stop()
	select {
	case <-ctx.Done():
		return time.Since(start), ctx.Err()
	case <-t.C:
		return time.Since(start), nil
	}
}

func (s *Sink) cors(w http.ResponseWriter, origin string) {
	w.Header().Set("Access-Control-Allow-Origin", origin)
	w.Header().Set("Access-Control-Expose-Headers", "Retry-After")
	w.Header().Set("Vary", "Origin")
}

func (s *Sink) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	origins := r.Header.Values("Origin")
	origin := r.Header.Get("Origin")
	// Known dashboard origins can inspect early authentication/transport errors.
	// A verified probe audience below still gets no browser CORS permission.
	if len(origins) == 1 && s.origins[origin] {
		s.cors(w, origin)
	}
	// Prevent net/http's automatic request draining before an early response.
	// Body ownership stays with net/http; this service never forwards a request.
	if r.ProtoMajor == 1 {
		if http.NewResponseController(w).EnableFullDuplex() != nil {
			w.Header().Set("Connection", "close")
			s.reply(w, r, 503, "transport_unsupported")
			return
		}
	}
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.URL.Path == "/healthz" && r.URL.RawQuery == "" && r.Method == http.MethodGet {
		s.reply(w, r, 200, "healthy")
		return
	}
	if r.URL.Path != s.c.Path || r.URL.RawQuery != "" {
		s.reply(w, r, 404, "not_found")
		return
	}
	if len(origins) > 1 {
		s.reply(w, r, 403, "origin_denied")
		return
	}
	if r.Method == http.MethodOptions {
		if !s.origins[origin] || r.Header.Get("Access-Control-Request-Method") != "POST" {
			s.reply(w, r, 403, "origin_denied")
			return
		}
		for _, h := range strings.Split(r.Header.Get("Access-Control-Request-Headers"), ",") {
			h = strings.ToLower(strings.TrimSpace(h))
			if h != "" && h != "authorization" && h != "content-type" {
				s.reply(w, r, 403, "header_denied")
				return
			}
		}
		s.cors(w, origin)
		w.Header().Set("Access-Control-Allow-Methods", "POST")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
		w.Header().Set("Access-Control-Max-Age", "60")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST, OPTIONS")
		s.reply(w, r, 405, "method_denied")
		return
	}
	auth := r.Header.Values("Authorization")
	if len(auth) != 1 || !strings.HasPrefix(auth[0], "Bearer ") {
		s.reply(w, r, 401, "token_denied")
		return
	}
	token := strings.TrimPrefix(auth[0], "Bearer ")
	c, err := verify(token, s.c.Edge, s.c.Keys, time.Now(), s.c.MaxBytes, s.c.RequestsPerHour)
	if err != nil {
		s.reply(w, r, 401, "token_denied")
		return
	}
	if (c.Audience == "browser" && !s.origins[origin]) || (c.Audience == "probe" && origin != "") {
		w.Header().Del("Access-Control-Allow-Origin")
		w.Header().Del("Access-Control-Expose-Headers")
		s.reply(w, r, 403, "origin_denied")
		return
	}
	if c.Audience == "browser" {
		s.cors(w, origin)
	}
	if r.Header.Get("Content-Type") != "application/octet-stream" ||
		(r.Header.Get("Content-Encoding") != "" && r.Header.Get("Content-Encoding") != "identity") {
		s.reply(w, r, 415, "encoding_denied")
		return
	}
	if r.ContentLength > c.MaxBytes {
		s.reply(w, r, 413, "size_limit")
		return
	}
	if r.ContentLength == 0 {
		s.reply(w, r, 400, "empty_body")
		return
	}
	release, code := s.admit(c, token, time.Now())
	if release == nil {
		retry := s.c.BusyRetrySeconds
		status := 429
		if code == "state_capacity" {
			status = 503
			retry = 30
		} else if code == "hourly_limit" {
			retry = 3600
		}
		w.Header().Set("Retry-After", strconv.Itoa(retry))
		s.reply(w, r, status, code)
		return
	}
	defer release()
	s.consume(w, r, c)
}

func (s *Sink) consume(w http.ResponseWriter, r *http.Request, c Claims) {
	start := time.Now()
	end := start.Add(s.c.AbsoluteTimeout)
	ctx, cancel := context.WithDeadline(r.Context(), end)
	defer cancel()
	rc := http.NewResponseController(w)
	result := Result{Version: 1, Edge: s.c.Edge, ReadWait: newHistogram(),
		Capped: true, PoolBytesPerSecond: s.pools[c.Audience].rate}
	status := 200
	code := "complete"
	buf := make([]byte, 32*1024)
	var pacing time.Duration
	idleEnd := start.Add(s.c.IdleTimeout)
	for {
		if !time.Now().Before(end) {
			status, code = 408, "absolute_timeout"
			break
		}
		next := len(buf)
		if remaining := c.MaxBytes + 1 - result.Bytes; int64(next) > remaining {
			next = int(remaining)
		}
		if r.ContentLength >= 0 {
			if remaining := r.ContentLength - result.Bytes; remaining == 0 {
				break
			} else if int64(next) > remaining {
				next = int(remaining)
			}
		}
		waited, err := s.pace(ctx, c.Audience, next)
		pacing += waited
		// Deliberate sink backpressure is reported separately and does not
		// consume the receive-idle budget. Only received bytes reset it.
		idleEnd = idleEnd.Add(waited)
		if err != nil {
			status, code = 408, "absolute_timeout"
			break
		}
		deadline := idleEnd
		if deadline.After(end) {
			deadline = end
		}
		if rc.SetReadDeadline(deadline) != nil {
			status, code = 503, "deadline_unsupported"
			break
		}
		before := time.Now()
		n, readErr := r.Body.Read(buf[:next])
		result.ReadWait.add(time.Since(before))
		result.Bytes += int64(n)
		if n > 0 {
			idleEnd = time.Now().Add(s.c.IdleTimeout)
		}
		if !time.Now().Before(end) {
			status, code = 408, "absolute_timeout"
			break
		}
		if result.Bytes > c.MaxBytes {
			status, code = 413, "size_limit"
			break
		}
		if readErr == io.EOF {
			if (r.ContentLength >= 0 && result.Bytes != r.ContentLength) || result.Bytes == 0 {
				status, code = 400, "incomplete_body"
			}
			break
		}
		if readErr != nil {
			status, code = 400, "incomplete_body"
			var ne net.Error
			if errors.As(readErr, &ne) && ne.Timeout() {
				status, code = 408, "idle_timeout"
				if !time.Now().Before(end) {
					code = "absolute_timeout"
				}
			}
			break
		}
	}
	_ = rc.SetReadDeadline(time.Time{})
	result.Code = code
	result.Complete = status == 200
	result.ElapsedMS = time.Since(start).Milliseconds()
	result.PacingMS = pacing.Milliseconds()
	if s.c.Observe != nil {
		s.c.Observe(result)
	}
	if status != 200 && r.ProtoMajor == 1 {
		w.Header().Set("Connection", "close")
	}
	w.Header().Set("Content-Type", "application/json")
	_ = rc.SetWriteDeadline(time.Now().Add(5 * time.Second))
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(result)
}

func (s *Sink) reply(w http.ResponseWriter, r *http.Request, status int, code string) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(5 * time.Second))
	if status >= 400 && r.ProtoMajor == 1 {
		w.Header().Set("Connection", "close")
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(struct {
		Version int    `json:"v"`
		Code    string `json:"code"`
	}{1, code})
}
