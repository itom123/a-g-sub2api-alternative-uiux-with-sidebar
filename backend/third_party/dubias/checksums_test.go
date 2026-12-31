package dubias

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"testing"
)

func TestVendoredFilesMatchChecksums(t *testing.T) {
	root := packageRoot(t)
	manifest, err := os.ReadFile(filepath.Join(root, "SHA256SUMS"))
	if err != nil {
		t.Fatal(err)
	}
	expected := make(map[string]string)
	for lineNumber, line := range strings.Split(string(manifest), "\n") {
		line = strings.TrimSpace(line)
		if line == "" {
			continue
		}
		fields := strings.Fields(line)
		if len(fields) != 2 || len(fields[0]) != sha256.Size*2 {
			t.Fatalf("SHA256SUMS line %d is invalid", lineNumber+1)
		}
		if _, err := hex.DecodeString(fields[0]); err != nil {
			t.Fatalf("SHA256SUMS line %d has an invalid hash: %v", lineNumber+1, err)
		}
		if strings.Contains(fields[1], "\\") || filepath.IsAbs(filepath.FromSlash(fields[1])) {
			t.Fatalf("SHA256SUMS line %d has an invalid path", lineNumber+1)
		}
		parts := strings.Split(fields[1], "/")
		if slices.Contains(parts, "") || slices.Contains(parts, ".") || slices.Contains(parts, "..") {
			t.Fatalf("SHA256SUMS line %d has an invalid path", lineNumber+1)
		}
		path := strings.Join(parts, "/")
		if _, exists := expected[path]; exists {
			t.Fatalf("SHA256SUMS lists %s twice", path)
		}
		expected[path] = strings.ToLower(fields[0])
	}

	actual := make(map[string]struct{})
	err = filepath.WalkDir(root, func(path string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entry.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if rel == "SHA256SUMS" || rel == "checksums_test.go" {
			return nil
		}
		if entry.Type()&os.ModeSymlink != 0 || !entry.Type().IsRegular() {
			return &nonRegularFileError{path: rel}
		}
		actual[rel] = struct{}{}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for path := range expected {
		if _, exists := actual[path]; !exists {
			t.Errorf("SHA256SUMS file is missing: %s", path)
		}
	}
	for path := range actual {
		if _, exists := expected[path]; !exists {
			t.Errorf("file is missing from SHA256SUMS: %s", path)
		}
	}
	for path, want := range expected {
		file, err := os.Open(filepath.Join(root, filepath.FromSlash(path)))
		if err != nil {
			t.Error(err)
			continue
		}
		hash := sha256.New()
		_, copyErr := io.Copy(hash, file)
		closeErr := file.Close()
		if copyErr != nil {
			t.Errorf("hash %s: %v", path, copyErr)
			continue
		}
		if closeErr != nil {
			t.Errorf("close %s: %v", path, closeErr)
			continue
		}
		if got := hex.EncodeToString(hash.Sum(nil)); got != want {
			t.Errorf("checksum %s = %s, want %s", path, got, want)
		}
	}

	license, err := os.ReadFile(filepath.Join(root, "LICENSE"))
	if err != nil {
		t.Fatal(err)
	}
	for _, part := range [][]byte{
		[]byte("MIT License"),
		[]byte("Permission is hereby granted, free of charge, to any person obtaining a copy"),
		[]byte("The above copyright notice and this permission notice shall be included"),
		[]byte("THE SOFTWARE IS PROVIDED \"AS IS\""),
	} {
		if !bytes.Contains(license, part) {
			t.Errorf("LICENSE does not contain %q", part)
		}
	}
}

type nonRegularFileError struct{ path string }

func (e *nonRegularFileError) Error() string { return "non-regular vendored file: " + e.path }

func packageRoot(t *testing.T) string {
	t.Helper()
	_, file, _, ok := runtime.Caller(0)
	if !ok {
		t.Fatal("cannot locate package")
	}
	return filepath.Dir(file)
}
