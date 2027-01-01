package modelcheck

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
)

func TestBooksSyncSkipsUnchangedDataAndRefusedCommit(t *testing.T) {
	files := syncTestFiles(t)
	commit := strings.Repeat("b", 40)
	server := newSyncGitHub(t, commit, files)
	defer server.Close()

	books := NewBooks(library.Store{Dir: t.TempDir()}, library.Source{APIBase: server.URL, RawBase: server.URL}, nil)
	state, changed := books.Sync(context.Background(), nil, SyncState{})
	if changed || state.Commit != commit || state.Problem != "" {
		t.Fatalf("first sync = %+v, changed %v", state, changed)
	}
	if got, want := server.requests("raw"), 6; got != want {
		t.Fatalf("raw requests = %d, want %d", got, want)
	}
	current, err := books.Current()
	if err != nil {
		t.Fatal(err)
	}
	if current.Info.Commit != library.PinnedCommit {
		t.Fatalf("current commit = %s, want built-in %s", current.Info.Commit, library.PinnedCommit)
	}

	second, changed := books.Sync(context.Background(), nil, state)
	if changed || second.Commit != commit || second.Problem != "" {
		t.Fatalf("second sync = %+v, changed %v", second, changed)
	}
	if got, want := server.requests("raw"), 6; got != want {
		t.Fatalf("raw requests after cached commit = %d, want %d", got, want)
	}
}

func TestBooksSyncDoesNotRedownloadRefusedCommit(t *testing.T) {
	files := syncTestFiles(t)
	files["data/unified_bank.json"] = []byte("not a bank")
	commit := strings.Repeat("c", 40)
	server := newSyncGitHub(t, commit, files)
	defer server.Close()

	books := NewBooks(library.Store{Dir: t.TempDir()}, library.Source{APIBase: server.URL, RawBase: server.URL}, nil)
	state, changed := books.Sync(context.Background(), nil, SyncState{})
	if changed || state.Commit != commit || !strings.Contains(state.Problem, "verification failed") {
		t.Fatalf("refused sync = %+v, changed %v", state, changed)
	}
	raw := server.requests("raw")
	second, changed := books.Sync(context.Background(), nil, state)
	if changed || second.Commit != commit || second.Problem != state.Problem {
		t.Fatalf("cached refusal = %+v, changed %v", second, changed)
	}
	if got := server.requests("raw"); got != raw {
		t.Fatalf("raw requests after refusal = %d, want %d", got, raw)
	}
	current, err := books.Current()
	if err != nil {
		t.Fatal(err)
	}
	if current.Info.Commit != library.PinnedCommit {
		t.Fatalf("refused commit became current: %s", current.Info.Commit)
	}
}

func TestBooksSyncAdoptsVerifiedCommit(t *testing.T) {
	files := syncTestFiles(t)
	var bank map[string]any
	if err := json.Unmarshal(files["data/unified_bank.json"], &bank); err != nil {
		t.Fatal(err)
	}
	models, ok := bank["models"].([]any)
	if !ok || len(models) == 0 {
		t.Fatal("bank has no models")
	}
	model, ok := models[0].(map[string]any)
	if !ok {
		t.Fatal("bank model has an invalid shape")
	}
	modelID, ok := model["id"].(string)
	if !ok || modelID == "" {
		t.Fatal("bank model has no ID")
	}
	counts, ok := model["counts"].([]any)
	if !ok || len(counts) == 0 {
		t.Fatal("bank model has no counts")
	}
	oldCount, ok := counts[0].(float64)
	if !ok {
		t.Fatal("bank count has an invalid shape")
	}
	counts[0] = oldCount + 1
	bankBytes, err := json.Marshal(bank)
	if err != nil {
		t.Fatal(err)
	}
	files["data/unified_bank.json"] = bankBytes

	commit := strings.Repeat("d", 40)
	server := newSyncGitHub(t, commit, files)
	defer server.Close()

	books := NewBooks(library.Store{Dir: t.TempDir()}, library.Source{APIBase: server.URL, RawBase: server.URL}, nil)
	state, changed := books.Sync(context.Background(), nil, SyncState{})
	if !changed || state.Commit != commit || state.Problem != "" {
		t.Fatalf("adopted sync = %+v, changed %v", state, changed)
	}
	current, err := books.Current()
	if err != nil {
		t.Fatal(err)
	}
	if current.Info.Commit != commit {
		t.Fatalf("current commit = %s, want %s", current.Info.Commit, commit)
	}
	if current.Models[modelID].Counts[0] != int(oldCount)+1 {
		t.Fatalf("model count = %d, want %d", current.Models[modelID].Counts[0], int(oldCount)+1)
	}
}

type syncGitHub struct {
	server *httptest.Server
	URL    string
	commit string
	files  map[string][]byte
	mu     sync.Mutex
	counts map[string]int
}

func newSyncGitHub(t *testing.T, commit string, files map[string][]byte) *syncGitHub {
	t.Helper()
	github := &syncGitHub{commit: commit, files: files, counts: map[string]int{}}
	github.server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		github.mu.Lock()
		switch {
		case r.URL.Path == "/repos/itom123/dubias/commits/main":
			github.counts["latest"]++
		case r.URL.Path == "/repos/itom123/dubias/git/trees/"+commit:
			github.counts["tree"]++
		case strings.HasPrefix(r.URL.Path, "/itom123/dubias/"+commit+"/"):
			github.counts["raw"]++
		}
		github.mu.Unlock()

		switch {
		case r.URL.Path == "/repos/itom123/dubias/commits/main":
			if err := json.NewEncoder(w).Encode(map[string]string{"sha": commit}); err != nil {
				t.Errorf("encode latest: %v", err)
			}
		case r.URL.Path == "/repos/itom123/dubias/git/trees/"+commit:
			tree := make([]map[string]any, 0, len(files))
			for path, data := range files {
				tree = append(tree, map[string]any{"path": path, "type": "blob", "size": len(data), "sha": syncBlobHash(data)})
			}
			if err := json.NewEncoder(w).Encode(map[string]any{"tree": tree, "truncated": false}); err != nil {
				t.Errorf("encode tree: %v", err)
			}
		case strings.HasPrefix(r.URL.Path, "/itom123/dubias/"+commit+"/"):
			path := strings.TrimPrefix(r.URL.Path, "/itom123/dubias/"+commit+"/")
			data, ok := files[path]
			if !ok {
				http.NotFound(w, r)
				return
			}
			if _, err := w.Write(data); err != nil {
				t.Errorf("write %s: %v", path, err)
			}
		default:
			http.NotFound(w, r)
		}
	}))
	github.URL = github.server.URL
	return github
}

func (s *syncGitHub) Close() { s.server.Close() }

func (s *syncGitHub) requests(name string) int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.counts[name]
}

func syncTestFiles(t *testing.T) map[string][]byte {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot locate sync test")
	}
	checkout := filepath.Join(filepath.Dir(file), "..", "..", "..", "..", "..", "artifacts", "model-check-20261231", "dubias")
	if _, err := os.Stat(checkout); err != nil {
		t.Skip("dubias checkout is not available")
	}
	files := make(map[string][]byte)
	for _, name := range []string{"data/unified_bank.json", "data/shared_detector.bin", "holdout/samples.jsonl", "holdout/report/latest.json", "sdk/conformance/analyze.json", "sdk/conformance/parse.json"} {
		data, err := os.ReadFile(filepath.Join(checkout, filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		files[name] = data
	}
	return files
}

func syncBlobHash(data []byte) string {
	// GitHub defines blob identity with SHA-1.
	//nolint:gosec // SHA-1 is required by the Git blob format.
	hash := sha1.New()
	_, _ = fmt.Fprintf(hash, "blob %d\x00", len(data))
	_, _ = hash.Write(data)
	return hex.EncodeToString(hash.Sum(nil))
}
