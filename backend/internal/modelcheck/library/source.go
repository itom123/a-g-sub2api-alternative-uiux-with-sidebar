package library

import (
	"context"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const maxFetchFile = 64 << 20

const (
	maxTreeResponse = 8 << 20
	requestTimeout  = 30 * time.Second
	fetchTimeout    = 2 * time.Minute
)

type Files struct {
	Commit        string
	Bank          []byte
	Detector      []byte
	Holdout       []byte
	HoldoutReport []byte
	Analyze       []byte
	Parse         []byte
}

type Source struct {
	Client  *http.Client
	APIBase string
	RawBase string
	Repo    string
}

func (s Source) defaults() Source {
	if s.Client == nil {
		s.Client = &http.Client{}
	}
	if s.APIBase == "" {
		s.APIBase = "https://api.github.com"
	}
	if s.RawBase == "" {
		s.RawBase = "https://raw.githubusercontent.com"
	}
	if s.Repo == "" {
		s.Repo = "itom123/dubias"
	}
	return s
}

func (s Source) get(ctx context.Context, address string) ([]byte, error) {
	return s.getLimit(ctx, address, maxFetchFile)
}

func (s Source) getLimit(ctx context.Context, address string, limit int64) ([]byte, error) {
	if limit <= 0 {
		return nil, errors.New("response limit is invalid")
	}
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, address, nil)
	if err != nil {
		return nil, err
	}
	client := *s.Client
	client.CheckRedirect = func(next *http.Request, previous []*http.Request) error {
		if len(previous) == 0 || next.URL.Host == previous[0].URL.Host {
			return nil
		}
		return errors.New("redirect to another host")
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return nil, fmt.Errorf("HTTP %d", resp.StatusCode)
	}
	if resp.ContentLength > limit {
		return nil, fmt.Errorf("response exceeds %d bytes", limit)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, fmt.Errorf("response exceeds %d bytes", limit)
	}
	return data, nil
}

func (s Source) Latest(ctx context.Context) (string, error) {
	s = s.defaults()
	data, err := s.getLimit(ctx, strings.TrimRight(s.APIBase, "/")+"/repos/"+s.Repo+"/commits/main", 1<<20)
	if err != nil {
		return "", err
	}
	var response struct {
		SHA string `json:"sha"`
	}
	if err := json.Unmarshal(data, &response); err != nil {
		return "", err
	}
	if response.SHA == "" {
		return "", errors.New("GitHub response has no commit SHA")
	}
	if err := validateCommit(response.SHA); err != nil {
		return "", fmt.Errorf("GitHub response has invalid commit SHA: %w", err)
	}
	return response.SHA, nil
}

type treeEntry struct {
	Path string `json:"path"`
	Type string `json:"type"`
	SHA  string `json:"sha"`
	Size *int64 `json:"size"`
}

func gitBlobSHA(data []byte) string {
	// GitHub defines blob identity with SHA-1.
	//nolint:gosec // SHA-1 is required by the Git blob format.
	hash := sha1.New()
	_, _ = io.WriteString(hash, "blob "+strconv.Itoa(len(data))+"\x00")
	_, _ = hash.Write(data)
	return hex.EncodeToString(hash.Sum(nil))
}

func (s Source) Fetch(ctx context.Context, commit string) (*Files, error) {
	s = s.defaults()
	if err := validateCommit(commit); err != nil {
		return nil, err
	}
	ctx, cancel := context.WithTimeout(ctx, fetchTimeout)
	defer cancel()
	treeURL := strings.TrimRight(s.APIBase, "/") + "/repos/" + s.Repo + "/git/trees/" + url.PathEscape(commit) + "?recursive=1"
	treeBytes, err := s.getLimit(ctx, treeURL, maxTreeResponse)
	if err != nil {
		return nil, err
	}
	var tree struct {
		Tree      []treeEntry `json:"tree"`
		Truncated bool        `json:"truncated"`
	}
	if err := json.Unmarshal(treeBytes, &tree); err != nil {
		return nil, err
	}
	if tree.Truncated {
		return nil, errors.New("GitHub tree is truncated")
	}
	paths := []string{"data/unified_bank.json", "data/shared_detector.bin", "holdout/samples.jsonl", "holdout/report/latest.json", "sdk/conformance/analyze.json", "sdk/conformance/parse.json"}
	wanted := make(map[string]bool, len(paths))
	for _, path := range paths {
		wanted[path] = true
	}
	entries := make(map[string]treeEntry, len(paths))
	for _, entry := range tree.Tree {
		if !wanted[entry.Path] {
			continue
		}
		if entry.Type != "blob" {
			return nil, fmt.Errorf("tree entry %s is not a blob", entry.Path)
		}
		if _, exists := entries[entry.Path]; exists {
			return nil, fmt.Errorf("tree contains duplicate %s", entry.Path)
		}
		entries[entry.Path] = entry
	}
	for _, path := range paths {
		if _, ok := entries[path]; !ok {
			return nil, fmt.Errorf("tree is missing %s", path)
		}
	}
	out := &Files{Commit: commit}
	for _, path := range paths {
		data, fetchErr := s.get(ctx, strings.TrimRight(s.RawBase, "/")+"/"+s.Repo+"/"+commit+"/"+path)
		if fetchErr != nil {
			return nil, fmt.Errorf("fetch %s: %w", path, fetchErr)
		}
		entry := entries[path]
		if entry.Size == nil || *entry.Size < 0 || *entry.Size != int64(len(data)) {
			return nil, fmt.Errorf("size mismatch for %s", path)
		}
		if gitBlobSHA(data) != entry.SHA {
			return nil, fmt.Errorf("blob hash mismatch for %s", path)
		}
		switch path {
		case paths[0]:
			out.Bank = data
		case paths[1]:
			out.Detector = data
		case paths[2]:
			out.Holdout = data
		case paths[3]:
			out.HoldoutReport = data
		case paths[4]:
			out.Analyze = data
		case paths[5]:
			out.Parse = data
		}
	}
	return out, nil
}

func validateCommit(commit string) error {
	if len(commit) < 6 || len(commit) > 64 || strings.Trim(commit, "0123456789abcdefABCDEF") != "" {
		return errors.New("commit is not a safe SHA")
	}
	return nil
}
