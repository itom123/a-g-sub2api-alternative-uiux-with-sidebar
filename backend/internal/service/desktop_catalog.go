package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf16"
	"unicode/utf8"
)

const DesktopCatalogScopeKey = "ag.desktop.catalog.scope"

var (
	errDesktopCatalog = errors.New("desktop catalogue unavailable")
	desktopModelID    = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._/:@+-]{0,159}$`)
	desktopPlatform   = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)
	desktopDeviceID   = regexp.MustCompile(`^[0-9a-f]{32}$`)
	desktopEmployeeID = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)
)

// DesktopCatalogScope is populated by a verified broker, never decoded from
// request data. The employee privacy writer holds the same request-local scope.
type DesktopCatalogScope struct {
	UserID, KeyID, GroupID         int64
	EmployeeID, DeviceID, Platform string
	Expires                        time.Time
	reply                          *desktopReply
}

func (s *DesktopCatalogScope) LimitExpiry(end *time.Time) {
	if end != nil && end.Before(s.Expires) {
		s.Expires = *end
	}
}

func (s *DesktopCatalogScope) Matches(key *APIKey, platform string) bool {
	const maxSafeID = 1<<53 - 1
	return s != nil && key != nil && key.GroupID != nil && key.Group != nil && key.Group.IsActive() &&
		(key.IsActive() || key.Status == StatusAPIKeyQuotaExhausted) &&
		s.KeyID > 0 && s.KeyID <= maxSafeID && key.ID == s.KeyID &&
		s.UserID > 0 && s.UserID <= maxSafeID && key.UserID == s.UserID &&
		s.GroupID > 0 && s.GroupID <= maxSafeID && *key.GroupID == s.GroupID && key.Group.ID == s.GroupID &&
		s.Platform == platform && key.Group.Platform == platform && desktopPlatform.MatchString(platform) &&
		(s.EmployeeID == "" || desktopEmployeeID.MatchString(s.EmployeeID) && platform == PlatformComposite) &&
		(s.DeviceID == "" && s.EmployeeID == "" || desktopDeviceID.MatchString(s.DeviceID)) &&
		time.Now().Before(s.Expires) && !key.IsExpired()
}

type desktopCatalog struct {
	Version            int    `json:"version"`
	Mode               string `json:"mode"`
	UserID             int64  `json:"user_id,omitempty"`
	KeyID              int64  `json:"key_id,omitempty"`
	EmployeeID         string `json:"employee_id,omitempty"`
	DeviceID           string `json:"device_id,omitempty"`
	GroupID            int64  `json:"group_id"`
	GroupName          string `json:"group_name"`
	GroupPlatform      string `json:"group_platform"`
	MaxReasoningEffort string `json:"max_reasoning_effort"`
	Availability       string `json:"availability"`
	Revision           string `json:"revision,omitempty"`
	ObservedAt         string `json:"observed_at,omitempty"`
	ValidUntil         string `json:"valid_until,omitempty"`
}

type desktopReply struct {
	Object  string         `json:"object"`
	Catalog desktopCatalog `json:"ag_catalog"`
	Data    []desktopRow   `json:"data"`
}

type desktopRow struct {
	ID                      string         `json:"id"`
	Object                  string         `json:"object"`
	OwnedBy                 string         `json:"owned_by,omitempty"`
	DisplayName             string         `json:"display_name,omitempty"`
	VendorID                string         `json:"vendor_id,omitempty"`
	VendorName              string         `json:"vendor_name,omitempty"`
	SupportedEndpoints      []string       `json:"supported_endpoints"`
	SupportsTools           *bool          `json:"supports_tools,omitempty"`
	SupportsStreaming       *bool          `json:"supports_streaming,omitempty"`
	SupportsVision          *bool          `json:"supports_vision,omitempty"`
	SupportsImageGeneration *bool          `json:"supports_image_generation,omitempty"`
	SupportsReasoning       *bool          `json:"supports_reasoning,omitempty"`
	InputModalities         *[]string      `json:"input_modalities,omitempty"`
	OutputModalities        *[]string      `json:"output_modalities,omitempty"`
	ContextWindow           int64          `json:"context_window,omitempty"`
	MaxContextWindow        int64          `json:"max_context_window,omitempty"`
	MaxOutputTokens         int64          `json:"max_output_tokens,omitempty"`
	ReasoningEfforts        *[]string      `json:"reasoning_efforts,omitempty"`
	DefaultReasoningEffort  string         `json:"default_reasoning_effort,omitempty"`
	Pricing                 desktopPricing `json:"pricing"`
}

func desktopCatalogLabel(value string) string {
	value = strings.TrimSpace(value)
	if !utf8.ValidString(value) || len(value) > 600 || len(utf16.Encode([]rune(value))) > 150 ||
		strings.ContainsAny(value, "<>") || strings.ContainsFunc(value, func(r rune) bool {
		return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || unicode.Is(unicode.Zl, r) || unicode.Is(unicode.Zp, r)
	}) {
		return ""
	}
	return value
}

// Both labels come from the same current record. Never truncate a group
// name, substitute a different group or change ordinary billing DTOs.
func (s *APIKeyService) DesktopCatalogName(ctx context.Context, scope *DesktopCatalogScope, language string) (string, error) {
	group, err := s.groupRepo.GetByIDLite(ctx, scope.GroupID)
	if err != nil || group == nil || !group.IsActive() || group.ID != scope.GroupID || group.Platform != scope.Platform {
		return "", errDesktopCatalog
	}
	name := desktopCatalogLabel(group.I18n.LocalizeName(language, group.Name))
	if name == "" {
		name = desktopCatalogLabel(group.Name)
	}
	if name == "" {
		return "", errDesktopCatalog
	}
	return name, nil
}

const desktopTimeLayout = "2006-01-02T15:04:05.000Z"

func (s *DesktopCatalogScope) encode(group *Group, name string, rows []desktopRow, now time.Time) ([]byte, error) {
	now = now.UTC().Truncate(time.Millisecond)
	end := now.Truncate(time.Minute).Add(time.Minute)
	if s.Expires.Before(end) {
		end = s.Expires.UTC().Truncate(time.Millisecond)
	}
	c := desktopCatalog{
		Version: 1, Mode: "personal", DeviceID: s.DeviceID, GroupID: s.GroupID,
		GroupName: desktopCatalogLabel(name), GroupPlatform: s.Platform,
		MaxReasoningEffort: NormalizeMaxReasoningEffort(group.MaxReasoningEffort),
		Availability:       "configured_not_live_verified",
	}
	if c.GroupName == "" || !end.After(now) || rows == nil {
		return nil, errDesktopCatalog
	}
	if s.EmployeeID != "" {
		c.Mode, c.EmployeeID = "managed", s.EmployeeID
	} else {
		c.UserID, c.KeyID = s.UserID, s.KeyID
	}
	reply := desktopReply{Object: "list", Catalog: c, Data: rows}
	content, err := json.Marshal(reply)
	if err != nil {
		return nil, err
	}
	hash := sha256.Sum256(content)
	reply.Catalog.Revision = hex.EncodeToString(hash[:])
	reply.Catalog.ObservedAt, reply.Catalog.ValidUntil = now.Format(desktopTimeLayout), end.Format(desktopTimeLayout)
	body, err := json.Marshal(reply)
	if err != nil || len(body) > 2<<20 || !time.Now().Before(end) {
		return nil, errDesktopCatalog
	}
	if s.EmployeeID != "" {
		s.reply = &reply
	}
	return body, nil
}

// ManagedResponse reconstitutes the final employee DTO independently of the
// writer buffer. Reject replacement, additional fields and stale responses.
func (s *DesktopCatalogScope) ManagedResponse(raw []byte) ([]byte, error) {
	if s.reply == nil || s.EmployeeID == "" {
		return nil, errDesktopCatalog
	}
	c := s.reply.Catalog
	end, err := time.Parse(desktopTimeLayout, c.ValidUntil)
	if err != nil || !time.Now().Before(end) || end.After(s.Expires) || c.Mode != "managed" || c.EmployeeID != s.EmployeeID ||
		c.DeviceID != s.DeviceID || c.GroupID != s.GroupID || c.UserID != 0 || c.KeyID != 0 {
		return nil, errDesktopCatalog
	}
	body, err := json.Marshal(s.reply)
	if err != nil || !bytes.Equal(raw, body) {
		return nil, errDesktopCatalog
	}
	return body, nil
}

type desktopTarget struct {
	platform, model string
	image           bool
}

// Use the account and route snapshot that admitted each name. Never substitute
// an upstream ID for a public ID or add an alias found only in metadata.
func (s *GatewayService) DesktopCatalog(ctx context.Context, openAI *OpenAIGatewayService, key *APIKey, scope *DesktopCatalogScope,
	name string, images bool, pinned []byte, visibility *ProviderPricingVisibility, now time.Time,
) ([]byte, error) {
	if s == nil || s.accountRepo == nil || scope == nil || !scope.Matches(key, scope.Platform) {
		return nil, errDesktopCatalog
	}
	scope.reply = nil
	scope.LimitExpiry(key.ExpiresAt)
	group := key.Group
	source, err := s.desktopSource(ctx, group)
	if err != nil {
		return nil, err
	}
	selected := make(map[string]desktopTarget)
	var chat []string
	metadata := make(map[string]desktopHints)
	if pinned != nil {
		var list struct {
			Data []desktopHints `json:"data"`
		}
		if group.Platform != PlatformOpenAI || !group.CodexModelsManifestConfig.Enabled ||
			json.Unmarshal(pinned, &list) != nil || list.Data == nil {
			return nil, errDesktopCatalog
		}
		for _, item := range list.Data {
			if _, exists := selected[item.ID]; exists {
				return nil, errDesktopCatalog
			}
			if source.pinnedMediaAlias(item.ID) {
				continue
			}
			chat = append(chat, item.ID)
			selected[item.ID] = desktopTarget{platform: group.Platform, model: item.ID}
			metadata[item.ID] = item
		}
	} else {
		chat = desktopChatTargets(group, source.accounts, source.claims, source.routes, selected)
	}
	var media []string
	if images && group.AllowImageGeneration {
		// Legacy pinned discovery prefers chat on collision. Ordinary desktop
		// discovery marks an overlapping public ID as image-only.
		targets := selected
		if pinned != nil {
			targets = make(map[string]desktopTarget)
		}
		media = desktopImageTargets(group, source.accounts, source.claims, source.routes, targets)
		for _, id := range media {
			if _, exists := selected[id]; !exists {
				selected[id] = targets[id]
			}
		}
	}
	if len(chat) > 500 || len(media) > 50 {
		return nil, errDesktopCatalog
	}
	pricer := desktopPricer{gateway: s, openAI: openAI, key: key, scope: scope, visibility: visibility, now: now}
	snapshots := make(map[*Account]*UpstreamModelMetadataSnapshot)
	rows := make([]desktopRow, 0, len(chat)+len(media))
	seen := make(map[string]bool)
	for _, id := range append(chat, media...) {
		if seen[id] {
			continue
		}
		seen[id] = true
		target, ok := selected[id]
		if !ok || !desktopModelID.MatchString(id) || ctx.Err() != nil {
			return nil, errDesktopCatalog
		}
		if group.Platform == PlatformComposite && !source.confirmsDesktopTarget(id, target) {
			continue
		}
		mapping, accounts, allowed, err := pricer.route(ctx, source, target)
		if err != nil {
			return nil, err
		}
		if !allowed {
			continue
		}
		target.model = mapping.MappedModel
		hints := metadata[id]
		if !target.image {
			remapped := mapping.Mapped && mapping.MappedModel != id
			if remapped {
				hints = metadata[mapping.MappedModel]
				hints.DisplayName = ""
			}
			hints = intersectDesktopHints(hints, desktopSavedHints(accounts, id, snapshots, target.model))
			if remapped {
				hints = restrictMappedDesktopHints(hints, metadata[id])
			}
		}
		row := hints.project(ctx, group, id, target, accounts, scope.EmployeeID != "")
		pricing, allowed := pricer.price(ctx, id, target, mapping, accounts)
		if !allowed {
			continue
		}
		row.Pricing = pricing
		rows = append(rows, row)
	}
	// Mapping and the pricing resolver must have read the same snapshots.
	for service, snapshot := range pricer.channels {
		if service.cache.Load() != snapshot {
			return nil, errDesktopCatalog
		}
	}
	return scope.encode(group, name, rows, now)
}

// Only narrow the existing listing. A multi-platform pool cannot be
// represented by one vendor, capability set and price before scheduling.
func (s *desktopModelSource) confirmsDesktopTarget(id string, target desktopTarget) bool {
	endpoint := CompositeRouteEndpointChatCompletions
	if target.image {
		endpoint = CompositeRouteEndpointImages
	}
	if route, ok := matchCompositeRoute(s.routes, id, endpoint); ok {
		return target.platform == route.TargetPlatform
	}
	best, matches := CompositeClaimNone, false
	for i := range s.claims {
		a := &s.claims[i]
		if !isConcreteRequestPlatform(a.Platform) {
			continue
		}
		strength := CompositeAccountClaimStrength(a, id)
		if strength > best {
			best, matches = strength, a.Platform == target.platform
		} else if strength == best && a.Platform != target.platform {
			matches = false
		}
	}
	if best == CompositeClaimNone {
		platform, ok := DetectModelPlatform(id)
		return ok && platform == target.platform
	}
	return matches
}

func (s *desktopModelSource) candidates(target desktopTarget) []*Account {
	var accounts []*Account
	for i := range s.accounts {
		a := &s.accounts[i]
		if a.Platform == target.platform && a.IsModelSupported(target.model) {
			accounts = append(accounts, a)
		}
	}
	return accounts
}

// A pinned API-key projection can replace the original image ID with a
// public alias even when the upstream row has no modality declarations.
func (s *desktopModelSource) pinnedMediaAlias(id string) bool {
	if isOpenAIImageGenerationModel(id) || isGeminiCompatibleImageModel(id) {
		return true
	}
	for i := range s.accounts {
		a := &s.accounts[i]
		if a.Platform != PlatformOpenAI || a.IsOpenAIPassthroughEnabled() {
			continue
		}
		if target, ok := a.ResolveMappedModel(id); ok && (isOpenAIImageGenerationModel(target) || isGeminiCompatibleImageModel(target)) {
			return true
		}
	}
	return false
}
