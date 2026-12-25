package service

import (
	"context"
	"log/slog"
	"strconv"
	"strings"
	"time"
)

// An upstream refusal (cyber_policy, claude_safeguard) is often a false alarm: an agent that opens a page about
// security gets one, and tries again. So a user hears of refusals only when they add up, and then once.
// Every refusal is still recorded.
const (
	upstreamRefusalNoticeWindow    = 24 * time.Hour
	upstreamRefusalNoticeThreshold = 3
)

// notifyUpstreamRefusals emails the user when this refusal is at least the third within 24 hours and no notice
// went out in that time. The refusal must already be stored: the stored rows are what is counted.
func (s *ContentModerationService) notifyUpstreamRefusals(ctx context.Context, log *ContentModerationLog, reason string) {
	refusals, ok := s.claimRefusalNotice(ctx, log)
	if !ok {
		return
	}
	err := s.sendCyberPolicyEmail(ctx, log, cleanUpstreamRefusalReason(reason), refusals)
	if err == nil {
		return
	}
	slog.Warn("content_moderation.cyber_email_failed", "user_id", *log.UserID, "error", err)
	// Nothing went out: the next refusal may send it. The request's own time may be used up by now.
	undo, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := s.repo.UpdateLogEmailSent(undo, log.ID, false); err != nil {
		slog.Warn("content_moderation.cyber_update_email_sent_failed", "log_id", log.ID, "error", err)
	}
}

// claimRefusalNotice decides and marks the row in one step, so refusals that arrive together send one notice.
func (s *ContentModerationService) claimRefusalNotice(ctx context.Context, log *ContentModerationLog) (int, bool) {
	if log.UserID == nil {
		return 0, false
	}
	s.refusalNoticeMu.Lock()
	defer s.refusalNoticeMu.Unlock()
	refusals, notices, err := s.repo.CountUpstreamRefusals(ctx, *log.UserID, time.Now().Add(-upstreamRefusalNoticeWindow))
	if err != nil {
		slog.Warn("content_moderation.refusal_count_failed", "user_id", *log.UserID, "error", err)
		return 0, false
	}
	if refusals < upstreamRefusalNoticeThreshold || notices > 0 {
		return 0, false
	}
	if err := s.repo.UpdateLogEmailSent(ctx, log.ID, true); err != nil {
		slog.Warn("content_moderation.cyber_update_email_sent_failed", "log_id", log.ID, "error", err)
		return 0, false
	}
	return refusals, true
}

// cleanUpstreamRefusalReason is the sentence the provider wrote. The raw event stays in the risk log.
func cleanUpstreamRefusalReason(reason string) string {
	return trimRunes(strings.Join(strings.Fields(redactContentModerationSecrets(reason)), " "), 500)
}

func upstreamRefusalNoticeVariables(log *ContentModerationLog, reason string, refusals int) map[string]string {
	return map[string]string{
		"triggered_at":     log.CreatedAt.UTC().Format(time.RFC3339),
		"model":            defaultContentModerationString(log.Model, "-"),
		"group_name":       defaultContentModerationString(log.GroupName, "-"),
		"api_key_name":     defaultContentModerationString(log.APIKeyName, "-"),
		"refusal_count":    strconv.Itoa(refusals),
		"upstream_message": defaultContentModerationString(reason, "-"),
	}
}
