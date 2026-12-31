package library

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDecompressHonorsDecodedSizeLimit(t *testing.T) {
	packed, err := compress(bytes.Repeat([]byte("x"), 1<<20))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := decompress(packed, 1<<10); err == nil {
		t.Fatal("decompress accepted data above its limit")
	}
}

func TestValidateCommitRejectsPathNames(t *testing.T) {
	for _, commit := range []string{"", "../abcdef", "abcdef/123456", "abcdef\\123456", strings.Repeat("g", 40)} {
		if err := validateCommit(commit); err == nil {
			t.Fatalf("validateCommit accepted %q", commit)
		}
	}
	if err := validateCommit(strings.Repeat("a", 40)); err != nil {
		t.Fatal(err)
	}
}

func TestStoreOpenFallsBackToBuiltInWhenFolderCannotBeRead(t *testing.T) {
	path := filepath.Join(t.TempDir(), "not-a-folder")
	if err := os.WriteFile(path, []byte("x"), 0o600); err != nil {
		t.Fatal(err)
	}
	current, err := (Store{Dir: path}).Open()
	if err != nil {
		t.Fatal(err)
	}
	if current.Info.Commit != PinnedCommit {
		t.Fatalf("fallback commit = %s, want %s", current.Info.Commit, PinnedCommit)
	}
}
