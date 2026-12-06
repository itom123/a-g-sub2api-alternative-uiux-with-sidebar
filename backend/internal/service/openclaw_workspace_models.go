package service

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"
)

// Per-workspace model choice (owner, 6 December 2026: admins need real controls over a tenant's model
// configuration, default model included, instead of a read-only list). A workspace offers the models its billing
// group allows; an administrator may switch some of them off and choose its default. The choice can only narrow
// the group's list, because the gateway admits exactly the group's models for the workspace key. It is kept in a
// settings row (no migration) and applied to the cell when saved, like Repair.

const openClawWorkspaceModelsSetting = "openclaw_workspace_models"

// OpenClawWorkspaceModels is one workspace's choice: the model aliases it offers and its default.
type OpenClawWorkspaceModels struct {
	Models       []string `json:"models"`
	DefaultModel string   `json:"default_model,omitempty"`
}

var (
	ErrOpenClawWorkspaceModelsEmpty   = errors.New("choose at least one model for the workspace")
	ErrOpenClawWorkspaceModelsUnknown = errors.New("the workspace can only offer models its billing group allows")
	ErrOpenClawModelMappingOff        = errors.New("model mapping is off for OpenClaw workspaces")
)

// loadWorkspaceModels reads every workspace's choice. A missing or unreadable row means no choices.
func (s *OpenClawService) loadWorkspaceModels(ctx context.Context) (map[string]OpenClawWorkspaceModels, error) {
	var raw string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = $1`, openClawWorkspaceModelsSetting).Scan(&raw)
	if errors.Is(err, sql.ErrNoRows) {
		return map[string]OpenClawWorkspaceModels{}, nil
	}
	if err != nil {
		return nil, err
	}
	choices := map[string]OpenClawWorkspaceModels{}
	if json.Unmarshal([]byte(raw), &choices) != nil {
		return map[string]OpenClawWorkspaceModels{}, nil
	}
	return choices, nil
}

func (s *OpenClawService) saveWorkspaceModels(ctx context.Context, choices map[string]OpenClawWorkspaceModels) error {
	raw, err := json.Marshal(choices)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, `
		INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
		ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = EXCLUDED.updated_at`,
		openClawWorkspaceModelsSetting, string(raw))
	return err
}

// applyWorkspaceModels narrows a group mapping to a workspace's choice, keeping the group's order. A choice that
// names none of the group's models (the group changed since) leaves the group mapping unchanged.
func applyWorkspaceModels(mapping OpenClawModelMapping, choice *OpenClawWorkspaceModels) OpenClawModelMapping {
	if choice == nil || len(choice.Models) == 0 {
		return mapping
	}
	wanted := make(map[string]struct{}, len(choice.Models))
	for _, model := range choice.Models {
		wanted[normalizeOpenClawModelID(model)] = struct{}{}
	}
	kept := make([]OpenClawModelAlias, 0, len(mapping.Models))
	names := make([]string, 0, len(mapping.Models))
	for _, model := range mapping.Models {
		if _, ok := wanted[model.Alias]; ok {
			kept = append(kept, model)
			names = append(names, model.Alias)
		}
	}
	if len(kept) == 0 {
		return mapping
	}
	mapping.Models = kept
	mapping.DefaultModel = pickOpenClawDefaultModel(names, choice.DefaultModel, mapping.DefaultModel)
	return mapping
}

// workspaceMapping is the mapping a tenant's cell should hold: the group's, narrowed by the tenant's choice.
func (s *OpenClawService) workspaceMapping(ctx context.Context, tenant, apiKey string) (OpenClawModelMapping, bool, error) {
	mapping, enabled, err := s.workspaceModelMapping(ctx, apiKey)
	if err != nil || !enabled {
		return mapping, enabled, err
	}
	choices, err := s.loadWorkspaceModels(ctx)
	if err != nil {
		return OpenClawModelMapping{}, false, err
	}
	if choice, ok := choices[tenant]; ok {
		mapping = applyWorkspaceModels(mapping, &choice)
	}
	return mapping, true, nil
}

// normalizeWorkspaceModels checks a choice against the group's offer and returns it cleaned, in the group's order.
func normalizeWorkspaceModels(offered []string, models []string, defaultModel string) (OpenClawWorkspaceModels, error) {
	allowed := make(map[string]struct{}, len(offered))
	for _, model := range offered {
		allowed[model] = struct{}{}
	}
	wanted := make(map[string]struct{}, len(models))
	for _, model := range models {
		model = normalizeOpenClawModelID(model)
		if model == "" {
			continue
		}
		if _, ok := allowed[model]; !ok {
			return OpenClawWorkspaceModels{}, ErrOpenClawWorkspaceModelsUnknown
		}
		wanted[model] = struct{}{}
	}
	if len(wanted) == 0 {
		return OpenClawWorkspaceModels{}, ErrOpenClawWorkspaceModelsEmpty
	}
	choice := OpenClawWorkspaceModels{}
	for _, model := range offered {
		if _, ok := wanted[model]; ok {
			choice.Models = append(choice.Models, model)
		}
	}
	defaultModel = normalizeOpenClawModelID(defaultModel)
	if _, ok := wanted[defaultModel]; ok && defaultModel != "" {
		choice.DefaultModel = defaultModel
	} else if defaultModel != "" {
		return OpenClawWorkspaceModels{}, ErrOpenClawWorkspaceModelsUnknown
	}
	return choice, nil
}

// SetWorkspaceModels saves an administrator's model choice for a workspace and applies it to the cell. A choice
// equal to the group's own list and default is the same as no choice and is cleared.
func (s *OpenClawService) SetWorkspaceModels(ctx context.Context, instanceID int64, models []string, defaultModel string) (OpenClawInstance, error) {
	tenant, err := s.workspaceTenant(ctx, instanceID)
	if err != nil {
		return OpenClawInstance{}, err
	}
	group, err := s.openClawMappingGroup(ctx)
	if err != nil {
		return OpenClawInstance{}, err
	}
	offer, enabled, err := configuredOpenClawModelMapping(strings.Repeat("x", 32), group)
	if err != nil {
		return OpenClawInstance{}, err
	}
	if !enabled {
		return OpenClawInstance{}, ErrOpenClawModelMappingOff
	}
	offered := make([]string, 0, len(offer.Models))
	for _, model := range offer.Models {
		offered = append(offered, model.Alias)
	}
	choice, err := normalizeWorkspaceModels(offered, models, defaultModel)
	if err != nil {
		return OpenClawInstance{}, err
	}
	choices, err := s.loadWorkspaceModels(ctx)
	if err != nil {
		return OpenClawInstance{}, err
	}
	sameAsGroup := len(choice.Models) == len(offered) && (choice.DefaultModel == "" || choice.DefaultModel == offer.DefaultModel)
	if sameAsGroup {
		delete(choices, tenant)
	} else {
		choices[tenant] = choice
	}
	if err := s.saveWorkspaceModels(ctx, choices); err != nil {
		return OpenClawInstance{}, err
	}
	return s.ReconcileInstanceAdmin(ctx, instanceID)
}

// ClearWorkspaceModels returns a workspace to its group's models and default and applies that to the cell.
func (s *OpenClawService) ClearWorkspaceModels(ctx context.Context, instanceID int64) (OpenClawInstance, error) {
	tenant, err := s.workspaceTenant(ctx, instanceID)
	if err != nil {
		return OpenClawInstance{}, err
	}
	choices, err := s.loadWorkspaceModels(ctx)
	if err != nil {
		return OpenClawInstance{}, err
	}
	if _, ok := choices[tenant]; ok {
		delete(choices, tenant)
		if err := s.saveWorkspaceModels(ctx, choices); err != nil {
			return OpenClawInstance{}, err
		}
	}
	return s.ReconcileInstanceAdmin(ctx, instanceID)
}

func (s *OpenClawService) workspaceTenant(ctx context.Context, instanceID int64) (string, error) {
	var tenant string
	var scheduled sql.NullTime
	err := s.db.QueryRowContext(ctx, `SELECT tenant_slug, deletion_scheduled_at FROM openclaw_instances WHERE id = $1`, instanceID).Scan(&tenant, &scheduled)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrOpenClawInstanceNotFound
	}
	if err != nil {
		return "", err
	}
	if scheduled.Valid {
		return "", ErrOpenClawDeletionScheduled
	}
	return tenant, nil
}
