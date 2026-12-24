package service

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"slices"
	"strings"
	"sync"
	"time"
)

// Workspaces and the model policy are kept in step by looking, not by remembering (owner, 24 December 2026: the page
// showed gpt-5.6-terra for a workspace that ran gpt-6.2-sol). AG reads what each cell offers and uses, compares it
// with the policy (openclaw_models.go), and writes only a cell that differs. The cell's answer to a write is its state
// read back, so a delivery is shown as done only when the cell holds it.

// OpenClawCellModels is what a cell really offers and uses (openclawworker.CellModels).
type OpenClawCellModels struct {
	Default string               `json:"default"`
	Models  []string             `json:"models"`
	Agents  []OpenClawAgentModel `json:"agents"`
	// Chats counts chats whose user picked another model than their agent's; nil when the cell did not say.
	Chats []OpenClawChatModel `json:"chats"`
	Key   string              `json:"key,omitempty"`
}

type OpenClawAgentModel struct {
	ID    string `json:"id"`
	Model string `json:"model"`
}

type OpenClawChatModel struct {
	Agent string `json:"agent"`
	Model string `json:"model"`
	Count int    `json:"count"`
}

// OpenClawFleetModeler is implemented by fleet clients that can read and change a live cell's models.
type OpenClawFleetModeler interface {
	Models(ctx context.Context, tenant string, chats bool) (OpenClawCellModels, error)
	ApplyModels(ctx context.Context, tenant string, mapping OpenClawModelMapping) (OpenClawCellModels, error)
}

var (
	// ErrOpenClawWorkerOutdated: the fleet worker answers 400 to an action it does not know.
	ErrOpenClawWorkerOutdated = errors.New("the ClawHub worker must be updated before it can read or change models")
	// ErrOpenClawCellBusy: the cell is being written; the background pass delivers what is left.
	ErrOpenClawCellBusy = errors.New("the workspace is being changed right now")
)

type openClawWorkerError struct{ status int }

func (e openClawWorkerError) Error() string {
	return fmt.Sprintf("openclaw worker returned HTTP %d", e.status)
}

func (c *HTTPOpenClawFleetClient) Models(ctx context.Context, tenant string, chats bool) (OpenClawCellModels, error) {
	return c.modelAction(ctx, "models", tenant, map[string]bool{"chats": chats})
}

func (c *HTTPOpenClawFleetClient) ApplyModels(ctx context.Context, tenant string, mapping OpenClawModelMapping) (OpenClawCellModels, error) {
	return c.modelAction(ctx, "apply-models", tenant, mapping)
}

func (c *HTTPOpenClawFleetClient) modelAction(ctx context.Context, action, tenant string, request any) (OpenClawCellModels, error) {
	body, err := json.Marshal(request)
	if err != nil {
		return OpenClawCellModels{}, err
	}
	result, err := c.callBody(ctx, action, tenant, strings.NewReader(string(body)))
	var refused openClawWorkerError
	if errors.As(err, &refused) {
		switch refused.status {
		case http.StatusBadRequest:
			return OpenClawCellModels{}, ErrOpenClawWorkerOutdated
		case http.StatusConflict:
			return OpenClawCellModels{}, ErrOpenClawCellBusy
		}
	}
	if err != nil {
		return OpenClawCellModels{}, err
	}
	if result.Models == nil {
		return OpenClawCellModels{}, errors.New("openclaw worker returned no model report")
	}
	return *result.Models, nil
}

// How a workspace stands to the policy, as the admin page shows it.
const (
	OpenClawModelSyncSynced  = "synced"
	OpenClawModelSyncPending = "pending"
	OpenClawModelSyncFailed  = "failed"
	// OpenClawModelSyncUnread: AG has no reading of this workspace (it is stopped, or its worker cannot tell).
	OpenClawModelSyncUnread = "unread"
)

const (
	// openClawLiveFresh spares the cells when several administrators have the page open.
	openClawLiveFresh = 10 * time.Second
	// openClawDeliveryRetry spaces out writes to a cell whose last write failed.
	openClawDeliveryRetry = 10 * time.Minute
	openClawReadTimeout   = 25 * time.Second
	openClawWriteTimeout  = 100 * time.Second
	// openClawCellsAtOnce bounds the commands started on the fleet host at the same time.
	openClawCellsAtOnce = 4
)

type openClawLiveCell struct {
	models   *OpenClawCellModels
	readAt   time.Time
	triedAt  time.Time
	chatsAt  time.Time // the last time the chats were asked for
	failedAt time.Time // the last write failed; zero after one that succeeded
}

type openClawLiveModels struct {
	mu    sync.Mutex
	cells map[string]openClawLiveCell
	// reading lets a second reader wait for the first one's answer instead of asking the cells again.
	reading sync.Mutex
	// kick asks the background pass to run now.
	kickOnce sync.Once
	kick     chan struct{}
}

func (l *openClawLiveModels) get(tenant string) openClawLiveCell {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.cells[tenant]
}

func (l *openClawLiveModels) update(tenant string, change func(*openClawLiveCell)) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.cells == nil {
		l.cells = map[string]openClawLiveCell{}
	}
	cell := l.cells[tenant]
	change(&cell)
	l.cells[tenant] = cell
}

func (l *openClawLiveModels) keep(tenant string, models OpenClawCellModels) {
	l.update(tenant, func(cell *openClawLiveCell) {
		// Most answers come without the chats: keep the ones read before.
		if models.Chats == nil && cell.models != nil {
			models.Chats = cell.models.Chats
		}
		cell.models, cell.readAt, cell.triedAt = &models, time.Now().UTC(), time.Now()
	})
}

func (l *openClawLiveModels) kicked() chan struct{} {
	l.kickOnce.Do(func() { l.kick = make(chan struct{}, 1) })
	return l.kick
}

type openClawModelCell struct {
	tenant   string
	apiKeyID int64
	live     bool
}

const openClawModelCellSQL = `
	SELECT i.tenant_slug, link.api_key_id, i.status
	FROM openclaw_instances i
	JOIN openclaw_api_keys link ON link.instance_id = i.id
	JOIN api_keys k ON k.id = link.api_key_id AND k.deleted_at IS NULL
	WHERE i.deletion_scheduled_at IS NULL`

func (s *OpenClawService) modelCells(ctx context.Context) ([]openClawModelCell, error) {
	rows, err := s.db.QueryContext(ctx, openClawModelCellSQL+` ORDER BY i.id ASC`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	var cells []openClawModelCell
	for rows.Next() {
		cell, err := scanOpenClawModelCell(rows)
		if err != nil {
			return nil, err
		}
		cells = append(cells, cell)
	}
	return cells, rows.Err()
}

func (s *OpenClawService) modelCell(ctx context.Context, instanceID int64) (openClawModelCell, error) {
	var scheduled sql.NullTime
	err := s.db.QueryRowContext(ctx, `SELECT deletion_scheduled_at FROM openclaw_instances WHERE id = $1`, instanceID).Scan(&scheduled)
	if errors.Is(err, sql.ErrNoRows) {
		return openClawModelCell{}, ErrOpenClawInstanceNotFound
	}
	if err != nil {
		return openClawModelCell{}, err
	}
	if scheduled.Valid {
		return openClawModelCell{}, ErrOpenClawDeletionScheduled
	}
	cell, err := scanOpenClawModelCell(s.db.QueryRowContext(ctx, openClawModelCellSQL+` AND i.id = $1`, instanceID))
	if errors.Is(err, sql.ErrNoRows) {
		return openClawModelCell{}, errors.New("the workspace has no billing key; apply again to repair it")
	}
	return cell, err
}

func scanOpenClawModelCell(row openClawScanner) (openClawModelCell, error) {
	var cell openClawModelCell
	var status string
	err := row.Scan(&cell.tenant, &cell.apiKeyID, &status)
	cell.live = status == "ready" || status == "running"
	return cell, err
}

func (s *OpenClawService) modeler() (OpenClawFleetModeler, bool) {
	if s.fleet == nil || !s.fleet.Enabled() {
		return nil, false
	}
	modeler, ok := s.fleet.(OpenClawFleetModeler)
	return modeler, ok
}

// RefreshLiveModels reads every live cell that was not read a moment ago. A cell that does not answer keeps its last
// reading, with the time it was taken. The chats cost a cell a few seconds of CPU, so they are read only on request.
func (s *OpenClawService) RefreshLiveModels(ctx context.Context, chats bool) error {
	cells, err := s.modelCells(ctx)
	if err != nil {
		return err
	}
	return s.readLiveModels(ctx, cells, chats)
}

func (s *OpenClawService) readLiveModels(ctx context.Context, cells []openClawModelCell, chats bool) error {
	modeler, ok := s.modeler()
	if !ok {
		return nil
	}
	s.live.reading.Lock()
	defer s.live.reading.Unlock()
	due := slices.DeleteFunc(slices.Clone(cells), func(cell openClawModelCell) bool {
		last := s.live.get(cell.tenant)
		return !cell.live || (time.Since(last.triedAt) < openClawLiveFresh && (!chats || time.Since(last.chatsAt) < openClawLiveFresh))
	})
	return eachOpenClawCell(due, func(cell openClawModelCell) error {
		readCtx, cancel := context.WithTimeout(ctx, openClawReadTimeout)
		defer cancel()
		models, err := modeler.Models(readCtx, cell.tenant, chats)
		s.live.update(cell.tenant, func(live *openClawLiveCell) {
			live.triedAt = time.Now()
			if chats {
				live.chatsAt = live.triedAt
			}
		})
		if err != nil {
			return fmt.Errorf("%s: %w", cell.tenant, err)
		}
		s.live.keep(cell.tenant, models)
		return nil
	})
}

func eachOpenClawCell(cells []openClawModelCell, visit func(openClawModelCell) error) error {
	failures := make([]error, len(cells))
	slots := make(chan struct{}, openClawCellsAtOnce)
	var wait sync.WaitGroup
	for i, cell := range cells {
		slots <- struct{}{}
		wait.Go(func() {
			defer func() { <-slots }()
			failures[i] = visit(cell)
		})
	}
	wait.Wait()
	return errors.Join(failures...)
}

func openClawKeyMark(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:])[:16]
}

// syncState compares a cell's last reading with what it should offer.
func (l *openClawLiveModels) syncState(tenant string, offer []string, owed bool) string {
	live := l.get(tenant)
	switch {
	case !live.failedAt.IsZero():
		return OpenClawModelSyncFailed
	case live.models == nil:
		return OpenClawModelSyncUnread
	case owed || !sameOpenClawModels(live.models.Models, offer):
		return OpenClawModelSyncPending
	}
	return OpenClawModelSyncSynced
}

func sameOpenClawModels(a, b []string) bool {
	return len(a) == len(b) && len(withoutModels(a, b)) == 0 && len(withoutModels(b, a)) == 0
}

// deliverModels brings one cell in line with the policy and keeps what it answers. A default that was owed is settled
// here: delivered, or dropped when the workspace has meanwhile chosen for itself.
func (s *OpenClawService) deliverModels(ctx context.Context, cell openClawModelCell, group *Group, policy *openClawModelPolicy) error {
	modeler, ok := s.modeler()
	if !ok {
		return ErrOpenClawFleetDisabled
	}
	key, err := s.apiKeys.GetByID(ctx, cell.apiKeyID)
	if err != nil {
		return fmt.Errorf("load openclaw billing key: %w", err)
	}
	mapping, enabled, err := policy.mappingFor(group, cell.tenant, key.Key)
	if err != nil {
		return err
	}
	if !enabled {
		return ErrOpenClawModelMappingOff
	}
	ctx, cancel := context.WithTimeout(ctx, openClawWriteTimeout)
	defer cancel()
	owed, owes := policy.Owed[cell.tenant]
	if owes && owed.OnlyFrom != "" {
		// Ask the cell now, not the last reading: its user may have chosen a moment ago.
		models, err := modeler.Models(ctx, cell.tenant, false)
		if err != nil {
			return s.deliveryFailed(cell.tenant, err)
		}
		s.live.keep(cell.tenant, models)
		if models.Default == owed.OnlyFrom && slices.Contains(policy.workspaceOffer(group, cell.tenant), owed.Model) {
			mapping.DefaultModel, mapping.SetDefault = owed.Model, true
		}
	}
	models, err := modeler.ApplyModels(ctx, cell.tenant, mapping)
	if err != nil {
		return s.deliveryFailed(cell.tenant, err)
	}
	s.live.keep(cell.tenant, models)
	s.live.update(cell.tenant, func(live *openClawLiveCell) { live.failedAt = time.Time{} })
	if owes {
		return s.settleOwedDefault(ctx, group, cell.tenant, owed)
	}
	return nil
}

func (s *OpenClawService) deliveryFailed(tenant string, err error) error {
	// A busy cell is only late, and an outdated worker has not touched it: neither is a failed write.
	if !errors.Is(err, ErrOpenClawCellBusy) && !errors.Is(err, ErrOpenClawWorkerOutdated) {
		s.live.update(tenant, func(live *openClawLiveCell) { live.failedAt = time.Now().UTC() })
	}
	return err
}

// settleOwedDefault forgets a delivered default, unless an administrator chose another one meanwhile.
func (s *OpenClawService) settleOwedDefault(ctx context.Context, group *Group, tenant string, owed openClawOwedDefault) error {
	_, err := s.updateModelPolicy(ctx, group, func(policy *openClawModelPolicy) error {
		if policy.Owed[tenant] == owed {
			delete(policy.Owed, tenant)
		}
		return nil
	})
	return err
}

// DeliverModels is one background pass: it reads every live cell and writes the ones that differ from the policy.
// One cell goes first; only when it holds the change do the others follow, so a change that breaks a cell stops there.
func (s *OpenClawService) DeliverModels(ctx context.Context) error {
	if _, ok := s.modeler(); !ok || s.apiKeys == nil {
		return nil
	}
	if _, enabled, err := openClawModelMapping(strings.Repeat("x", 32), []string{"any"}, ""); err != nil || !enabled {
		return err
	}
	group, err := s.apiKeys.findOpenClawGroup(ctx)
	if err != nil || group == nil {
		return err
	}
	cells, err := s.modelCells(ctx)
	if err != nil {
		return err
	}
	readErr := s.readLiveModels(ctx, cells, false)
	policy, joined, err := s.modelPolicy(ctx, group)
	if err != nil {
		return err
	}
	if joined {
		if policy, err = s.updateModelPolicy(ctx, group, func(*openClawModelPolicy) error { return nil }); err != nil {
			return err
		}
	}
	due := slices.DeleteFunc(cells, func(cell openClawModelCell) bool { return !s.deliveryDue(ctx, cell, group, policy) })
	if len(due) == 0 {
		return readErr
	}
	deliver := func(cell openClawModelCell) error {
		if err := s.deliverModels(ctx, cell, group, policy); err != nil && !errors.Is(err, ErrOpenClawCellBusy) {
			return fmt.Errorf("%s: %w", cell.tenant, err)
		}
		return nil
	}
	if err := deliver(due[0]); err != nil {
		return errors.Join(readErr, err)
	}
	return errors.Join(readErr, eachOpenClawCell(due[1:], deliver))
}

func (s *OpenClawService) deliveryDue(ctx context.Context, cell openClawModelCell, group *Group, policy *openClawModelPolicy) bool {
	live := s.live.get(cell.tenant)
	if !cell.live || live.models == nil || time.Since(live.failedAt) < openClawDeliveryRetry {
		return false
	}
	if _, owed := policy.Owed[cell.tenant]; owed || !live.failedAt.IsZero() || !sameOpenClawModels(live.models.Models, policy.workspaceOffer(group, cell.tenant)) {
		return true
	}
	if live.models.Key == "" {
		return false
	}
	key, err := s.apiKeys.GetByID(ctx, cell.apiKeyID)
	return err == nil && openClawKeyMark(key.Key) != live.models.Key
}

// openClawModelSyncEnabled: OPENCLAW_MODEL_SYNC_ENABLED=0 stops the background pass. It is on otherwise: a delivery
// keeps a cell's own settings and choices, leaves the gateway section alone and restarts nothing.
func openClawModelSyncEnabled() bool {
	return strings.TrimSpace(os.Getenv("OPENCLAW_MODEL_SYNC_ENABLED")) != "0"
}

func (s *OpenClawService) deliverModelsSoon() {
	select {
	case s.live.kicked() <- struct{}{}:
	default:
	}
}

// StartModelSyncWorker runs DeliverModels shortly after startup, on every interval, and when a change was saved.
func (s *OpenClawService) StartModelSyncWorker(initialDelay, interval time.Duration) {
	if s == nil || s.db == nil || !openClawModelSyncEnabled() {
		return
	}
	if interval <= 0 {
		interval = 2 * time.Minute
	}
	go func() {
		timer := time.NewTimer(initialDelay)
		defer timer.Stop()
		for {
			select {
			case <-timer.C:
			case <-s.live.kicked():
			}
			ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
			_ = s.DeliverModels(ctx)
			cancel()
			timer.Reset(interval)
		}
	}()
}
