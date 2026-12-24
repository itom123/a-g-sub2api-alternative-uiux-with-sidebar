package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"slices"
	"sort"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/openai"
)

// Which models workspaces may offer, and which one they start with (owner, 24 December 2026: "allow real-system linked
// change of models and default models for all clawhub users"). There is one stored policy, edited on the ClawHub page:
//   - the pool holds every chat model of this release that the billing group's accounts serve. A model a release adds
//     joins by itself, as it does for somebody who uses the API with a key, and stays until it is switched off or a
//     release drops it: an account that rests for an hour withdraws nothing from a workspace;
//   - a model may be switched off for every workspace, or for one;
//   - the fleet default is what a new workspace starts with, and what the workspaces that follow it move to.
// An enabled model allowlist on the billing group still bounds the offer, because the gateway admits nothing else.
//
// A workspace's own default is not kept here. The cell is the truth for it (openclaw_live_models.go).

const openClawModelPolicySetting = "openclaw_models"

// openClawPreferredDefaultModel is the default when neither the policy nor the group names a usable one.
const openClawPreferredDefaultModel = "gpt-5.6-sol"

// Where the offered models come from, as the admin page reports it.
const (
	OpenClawModelsFromCatalogue = "catalogue"
	OpenClawModelsFromGroup     = "group"
	// OpenClawModelsFallback: the allowlist is on but names no model a workspace can offer, so the pool is used.
	OpenClawModelsFallback = "fallback"
)

// Who a new fleet default reaches.
const (
	OpenClawDefaultForFollowers = "followers"
	OpenClawDefaultForAll       = "all"
)

var (
	ErrOpenClawModelsEmpty     = errors.New("choose at least one model")
	ErrOpenClawModelsUnknown   = errors.New("only models of the pool can be offered, and the default must be one of them")
	ErrOpenClawModelsScope     = errors.New("a new default reaches the workspaces that follow it, or all of them")
	ErrOpenClawModelMappingOff = errors.New("model mapping is off for OpenClaw workspaces")
)

// OpenClawModelCatalog tells which models a group's accounts serve; nil means every model.
type OpenClawModelCatalog interface {
	GetAvailableModels(ctx context.Context, groupID *int64, platform string) []string
}

type openClawModelPolicy struct {
	DefaultModel string   `json:"default_model"`
	Pool         []string `json:"pool"`
	Off          []string `json:"off,omitempty"`
	// Workspaces lists, per tenant, the models switched off for it alone.
	Workspaces map[string][]string `json:"workspaces,omitempty"`
	// Owed holds the defaults an administrator chose and a cell has not confirmed yet.
	Owed map[string]openClawOwedDefault `json:"owed,omitempty"`
}

type openClawOwedDefault struct {
	Model string `json:"model"`
	// OnlyFrom: change the default only while the workspace still uses this one, so a choice made in it is kept.
	OnlyFrom string `json:"only_from,omitempty"`
}

// openClawCatalogue lists the chat models of this release, newest first.
func openClawCatalogue() []string {
	models := make([]openai.Model, 0, len(openai.DefaultModels))
	for _, model := range openai.DefaultModels {
		if !IsGPTImageGenerationModel(model.ID) && model.ID != openai.CodexUsageProbeModel {
			models = append(models, model)
		}
	}
	sort.SliceStable(models, func(i, j int) bool { return models[i].Created > models[j].Created })
	ids := make([]string, len(models))
	for i, model := range models {
		ids[i] = model.ID
	}
	return ids
}

func normalizeOpenClawModelID(model string) string {
	return strings.TrimPrefix(strings.ToLower(strings.TrimSpace(model)), "openai/")
}

func pickOpenClawDefaultModel(models []string, preferred ...string) string {
	for _, candidate := range append(slices.Clone(preferred), openClawPreferredDefaultModel) {
		if candidate = normalizeOpenClawModelID(candidate); candidate != "" && slices.Contains(models, candidate) {
			return candidate
		}
	}
	if len(models) > 0 {
		return models[0]
	}
	return ""
}

func withoutModels(models, off []string) []string {
	return slices.DeleteFunc(slices.Clone(models), func(model string) bool { return slices.Contains(off, model) })
}

// join adds the models of this release that are served and not known yet. served nil means every model.
func (p *openClawModelPolicy) join(served []string) bool {
	joined := false
	for _, model := range openClawCatalogue() {
		if slices.Contains(p.Pool, model) {
			continue
		}
		if served == nil || slices.ContainsFunc(served, func(pattern string) bool { return groupAllowlistPatternMatches(pattern, model) }) {
			p.Pool = append(p.Pool, model)
			joined = true
		}
	}
	return joined
}

// available lists every model a workspace could be offered, switched off or not: what the gateway admits for the key.
func (p *openClawModelPolicy) available(group *Group) ([]string, string) {
	pool := slices.DeleteFunc(openClawCatalogue(), func(model string) bool { return !slices.Contains(p.Pool, model) })
	if group == nil || !group.ModelAllowlist.Enabled || len(group.ModelAllowlist.Models) == 0 {
		return pool, OpenClawModelsFromCatalogue
	}
	var models []string
	add := func(model string) {
		if model != "" && len([]rune(model)) <= 100 && !slices.Contains(models, model) {
			models = append(models, model)
		}
	}
	for _, entry := range group.ModelAllowlist.Models {
		entry = normalizeOpenClawModelID(entry)
		if !strings.Contains(entry, "*") {
			add(entry)
			continue
		}
		for _, model := range pool {
			if groupAllowlistPatternMatches(entry, model) {
				add(model)
			}
		}
	}
	if len(models) == 0 {
		return pool, OpenClawModelsFallback
	}
	return models, OpenClawModelsFromGroup
}

// fleetOffer is what every workspace offers unless some models are switched off for it alone.
func (p *openClawModelPolicy) fleetOffer(group *Group) []string {
	available, _ := p.available(group)
	if offer := withoutModels(available, p.Off); len(offer) > 0 {
		return offer
	}
	return available
}

// workspaceOffer is never empty: a list that would leave nothing is ignored rather than stop a workspace.
func (p *openClawModelPolicy) workspaceOffer(group *Group, tenant string) []string {
	fleet := p.fleetOffer(group)
	if offer := withoutModels(fleet, p.Workspaces[tenant]); len(offer) > 0 {
		return offer
	}
	return fleet
}

func (p *openClawModelPolicy) defaultOf(group *Group, offer []string) string {
	fallback := ""
	if group != nil {
		fallback = group.DefaultMappedModel
	}
	return pickOpenClawDefaultModel(offer, p.DefaultModel, fallback)
}

func (p *openClawModelPolicy) setWorkspaceOff(tenant string, off []string) {
	if len(off) == 0 {
		delete(p.Workspaces, tenant)
		return
	}
	if p.Workspaces == nil {
		p.Workspaces = map[string][]string{}
	}
	p.Workspaces[tenant] = off
}

func (p *openClawModelPolicy) owe(tenant string, owed openClawOwedDefault) {
	if p.Owed == nil {
		p.Owed = map[string]openClawOwedDefault{}
	}
	p.Owed[tenant] = owed
}

// changeDefault records which workspaces a new fleet default has to reach.
func (p *openClawModelPolicy) changeDefault(before, after, scope string, tenants []string) {
	p.DefaultModel = after
	for _, tenant := range tenants {
		if scope == OpenClawDefaultForAll {
			p.setWorkspaceOff(tenant, withoutModels(p.Workspaces[tenant], []string{after}))
			p.owe(tenant, openClawOwedDefault{Model: after})
			continue
		}
		if before == after {
			continue
		}
		switch owed, waiting := p.Owed[tenant]; {
		case !waiting:
			p.owe(tenant, openClawOwedDefault{Model: after, OnlyFrom: before})
		case owed.Model == before:
			// The last change has not arrived yet: this workspace follows from where it still is.
			p.owe(tenant, openClawOwedDefault{Model: after, OnlyFrom: owed.OnlyFrom})
		}
	}
}

// chooseOpenClawModels checks a submitted list against what can be offered and returns it in that order.
func chooseOpenClawModels(available, chosen []string, defaultModel string) ([]string, string, error) {
	wanted := make([]string, 0, len(chosen))
	for _, model := range chosen {
		if model = normalizeOpenClawModelID(model); model == "" {
			continue
		}
		if !slices.Contains(available, model) {
			return nil, "", ErrOpenClawModelsUnknown
		}
		wanted = append(wanted, model)
	}
	if len(wanted) == 0 {
		return nil, "", ErrOpenClawModelsEmpty
	}
	if defaultModel = normalizeOpenClawModelID(defaultModel); defaultModel != "" && !slices.Contains(wanted, defaultModel) {
		return nil, "", ErrOpenClawModelsUnknown
	}
	return slices.DeleteFunc(slices.Clone(available), func(model string) bool { return !slices.Contains(wanted, model) }), defaultModel, nil
}

// openClawModelMapping builds the provider map written into a cell. OPENCLAW_MODEL_GATEWAY_BASE_URL turns it on.
func openClawModelMapping(apiKey string, models []string, defaultModel string) (OpenClawModelMapping, bool, error) {
	baseURL := strings.TrimRight(strings.TrimSpace(os.Getenv("OPENCLAW_MODEL_GATEWAY_BASE_URL")), "/")
	if baseURL == "" {
		return OpenClawModelMapping{}, false, nil
	}
	parsed, err := url.Parse(baseURL)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return OpenClawModelMapping{}, false, errors.New("OPENCLAW_MODEL_GATEWAY_BASE_URL must be an http(s) URL")
	}
	if len(apiKey) < 20 {
		return OpenClawModelMapping{}, false, errors.New("workspace API key is unavailable for model mapping")
	}
	if len(models) == 0 {
		return OpenClawModelMapping{}, false, errors.New("there is no model a workspace can offer")
	}
	aliases := make([]OpenClawModelAlias, len(models))
	for i, model := range models {
		aliases[i] = OpenClawModelAlias{Alias: model, Model: model}
	}
	return OpenClawModelMapping{GatewayURL: baseURL, APIKey: apiKey, DefaultModel: defaultModel, Models: aliases}, true, nil
}

type openClawQuerier interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func readOpenClawSetting(ctx context.Context, db openClawQuerier, query, key string) (string, error) {
	var raw string
	err := db.QueryRowContext(ctx, query, key).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return raw, err
}

const openClawSettingSQL = `SELECT value FROM settings WHERE key = $1`

// decodeModelPolicy never guesses: an unreadable policy is an error, not an empty one, so nothing is withdrawn from a
// workspace because a row was damaged.
func decodeModelPolicy(ctx context.Context, db openClawQuerier, raw string) (*openClawModelPolicy, error) {
	if raw == "" {
		return firstOpenClawModelPolicy(ctx, db)
	}
	policy := &openClawModelPolicy{}
	if err := json.Unmarshal([]byte(raw), policy); err != nil {
		return nil, fmt.Errorf("the stored ClawHub model policy is unreadable: %w", err)
	}
	return policy, nil
}

// openClawFirstPool is what workspaces offered before the policy existed.
var openClawFirstPool = []string{"gpt-5.6", "gpt-5.6-sol", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-6.1-sol", "gpt-6-sol", "gpt-6-luna", "gpt-6.2-sol", "gpt-6.2-astra"}

// firstOpenClawModelPolicy carries over what was in force before the policy existed: the default that
// OPENCLAW_MODEL_MAPPING_JSON named and the models switched off per workspace. Models older than the ones offered then
// start switched off, so the first pass adds new models and no old ones.
func firstOpenClawModelPolicy(ctx context.Context, db openClawQuerier) (*openClawModelPolicy, error) {
	policy := &openClawModelPolicy{Pool: slices.Clone(openClawFirstPool)}
	var mapping struct {
		DefaultModel string `json:"default_model"`
	}
	if json.Unmarshal([]byte(os.Getenv("OPENCLAW_MODEL_MAPPING_JSON")), &mapping) == nil {
		policy.DefaultModel = normalizeOpenClawModelID(mapping.DefaultModel)
	}
	catalogue := openClawCatalogue()
	oldest := 0
	for i, model := range catalogue {
		if slices.Contains(openClawFirstPool, model) {
			oldest = i
		}
	}
	policy.Off = slices.Clone(catalogue[min(oldest+1, len(catalogue)):])
	raw, err := readOpenClawSetting(ctx, db, openClawSettingSQL, "openclaw_workspace_models")
	if err != nil {
		return nil, err
	}
	var choices map[string]struct {
		Models []string `json:"models"`
	}
	if raw != "" && json.Unmarshal([]byte(raw), &choices) == nil {
		for tenant, choice := range choices {
			if off := withoutModels(openClawFirstPool, choice.Models); len(choice.Models) > 0 && len(off) < len(openClawFirstPool) {
				policy.setWorkspaceOff(tenant, off)
			}
		}
	}
	return policy, nil
}

func (s *OpenClawService) servedModels(ctx context.Context, group *Group) []string {
	if s.catalog == nil || group == nil {
		return nil
	}
	return s.catalog.GetAvailableModels(ctx, &group.ID, PlatformOpenAI)
}

// modelPolicy reads the policy with the models of this release already joined; joined says whether that is news.
func (s *OpenClawService) modelPolicy(ctx context.Context, group *Group) (policy *openClawModelPolicy, joined bool, err error) {
	raw, err := readOpenClawSetting(ctx, s.db, openClawSettingSQL, openClawModelPolicySetting)
	if err != nil {
		return nil, false, err
	}
	if policy, err = decodeModelPolicy(ctx, s.db, raw); err != nil {
		return nil, false, err
	}
	return policy, policy.join(s.servedModels(ctx, group)), nil
}

// updateModelPolicy changes the stored policy under a row lock, so two administrators, or an administrator and the
// background pass, never overwrite each other.
func (s *OpenClawService) updateModelPolicy(ctx context.Context, group *Group, change func(*openClawModelPolicy) error) (*openClawModelPolicy, error) {
	served := s.servedModels(ctx, group)
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.ExecContext(ctx, `INSERT INTO settings (key, value, updated_at) VALUES ($1, '', NOW()) ON CONFLICT (key) DO NOTHING`, openClawModelPolicySetting); err != nil {
		return nil, err
	}
	raw, err := readOpenClawSetting(ctx, tx, openClawSettingSQL+` FOR UPDATE`, openClawModelPolicySetting)
	if err != nil {
		return nil, err
	}
	policy, err := decodeModelPolicy(ctx, tx, raw)
	if err != nil {
		return nil, err
	}
	policy.join(served)
	if err := change(policy); err != nil {
		return nil, err
	}
	stored, err := json.Marshal(policy)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE settings SET value = $2, updated_at = NOW() WHERE key = $1`, openClawModelPolicySetting, string(stored)); err != nil {
		return nil, err
	}
	return policy, tx.Commit()
}

// openClawMappingGroup is the managed billing group that every workspace key is bound to.
func (s *OpenClawService) openClawMappingGroup(ctx context.Context) (*Group, error) {
	if s.apiKeys == nil {
		return nil, nil
	}
	return s.apiKeys.EnsureOpenClawGroup(ctx)
}

// findOpenClawGroup reads the managed billing group without creating or
// repairing it; the background pass must not change the group.
func (s *APIKeyService) findOpenClawGroup(ctx context.Context) (*Group, error) {
	if s == nil || s.groupRepo == nil {
		return nil, nil
	}
	if repo, ok := s.groupRepo.(groupByNameRepository); ok {
		group, err := repo.GetByName(ctx, OpenClawBillingGroupName)
		if errors.Is(err, ErrGroupNotFound) {
			return nil, nil
		}
		return group, err
	}
	groups, err := s.groupRepo.ListActive(ctx)
	if err != nil {
		return nil, err
	}
	for i := range groups {
		if groups[i].Name == OpenClawBillingGroupName {
			return &groups[i], nil
		}
	}
	return nil, nil
}

// workspaceMapping is what create, provision and Repair write into a tenant's cell. The cell keeps its default unless
// it is new or an administrator's choice is still on its way.
func (s *OpenClawService) workspaceMapping(ctx context.Context, tenant, apiKey string, created bool) (OpenClawModelMapping, bool, error) {
	group, err := s.openClawMappingGroup(ctx)
	if err != nil {
		return OpenClawModelMapping{}, false, err
	}
	policy, _, err := s.modelPolicy(ctx, group)
	if err != nil {
		return OpenClawModelMapping{}, false, err
	}
	mapping, enabled, err := policy.mappingFor(group, tenant, apiKey)
	mapping.SetDefault = mapping.SetDefault || created
	return mapping, enabled, err
}

func (p *openClawModelPolicy) mappingFor(group *Group, tenant, apiKey string) (OpenClawModelMapping, bool, error) {
	offer := p.workspaceOffer(group, tenant)
	mapping, enabled, err := openClawModelMapping(apiKey, offer, p.defaultOf(group, offer))
	if owed, ok := p.Owed[tenant]; ok && owed.OnlyFrom == "" && slices.Contains(offer, owed.Model) {
		mapping.DefaultModel, mapping.SetDefault = owed.Model, true
	}
	return mapping, enabled, err
}

// OpenClawFleetModels is the policy as the admin page edits it.
type OpenClawFleetModels struct {
	DefaultModel string               `json:"default_model"`
	Models       []OpenClawFleetModel `json:"models"`
	Source       string               `json:"source"`
	Group        string               `json:"group"`
}

type OpenClawFleetModel struct {
	ID string `json:"id"`
	On bool   `json:"on"`
}

func (p *openClawModelPolicy) view(group *Group) OpenClawFleetModels {
	available, source := p.available(group)
	offer := p.fleetOffer(group)
	view := OpenClawFleetModels{DefaultModel: p.defaultOf(group, offer), Models: make([]OpenClawFleetModel, len(available)), Source: source}
	if group != nil {
		view.Group = group.Name
	}
	for i, model := range available {
		view.Models[i] = OpenClawFleetModel{ID: model, On: slices.Contains(offer, model)}
	}
	return view
}

func (s *OpenClawService) FleetModels(ctx context.Context) (OpenClawFleetModels, error) {
	group, err := s.apiKeys.findOpenClawGroup(ctx)
	if err != nil {
		return OpenClawFleetModels{}, err
	}
	policy, _, err := s.modelPolicy(ctx, group)
	if err != nil {
		return OpenClawFleetModels{}, err
	}
	return policy.view(group), nil
}

// SetFleetModels saves which models every workspace offers and the fleet default, and starts delivering both.
func (s *OpenClawService) SetFleetModels(ctx context.Context, models []string, defaultModel, scope string) (OpenClawFleetModels, error) {
	if scope != OpenClawDefaultForFollowers && scope != OpenClawDefaultForAll {
		return OpenClawFleetModels{}, ErrOpenClawModelsScope
	}
	group, err := s.apiKeys.findOpenClawGroup(ctx)
	if err != nil {
		return OpenClawFleetModels{}, err
	}
	cells, err := s.modelCells(ctx)
	if err != nil {
		return OpenClawFleetModels{}, err
	}
	policy, err := s.updateModelPolicy(ctx, group, func(policy *openClawModelPolicy) error {
		available, _ := policy.available(group)
		on, chosen, err := chooseOpenClawModels(available, models, defaultModel)
		if err != nil {
			return err
		}
		if chosen == "" {
			return ErrOpenClawModelsUnknown
		}
		before := policy.defaultOf(group, policy.fleetOffer(group))
		// A model the allowlist hides today keeps its switch for the day it returns.
		policy.Off = append(withoutModels(policy.Off, available), withoutModels(available, on)...)
		tenants := make([]string, len(cells))
		for i, cell := range cells {
			tenants[i] = cell.tenant
		}
		policy.changeDefault(before, chosen, scope, tenants)
		return nil
	})
	if err != nil {
		return OpenClawFleetModels{}, err
	}
	s.deliverModelsSoon()
	return policy.view(group), nil
}

// SetWorkspaceModels saves which models one workspace offers, and its default, and delivers both at once.
func (s *OpenClawService) SetWorkspaceModels(ctx context.Context, instanceID int64, models []string, defaultModel string) error {
	return s.changeWorkspaceModels(ctx, instanceID, func(policy *openClawModelPolicy, group *Group, tenant string) error {
		fleet := policy.fleetOffer(group)
		on, chosen, err := chooseOpenClawModels(fleet, models, defaultModel)
		if err != nil {
			return err
		}
		// Models switched off for everyone keep their switch here for the day they return.
		policy.setWorkspaceOff(tenant, append(withoutModels(policy.Workspaces[tenant], fleet), withoutModels(fleet, on)...))
		if chosen != "" {
			policy.owe(tenant, openClawOwedDefault{Model: chosen})
		}
		return nil
	})
}

// ClearWorkspaceModels returns a workspace to the fleet's models and default and delivers both at once.
func (s *OpenClawService) ClearWorkspaceModels(ctx context.Context, instanceID int64) error {
	return s.changeWorkspaceModels(ctx, instanceID, func(policy *openClawModelPolicy, group *Group, tenant string) error {
		policy.setWorkspaceOff(tenant, nil)
		policy.owe(tenant, openClawOwedDefault{Model: policy.defaultOf(group, policy.fleetOffer(group))})
		return nil
	})
}

func (s *OpenClawService) changeWorkspaceModels(ctx context.Context, instanceID int64, change func(*openClawModelPolicy, *Group, string) error) error {
	cell, err := s.modelCell(ctx, instanceID)
	if err != nil {
		return err
	}
	group, err := s.openClawMappingGroup(ctx)
	if err != nil {
		return err
	}
	if _, enabled, err := openClawModelMapping(strings.Repeat("x", 32), []string{"any"}, ""); err != nil {
		return err
	} else if !enabled {
		return ErrOpenClawModelMappingOff
	}
	policy, err := s.updateModelPolicy(ctx, group, func(policy *openClawModelPolicy) error { return change(policy, group, cell.tenant) })
	if err != nil || !cell.live {
		// A stopped workspace gets it from the background pass once it runs again.
		return err
	}
	return s.deliverModels(ctx, cell, group, policy)
}
