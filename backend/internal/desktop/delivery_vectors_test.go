package desktop

import (
	"encoding/base64"
	"testing"

	"github.com/stretchr/testify/require"
)

// Frozen synthetic delivery-v1 vectors. Generate the public byte sequences in
// place so a standalone service checkout only needs the expected digests.
func TestDeliveryFrozenVectors(t *testing.T) {
	var seed, id [32]byte
	for i := range seed {
		seed[i], id[i] = byte(i), byte(i+32)
	}
	secret := base64.RawURLEncoding.EncodeToString(seed[:])
	grantID := base64.RawURLEncoding.EncodeToString(id[:])
	require.Equal(t, "6oZqdX5MOLq_qBJ8vppAnT4fk6AP8UiP9zX8-Rev_9A", digest(secret))
	for _, v := range []struct {
		purpose, prefix string
		group           int64
		want            string
	}{
		{"access", accessPrefix, 31, "ixv1ONyHmnurIisxZP4Q9lwocVvYexgC8f29W_6olQo"},
		{"refresh", refreshPrefix, 31, "8LisMvAXXaXqAm-dQUxXj0Q6QOCSGZk89O4rjHeilh4"},
		{"wallet", accessPrefix, 7, "hMr1DuK1unLrux_MLLWTVWlLx63Xeei_vEsNcYK2zPo"},
	} {
		actual := deliveryProof(secret, grantID, v.purpose, v.prefix, v.group)
		require.Equal(t, v.want, digest(actual), v.purpose)
	}
}
