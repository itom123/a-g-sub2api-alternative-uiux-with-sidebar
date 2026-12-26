package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

const (
	exampleDeviceID = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
	exampleOldID    = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	exampleSession  = "11111111-2222-4333-8444-555555555555"
)

func exampleSlotConfig() config.DeviceSlotConfig {
	return config.DeviceSlotConfig{
		DeviceID:                exampleDeviceID,
		CCEntrypoint:            "cli",
		UserAgent:               "claude-cli/2.1.200 (external, cli)",
		StainlessLang:           "js",
		StainlessPackageVersion: "1.0.0",
		StainlessOS:             "Linux",
		StainlessArch:           "x64",
		StainlessRuntime:        "node",
		StainlessRuntimeVersion: "v22.19.0",
		StainlessRetryCount:     "0",
		StainlessTimeout:        "300",
	}
}

func deviceSlotTestConfig() *config.Config {
	return &config.Config{
		Gateway: config.GatewayConfig{
			MaxLineSize: defaultMaxLineSize,
			DeviceSlots: config.DeviceSlotsConfig{
				Slots: map[string]config.DeviceSlotConfig{"example-device": exampleSlotConfig()},
			},
		},
	}
}

func deviceSlotTestRequest(t *testing.T) (*gin.Context, []byte) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	rec := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(rec)
	c.Request = httptest.NewRequest(http.MethodPost, "/v1/messages", nil)
	body := []byte(`{
		"model":"claude-haiku-4-5",
		"metadata":{"user_id":"{\"device_id\":\"` + exampleOldID + `\",\"account_uuid\":\"old-account\",\"session_id\":\"` + exampleSession + `\",\"cc_entrypoint\":\"cli\"}"},
		"system":[{"type":"text","text":"x-anthropic-billing-header: cc_version=2.1.100.abc; cc_entrypoint=cli;"}],
		"messages":[{"role":"user","content":"hi"}]
	}`)
	return c, body
}

func requireExampleSlotHeaders(t *testing.T, req *http.Request) {
	t.Helper()
	require.Equal(t, "claude-cli/2.1.200 (external, cli)", getHeaderRaw(req.Header, "User-Agent"))
	require.Equal(t, "Linux", getHeaderRaw(req.Header, "X-Stainless-OS"))
	require.Equal(t, "x64", getHeaderRaw(req.Header, "X-Stainless-Arch"))
	require.Equal(t, "1.0.0", getHeaderRaw(req.Header, "X-Stainless-Package-Version"))
	require.Equal(t, "node", getHeaderRaw(req.Header, "X-Stainless-Runtime"))
	require.Equal(t, "v22.19.0", getHeaderRaw(req.Header, "X-Stainless-Runtime-Version"))
	require.Equal(t, "300", getHeaderRaw(req.Header, "X-Stainless-Timeout"))
	require.Equal(t, "0", getHeaderRaw(req.Header, "X-Stainless-Retry-Count"))
}

func requireExampleSlotMetadata(t *testing.T, wireBody []byte) {
	t.Helper()
	raw := gjson.GetBytes(wireBody, "metadata.user_id").String()
	parsed := ParseMetadataUserID(raw)
	require.NotNil(t, parsed)
	require.Equal(t, exampleDeviceID, parsed.DeviceID)
	require.Equal(t, "acct-uuid", parsed.AccountUUID)
	require.Equal(t, "cli", parsed.Entrypoint)
	require.NotEqual(t, exampleSession, parsed.SessionID)
	require.Contains(t, string(wireBody), "cc_version=2.1.200.")
	require.NotContains(t, string(wireBody), "cc_version=2.1.100")
}

func TestBuildUpstreamRequestUsesDeviceSlotIdentity(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid": "acct-uuid",
			"device_slot":  "EXAMPLE-DEVICE",
		},
	}

	req, wireBody, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.NoError(t, err)
	requireExampleSlotHeaders(t, req)
	requireExampleSlotMetadata(t, wireBody)
}

func TestBuildUpstreamRequestDeviceSlotSurvivesMimicHeaderForce(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid": "acct-uuid",
			"device_slot":  "example-device",
		},
	}

	req, wireBody, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, true)
	require.NoError(t, err)
	requireExampleSlotHeaders(t, req)
	requireExampleSlotMetadata(t, wireBody)
}

func TestDeviceSlotIdentityIgnoresGlobalForwardingSwitches(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	svc.settingService = NewSettingService(&gatewayTTLSettingRepo{data: map[string]string{
		SettingKeyEnableFingerprintUnification: "false",
		SettingKeyEnableMetadataPassthrough:    "true",
	}}, svc.cfg)
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid": "acct-uuid",
			"device_slot":  "example-device",
		},
	}

	req, wireBody, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.NoError(t, err)
	requireExampleSlotHeaders(t, req)
	requireExampleSlotMetadata(t, wireBody)
}

func TestBuildCountTokensRequestUsesDeviceSlotIdentity(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid": "acct-uuid",
			"device_slot":  "example-device",
		},
	}

	req, wireBody, err := svc.buildCountTokensRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", true)
	require.NoError(t, err)
	requireExampleSlotHeaders(t, req)
	requireExampleSlotMetadata(t, wireBody)
}

func TestBuildUpstreamRequestRejectsUnknownDeviceSlot(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid": "acct-uuid",
			"device_slot":  "missing-slot",
		},
	}

	_, _, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.Error(t, err)
	require.Contains(t, err.Error(), `unknown device slot "missing-slot"`)
}

func TestBuildUpstreamRequestRejectsDeviceSlotWithoutAccountUUID(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{ID: 42, Platform: PlatformAnthropic, Type: AccountTypeOAuth, Extra: map[string]any{"device_slot": "example-device"}}

	_, _, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.Error(t, err)
	require.Contains(t, err.Error(), "without account_uuid")
}

func TestBuildUpstreamRequestRejectsMalformedDeviceSlotMetadata(t *testing.T) {
	c, _ := deviceSlotTestRequest(t)
	body := []byte(`{"model":"claude-haiku-4-5","metadata":{"user_id":"not-valid"},"messages":[{"role":"user","content":"hi"}]}`)
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&identityCacheStub{})}
	account := &Account{ID: 42, Platform: PlatformAnthropic, Type: AccountTypeOAuth, Extra: map[string]any{"account_uuid": "acct-uuid", "device_slot": "example-device"}}

	_, _, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.Error(t, err)
	require.Contains(t, err.Error(), "valid metadata.user_id")
}

func TestDeviceSlotDoesNotApplyToForeignOAuthPlatform(t *testing.T) {
	account := &Account{ID: 42, Platform: PlatformOpenAI, Type: AccountTypeOAuth, Extra: map[string]any{"account_uuid": "acct-uuid", "device_slot": "example-device"}}
	svc := &GatewayService{cfg: deviceSlotTestConfig()}

	slot, fp, err := svc.resolveDeviceSlot(account)
	require.NoError(t, err)
	require.Nil(t, slot)
	require.Nil(t, fp)
}

func TestBuildOAuthMetadataUserIDSlotOverridesClaudeUserID(t *testing.T) {
	svc := &GatewayService{cfg: deviceSlotTestConfig()}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra: map[string]any{
			"account_uuid":   "acct-uuid",
			"claude_user_id": "legacy-user-id",
			"device_slot":    "example-device",
		},
	}
	parsed, err := ParseGatewayRequest(NewRequestBodyRef([]byte(`{"model":"claude-haiku-4-5","messages":[{"role":"user","content":"hello"}]}`)), PlatformAnthropic)
	require.NoError(t, err)

	raw := svc.buildOAuthMetadataUserID(parsed, account, &Fingerprint{ClientID: "cached-client", UserAgent: "claude-cli/2.1.100 (external, cli)"})
	got := ParseMetadataUserID(raw)
	require.NotNil(t, got)
	require.Equal(t, exampleDeviceID, got.DeviceID)
	require.Equal(t, "acct-uuid", got.AccountUUID)
	require.Equal(t, "cli", got.Entrypoint)
}

type fingerprintReturningCache struct {
	fp *Fingerprint
}

func (s *fingerprintReturningCache) GetFingerprint(_ context.Context, _ int64) (*Fingerprint, error) {
	return s.fp, nil
}
func (s *fingerprintReturningCache) SetFingerprint(_ context.Context, _ int64, _ *Fingerprint) error {
	return nil
}
func (s *fingerprintReturningCache) GetMaskedSessionID(_ context.Context, _ int64) (string, error) {
	return "", nil
}
func (s *fingerprintReturningCache) SetMaskedSessionID(_ context.Context, _ int64, _ string) error {
	return nil
}

func TestBuildUpstreamRequestWithoutDeviceSlotKeepsLegacyFingerprint(t *testing.T) {
	c, body := deviceSlotTestRequest(t)
	cached := &Fingerprint{
		ClientID:                "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
		UserAgent:               defaultFingerprint().UserAgent,
		StainlessLang:           "js",
		StainlessPackageVersion: "0.94.0",
		StainlessOS:             "Linux",
		StainlessArch:           "arm64",
		StainlessRuntime:        "node",
		StainlessRuntimeVersion: "v24.3.0",
	}
	svc := &GatewayService{cfg: deviceSlotTestConfig(), identityService: NewIdentityService(&fingerprintReturningCache{fp: cached})}
	account := &Account{
		ID:       42,
		Platform: PlatformAnthropic,
		Type:     AccountTypeOAuth,
		Extra:    map[string]any{"account_uuid": "acct-uuid"},
	}

	req, wireBody, err := svc.buildUpstreamRequest(context.Background(), c, account, body, "oauth-token", "oauth", "claude-haiku-4-5", false, false)
	require.NoError(t, err)
	require.Equal(t, cached.UserAgent, getHeaderRaw(req.Header, "User-Agent"))
	got := ParseMetadataUserID(gjson.GetBytes(wireBody, "metadata.user_id").String())
	require.NotNil(t, got)
	require.Equal(t, cached.ClientID, got.DeviceID)
	require.Equal(t, "", got.Entrypoint)
	require.NotContains(t, string(wireBody), exampleDeviceID)
}
