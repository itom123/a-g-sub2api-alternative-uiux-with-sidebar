package config

import (
	"strings"
	"testing"

	"github.com/spf13/viper"
	"github.com/stretchr/testify/require"
)

func validDeviceSlotConfig() DeviceSlotConfig {
	return DeviceSlotConfig{
		DeviceID:                "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
		CCEntrypoint:            "cli",
		UserAgent:               "claude-cli/2.1.200 (external, cli)",
		StainlessLang:           "js",
		StainlessPackageVersion: "1.0.0",
		StainlessOS:             "Linux",
		StainlessArch:           "x64",
		StainlessRuntime:        "node",
		StainlessRuntimeVersion: "v22.19.0",
		StainlessTimeout:        "300",
	}
}

func TestDeviceSlotsConfigNormalizeAndValidate(t *testing.T) {
	cfg := &DeviceSlotsConfig{Slots: map[string]DeviceSlotConfig{"Example-Device": validDeviceSlotConfig()}}

	require.NoError(t, cfg.NormalizeAndValidate())
	slot, ok := cfg.Slots["example-device"]
	require.True(t, ok)
	require.Equal(t, validDeviceSlotConfig().DeviceID, slot.DeviceID)
	require.Equal(t, "0", slot.StainlessRetryCount)
	require.Equal(t, "300", slot.StainlessTimeout)
	require.Equal(t, "cli", slot.CCEntrypoint)
}

func TestDeviceSlotsConfigRejectsInvalidSlots(t *testing.T) {
	tests := []struct {
		name   string
		mutate func(*DeviceSlotConfig)
		want   string
	}{
		{name: "short device id", mutate: func(s *DeviceSlotConfig) { s.DeviceID = "abc" }, want: "device_id"},
		{name: "non hex device id", mutate: func(s *DeviceSlotConfig) { s.DeviceID = strings.Repeat("z", 64) }, want: "device_id"},
		{name: "bad entrypoint", mutate: func(s *DeviceSlotConfig) { s.CCEntrypoint = "bad entrypoint" }, want: "cc_entrypoint"},
		{name: "non claude user agent", mutate: func(s *DeviceSlotConfig) { s.UserAgent = "curl/8.0" }, want: "user_agent"},
		{name: "legacy metadata format", mutate: func(s *DeviceSlotConfig) { s.UserAgent = "claude-cli/2.1.77" }, want: "user_agent"},
		{name: "multiline user agent", mutate: func(s *DeviceSlotConfig) { s.UserAgent += "\r\nBad: value" }, want: "user_agent"},
		{name: "control character", mutate: func(s *DeviceSlotConfig) { s.StainlessOS = "bad\x00value" }, want: "stainless_os"},
		{name: "missing os", mutate: func(s *DeviceSlotConfig) { s.StainlessOS = "" }, want: "stainless_os"},
		{name: "newline timeout", mutate: func(s *DeviceSlotConfig) { s.StainlessTimeout = "300\n600" }, want: "stainless_timeout"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			slot := validDeviceSlotConfig()
			tt.mutate(&slot)
			cfg := &DeviceSlotsConfig{Slots: map[string]DeviceSlotConfig{"example-device": slot}}
			err := cfg.NormalizeAndValidate()
			require.Error(t, err)
			require.Contains(t, err.Error(), tt.want)
		})
	}
}

func TestDeviceSlotsConfigRejectsInvalidName(t *testing.T) {
	cfg := &DeviceSlotsConfig{Slots: map[string]DeviceSlotConfig{"bad name": validDeviceSlotConfig()}}
	err := cfg.NormalizeAndValidate()
	require.Error(t, err)
	require.Contains(t, err.Error(), "slot name")
}

func TestDeviceSlotsConfigUnmarshalFromViperYAML(t *testing.T) {
	const yamlConfig = `
device_slots:
  slots:
    example-device:
      device_id: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
      cc_entrypoint: "cli"
      user_agent: "claude-cli/2.1.200 (external, cli)"
      stainless_lang: "js"
      stainless_package_version: "1.0.0"
      stainless_os: "Linux"
      stainless_arch: "x64"
      stainless_runtime: "node"
      stainless_runtime_version: "v22.19.0"
      stainless_timeout: "300"
`
	v := viper.New()
	v.SetConfigType("yaml")
	require.NoError(t, v.ReadConfig(strings.NewReader(yamlConfig)))
	var cfg GatewayConfig
	require.NoError(t, v.Unmarshal(&cfg))
	require.NoError(t, cfg.DeviceSlots.NormalizeAndValidate())
	slot, ok := cfg.DeviceSlots.Slots["example-device"]
	require.True(t, ok)
	require.Equal(t, "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", slot.DeviceID)
	require.Equal(t, "300", slot.StainlessTimeout)
}
