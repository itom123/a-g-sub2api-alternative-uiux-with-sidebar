//go:build unit

package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/pkg/gatewaypolicy"
	"github.com/Wei-Shaw/sub2api/internal/pkg/harnessidentity"
	"github.com/Wei-Shaw/sub2api/internal/pkg/openai_compat"
	"github.com/Wei-Shaw/sub2api/internal/pkg/tlsfingerprint"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

// This adapter cannot contact a real provider, regardless of account config,
// proxy variables, TLS paths or redirects. All successful calls are real HTTP.
type endpointLoopback struct {
	HTTPUpstream
	client *http.Client
	origin string
}

func (u *endpointLoopback) Do(r *http.Request, _ string, _ int64, _ int) (*http.Response, error) {
	if r.URL.Scheme+"://"+r.URL.Host != u.origin {
		return nil, errors.New("non-fixture endpoint blocked")
	}
	return u.client.Do(r)
}

func (u *endpointLoopback) DoWithTLS(r *http.Request, p string, id int64, n int, _ *tlsfingerprint.Profile) (*http.Response, error) {
	return u.Do(r, p, id, n)
}

func TestEndpointIsolationFinalAccountMapping(t *testing.T) {
	gin.SetMode(gin.TestMode)
	var calls atomic.Int64
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		raw, err := io.ReadAll(r.Body)
		require.NoError(t, err)
		w.Header().Set("Content-Type", "application/json")
		if strings.Contains(r.URL.Path, "/images/") {
			_, _ = io.WriteString(w, `{"created":1,"data":[{"b64_json":"c3ludGhldGljLXBuZw=="}]}`)
			return
		}
		_, _ = fmt.Fprintf(w, `{"id":"fixture-chat","object":"chat.completion","model":%q,"choices":[{"index":0,"message":{"role":"assistant","content":"normal chat"},"finish_reason":"stop"}],"usage":{"prompt_tokens":1,"completion_tokens":1,"total_tokens":2}}`, gjson.GetBytes(raw, "model").String())
	}))
	defer upstream.Close()
	client := upstream.Client()
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return errors.New("fixture redirects blocked") }
	cfg := rawChatCompletionsTestConfig()
	cfg.Security.URLAllowlist.AllowPrivateHosts = true
	svc := &OpenAIGatewayService{cfg: cfg, httpUpstream: &endpointLoopback{client: client, origin: upstream.URL}}
	for _, managed := range []bool{false, true} {
		for _, images := range []bool{false, true} {
			for _, oauth := range []bool{false, true} {
				for _, target := range []string{"gpt-image-2", "grok-imagine-image"} {
					for _, alias := range []string{"studio-picture", "studio-*", target} {
						t.Run(fmt.Sprintf("managed=%v/images=%v/oauth=%v/%s/%s", managed, images, oauth, target, alias), func(t *testing.T) {
							model := alias
							if alias == "studio-*" {
								model = "studio-wildcard"
							}
							account := rawChatCompletionsTestAccount()
							account.Credentials["base_url"] = upstream.URL
							account.Credentials["model_mapping"] = map[string]any{alias: target}
							account.Extra = map[string]any{openai_compat.ExtraKeyResponsesSupported: false}
							if oauth {
								account.Type = AccountTypeOAuth
							}
							ctx := gatewaypolicy.WithImages(context.Background(), images)
							if managed {
								ctx = harnessidentity.WithImages(ctx, "fixture-employee", "fixture-device", images)
							}
							body := []byte(fmt.Sprintf(`{"model":%q,"messages":[{"role":"user","content":"hello"}]}`, model))
							rec := httptest.NewRecorder()
							c, _ := gin.CreateTestContext(rec)
							c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewReader(body)).WithContext(ctx)
							before := calls.Load()
							result, err := svc.ForwardAsChatCompletions(ctx, c, account, body, "", "")
							require.ErrorContains(t, err, "image-only models")
							require.Nil(t, result)
							require.Equal(t, 400, rec.Code)
							require.Equal(t, before, calls.Load(), "no upstream dispatch before endpoint rejection")
						})
					}
				}
			}
		}
	}
	// Negative controls: vision/text models and normal aliases remain chat
	// capable; dual output models additionally require the granted image scope.
	for _, target := range []string{"gpt-4o", "gpt-5.4", "gemini-3.1-flash-image"} {
		for _, images := range []bool{false, true} {
			t.Run(fmt.Sprintf("normal/%s/images=%v", target, images), func(t *testing.T) {
				account := rawChatCompletionsTestAccount()
				account.Credentials["base_url"] = upstream.URL
				account.Credentials["model_mapping"] = map[string]any{"image-review-chat": target}
				account.Extra = map[string]any{openai_compat.ExtraKeyResponsesSupported: false}
				ctx := gatewaypolicy.WithImages(context.Background(), images)
				body := []byte(`{"model":"image-review-chat","messages":[{"role":"user","content":"hello"}]}`)
				rec := httptest.NewRecorder()
				c, _ := gin.CreateTestContext(rec)
				c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewReader(body)).WithContext(ctx)
				before := calls.Load()
				result, err := svc.ForwardAsChatCompletions(ctx, c, account, body, "", "")
				if target == "gemini-3.1-flash-image" && !images {
					require.Error(t, err)
					require.Nil(t, result)
					require.Equal(t, 403, rec.Code)
					require.Equal(t, before, calls.Load())
				} else {
					require.NoError(t, err)
					require.NotNil(t, result)
					require.Equal(t, before+1, calls.Load())
					require.Contains(t, rec.Body.String(), "normal chat")
				}
			})
		}
	}
	// Explicit composite images/any routes supply an already authorized target.
	// They retain normal image parsing, account mapping and one HTTP dispatch.
	for _, route := range []string{CompositeRouteEndpointImages, CompositeRouteEndpointAny} {
		t.Run("explicit_"+route, func(t *testing.T) {
			resolver := NewCompositeRouteResolver(compositeRouteRepoStub{routes: []CompositeModelRoute{{
				ID: 1, GroupID: 31, Enabled: true, MatchType: CompositeRouteMatchExact,
				Endpoint: route, PublicModel: "poster-studio", TargetPlatform: PlatformOpenAI, UpstreamModel: "gpt-image-2",
			}}})
			decision, err := resolver.Resolve(context.Background(), 31, "poster-studio", CompositeRouteEndpointImages)
			require.NoError(t, err)
			require.True(t, decision.Matched)
			account := rawChatCompletionsTestAccount()
			account.Credentials["base_url"] = upstream.URL
			body := []byte(`{"model":"poster-studio","prompt":"synthetic","n":1,"size":"1024x1024","response_format":"b64_json"}`)
			c, _ := gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/images/generations", bytes.NewReader(body))
			c.Request.Header.Set("Content-Type", "application/json")
			parsed := &OpenAIImagesRequest{Model: "poster-studio", Endpoint: openAIImagesGenerationsEndpoint, ContentType: "application/json", N: 1}
			before := calls.Load()
			result, err := svc.ForwardImages(context.Background(), c, account, body, parsed, decision.UpstreamModel)
			require.NoError(t, err)
			require.Equal(t, 1, result.ImageCount)
			require.Equal(t, before+1, calls.Load())
			chat := []byte(`{"model":"gpt-image-2","messages":[{"role":"user","content":"hello"}]}`)
			c, _ = gin.CreateTestContext(httptest.NewRecorder())
			c.Request = httptest.NewRequest(http.MethodPost, "/v1/chat/completions", bytes.NewReader(chat))
			_, err = svc.ForwardAsChatCompletions(context.Background(), c, account, chat, "", "")
			require.ErrorContains(t, err, "image-only models")
			require.Equal(t, before+1, calls.Load(), "the route cannot make its image-only target a chat model")
		})
	}
}
