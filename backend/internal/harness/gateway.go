package harness

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/pkg/gatewaypolicy"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func ManagedPathAllowed(method, path string) bool {
	return method == http.MethodGet && path == "/v1/models" || method == http.MethodPost && (path == "/v1/chat/completions" || path == "/v1/images/generations")
}

func imageRequestValid(body []byte) bool {
	var in struct {
		Model   string `json:"model"`
		Prompt  string `json:"prompt"`
		N       int    `json:"n"`
		Size    string `json:"size"`
		Format  string `json:"response_format"`
		Quality string `json:"quality,omitempty"`
	}
	if decode(body, &in) != nil || in.Model == "" || len(in.Model) > 255 || strings.ContainsAny(in.Model, "\x00\r\n\t ") || in.N != 1 || in.Format != "b64_json" || strings.TrimSpace(in.Prompt) == "" || strings.ContainsRune(in.Prompt, 0) || utf8.RuneCountInString(in.Prompt) > 4000 {
		return false
	}
	if in.Quality != "" && in.Quality != "auto" && in.Quality != "low" && in.Quality != "medium" && in.Quality != "high" {
		return false
	}
	return in.Size == "1024x1024" || in.Size == "1536x1024" || in.Size == "1024x1536"
}

// Report only this employee's own configured limits. Upstream, owner and
// provider errors continue through the existing private response boundary.
func allowanceExhausted(key *service.APIKey) bool {
	return key.IsQuotaExhausted() ||
		(key.RateLimit5h > 0 && key.EffectiveUsage5h() >= key.RateLimit5h) ||
		(key.RateLimit1d > 0 && key.EffectiveUsage1d() >= key.RateLimit1d) ||
		(key.RateLimit7d > 0 && key.EffectiveUsage7d() >= key.RateLimit7d)
}

func (b *Broker) Gateway(auth middleware.APIKeyAuthMiddleware) middleware.APIKeyAuthMiddleware {
	return func(c *gin.Context) {
		token := bearer(c)
		managed := strings.HasPrefix(token, "hga1.") || strings.HasPrefix(token, "hgd1.") || strings.HasPrefix(token, "hgr1.")
		if !managed {
			auth(c)
			return
		}
		if c.FullPath() == "/v1/models" {
			c.Header("Cache-Control", "private, no-store")
		}
		if !b.Enabled() {
			fail(c, Unavailable)
			return
		}
		if !ManagedPathAllowed(c.Request.Method, c.FullPath()) || c.Request.URL.RawQuery != "" {
			fail(c, Denied)
			return
		}
		if c.GetHeader("X-Api-Key") != "" || c.GetHeader("X-Goog-Api-Key") != "" || c.GetHeader("Content-Encoding") != "" {
			fail(c, Invalid)
			return
		}
		var body []byte
		var err error
		if c.Request.Body != nil {
			body, err = io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<20))
		}
		if err != nil {
			fail(c, Invalid)
			return
		}
		if c.Request.Method == http.MethodGet && len(body) != 0 {
			fail(c, Invalid)
			return
		}
		c.Request.Body = io.NopCloser(bytes.NewReader(body))
		d, e, key, err := b.access(c.Request.Context(), c.Request, body, token)
		if err != nil {
			fail(c, err)
			return
		}
		if c.Request.Method == http.MethodPost {
			if allowanceExhausted(key) {
				fail(c, LimitReached)
				return
			}
			if c.ContentType() != "application/json" || !json.Valid(body) {
				fail(c, Invalid)
				return
			}
			if c.FullPath() == "/v1/images/generations" {
				if !e.Images || !key.Group.AllowImageGeneration || !imageRequestValid(body) {
					fail(c, Denied)
					return
				}
			} else if !e.Images && managedImageIntent(c.FullPath(), body) {
				fail(c, Denied)
				return
			}
		}
		original := c.GetHeader("Authorization")
		ctx := harnessidentity.WithImages(c.Request.Context(), e.ID, d.ID, e.Images)
		ctx = harnessidentity.WithDeviceKey(ctx, d.Generation, e.KeyID)
		c.Request = c.Request.WithContext(gatewaypolicy.WithImages(ctx, e.Images))
		c.Request.Header.Set("Authorization", "Bearer "+key.Key)
		c.Request.Header.Del("X-Harness-Nonce")
		c.Request.Header.Del("X-Harness-Signature")
		c.Request.Header.Del("X-Harness-Device")
		writer := newPrivacyWriter(c)
		if c.FullPath() == "/v1/models" {
			writer.catalog = &service.DesktopCatalogScope{
				UserID: e.OwnerID, KeyID: e.KeyID, GroupID: e.GroupID, Platform: key.Group.Platform,
				EmployeeID: e.ID, DeviceID: d.ID, Expires: d.accessEnd,
			}
			writer.catalog.LimitExpiry(key.ExpiresAt)
			c.Set(service.DesktopCatalogScopeKey, writer.catalog)
		}
		var requestModel struct {
			Model string `json:"model"`
		}
		_ = json.Unmarshal(body, &requestModel)
		writer.model = requestModel.Model
		c.Writer = writer
		defer func() { writer.finish(); c.Request.Header.Set("Authorization", original) }()
		auth(c)
	}
}

func managedImageIntent(path string, body []byte) bool {
	var in struct {
		Model string `json:"model"`
	}
	_ = json.Unmarshal(body, &in)
	return service.IsImageGenerationIntent(path, in.Model, body) || service.GeminiImageGenerationDenied(&service.Group{Platform: service.PlatformComposite}, body, in.Model)
}
