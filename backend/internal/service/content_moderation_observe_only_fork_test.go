//go:build unit

package service

import (
	"context"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"
)

// The owner's content audit only observes. With these stored settings no
// upstream refusal of any kind may close a customer account, however many
// arrive. Official versions from v0.2.33 on count OpenAI safety refusals and
// model refusals toward the automatic ban by default, so each upstream merge
// must keep this test green.
const forkObserveOnlyModerationConfig = `{
	"enabled": true,
	"mode": "observe",
	"all_groups": true,
	"model_filter": {"type": "all", "models": []},
	"auto_ban_enabled": false,
	"ban_threshold": 10,
	"violation_window_hours": 720,
	"email_on_hit": false,
	"cyber_policy_exclude_from_ban_count": true
}`

func forkObserveOnlyRefusalActions() []string {
	return []string{
		ContentModerationActionCyberPolicy,
		ContentModerationActionClaudeSafeguard,
		ContentModerationActionOpenAISafety,
	}
}

func TestForkObserveOnlyConfigNeverBansOnUpstreamRefusals(t *testing.T) {
	for _, action := range forkObserveOnlyRefusalActions() {
		t.Run(action, func(t *testing.T) {
			repo := &banCountArgsTestRepo{}
			users := &contentModerationTestUserRepo{user: &User{ID: 7, Email: "u@example.com", Role: RoleUser, Status: StatusActive}}
			svc := NewContentModerationService(
				&contentModerationTestSettingRepo{values: map[string]string{
					SettingKeyRiskControlEnabled:      "true",
					SettingKeyContentModerationConfig: forkObserveOnlyModerationConfig,
				}},
				repo, nil, nil, users, nil, nil, nil,
			)
			t.Cleanup(svc.Stop)

			// Three times the ban threshold.
			for i := 0; i < 30; i++ {
				svc.RecordCyberPolicyEvent(context.Background(), CyberPolicyRecordInput{
					UserID:          7,
					UserEmail:       "u@example.com",
					Model:           "gpt-5",
					Endpoint:        "/v1/responses",
					Action:          action,
					UpstreamMessage: fmt.Sprintf("refused %d", i),
					UpstreamStatus:  400,
				})
			}

			require.Empty(t, users.updated, "an observe-only audit must not change a user")
			require.Equal(t, StatusActive, users.user.Status)
			require.Empty(t, repo.snapshotCountCalls(), "refusals are not counted toward a ban")
			logs := repo.snapshotLogs()
			require.Len(t, logs, 30, "each refusal is still recorded")
			for _, log := range logs {
				require.False(t, log.AutoBanned)
				require.Equal(t, action, log.Action)
			}
		})
	}
}

// The switch "automatic ban" alone is enough: with it off, a counted refusal
// still closes no account.
func TestForkAutoBanOffNeverBansEvenWhenRefusalsCount(t *testing.T) {
	for _, action := range forkObserveOnlyRefusalActions() {
		t.Run(action, func(t *testing.T) {
			repo := &banCountArgsTestRepo{}
			users := &contentModerationTestUserRepo{user: &User{ID: 7, Email: "u@example.com", Role: RoleUser, Status: StatusActive}}
			svc := NewContentModerationService(
				&contentModerationTestSettingRepo{values: map[string]string{
					SettingKeyRiskControlEnabled:      "true",
					SettingKeyContentModerationConfig: `{"enabled":true,"mode":"observe","all_groups":true,"auto_ban_enabled":false,"ban_threshold":10,"violation_window_hours":720,"cyber_policy_exclude_from_ban_count":false}`,
				}},
				repo, nil, nil, users, nil, nil, nil,
			)
			t.Cleanup(svc.Stop)

			for i := 0; i < 30; i++ {
				svc.RecordCyberPolicyEvent(context.Background(), CyberPolicyRecordInput{
					UserID:          7,
					UserEmail:       "u@example.com",
					Model:           "gpt-5",
					Endpoint:        "/v1/responses",
					Action:          action,
					UpstreamMessage: fmt.Sprintf("refused %d", i),
					UpstreamStatus:  400,
				})
			}

			require.Empty(t, users.updated)
			require.Equal(t, StatusActive, users.user.Status)
			for _, log := range repo.snapshotLogs() {
				require.False(t, log.AutoBanned)
			}
		})
	}
}

// The official path for OpenAI safety refusals and model refusals (counted
// toward the ban by default from v0.2.33 on).
func TestForkObserveOnlyConfigNeverBansOnOpenAISafetyRefusals(t *testing.T) {
	configs := map[string]string{
		"live settings":              forkObserveOnlyModerationConfig,
		"refusals count, ban is off": `{"enabled":true,"mode":"observe","all_groups":true,"auto_ban_enabled":false,"ban_threshold":10,"violation_window_hours":720,"cyber_policy_exclude_from_ban_count":false}`,
	}
	for name, config := range configs {
		for _, code := range []string{"refusal", "content_filter", "content_policy_violation"} {
			t.Run(name+"/"+code, func(t *testing.T) {
				repo := &banCountArgsTestRepo{}
				users := &contentModerationTestUserRepo{user: &User{ID: 7, Email: "u@example.com", Role: RoleUser, Status: StatusActive}}
				svc := NewContentModerationService(
					&contentModerationTestSettingRepo{values: map[string]string{
						SettingKeyRiskControlEnabled:      "true",
						SettingKeyContentModerationConfig: config,
					}},
					repo, nil, nil, users, nil, nil, nil,
				)
				t.Cleanup(svc.Stop)

				for i := 0; i < 30; i++ {
					svc.RecordOpenAISafetyEvent(context.Background(), OpenAISafetyRecordInput{
						UserID:          7,
						UserEmail:       "u@example.com",
						Model:           "gpt-5",
						Endpoint:        "/v1/chat/completions",
						UpstreamStatus:  200,
						UpstreamCode:    code,
						UpstreamMessage: fmt.Sprintf("refused %d", i),
					})
				}

				require.Empty(t, users.updated, "an observe-only audit must not change a user")
				require.Equal(t, StatusActive, users.user.Status)
				logs := repo.snapshotLogs()
				require.Len(t, logs, 30, "each refusal is still recorded")
				for _, log := range logs {
					require.False(t, log.AutoBanned)
				}
			})
		}
	}
}
