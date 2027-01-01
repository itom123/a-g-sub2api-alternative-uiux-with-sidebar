package library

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
	"strings"
	"testing"
)

// A checkout of dubias at PinnedCommit. The tests that need its large files are skipped without it.
var testCheckout = os.Getenv("DUBIAS_CHECKOUT")

func TestBuiltIn(t *testing.T) {
	library, err := BuiltIn()
	if err != nil {
		t.Fatal(err)
	}
	if len(library.Models) != 90 {
		t.Fatalf("models = %d, want 90", len(library.Models))
	}
	if !library.Has("gpt-6-astra") {
		t.Fatal("built-in library lacks gpt-6-astra")
	}
}

func TestVerifyCheckout(t *testing.T) {
	if _, err := os.Stat(testCheckout); err != nil {
		t.Skip("dubias checkout is not available")
	}
	read := func(name string) []byte {
		t.Helper()
		data, err := os.ReadFile(filepath.Join(testCheckout, filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	f := &Files{Commit: PinnedCommit, Bank: read("data/unified_bank.json"), Detector: read("data/shared_detector.bin"),
		Holdout: read("holdout/samples.jsonl"), HoldoutReport: read("holdout/report/latest.json"),
		Analyze: read("sdk/conformance/analyze.json"), Parse: read("sdk/conformance/parse.json")}
	current, err := BuiltIn()
	if err != nil {
		t.Fatal(err)
	}
	report, candidate := Verify(context.Background(), f, current, nil)
	if candidate == nil || !report.OK {
		t.Fatalf("verify failed: %+v", report)
	}
	if report.Info.Correct != 169 || report.Info.Complete != 180 {
		t.Fatalf("holdout = %d/%d, want 169/180", report.Info.Correct, report.Info.Complete)
	}
}

func TestSourceFetchChecksTree(t *testing.T) {
	commit := "abc123"
	contents := map[string][]byte{
		"data/unified_bank.json":       []byte("bank"),
		"data/shared_detector.bin":     []byte("detector"),
		"holdout/samples.jsonl":        []byte("samples"),
		"holdout/report/latest.json":   []byte("report"),
		"sdk/conformance/analyze.json": []byte("analyze"),
		"sdk/conformance/parse.json":   []byte("parse"),
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/repos/itom123/dubias/git/trees/"+commit {
			tree := make([]map[string]any, 0, len(contents))
			for path, data := range contents {
				tree = append(tree, map[string]any{"path": path, "type": "blob", "size": len(data), "sha": blobHash(data)})
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"tree": tree})
			return
		}
		prefix := "/itom123/dubias/" + commit + "/"
		if strings.HasPrefix(r.URL.Path, prefix) {
			data, ok := contents[strings.TrimPrefix(r.URL.Path, prefix)]
			if !ok {
				w.WriteHeader(http.StatusNotFound)
				return
			}
			_, _ = w.Write(data)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()
	fetched, err := (Source{APIBase: server.URL, RawBase: server.URL}).Fetch(context.Background(), commit)
	if err != nil {
		t.Fatal(err)
	}
	if string(fetched.Bank) != "bank" || string(fetched.Parse) != "parse" {
		t.Fatalf("unexpected fetched data: %+v", fetched)
	}

	for name, mutate := range map[string]func(map[string]any){
		"wrong hash":   func(entry map[string]any) { entry["sha"] = strings.Repeat("0", 40) },
		"wrong size":   func(entry map[string]any) { entry["size"] = 99 },
		"missing file": func(entry map[string]any) { entry["path"] = "other/file" },
	} {
		t.Run(name, func(t *testing.T) {
			mutated := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path == "/repos/itom123/dubias/git/trees/"+commit {
					tree := make([]map[string]any, 0, len(contents))
					for path, data := range contents {
						tree = append(tree, map[string]any{"path": path, "type": "blob", "size": len(data), "sha": blobHash(data)})
					}
					mutate(tree[0])
					_ = json.NewEncoder(w).Encode(map[string]any{"tree": tree})
					return
				}
				if strings.HasPrefix(r.URL.Path, "/itom123/dubias/") {
					path := strings.TrimPrefix(r.URL.Path, "/itom123/dubias/"+commit+"/")
					_, _ = w.Write(contents[path])
					return
				}
				w.WriteHeader(http.StatusNotFound)
			}))
			defer mutated.Close()
			if _, err := (Source{APIBase: mutated.URL, RawBase: mutated.URL}).Fetch(context.Background(), commit); err == nil {
				t.Fatal("Fetch accepted invalid tree metadata")
			}
		})
	}
}

func TestSourceFetchRejectsCrossHostRedirect(t *testing.T) {
	other := httptest.NewServer(http.NotFoundHandler())
	defer other.Close()
	redirect := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, other.URL, http.StatusFound)
	}))
	defer redirect.Close()
	if _, err := (Source{APIBase: redirect.URL, RawBase: redirect.URL}).Fetch(context.Background(), "abc123"); err == nil {
		t.Fatal("Fetch followed a cross-host redirect")
	}
}

func blobHash(data []byte) string {
	// GitHub defines blob identity with SHA-1.
	//nolint:gosec // SHA-1 is required by the Git blob format.
	hash := sha1.New()
	_, _ = fmt.Fprintf(hash, "blob %d\x00", len(data))
	_, _ = hash.Write(data)
	return hex.EncodeToString(hash.Sum(nil))
}

func TestStoreAdoptAndOpen(t *testing.T) {
	if _, err := os.Stat(testCheckout); err != nil {
		t.Skip("dubias checkout is not available")
	}
	read := func(name string) []byte {
		data, err := os.ReadFile(filepath.Join(testCheckout, filepath.FromSlash(name)))
		if err != nil {
			t.Fatal(err)
		}
		return data
	}
	f := &Files{Commit: PinnedCommit, Bank: read("data/unified_bank.json"), Detector: read("data/shared_detector.bin"), Holdout: read("holdout/samples.jsonl"), HoldoutReport: read("holdout/report/latest.json"), Analyze: read("sdk/conformance/analyze.json"), Parse: read("sdk/conformance/parse.json")}
	current, err := BuiltIn()
	if err != nil {
		t.Fatal(err)
	}
	report, errLibrary := Verify(context.Background(), f, current, nil)
	if errLibrary == nil || !report.OK {
		t.Fatalf("verify failed: %+v", report)
	}
	store := Store{Dir: t.TempDir()}
	if _, err := store.Adopt(f, report); err != nil {
		t.Fatal(err)
	}
	opened, err := store.Open()
	if err != nil {
		t.Fatal(err)
	}
	if opened.Info.Commit != PinnedCommit || len(opened.Models) != 90 {
		t.Fatalf("opened copy = %s/%d", opened.Info.Commit, len(opened.Models))
	}
}
