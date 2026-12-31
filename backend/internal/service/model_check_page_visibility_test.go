package service

import (
	"context"
	"encoding/json"
	"errors"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/xai"
	"github.com/stretchr/testify/require"
)

type modelCheckPageSettingRepo struct {
	values         map[string]string
	getMultipleErr error
	getValueErr    error
}

func (r *modelCheckPageSettingRepo) Get(context.Context, string) (*Setting, error) {
	panic("unexpected Get call")
}

func (r *modelCheckPageSettingRepo) GetValue(_ context.Context, key string) (string, error) {
	if r.getValueErr != nil {
		return "", r.getValueErr
	}
	value, ok := r.values[key]
	if !ok {
		return "", ErrSettingNotFound
	}
	return value, nil
}

func (r *modelCheckPageSettingRepo) Set(context.Context, string, string) error {
	panic("unexpected Set call")
}

func (r *modelCheckPageSettingRepo) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	if r.getMultipleErr != nil {
		return nil, r.getMultipleErr
	}
	out := make(map[string]string, len(keys))
	for _, key := range keys {
		if value, ok := r.values[key]; ok {
			out[key] = value
		}
	}
	return out, nil
}

func (r *modelCheckPageSettingRepo) SetMultiple(_ context.Context, values map[string]string) error {
	if r.values == nil {
		r.values = make(map[string]string, len(values))
	}
	for key, value := range values {
		r.values[key] = value
	}
	return nil
}

func (r *modelCheckPageSettingRepo) GetAll(context.Context) (map[string]string, error) {
	out := make(map[string]string, len(r.values))
	for key, value := range r.values {
		out[key] = value
	}
	return out, nil
}

func (r *modelCheckPageSettingRepo) Delete(_ context.Context, key string) error {
	delete(r.values, key)
	return nil
}

func TestModelCheckPageEnabledReadsTheStoreAndFailsClosed(t *testing.T) {
	repo := &modelCheckPageSettingRepo{values: map[string]string{}}
	service := NewSettingService(repo, &config.Config{})
	ctx := context.Background()

	require.False(t, service.ModelCheckPageEnabled(ctx))

	repo.values[SettingKeyModelCheckPageEnabled] = "true"
	require.True(t, service.ModelCheckPageEnabled(ctx))

	for _, value := range []string{"false", "TRUE", "1", "broken"} {
		repo.values[SettingKeyModelCheckPageEnabled] = value
		require.False(t, service.ModelCheckPageEnabled(ctx), "value=%q", value)
	}

	repo.values[SettingKeyModelCheckPageEnabled] = "true"
	repo.getMultipleErr = errors.New("settings unavailable")
	require.False(t, service.ModelCheckPageEnabled(ctx))
}

func TestModelCheckPageEnabledIsPersistedAndParsedAsFalseByDefault(t *testing.T) {
	// Reading settings sets the model mapping of the whole process. The next tests need it as it was.
	original := xai.RuntimeModelMappingOptions()
	t.Cleanup(func() { xai.SetRuntimeModelMappingOptions(original) })
	repo := &modelCheckPageSettingRepo{values: map[string]string{}}
	service := NewSettingService(repo, &config.Config{})
	ctx := context.Background()

	updates, err := service.buildSystemSettingsUpdates(ctx, &SystemSettings{})
	require.NoError(t, err)
	require.Equal(t, "false", updates[SettingKeyModelCheckPageEnabled])

	require.False(t, service.parseSettings(map[string]string{}).ModelCheckPageEnabled)
	require.False(t, service.parseSettings(map[string]string{
		SettingKeyModelCheckPageEnabled: "invalid",
	}).ModelCheckPageEnabled)
	require.True(t, service.parseSettings(map[string]string{
		SettingKeyModelCheckPageEnabled: "true",
	}).ModelCheckPageEnabled)

	require.NoError(t, service.InitializeDefaultSettings(ctx))
	require.Equal(t, "false", repo.values[SettingKeyModelCheckPageEnabled])
}

func TestModelCheckPageEnabledIsOmittedFromFalsePublicSettings(t *testing.T) {
	ctx := context.Background()
	for _, tc := range []struct {
		name  string
		value string
		want  bool
	}{
		{name: "missing", value: "", want: false},
		{name: "false", value: "false", want: false},
		{name: "true", value: "true", want: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			repo := &modelCheckPageSettingRepo{values: map[string]string{}}
			if tc.value != "" {
				repo.values[SettingKeyModelCheckPageEnabled] = tc.value
			}
			service := NewSettingService(repo, &config.Config{})

			public, err := service.GetPublicSettings(ctx)
			require.NoError(t, err)
			require.Equal(t, tc.want, public.ModelCheckPageEnabled)

			publicJSON, err := json.Marshal(public)
			require.NoError(t, err)
			injection, err := service.GetPublicSettingsForInjection(ctx)
			require.NoError(t, err)
			injectionJSON, err := json.Marshal(injection)
			require.NoError(t, err)

			for _, encoded := range [][]byte{publicJSON, injectionJSON} {
				var fields map[string]json.RawMessage
				require.NoError(t, json.Unmarshal(encoded, &fields))
				field, present := fields[SettingKeyModelCheckPageEnabled]
				if tc.want {
					require.True(t, present)
					require.Equal(t, "true", string(field))
				} else {
					require.False(t, present)
				}
			}
		})
	}
}
