package desktop

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

// An image permission is a subset of the exact groups displayed at consent.
// It cannot be added at token exchange, refresh or when binding another key.
// A missing field on any pre-existing grant always means no permission.
func (b *Broker) validateImages(ctx context.Context, root consent, extra []walletGrant, ids []int64) error {
	if len(ids) > len(extra)+1 {
		return errRequest
	}
	allowed := map[int64]consent{root.GroupID: root}
	for _, w := range extra {
		allowed[w.GroupID] = w.consent
	}
	for _, id := range ids {
		want, ok := allowed[id]
		if !ok || id <= 0 {
			return errRequest
		}
		delete(allowed, id)
		if err := b.imageGroup(ctx, want); err != nil {
			return err
		}
	}
	return nil
}

func (b *Broker) imageGroup(ctx context.Context, want consent) error {
	live, _, g, err := b.subject(ctx, want.UserID, want.GroupID)
	if err != nil {
		return err
	}
	if live != want {
		return errInvalid
	}
	if g == nil || !service.GroupAllowsImageGeneration(g) {
		return errAccess
	}
	switch g.Platform {
	case service.PlatformOpenAI, service.PlatformComposite, service.PlatformGrok:
		return nil
	}
	return errAccess
}

// AllowsImageModels is set only after the personal device bearer was resolved.
func AllowsImageModels(c *gin.Context) bool { return c.GetBool("ag.desktop.image_models") }

func (b *Broker) imageModelsAllowed(ctx context.Context, token string) bool {
	id, err := tokenID(token, accessPrefix)
	if err != nil {
		return false
	}
	g, err := read(ctx, b.db, id)
	if err != nil || g.Revoked || g.AccessEnd <= time.Now().Unix() {
		return false
	}
	scope := g.consent
	if w := g.wallet(token); w != nil {
		scope = w.consent
	} else if !matches(g.Access, token) {
		return false
	}
	return slices.Contains(g.ImageGroupIDs, scope.GroupID) && b.imageGroup(ctx, scope) == nil
}

// Called after resolving the ordinary bearer. Recheck this optional permission
// before forwarding to the existing API key, billing and routing middleware.
func (b *Broker) imageRequest(c *gin.Context, token string) error {
	id, err := tokenID(token, accessPrefix)
	if err != nil {
		return err
	}
	ctx := c.Request.Context()
	g, err := read(ctx, b.db, id)
	if err != nil {
		return err
	}
	scope := g.consent
	if w := g.wallet(token); w != nil {
		scope = w.consent
	} else if !matches(g.Access, token) {
		return errInvalid
	}
	if g.Revoked || g.AccessEnd <= time.Now().Unix() {
		return errInvalid
	}
	if !slices.Contains(g.ImageGroupIDs, scope.GroupID) {
		return errAccess
	}
	if err = b.imageGroup(ctx, scope); err != nil {
		return err
	}
	// This edition only generates a single still image. Never forward file
	// inputs, edits, extra options, streaming flags, or a second JSON object.
	if c.ContentType() != "application/json" || c.GetHeader("Content-Encoding") != "" {
		return errRequest
	}
	var req struct {
		Model          string `json:"model"`
		Prompt         string `json:"prompt"`
		Count          int    `json:"n"`
		Size           string `json:"size"`
		Quality        string `json:"quality,omitempty"`
		ResponseFormat string `json:"response_format"`
	}
	r := http.MaxBytesReader(c.Writer, c.Request.Body, 32<<10)
	d := json.NewDecoder(r)
	d.DisallowUnknownFields()
	if d.Decode(&req) != nil || d.Decode(&struct{}{}) != io.EOF || req.Count != 1 || !chatID.MatchString(req.Model) ||
		strings.TrimSpace(req.Prompt) == "" || strings.IndexByte(req.Prompt, 0) >= 0 || utf8.RuneCountInString(req.Prompt) > 4000 || req.ResponseFormat != "b64_json" {
		return errRequest
	}
	switch req.Size {
	case "1024x1024", "1536x1024", "1024x1536":
	default:
		return errRequest
	}
	switch req.Quality {
	case "", "auto", "low", "medium", "high":
	default:
		return errRequest
	}
	// Pass a canonical body on to the gateway. It retains all authority over
	// allowed models, the account route, user quotas, limits and settlement.
	body, err := json.Marshal(req)
	if err != nil {
		return errRequest
	}
	_ = c.Request.Body.Close()
	c.Request.Body = io.NopCloser(bytes.NewReader(body))
	c.Request.ContentLength = int64(len(body))
	c.Request.Header.Del("Content-Length")
	c.Request.GetBody = nil
	return nil
}
