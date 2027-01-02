package modelcheck

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/library"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
)

const (
	tickEvery  = time.Minute
	aliveEvery = 20 * time.Second
	catchUp    = 24 * time.Hour // a planned time that is older is skipped, and the administrator is told
	syncEvery  = 7 * 24 * time.Hour
	syncRetry  = 6 * time.Hour // after the fork could not be reached
	weeksShown = 26
	runsShown  = 30
	pastShown  = 26 * 7 * 24 * time.Hour // tests of single accounts are kept this long
	savedShown = 12                      // rounds of ours that newer library data must still recognise

	settingLibrary = "model_check_library"  // SyncState as JSON
	settingQueue   = "model_check_accounts" // queue as JSON
)

// Settings is the part of the settings table that the check uses. An unknown key gives an empty value.
type Settings interface {
	Get(ctx context.Context, key string) (string, error)
	Set(ctx context.Context, key, value string) error
}

// Deps is what the check needs from the rest of the server.
type Deps struct {
	Store    Store
	Books    *Books
	Settings Settings
	Visible  func(ctx context.Context) bool
	// Room says whether an account that may answer this model for this group is free enough.
	Room func(ctx context.Context, groupID int64, model string) (bool, error)
	// Accounts gives the test of single accounts its way around the choice of an account.
	Accounts Accounts
	// Names lists the models that a key of this group may ask for.
	Names func(ctx context.Context, groupID int64) []string
	// Tell sends a message to the administrators. render gets the language, "zh" or "en".
	Tell    func(ctx context.Context, render func(lang string) string)
	BaseURL string // our own gateway, before /v1
	Client  *http.Client
	Now     func() time.Time
	Sleep   func(ctx context.Context, d time.Duration)
	Log     *slog.Logger
}

// Service plans the runs and works on them, one at a time in the whole installation.
type Service struct {
	Deps
	ctx    context.Context
	cancel context.CancelFunc
	wake   chan struct{}
	start  sync.Once
	done   sync.WaitGroup

	mu     sync.Mutex
	active context.CancelFunc // stops the run of this process

	settingsMu sync.Mutex // one change of a stored setting at a time
}

// New prepares the service; Start runs it.
func New(d Deps) *Service {
	if d.Now == nil {
		d.Now = time.Now
	}
	if d.Sleep == nil {
		d.Sleep = sleep
	}
	if d.Log == nil {
		d.Log = slog.Default()
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Service{Deps: d, ctx: ctx, cancel: cancel, wake: make(chan struct{}, 1)}
}

func sleep(ctx context.Context, d time.Duration) {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-ctx.Done():
	case <-timer.C:
	}
}

// Start begins the minute's look at the plan.
func (s *Service) Start() {
	s.start.Do(func() {
		s.done.Go(func() {
			for {
				// The first look waits too: the gateway that the check asks is this very server, and it is still starting.
				select {
				case <-s.ctx.Done():
					return
				case <-s.wake:
				case <-time.After(tickEvery):
				}
				s.pass(s.ctx)
			}
		})
	})
}

// Stop ends the requests on their way and waits. An open run goes on after the next start.
func (s *Service) Stop() {
	if s == nil {
		return
	}
	s.cancel()
	s.done.Wait()
}

// pass looks once whether there is work, and does it.
func (s *Service) pass(ctx context.Context) {
	defer func() {
		if r := recover(); r != nil {
			s.Log.Error("model_check_panic", "recover", r)
		}
	}()
	cfg, err := s.config(ctx)
	if err != nil {
		s.warn(ctx, "model_check_config_failed", err)
		return
	}
	lock, err := s.Store.Lock(ctx)
	if err != nil || lock == nil { // nil: another process is at work
		s.warn(ctx, "model_check_lock_failed", err)
		return
	}
	defer lock.Release()
	open, err := s.Store.Open(ctx)
	if err != nil {
		s.warn(ctx, "model_check_read_failed", err)
		return
	}
	if open == nil && s.due(ctx, cfg) {
		if open, err = s.plan(ctx, cfg); err != nil {
			s.warn(ctx, "model_check_plan_failed", err)
			return
		}
	}
	if open == nil && (cfg.Enabled || cfg.Accounts.Enabled) && s.syncDue(ctx) {
		s.sync(ctx)
		return
	}
	if open == nil {
		choices, err := s.nextAccount(ctx, cfg)
		if err == nil && choices != nil {
			open, err = s.planAccount(ctx, cfg, choices)
		}
		if err != nil {
			s.warn(ctx, "model_check_accounts_failed", err)
			return
		}
	}
	if open != nil {
		s.work(ctx, lock, cfg, open)
		if open.Account() != 0 {
			if open, err = s.Store.Open(ctx); err == nil && open == nil {
				s.hurry() // the next account need not wait for the next minute; a run that could not end must
			}
		}
	}
}

// hurry makes the next look at the plan happen at once.
func (s *Service) hurry() {
	select {
	case s.wake <- struct{}{}:
	default:
	}
}

func (s *Service) warn(ctx context.Context, what string, err error) {
	if err != nil && ctx.Err() == nil {
		s.Log.Warn(what, "error", err)
	}
}

// due says whether a planned time has come that has no run yet.
func (s *Service) due(ctx context.Context, cfg Config) bool {
	last, _ := cfg.Due(s.Now())
	if !cfg.Enabled || last.Before(cfg.Since) {
		return false
	}
	has, err := s.Store.HasWeekly(ctx, last)
	s.warn(ctx, "model_check_read_failed", err)
	return err == nil && !has
}

// plan writes the run of the planned time. A time that passed long ago is written down as skipped.
func (s *Service) plan(ctx context.Context, cfg Config) (*Run, error) {
	last, _ := cfg.Due(s.Now())
	run, err := s.newRun(Weekly, last, cfg, cfg.Models)
	if err != nil {
		return nil, err
	}
	if s.Now().Sub(last) > catchUp {
		at := s.Now()
		run.State, run.FinishedAt, run.Note = Skipped, &at, "the server could not start the run within a day"
		if err := s.Store.Create(ctx, run); err != nil {
			return nil, err
		}
		s.tell(ctx, run)
		return nil, nil
	}
	return run, s.Store.Create(ctx, run)
}

func (s *Service) newRun(kind Kind, due time.Time, cfg Config, models []Choice) (*Run, error) {
	lib, err := s.Books.Current()
	if err != nil {
		return nil, err
	}
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil {
		return nil, err
	}
	seed := binary.LittleEndian.Uint64(b[:]) & math.MaxInt64
	return &Run{
		Kind: kind, State: Queued, DueAt: due, Seed: int64(seed), TestVersion: quiz.Version, Questions: quiz.Generate(seed),
		Library: lib.Info.Commit, LibraryDate: lib.Info.BuiltAt, Models: models, ModelBudget: cfg.ModelBudget, RunBudget: cfg.RunBudget,
	}, nil
}

// work does an open run to its end, or until this process stops.
func (s *Service) work(ctx context.Context, lock *Lock, cfg Config, run *Run) {
	runCtx, cancel := context.WithCancel(ctx)
	defer cancel()
	s.mu.Lock()
	s.active = cancel
	s.mu.Unlock()
	defer func() { s.mu.Lock(); s.active = nil; s.mu.Unlock() }()

	end := func(state State, note string) {
		endCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if err := s.Store.End(endCtx, run.ID, state, note); err != nil {
			s.Log.Error("model_check_end_failed", "run", run.ID, "error", err)
			return
		}
		if ended, err := s.Store.Get(endCtx, run.ID); err == nil {
			s.tell(endCtx, ended)
		}
	}
	r := &runner{run: run, store: s.Store, now: s.Now, sleep: s.Sleep, log: s.Log}
	if id := run.Account(); id != 0 {
		s.forAccount(r, id)
	} else {
		key, err := s.Store.Key(runCtx, cfg.KeyID)
		if err != nil {
			if ctx.Err() == nil {
				end(Failed, err.Error())
			}
			return
		}
		r.client, r.baseURL, r.key, r.lanes = s.Client, s.BaseURL, key.Secret, weekLanes
		r.room = func(ctx context.Context, model string) (bool, error) { return s.Room(ctx, key.GroupID, model) }
	}
	lib, err := s.Books.Current()
	if err != nil {
		end(Failed, "the fingerprint library cannot be read")
		return
	}
	spent, err := s.Store.Replies(runCtx, run.ID, "")
	if err == nil {
		err = s.Store.Begin(runCtx, run.ID)
	}
	if err != nil {
		s.warn(ctx, "model_check_start_failed", err)
		return // the next pass tries again
	}
	if run.StartedAt == nil {
		at := s.Now()
		run.StartedAt = &at
	}
	go func() {
		_ = guard(s.Log, func() error { s.watch(runCtx, lock, run.ID, cancel); return nil })
	}()

	r.lib, r.purse = lib, newPurse(run, spent)
	s.Log.Info("model_check_run", "run", run.ID, "kind", run.Kind, "account", run.Account(), "models", len(run.Models))
	err = r.all(runCtx)
	switch {
	case ctx.Err() != nil: // the server stops; the run stays open
	case runCtx.Err() != nil: // an administrator stopped it, or the lock is gone; the table knows which
	case err != nil:
		s.Log.Error("model_check_run_failed", "run", run.ID, "error", err)
		note := "the run could not go on: a result could not be stored or scored"
		if errors.Is(err, errCrashed) {
			note = "the run could not go on: " + err.Error()
		}
		end(Failed, note)
	default:
		end(Finished, strings.Join(r.notes, "\n"))
	}
}

// watch ends the run when the lock is lost or when an administrator stopped it, here or in another process.
func (s *Service) watch(ctx context.Context, lock *Lock, id int64, cancel context.CancelFunc) {
	for {
		s.Sleep(ctx, aliveEvery)
		if ctx.Err() != nil {
			return
		}
		run, err := s.Store.Open(ctx)
		if !lock.Alive(ctx) || err == nil && (run == nil || run.ID != id) {
			cancel()
			return
		}
	}
}

// config reads the stored plan over the default one.
func (s *Service) config(ctx context.Context) (Config, error) {
	cfg := DefaultConfig()
	value, err := s.Settings.Get(ctx, SettingConfig)
	if err != nil || value == "" {
		return cfg, err
	}
	models, accounts := cfg.Models, cfg.Accounts
	cfg.Models, cfg.Accounts = nil, AccountPlan{}
	if err := json.Unmarshal([]byte(value), &cfg); err != nil {
		return DefaultConfig(), fmt.Errorf("the stored plan is not valid: %w", err)
	}
	if cfg.Models == nil {
		cfg.Models = models
	}
	if cfg.Accounts.Every == 0 { // stored before the accounts had a plan: they follow the switch of the week
		accounts.Enabled = cfg.Enabled
		cfg.Accounts = accounts
	}
	return cfg, nil
}

// SetConfig stores a new plan. A changed time counts from now, so that saving never starts a run for a time that passed.
func (s *Service) SetConfig(ctx context.Context, cfg Config) error {
	if err := cfg.Check(); err != nil {
		return &Invalid{Reason: err.Error()}
	}
	if cfg.KeyID != 0 {
		if _, err := s.Store.Key(ctx, cfg.KeyID); err != nil {
			return &Invalid{Reason: err.Error()}
		}
	}
	s.settingsMu.Lock()
	defer s.settingsMu.Unlock()
	old, err := s.config(ctx)
	if err != nil {
		s.warn(ctx, "model_check_config_failed", err)
	}
	if cfg.Since = old.Since; err != nil || !cfg.SamePlan(old) {
		cfg.Since = s.Now().UTC().Truncate(time.Second)
	}
	cfg.Accounts = old.Accounts // SetAccountPlan changes it
	return s.store(ctx, SettingConfig, cfg)
}

// SetAccountPlan stores how often the accounts are tested.
func (s *Service) SetAccountPlan(ctx context.Context, plan AccountPlan) error {
	if err := plan.Check(); err != nil {
		return &Invalid{Reason: err.Error()}
	}
	s.settingsMu.Lock()
	defer s.settingsMu.Unlock()
	cfg, err := s.config(ctx)
	if err != nil {
		return err // the plan of the week would be lost
	}
	cfg.Accounts = plan
	if err := s.store(ctx, SettingConfig, cfg); err != nil {
		return err
	}
	s.hurry()
	return nil
}

func (s *Service) store(ctx context.Context, key string, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return s.Settings.Set(ctx, key, string(data))
}

// RunNow queues a test of one model outside the week. It takes the effort of the list when the model is on it.
func (s *Service) RunNow(ctx context.Context, model string) error {
	cfg, err := s.config(ctx)
	if err != nil {
		return err
	}
	choice := Choice{Model: strings.TrimSpace(model), Effort: "high"}
	if i := slices.IndexFunc(cfg.Models, func(c Choice) bool { return c.Model == choice.Model }); i >= 0 {
		choice = cfg.Models[i]
	}
	one := cfg
	one.Models = []Choice{choice}
	if err := one.Check(); err != nil {
		return &Invalid{Reason: err.Error()}
	}
	if _, err := s.Store.Key(ctx, cfg.KeyID); err != nil {
		return &Invalid{Reason: err.Error()}
	}
	run, err := s.newRun(Single, s.Now(), cfg, one.Models)
	if err != nil {
		return err
	}
	if err := s.Store.Create(ctx, run); err != nil {
		return err
	}
	s.hurry()
	return nil
}

// StopRun ends the open run and empties the queue of the accounts. What the run has is kept.
func (s *Service) StopRun(ctx context.Context) error {
	waited := false
	err := s.changeQueue(ctx, func(q *queue) bool {
		waited = len(q.Asked) > 0
		q.Asked = nil
		return waited
	})
	if err != nil {
		return err
	}
	run, err := s.Store.Open(ctx)
	if err != nil {
		return err
	}
	if run == nil {
		if waited {
			return nil
		}
		return ErrNotFound
	}
	if err := s.Store.End(ctx, run.ID, Stopped, "stopped by an administrator"); err != nil {
		return err
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active != nil {
		s.active()
	}
	return nil
}

// SetHidden takes a week off the customers' page, or puts it back.
func (s *Service) SetHidden(ctx context.Context, id int64, hidden bool) error {
	return s.Store.Hide(ctx, id, hidden)
}

// Page is the newest week with its drawings, and the weeks before it.
func (s *Service) Page(ctx context.Context) (*Page, error) {
	runs, err := s.Store.Ended(ctx, true, weeksShown)
	if err != nil {
		return nil, err
	}
	page := &Page{Weeks: make([]Week, len(runs))}
	for i, r := range runs {
		page.Weeks[i] = week(r, false)
	}
	if len(runs) > 0 {
		if page.Week, err = s.Week(ctx, runs[0].ID); err != nil {
			return nil, err
		}
	}
	return page, nil
}

// shown returns a run that customers may see.
func (s *Service) shown(ctx context.Context, id int64) (*Run, error) {
	r, err := s.Store.Get(ctx, id)
	if err == nil && (r.Kind != Weekly || r.Hidden || !r.State.Ended()) {
		return nil, ErrNotFound
	}
	return r, err
}

// Week is one week with its drawings.
func (s *Service) Week(ctx context.Context, id int64) (*Week, error) {
	r, err := s.shown(ctx, id)
	if err != nil {
		return nil, err
	}
	w := week(r, true)
	return &w, nil
}

// Detail is what stands behind one result.
func (s *Service) Detail(ctx context.Context, id int64, model string) (*Detail, error) {
	r, err := s.shown(ctx, id)
	if err != nil {
		return nil, err
	}
	if !slices.ContainsFunc(r.Results, func(res Result) bool { return res.Model == model }) {
		return nil, ErrNotFound
	}
	replies, err := s.Store.Replies(ctx, id, model)
	if err != nil {
		return nil, err
	}
	d := detail(r, replies)
	return &d, nil
}

// Admin is everything that the administrator's part shows.
func (s *Service) Admin(ctx context.Context) (*AdminView, error) {
	cfg, err := s.config(ctx)
	if err != nil {
		s.warn(ctx, "model_check_config_failed", err)
	}
	v := &AdminView{Config: cfg, Runs: []AdminRun{}, KnownModels: []string{}, Entries: []string{}, Visible: s.Deps.Visible(ctx), Efforts: Efforts}
	if cfg.Enabled {
		_, next := cfg.Due(s.Now())
		v.NextAt = &next
	}
	if v.Keys, err = s.Store.Keys(ctx); err != nil {
		return nil, err
	}
	if cfg.KeyID != 0 {
		if key, err := s.Store.Key(ctx, cfg.KeyID); err != nil {
			v.KeyProblem = err.Error()
		} else {
			v.KnownModels = s.Names(ctx, key.GroupID)
		}
	}
	if lib, err := s.Books.Current(); err != nil {
		v.Library.Problem = "the fingerprint library cannot be read"
	} else {
		state := s.syncState(ctx)
		v.Library = LibraryView{Date: lib.Info.BuiltAt, Commit: lib.Info.Commit, Models: len(lib.Models), CheckedAt: state.CheckedAt, Problem: state.Problem}
		for id := range lib.Models {
			v.Entries = append(v.Entries, id)
		}
		slices.Sort(v.Entries)
	}
	open, err := s.Store.Open(ctx)
	if err != nil {
		return nil, err
	}
	if open != nil {
		r := adminRun(open)
		v.Current = &r
	}
	runs, err := s.Store.Ended(ctx, false, runsShown)
	if err != nil {
		return nil, err
	}
	for _, r := range runs {
		v.Runs = append(v.Runs, adminRun(r))
	}
	return v, nil
}

// AdminRunDetail lists every request of a run with its technical side.
func (s *Service) AdminRunDetail(ctx context.Context, id int64) (*AdminDetail, error) {
	r, err := s.Store.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	replies, err := s.Store.Replies(ctx, id, "")
	if err != nil {
		return nil, err
	}
	d := &AdminDetail{Run: adminRun(r), Replies: make([]AdminReply, len(replies))}
	for i, p := range replies {
		d.Replies[i] = AdminReply{
			Model: p.Model, Part: p.Part, Round: p.Round, Slot: p.Slot, Status: string(p.Status), AnsweredBy: p.AnsweredBy, Detail: p.Detail, RequestID: p.RequestID,
			Effort: p.Effort, Seconds: p.Took.Seconds(), Input: p.Usage.Input, Output: p.Usage.Output, Thinking: p.Usage.Thinking, Attempts: p.Attempts, At: p.At,
		}
	}
	return d, nil
}

// Visible is the page's switch in the settings.
func (s *Service) Visible(ctx context.Context) bool { return s.Deps.Visible(ctx) }

func (s *Service) syncState(ctx context.Context) (state SyncState) {
	value, err := s.Settings.Get(ctx, settingLibrary)
	if err != nil || value == "" || json.Unmarshal([]byte(value), &state) != nil {
		return SyncState{}
	}
	return state
}

func (s *Service) syncDue(ctx context.Context) bool {
	state := s.syncState(ctx)
	if state.CheckedAt == nil {
		return true
	}
	wait := syncEvery
	if state.Commit == "" {
		wait = syncRetry
	}
	return s.Now().Sub(*state.CheckedAt) >= wait
}

// sync looks for newer library data. It never runs together with a test, because both hold the same lock.
func (s *Service) sync(ctx context.Context) {
	saved, err := s.saved(ctx)
	if err != nil {
		s.warn(ctx, "model_check_read_failed", err)
		return
	}
	last := s.syncState(ctx)
	state, changed := s.Books.Sync(ctx, saved, last)
	if ctx.Err() != nil {
		return
	}
	data, err := json.Marshal(state)
	if err == nil {
		err = s.Settings.Set(ctx, settingLibrary, string(data))
	}
	s.warn(ctx, "model_check_sync_save_failed", err)
	if changed || state.Problem != "" && state.Problem != last.Problem {
		s.Tell(ctx, func(lang string) string { return libraryNotice(lang, state, changed) })
	}
}

// saved returns our own newest rounds that matched, for the check of newer library data.
func (s *Service) saved(ctx context.Context) ([]library.Saved, error) {
	runs, err := s.Store.Ended(ctx, false, runsShown)
	if err != nil {
		return nil, err
	}
	var list []library.Saved
	seen := map[string]bool{}
	for _, r := range runs {
		for _, res := range r.Results {
			if res.Outcome != "match" || seen[res.Model] || len(list) == savedShown {
				continue
			}
			replies, err := s.Store.Replies(ctx, r.ID, res.Model)
			if err != nil {
				return nil, err
			}
			round := outputs(replies, res.Rounds)
			if len(round) != slots {
				continue
			}
			seen[res.Model] = true
			list = append(list, library.Saved{Label: res.Model, Accepted: []string{res.Entry}, Outputs: round})
		}
	}
	return list, nil
}

// KeyInfo is the internal key. Secret never leaves the process.
type KeyInfo struct {
	KeyView
	Secret  string
	GroupID int64
}

// Key reads the internal key and says in words what is wrong with it. Its owner must be an administrator: the money,
// customer and engagement numbers leave administrators out.
func (s Store) Key(ctx context.Context, id int64) (*KeyInfo, error) {
	var k KeyInfo
	var status, role, owner string
	var group sql.NullInt64
	var expires *time.Time
	err := s.DB.QueryRowContext(ctx, `SELECT k.id, k.name, k.key, k.group_id, k.status, k.expires_at, u.role, u.status
		FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.id = $1 AND k.deleted_at IS NULL AND u.deleted_at IS NULL`, id).
		Scan(&k.ID, &k.Name, &k.Secret, &group, &status, &expires, &role, &owner)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return nil, errors.New("the internal key does not exist")
	case err != nil:
		return nil, errors.New("the internal key cannot be read")
	case role != "admin" || owner != "active":
		return nil, errors.New("the internal key must belong to an administrator")
	case status != "active" || expires != nil && expires.Before(time.Now()):
		return nil, errors.New("the internal key is not active")
	case !group.Valid:
		return nil, errors.New("the internal key has no group")
	}
	k.GroupID = group.Int64
	return &k, nil
}

// Keys lists the active keys of administrators, without the secret.
func (s Store) Keys(ctx context.Context) ([]KeyView, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT k.id, k.name FROM api_keys k JOIN users u ON u.id = k.user_id
		WHERE u.role = 'admin' AND u.status = 'active' AND u.deleted_at IS NULL AND k.status = 'active' AND k.deleted_at IS NULL AND k.group_id IS NOT NULL ORDER BY k.id DESC LIMIT 200`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []KeyView{}
	for rows.Next() {
		var k KeyView
		if err := rows.Scan(&k.ID, &k.Name); err != nil {
			return nil, err
		}
		list = append(list, k)
	}
	return list, rows.Err()
}
