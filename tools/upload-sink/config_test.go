package uploadsink

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPrivateConfigurationAndLoopbackOnly(t *testing.T) {
	dir := t.TempDir()
	keyPath := filepath.Join(dir, "key")
	if err := os.WriteFile(keyPath, bytes.Repeat([]byte{0x61}, 32), 0600); err != nil {
		t.Fatal(err)
	}
	f := FileConfig{Listen: "127.0.0.1:18090", Edge: "test-edge", Path: "/upload",
		MaxBytes: 8 * MiB, IdleSeconds: 120, AbsoluteSeconds: 600,
		BytesPerSecond: 2 * MiB, StateCapacity: 2048,
		BrowserSlots: 1, ProbeSlots: 1, BrowserRate: MiB, ProbeRate: MiB,
		RequestsPerHour: 6, ActivePerIdentity: 1, BusyRetrySeconds: 2,
		AllowedOrigins: []string{"https://dashboard.invalid"},
		Keys:           []FileKey{{"test-kid", "probe", "test-vantage", keyPath}}}
	configPath := filepath.Join(dir, "config.json")
	load := func() error {
		t.Helper()
		b, _ := json.Marshal(f)
		if err := os.WriteFile(configPath, b, 0600); err != nil {
			t.Fatal(err)
		}
		_, _, err := LoadFile(configPath)
		return err
	}
	if err := load(); err != nil {
		t.Fatal(err)
	}
	for _, addr := range []string{"0.0.0.0:18090", "[::]:18090", "localhost:18090", "192.0.2.1:18090"} {
		f.Listen = addr
		if load() == nil {
			t.Fatal("public or ambiguous listener accepted")
		}
	}
	f.Listen = "127.0.0.1:18090"
	f.AllowedOrigins = []string{"https://dashboard.invalid/path"}
	if load() == nil {
		t.Fatal("non-origin URL accepted")
	}
	f.AllowedOrigins = []string{"https://dashboard.invalid"}
	f.Keys = append(f.Keys, f.Keys[0])
	if load() == nil {
		t.Fatal("duplicate kid accepted")
	}
	f.Keys = f.Keys[:1]
	if runtime.GOOS != "windows" {
		os.Chmod(keyPath, 0644)
		if load() == nil {
			t.Fatal("world-readable secret accepted")
		}
		os.Chmod(keyPath, 0600)
	}
	os.WriteFile(keyPath, bytes.Repeat([]byte{0x61}, 31), 0600)
	if load() == nil {
		t.Fatal("wrong key length accepted")
	}
}
