package handler

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDesktopPinnedImagesRequireScopeAndPreserveChatMetadata(t *testing.T) {
	raw := []byte(`{"object":"list","data":[{"id":"chat","reasoning_efforts":["low","high"],"context_window":200000},{"id":"gpt-image-1"},{"id":"picture-alias","supports_image_generation":true}]}`)
	for _, allowed := range [][]string{nil, {"gpt-image-1"}} {
		body, err := desktopPinnedCatalogue(raw, allowed)
		require.NoError(t, err)
		var list struct{ Data []map[string]any }
		require.NoError(t, json.Unmarshal(body, &list))
		require.Len(t, list.Data, 1+len(allowed))
		require.Equal(t, "chat", list.Data[0]["id"])
		require.Equal(t, []any{"low", "high"}, list.Data[0]["reasoning_efforts"])
		if len(allowed) > 0 {
			require.Equal(t, true, list.Data[1]["supports_image_generation"])
			require.Equal(t, []any{"/v1/images/generations"}, list.Data[1]["supported_endpoints"])
			require.Equal(t, []any{"image"}, list.Data[1]["output_modalities"])
		}
	}
}
