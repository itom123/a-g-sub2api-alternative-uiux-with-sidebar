package service

import (
	"fmt"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/config"
)

// resolveDeviceSlot returns the fixed identity bound to an Anthropic OAuth/SetupToken
// account through account.extra.device_slot. A nil slot means legacy account-level
// fingerprint behavior. An explicit binding that cannot be resolved is an error so the
// request never silently falls back to a different device identity.
func (s *GatewayService) resolveDeviceSlot(account *Account) (*config.DeviceSlotConfig, *Fingerprint, error) {
	if s == nil || s.cfg == nil || account == nil || !account.IsOAuth() {
		return nil, nil, nil
	}
	name := deviceSlotName(account)
	if name == "" {
		return nil, nil, nil
	}
	slot, ok := s.cfg.Gateway.DeviceSlots.Slots[name]
	if !ok {
		return nil, nil, fmt.Errorf("account %d references unknown device slot %q", account.ID, name)
	}
	return &slot, fingerprintFromDeviceSlot(slot), nil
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
