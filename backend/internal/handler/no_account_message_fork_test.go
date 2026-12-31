//go:build unit

package handler

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// A "No available accounts" answer tells a customer nothing about the account
// pool: the reason goes to the log only (CUSTOMIZATIONS section 40). The
// official handlers append the selection error, and each upstream version can
// add a new place that does so.
func TestForkNoAccountAnswersCarryNoPoolDetail(t *testing.T) {
	files, err := filepath.Glob("*.go")
	require.NoError(t, err)
	require.NotEmpty(t, files)
	for _, name := range files {
		if strings.HasSuffix(name, "_test.go") {
			continue
		}
		src, err := os.ReadFile(name)
		require.NoError(t, err)
		for i, line := range strings.Split(string(src), "\n") {
			if strings.Contains(line, `"No available accounts: " +`) {
				t.Errorf("%s:%d sends the selection error to the client: %s", name, i+1, strings.TrimSpace(line))
			}
		}
	}
}
