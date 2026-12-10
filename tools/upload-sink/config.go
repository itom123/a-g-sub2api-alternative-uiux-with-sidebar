package uploadsink

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/url"
	"os"
	"runtime"
	"strconv"
	"time"
)

type FileConfig struct {
	Listen            string    `json:"listen"`
	Edge              string    `json:"edge"`
	Path              string    `json:"path"`
	MaxBytes          int64     `json:"max_bytes"`
	IdleSeconds       int       `json:"idle_seconds"`
	AbsoluteSeconds   int       `json:"absolute_seconds"`
	BytesPerSecond    int64     `json:"bytes_per_second"`
	BrowserSlots      int       `json:"browser_slots"`
	ProbeSlots        int       `json:"probe_slots"`
	BrowserRate       int64     `json:"browser_bytes_per_second"`
	ProbeRate         int64     `json:"probe_bytes_per_second"`
	RequestsPerHour   int       `json:"requests_per_hour"`
	ActivePerIdentity int       `json:"max_active_per_identity"`
	BusyRetrySeconds  int       `json:"busy_retry_seconds"`
	StateCapacity     int       `json:"state_capacity"`
	AllowedOrigins    []string  `json:"allowed_origins"`
	Keys              []FileKey `json:"keys"`
}

type FileKey struct {
	ID         string `json:"id"`
	Audience   string `json:"audience"`
	Subject    string `json:"subject"`
	SecretFile string `json:"secret_file"`
}

func validOrigin(s string) bool {
	u, err := url.Parse(s)
	return err == nil && u.Scheme == "https" && u.Host != "" && u.Hostname() != "" &&
		u.User == nil && u.Path == "" && u.RawQuery == "" && u.Fragment == "" &&
		u.String() == s && u.Opaque == ""
}

// LoadFile reads bounded configuration and private key files. Errors are static
// so callers cannot accidentally log paths or secret-bearing parser input.
func LoadFile(path string) (FileConfig, Config, error) {
	var f FileConfig
	var c Config
	bad := errors.New("invalid sink configuration")
	h, err := os.Open(path)
	if err != nil {
		return f, c, bad
	}
	defer h.Close()
	d := json.NewDecoder(io.LimitReader(h, 65537))
	d.DisallowUnknownFields()
	if d.Decode(&f) != nil || d.Decode(new(any)) != io.EOF {
		return f, c, bad
	}
	if st, err := h.Stat(); err != nil || st.Size() > 65536 {
		return f, c, bad
	}
	host, port, err := net.SplitHostPort(f.Listen)
	p, pe := strconv.Atoi(port)
	ip := net.ParseIP(host)
	if err != nil || pe != nil || p < 1 || p > 65535 || ip == nil || !ip.IsLoopback() || len(f.Keys) > 16 {
		return f, c, bad
	}
	c = Config{Edge: f.Edge, Path: f.Path, MaxBytes: f.MaxBytes,
		IdleTimeout:     time.Duration(f.IdleSeconds) * time.Second,
		AbsoluteTimeout: time.Duration(f.AbsoluteSeconds) * time.Second,
		BytesPerSecond:  f.BytesPerSecond, StateCapacity: f.StateCapacity,
		BrowserSlots: f.BrowserSlots, ProbeSlots: f.ProbeSlots,
		BrowserRate: f.BrowserRate, ProbeRate: f.ProbeRate,
		RequestsPerHour: f.RequestsPerHour, ActivePerIdentity: f.ActivePerIdentity,
		BusyRetrySeconds: f.BusyRetrySeconds,
		AllowedOrigins:   f.AllowedOrigins, Keys: make(map[string]Key)}
	for _, fk := range f.Keys {
		if _, exists := c.Keys[fk.ID]; exists {
			return f, Config{}, bad
		}
		k, err := os.Open(fk.SecretFile)
		if err != nil {
			return f, Config{}, bad
		}
		st, se := k.Stat()
		secret, re := io.ReadAll(io.LimitReader(k, 65))
		k.Close()
		if se != nil || re != nil || !st.Mode().IsRegular() || len(secret) != 32 ||
			(runtime.GOOS != "windows" && st.Mode().Perm()&0077 != 0) {
			return f, Config{}, bad
		}
		c.Keys[fk.ID] = Key{secret, fk.Audience, fk.Subject}
	}
	if _, err := New(c); err != nil {
		return f, Config{}, bad
	}
	return f, c, nil
}
