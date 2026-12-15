package harness

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestHarnessSharedPublicProofVector(t *testing.T) {
	raw, err := os.ReadFile(filepath.Join("..", "..", "..", "docs", "fork", "HARNESS-MANAGED-V1.fixture.json"))
	require.NoError(t, err)
	var fixture struct {
		Proof []struct {
			Method, Path, Nonce, Body, Message, Signature string
			Public                                        string `json:"public_key"`
			ID                                            string `json:"device_id"`
		} `json:"proof_vectors"`
	}
	require.NoError(t, json.Unmarshal(raw, &fixture))
	require.NotEmpty(t, fixture.Proof)
	for _, v := range fixture.Proof {
		id, pub, err := publicDeviceID(v.Public)
		require.NoError(t, err)
		require.Equal(t, v.ID, id)
		message := ProofMessage(v.Method, v.Path, v.Nonce, []byte(v.Body))
		require.Equal(t, v.Message, string(message))
		sig, err := base64.RawURLEncoding.DecodeString(v.Signature)
		require.NoError(t, err)
		require.True(t, ed25519.Verify(pub, message, sig))
	}
}
