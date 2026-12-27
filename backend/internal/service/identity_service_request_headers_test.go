package service

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/claude"
	"github.com/stretchr/testify/require"
)

// jsonIdentityCache keeps fingerprints as JSON, the way Redis does.
type jsonIdentityCache struct {
	identityCacheStub
	stored []byte
}

func (c *jsonIdentityCache) GetFingerprint(context.Context, int64) (*Fingerprint, error) {
	if c.stored == nil {
		return nil, errors.New("no fingerprint")
	}
	var fp Fingerprint
	return &fp, json.Unmarshal(c.stored, &fp)
}

func (c *jsonIdentityCache) SetFingerprint(_ context.Context, _ int64, fp *Fingerprint) (err error) {
	c.stored, err = json.Marshal(fp)
	return err
}

// Customers share an account, so one customer's retry count and timeout must never
// be saved with it and sent for the others. An account without a device slot passes
// on each request's own two values, or the built-in defaults when the client sent none.
func TestAccountWithoutDeviceSlotKeepsEachRequestsOwnRetryAndTimeout(t *testing.T) {
	steps := []struct{ name, userAgent, retry, timeout string }{
		{"creates the fingerprint", "claude-cli/2.1.900 (external, cli)", "0", "600"},
		{"same version, other values", "claude-cli/2.1.900 (external, cli)", "3", "60"},
		{"newer version updates the fingerprint", "claude-cli/2.1.901 (external, cli)", "5", "45"},
		{"older version after the update", "claude-cli/2.1.900 (external, cli)", "1", "900"},
		{"client sends neither", "claude-cli/2.1.901 (external, cli)", "", ""},
	}
	account := &Account{ID: 42, Platform: PlatformAnthropic, Type: AccountTypeOAuth, Extra: map[string]any{"account_uuid": "acct-uuid"}}
	builders := map[string]func(*GatewayService, *testing.T, http.Header) *http.Request{
		"messages": func(svc *GatewayService, t *testing.T, headers http.Header) *http.Request {
			c, body := deviceSlotTestRequest(t)
			c.Request.Header = headers
			req, _, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
			require.NoError(t, err)
			return req
		},
		"count_tokens": func(svc *GatewayService, t *testing.T, headers http.Header) *http.Request {
			c, body := deviceSlotTestRequest(t)
			c.Request.Header = headers
			req, _, err := svc.buildCountTokensRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false)
			require.NoError(t, err)
			return req
		},
	}
	for name, build := range builders {
		t.Run(name, func(t *testing.T) {
			cache := &jsonIdentityCache{}
			svc := &GatewayService{cfg: &config.Config{}, identityService: NewIdentityService(cache)}
			for _, step := range steps {
				headers := http.Header{"User-Agent": {step.userAgent}}
				if step.retry != "" {
					headers.Set("X-Stainless-Retry-Count", step.retry)
					headers.Set("X-Stainless-Timeout", step.timeout)
				}
				req := build(svc, t, headers)
				defaults := claude.DefaultHeaders()
				require.Equal(t, cmp.Or(step.retry, defaults["X-Stainless-Retry-Count"]), getHeaderRaw(req.Header, "X-Stainless-Retry-Count"), step.name)
				require.Equal(t, cmp.Or(step.timeout, defaults["X-Stainless-Timeout"]), getHeaderRaw(req.Header, "X-Stainless-Timeout"), step.name)

				var stored Fingerprint
				require.NoError(t, json.Unmarshal(cache.stored, &stored))
				require.Empty(t, stored.StainlessRetryCount, step.name)
				require.Empty(t, stored.StainlessTimeout, step.name)
			}
		})
	}
}
