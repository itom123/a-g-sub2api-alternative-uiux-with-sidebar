//go:build unit

package service

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// refusalNoticeTestRepo counts the stored rows the way the SQL does.
type refusalNoticeTestRepo struct {
	contentModerationTestRepo
}

func (r *refusalNoticeTestRepo) CreateLog(_ context.Context, log *ContentModerationLog) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	log.ID = int64(len(r.logs) + 1)
	r.logs = append(r.logs, *log)
	return nil
}

func (r *refusalNoticeTestRepo) UpdateLogEmailSent(_ context.Context, id int64, sent bool) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.logs[id-1].EmailSent = sent
	return nil
}

func (r *refusalNoticeTestRepo) CountUpstreamRefusals(_ context.Context, userID int64, since time.Time) (int, int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	refusals, notices := 0, 0
	for _, log := range r.logs {
		if log.UserID == nil || *log.UserID != userID || log.Mode == ContentModerationModeCyberLogOnly || log.CreatedAt.Before(since) {
			continue
		}
		refusals++
		if log.EmailSent {
			notices++
		}
	}
	return refusals, notices, nil
}

func (r *refusalNoticeTestRepo) age(by time.Duration) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i := range r.logs {
		r.logs[i].CreatedAt = r.logs[i].CreatedAt.Add(-by)
	}
}

func newRefusalNoticeTestService(t *testing.T) (*ContentModerationService, *refusalNoticeTestRepo, *transactionalEmailGatewayStub) {
	t.Helper()
	repo, gateway := &refusalNoticeTestRepo{}, &transactionalEmailGatewayStub{}
	settings := newNotificationEmailMemorySettingRepo()
	require.NoError(t, settings.Set(context.Background(), SettingKeyRiskControlEnabled, "true"))
	email := NewEmailService(settings, nil)
	email.SetTransactionalEmailGateway(gateway)
	NewNotificationEmailService(settings, email)
	svc := NewContentModerationService(settings, repo, &contentModerationTestHashCache{}, nil, nil, nil, nil, email)
	t.Cleanup(svc.Stop)
	return svc, repo, gateway
}

func (s *transactionalEmailGatewayStub) sent() []TransactionalEmailEvent {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]TransactionalEmailEvent(nil), s.events...)
}

func testRefusal(userID int64) CyberPolicyRecordInput {
	return CyberPolicyRecordInput{
		UserID: userID, UserEmail: "user@example.com", APIKeyName: "laptop", Model: "claude-opus-5-6",
		Provider: "anthropic", Action: ContentModerationActionClaudeSafeguard, Category: "refusal:cyber",
		UpstreamMessage: "Cyber safeguards flagged this message.",
		UpstreamBody:    `{"type":"message_delta","delta":{"stop_reason":"refusal"}}`,
		UpstreamInTok:   8718,
	}
}

func TestUpstreamRefusalNotice_ThirdInADayThenQuiet(t *testing.T) {
	svc, repo, gateway := newRefusalNoticeTestService(t)
	ctx := context.Background()

	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	svc.RecordCyberPolicyEvent(ctx, testRefusal(8)) // another user does not add up
	require.Empty(t, gateway.sent())

	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	require.Len(t, gateway.sent(), 1)
	for range 4 {
		svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	}
	require.Len(t, gateway.sent(), 1, "one notice a day")
	require.Len(t, repo.snapshotLogs(), 8, "every refusal is still recorded")

	message := gateway.sent()[0].Data["upstream_message"]
	require.Equal(t, "Cyber safeguards flagged this message.", message)
	require.Contains(t, repo.snapshotLogs()[0].Error, "message_delta", "the raw event stays in the risk log")

	repo.age(25 * time.Hour)
	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	require.Len(t, gateway.sent(), 1, "yesterday's refusals no longer count")
	svc.RecordCyberPolicyEvent(ctx, testRefusal(7))
	require.Len(t, gateway.sent(), 2)
}

func TestUpstreamRefusalNotice_TogetherSendOne(t *testing.T) {
	svc, _, gateway := newRefusalNoticeTestService(t)
	var group sync.WaitGroup
	for range 12 {
		group.Go(func() { svc.RecordCyberPolicyEvent(context.Background(), testRefusal(7)) })
	}
	group.Wait()
	require.Len(t, gateway.sent(), 1)
}

func TestUpstreamRefusalNotice_FailedEmailIsTriedAtTheNextRefusal(t *testing.T) {
	svc, repo, gateway := newRefusalNoticeTestService(t)
	gateway.err = errors.New("mail server down")
	for range 3 {
		svc.RecordCyberPolicyEvent(context.Background(), testRefusal(7))
	}
	for _, log := range repo.snapshotLogs() {
		require.False(t, log.EmailSent)
	}
	gateway.mu.Lock()
	gateway.err = nil
	gateway.mu.Unlock()
	svc.RecordCyberPolicyEvent(context.Background(), testRefusal(7))
	require.True(t, repo.snapshotLogs()[3].EmailSent)
}

func TestUpstreamRefusalNotice_AllowlistedUserHearsNothing(t *testing.T) {
	svc, repo, gateway := newRefusalNoticeTestService(t)
	for range 5 {
		in := testRefusal(7)
		in.LogOnly = true
		svc.RecordCyberPolicyEvent(context.Background(), in)
	}
	require.Empty(t, gateway.sent())
	require.Len(t, repo.snapshotLogs(), 5)
}

func TestCyberPolicyNoticeSaysHowManyAndWhichKey(t *testing.T) {
	settings := newNotificationEmailMemorySettingRepo()
	svc := NewNotificationEmailService(settings, nil)
	userID := int64(7)
	log := &ContentModerationLog{UserID: &userID, UserEmail: "user@example.com", APIKeyName: "laptop <1>", Model: "m", CreatedAt: time.Now()}
	for _, locale := range []string{"en", "zh"} {
		preview, err := svc.PreviewTemplate(context.Background(), NotificationEmailPreviewInput{
			Event: NotificationEmailEventCyberPolicyNotice, Locale: locale, Variables: upstreamRefusalNoticeVariables(log, "why", 4),
		})
		require.NoError(t, err)
		require.Contains(t, preview.HTML, "laptop &lt;1&gt;")
		require.Contains(t, preview.HTML, " 4 ")
		require.NotContains(t, preview.HTML, "{{")
	}
	require.Contains(t, buildCyberPolicyNoticeEmailBody("AG", log, "why", 4), "laptop &lt;1&gt;")
}
