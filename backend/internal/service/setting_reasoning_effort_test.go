package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestGlobalReasoningEffortSettingsPersistence(t *testing.T) {
	ctx := context.Background()
	repo := &panelRateLimitSettingRepo{values: map[string]string{}}
	s := NewSettingService(repo, nil)
	initial, err := s.GetGlobalReasoningEffortSettings(ctx)
	require.NoError(t, err)
	require.False(t, initial.Enabled)
	require.Empty(t, initial.Mappings)
	value := GlobalReasoningEffortSettings{Enabled: true, Mappings: []ReasoningEffortMapping{
		{From: " NONE ", To: " LOW ", Model: "gpt-6", MatchType: "prefix"},
		{From: "none", To: "high", Model: "gpt-6.2-sol", MatchType: "exact"},
	}}
	saved, err := s.SetGlobalReasoningEffortSettings(ctx, value)
	require.NoError(t, err)
	require.Equal(t, "none", saved.Mappings[0].From)
	require.Equal(t, "low", saved.Mappings[0].To)
	saved.Mappings[0].To = "max"
	loaded, err := s.GetGlobalReasoningEffortSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, "low", loaded.Mappings[0].To, "callers cannot mutate cached policy")
	require.Equal(t, 1, repo.getValueCalls, "cached requests do not read storage")
	fresh, err := NewSettingService(repo, nil).GetGlobalReasoningEffortSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, loaded, fresh, "saved order survives a new service")
	_, err = s.SetGlobalReasoningEffortSettings(ctx, GlobalReasoningEffortSettings{Enabled: true, Mappings: []ReasoningEffortMapping{{From: "none", To: "bogus"}}})
	require.Error(t, err)
	after, err := s.GetGlobalReasoningEffortSettings(ctx)
	require.NoError(t, err)
	require.Equal(t, loaded, after, "invalid updates cannot replace valid policy")
	_, err = s.SetGlobalReasoningEffortSettings(ctx, GlobalReasoningEffortSettings{Enabled: false})
	require.NoError(t, err)
	disabled, err := s.GetGlobalReasoningEffortSettings(ctx)
	require.NoError(t, err)
	require.False(t, disabled.Enabled, "a successful save invalidates the old snapshot immediately")
}

func TestGlobalReasoningEffortCorruptSettingsDoNotBypassPolicy(t *testing.T) {
	for _, raw := range []string{`{`, `{"enabled":true,"mappings":[{"from":"none","to":"bogus"}]}`} {
		s := NewSettingService(&panelRateLimitSettingRepo{values: map[string]string{SettingKeyGlobalReasoningEffort: raw}}, nil)
		_, err := s.GetGlobalReasoningEffortSettings(context.Background())
		require.Error(t, err)
	}
}

func TestGlobalReasoningEffortOrderAndGroupExceptions(t *testing.T) {
	global := &GlobalReasoningEffortSettings{Enabled: true, Mappings: []ReasoningEffortMapping{
		{From: "none", To: "low", Model: "gpt-6", MatchType: "prefix"},
		{From: "none", To: "high", Model: "gpt-6.2-sol", MatchType: "exact"},
		{From: "low", To: "max"},
	}}
	ctx := WithGlobalReasoningEffortSettings(context.Background(), global)
	global.Mappings[0].To = "max"
	for _, test := range []struct {
		name, body, max, overLimit, want string
		group                            []ReasoningEffortMapping
		deny                             bool
	}{
		{name: "ordered prefix before later exact and no chaining", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"none"}}`, want: "low"},
		{name: "group exception before global", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"none"}}`, group: []ReasoningEffortMapping{{From: "none", To: "medium"}}, want: "medium"},
		{name: "identity exception blocks fallback", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"low"}}`, group: []ReasoningEffortMapping{{From: "low", To: "low"}}, want: "low"},
		{name: "group deny before fallback", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"none"}}`, group: []ReasoningEffortMapping{{From: "none", To: "deny"}}, deny: true},
		{name: "global respects ceiling", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"low"}}`, max: "high", want: "high"},
		{name: "global respects deny ceiling", body: `{"model":"gpt-6.2-sol","reasoning":{"effort":"low"}}`, max: "high", overLimit: "deny", deny: true},
		{name: "unmatched supported none stays unchanged", body: `{"model":"gpt-5.1","reasoning":{"effort":"none"}}`, want: "none"},
		{name: "omitted effort unchanged", body: `{"model":"gpt-6.2-sol"}`, want: ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			mappings := InheritGlobalReasoningEffortMappings(ctx, test.group)
			body, _, err := ApplyReasoningEffortPolicy([]byte(test.body), test.max, mappings, test.overLimit)
			if test.deny {
				require.True(t, IsReasoningEffortPolicyDenied(err))
				return
			}
			require.NoError(t, err)
			require.Equal(t, test.want, gjson.GetBytes(body, "reasoning.effort").String())
			encoded, err := json.Marshal(mappings)
			require.NoError(t, err)
			require.NotContains(t, string(encoded), "Global")
		})
	}
	global.Enabled = false
	disabled := WithGlobalReasoningEffortSettings(context.Background(), global)
	require.Empty(t, InheritGlobalReasoningEffortMappings(disabled, nil))
}

func TestGlobalReasoningEffortMessagesAndWebSocket(t *testing.T) {
	ctx := WithGlobalReasoningEffortSettings(context.Background(), &GlobalReasoningEffortSettings{Enabled: true, Mappings: []ReasoningEffortMapping{{From: "none", To: "low", Model: "gpt-6", MatchType: "prefix"}}})
	mappings := InheritGlobalReasoningEffortMappings(ctx, nil)
	raw := []byte(`{"model":"client-alias","output_config":{"effort":"none"}}`)
	ctx = WithOpenAIReasoningEffortPolicyForMessages(ctx, raw, "", mappings, "")
	require.NoError(t, validateGPT61RawEffortWithPolicy(ctx, raw, "gpt-6.2-sol"), "raw validation previews policy against the resolved model")
	require.Equal(t, "none", gjson.GetBytes(raw, "output_config.effort").String(), "preview cannot mutate the inbound body")
	converted := []byte(`{"model":"gpt-6.2-sol","reasoning":{"effort":"none"}}`)
	result, changed, err := ApplyOpenAIReasoningEffortPolicyFromContext(ctx, converted)
	require.NoError(t, err)
	require.True(t, changed)
	require.Equal(t, "low", gjson.GetBytes(result, "reasoning.effort").String())
	frame, err := applyOpenAIWSReasoningEffortPolicy([]byte(`{"model":"gpt-6.2-sol","input":[{"type":"configuration_update","reasoning":{"effort":"high"}},{"type":"configuration_update","reasoning":{"effort":"none"}}]}`), &OpenAIWSIngressHooks{ReasoningEffortMappings: mappings})
	require.NoError(t, err)
	require.Equal(t, "high", gjson.GetBytes(frame, "input.0.reasoning.effort").String())
	require.Equal(t, "low", gjson.GetBytes(frame, "input.1.reasoning.effort").String())
	frame, err = applyOpenAIWSReasoningEffortPolicyForModel([]byte(`{"type":"response.create","reasoning":{"effort":"none"}}`), &OpenAIWSIngressHooks{ReasoningEffortMappings: mappings}, "gpt-6.2-sol")
	require.NoError(t, err)
	require.Equal(t, "low", gjson.GetBytes(frame, "reasoning.effort").String())
	require.False(t, gjson.GetBytes(frame, "model").Exists(), "policy matching must not add omitted model fields")
	ctx = WithOpenAIReasoningEffortPolicy(ctx, "", []ReasoningEffortMapping{{From: "none", To: "deny"}}, "")
	var denied *ReasoningEffortMappingDeniedError
	require.True(t, errors.As(validateGPT61RawEffortWithPolicy(ctx, raw, "gpt-6.2-sol"), &denied))
}
