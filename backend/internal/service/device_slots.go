package service

import (
	"context"
	"fmt"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/tidwall/gjson"
)

// resolveDeviceSlot returns the fixed identity bound to an Anthropic OAuth/SetupToken
// account through account.extra.device_slot. A nil slot means legacy account-level
// fingerprint behavior. An explicit binding that cannot be resolved is an error so the
// request never silently falls back to a different device identity.
func (s *GatewayService) resolveDeviceSlot(account *Account) (*config.DeviceSlotConfig, *Fingerprint, error) {
	slot, err := lookupDeviceSlot(s.cfg, account)
	if slot == nil || err != nil {
		return nil, nil, err
	}
	return slot, fingerprintFromDeviceSlot(*slot), nil
}

func lookupDeviceSlot(cfg *config.Config, account *Account) (*config.DeviceSlotConfig, error) {
	if account == nil || !account.IsAnthropicOAuthOrSetupToken() {
		return nil, nil
	}
	if raw := account.Extra["device_slot"]; raw != nil {
		if _, ok := raw.(string); !ok {
			return nil, fmt.Errorf("device_slot must be a string")
		}
	}
	name := deviceSlotName(account)
	if name == "" {
		return nil, nil
	}
	if cfg == nil {
		return nil, fmt.Errorf("device slot configuration is unavailable")
	}
	slot, ok := cfg.Gateway.DeviceSlots.Slots[name]
	if !ok {
		return nil, fmt.Errorf("unknown device slot")
	}
	if strings.TrimSpace(account.GetExtraString("account_uuid")) == "" {
		return nil, fmt.Errorf("cannot bind a device slot without account_uuid")
	}
	return &slot, nil
}

func validateDeviceSlotBinding(cfg *config.Config, platform, accountType string, extra map[string]any) error {
	if extra["device_slot"] == nil {
		return nil
	}
	account := &Account{Platform: platform, Type: accountType, Extra: extra}
	if _, err := lookupDeviceSlot(cfg, account); err != nil {
		return infraerrors.BadRequest("INVALID_DEVICE_SLOT", err.Error())
	}
	return nil
}

// Messages requires a complete slot identity. The count_tokens schema omits
// metadata, so only rewrite a user ID if the caller already included one.
func (s *GatewayService) rewriteDeviceSlotMetadata(ctx context.Context, account *Account, body []byte, fp *Fingerprint, entrypoint string, requireUserID bool) ([]byte, error) {
	if s.identityService == nil {
		return nil, fmt.Errorf("device slot identity service is unavailable")
	}
	metadata := gjson.GetBytes(body, "metadata")
	if metadata.Exists() && metadata.Type != gjson.Null && !metadata.IsObject() {
		return nil, fmt.Errorf("device slot requires a metadata object")
	}
	value := metadata.Get("user_id")
	if !value.Exists() || value.Type == gjson.Null || value.String() == "" {
		if !requireUserID {
			return body, nil
		}
		id := s.buildOAuthMetadataUserIDFromBody(ctx, account, fp, body)
		var changed bool
		if body, changed = ensureClaudeOAuthMetadataUserID(body, id); !changed {
			return nil, fmt.Errorf("cannot insert device slot metadata")
		}
	} else if value.Type != gjson.String || ParseMetadataUserID(value.String()) == nil {
		return nil, fmt.Errorf("device slot requires a valid metadata.user_id")
	}
	accountUUID := strings.TrimSpace(account.GetExtraString("account_uuid"))
	updated, err := s.identityService.RewriteUserIDWithMaskingAndEntrypoint(ctx, body, account, accountUUID, fp.ClientID, fp.UserAgent, entrypoint)
	if err != nil {
		return nil, err
	}
	id := ParseMetadataUserID(gjson.GetBytes(updated, "metadata.user_id").String())
	if id == nil || id.DeviceID != fp.ClientID || id.AccountUUID != accountUUID || id.Entrypoint != entrypoint {
		return nil, fmt.Errorf("cannot apply device slot identity")
	}
	return updated, nil
}

func deviceSlotName(account *Account) string {
	if account == nil {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(account.GetExtraString("device_slot")))
}

func fingerprintFromDeviceSlot(slot config.DeviceSlotConfig) *Fingerprint {
	return &Fingerprint{
		ClientID:                strings.ToLower(strings.TrimSpace(slot.DeviceID)),
		UserAgent:               strings.TrimSpace(slot.UserAgent),
		StainlessLang:           strings.TrimSpace(slot.StainlessLang),
		StainlessPackageVersion: strings.TrimSpace(slot.StainlessPackageVersion),
		StainlessOS:             strings.TrimSpace(slot.StainlessOS),
		StainlessArch:           strings.TrimSpace(slot.StainlessArch),
		StainlessRuntime:        strings.TrimSpace(slot.StainlessRuntime),
		StainlessRuntimeVersion: strings.TrimSpace(slot.StainlessRuntimeVersion),
		StainlessRetryCount:     strings.TrimSpace(slot.StainlessRetryCount),
		StainlessTimeout:        strings.TrimSpace(slot.StainlessTimeout),
	}
}

// metadataFingerprintForAccount returns the identity used when synthesizing
// metadata.user_id for mimic and fallback paths. Slots always win over the cached
// account fingerprint.
func (s *GatewayService) metadataFingerprintForAccount(account *Account, fp *Fingerprint) (*Fingerprint, string) {
	slot, slotFP, err := s.resolveDeviceSlot(account)
	if err == nil && slot != nil {
		return slotFP, slot.CCEntrypoint
	}
	return fp, ""
}
