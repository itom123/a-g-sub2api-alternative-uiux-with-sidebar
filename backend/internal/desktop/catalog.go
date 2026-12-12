package desktop

import (
	"context"
	"errors"
	"regexp"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// Catalog is the same local, group-scoped listing used by device requests.
type Catalog interface {
	DesktopModels(context.Context, *service.Group) ([]string, error)
}

// Match the desktop client's identifier rules. Media-only aliases cannot
// produce the text response that the task runtime expects.
var (
	chatID    = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._/:@+-]{0,159}$`)
	mediaOnly = regexp.MustCompile(`(?i)^(?:.*/)?(?:whisper|tts-|gpt-image|dall-e|text-embedding|sora-|imagen-)|(?:^|[-_/])(?:embedding|rerank|image|video|tts)(?:[-_/]|$)`)
)

func hasChatModel(models []string) bool {
	for _, id := range models {
		if chatID.MatchString(id) && !mediaOnly.MatchString(id) {
			return true
		}
	}
	return false
}

// CheckCatalog runs only for the group shown in the consent form. It never
// issues a code or key, lists other groups, contacts an upstream or runs a model.
func (b *Broker) CheckCatalog(source Catalog) gin.HandlerFunc {
	return func(c *gin.Context) {
		subject, ok := middleware.GetAuthSubjectFromContext(c)
		if !ok {
			fail(c, errInvalid)
			return
		}
		var req struct {
			ExpectedUserID int64 `json:"expected_user_id"`
			GroupID        int64 `json:"group_id"`
		}
		if !decode(c, &req) || !matchesDisplayedAccount(c, subject.UserID, req.ExpectedUserID, req.GroupID) {
			return
		}
		ctx := c.Request.Context()
		_, _, group, err := b.subject(ctx, subject.UserID, req.GroupID)
		if err != nil {
			fail(c, err)
			return
		}
		// A pinned manifest requires a real device request. Do not fetch it
		// with the website identity or infer availability from local defaults.
		if group.Platform == service.PlatformOpenAI && group.CodexModelsManifestConfig.Enabled {
			response.Success(c, gin.H{"status": "after_grant"})
			return
		}
		if source == nil {
			fail(c, errors.New("catalog unavailable"))
			return
		}
		models, err := source.DesktopModels(ctx, group)
		if err != nil {
			fail(c, err)
			return
		}
		status := "available"
		if !hasChatModel(models) {
			status = "empty"
		}
		response.Success(c, gin.H{"status": status})
	}
}
