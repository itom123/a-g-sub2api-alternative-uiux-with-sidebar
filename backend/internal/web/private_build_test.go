//go:build embed

package web

import (
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

func TestPrivateBuildAssetsNeverReachStaticOrSPAFallback(t *testing.T) {
	gin.SetMode(gin.TestMode)
	server, err := NewFrontendServer(nil)
	require.NoError(t, err)
	for _, middleware := range []gin.HandlerFunc{server.Middleware(), ServeEmbeddedFrontend()} {
		router := gin.New()
		router.Use(middleware)
		server := httptest.NewServer(router)
		for _, path := range []string{"/.vite/manifest.json", "/.vite/", "/.vite", "/x/../.vite/manifest.json", "/%2evite/manifest.json", "/.VITE/manifest.json"} {
			response, err := server.Client().Get(server.URL + path)
			require.NoError(t, err)
			body, err := io.ReadAll(response.Body)
			_ = response.Body.Close()
			require.NoError(t, err)
			require.Equal(t, http.StatusNotFound, response.StatusCode, path)
			require.Empty(t, body, path)
		}
		server.Close()
	}
}
