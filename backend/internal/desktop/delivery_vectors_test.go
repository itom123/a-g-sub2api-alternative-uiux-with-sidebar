package desktop

import (
	"encoding/json"
	"github.com/stretchr/testify/require"
	"os"
	"path/filepath"
	"testing"
)

func TestDeliveryFrozenVectors(t *testing.T) {
	file := filepath.Join("..", "..", "..", "..", "protocol", "DESKTOP-DELIVERY-V1.fixture.json")
	raw, err := os.ReadFile(file)
	require.NoError(t, err)
	var fixture struct {
		Inputs struct {
			Secret      string `json:"delivery_secret"`
			GrantID     string `json:"grant_id"`
			ReceiptHash string `json:"receipt_secret_digest"`
		} `json:"inputs"`
		Derivation []struct {
			Purpose string `json:"purpose"`
			GroupID int64  `json:"group_id"`
			Nonce   string `json:"nonce"`
			Token   string `json:"token"`
			Digest  string `json:"token_digest"`
		} `json:"derivation"`
	}
	require.NoError(t, json.Unmarshal(raw, &fixture))
	require.Equal(t, fixture.Inputs.ReceiptHash, digest(fixture.Inputs.Secret))
	for _, v := range fixture.Derivation {
		actual, err := deliveryNonce(fixture.Inputs.Secret, fixture.Inputs.GrantID, v.Purpose, v.GroupID)
		require.NoError(t, err)
		require.Equal(t, v.Nonce, actual)
		require.Equal(t, v.Digest, digest(v.Token))
	}
}
