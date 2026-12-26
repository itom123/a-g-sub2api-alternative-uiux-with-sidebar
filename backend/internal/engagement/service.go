package engagement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

// The service runs on its own, with nothing to switch on: every minute it brings the permanent
// ledger up to date from usage_logs and recomputes every customer's forecast from the latest
// balances, top-ups and use; every fifteen minutes (and at start) it re-reads the usage window
// and refits the population models. Once a day, and when an administrator asks, it then goes back over
// the past forecasts (backtest.go); that takes longest, so no request ever waits for it. It only reads,
// except for the ledger's own two tables.
// ENGAGEMENT_DISABLED=true stops it (the page then says so).

const (
	refreshEvery = time.Minute
	refitEvery   = 15 * time.Minute
	// refreshTimeout bounds one refresh; a slow database leaves the last snapshot in place.
	refreshTimeout = 50 * time.Second
	// backtestTimeout bounds one backtest; one that failed is tried again after backtestRetry.
	backtestTimeout = 10 * time.Minute
	backtestRetry   = time.Hour
	// manualRefreshGap is the least time between refreshes an administrator asks for.
	manualRefreshGap = 10 * time.Second
)

// ErrDisabled says the service was switched off.
var ErrDisabled = errors.New("engagement: disabled")

// Service keeps the ledger and the forecasts.
type Service struct {
	store    Store
	disabled bool
	now      func() time.Time
	log      *slog.Logger

	mu        sync.RWMutex
	snapshot  *snapshot
	record    *record
	refreshMu sync.Mutex

	// asked holds an administrator's request to refit and run the backtest again.
	asked chan struct{}
	stop  chan struct{}
	done  chan struct{}
	once  sync.Once
}

// record is the last backtest and the day it was made.
type record struct {
	backtest Backtest
	today    int64
}

// snapshot is one refresh's result.
type snapshot struct {
	overview Overview
	prepared map[int64]prepared
	profiles map[int64]Profile
	draws    coefficients
	perDraw  int
	models   Models
	lines    []*timeline
	recent   map[int64]*RecentUse
	readAt   time.Time // when recent was read
	today    int64
}

// NewService prepares the service; Start runs it.
func NewService(db *sql.DB) *Service {
	return &Service{
		store:    Store{DB: db},
		disabled: db == nil || strings.EqualFold(strings.TrimSpace(os.Getenv("ENGAGEMENT_DISABLED")), "true"),
		now:      time.Now,
		log:      slog.Default().With("component", "engagement"),
		asked:    make(chan struct{}, 1),
		stop:     make(chan struct{}),
		done:     make(chan struct{}),
	}
}

// Enabled says whether the service runs.
func (s *Service) Enabled() bool { return s != nil && !s.disabled }

// Start runs the background loop (nothing when disabled).
func (s *Service) Start() {
	if !s.Enabled() {
		close(s.done)
		return
	}
	go s.loop()
}

// Stop ends the loop and waits for it.
func (s *Service) Stop() {
	if s == nil {
		return
	}
	s.once.Do(func() { close(s.stop) })
	<-s.done
}

// pass runs one piece of background work: bounded, ended by Stop, and never able to take the server
// down with it (a goroutine's panic would).
func (s *Service) pass(timeout time.Duration, work func(context.Context)) {
	select {
	case <-s.stop:
		return
	default:
	}
	defer func() {
		if r := recover(); r != nil {
			s.log.Error("engagement pass panicked", "panic", r)
		}
	}()
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	go func() {
		select {
		case <-s.stop:
			cancel()
		case <-ctx.Done():
		}
	}()
	work(ctx)
}

func (s *Service) loop() {
	defer close(s.done)
	update := func(ctx context.Context, refit bool) {
		if n, err := s.store.IngestPending(ctx); err != nil {
			s.log.Warn("ledger ingest failed", "error", err)
		} else if n > 0 {
			s.log.Debug("ledger ingested", "rows", n)
		}
		if _, err := s.refresh(ctx, refit); err != nil && !errors.Is(err, context.Canceled) {
			s.log.Warn("engagement refresh failed", "error", err)
		}
	}
	var tried time.Time
	run := func(asked bool) {
		s.pass(refreshTimeout, func(ctx context.Context) { update(ctx, asked) })
		if s.backtestDue(asked, tried) {
			tried = s.now()
			s.pass(backtestTimeout, s.backtest)
			s.pass(refreshTimeout, func(ctx context.Context) { update(ctx, false) })
		}
	}
	run(false)
	ticker := time.NewTicker(refreshEvery)
	defer ticker.Stop()
	for {
		select {
		case <-s.stop:
			return
		case <-s.asked:
			run(true)
		case <-ticker.C:
			run(false)
		}
	}
}

// backtestDue says whether to run the backtest: asked for, or the last one is not today's (and has not
// just failed).
func (s *Service) backtestDue(asked bool, tried time.Time) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.snapshot == nil {
		return false
	}
	stale := s.record == nil || s.record.today != s.snapshot.today
	return asked || stale && s.now().Sub(tried) >= backtestRetry
}

// backtest goes back over the past forecasts with the customers of the last refresh. The next refresh
// takes the record up.
func (s *Service) backtest(ctx context.Context) {
	s.mu.RLock()
	snap := s.snapshot
	s.mu.RUnlock()
	b, err := runBacktest(ctx, snap.lines, snap.models.live, snap.today, backtestCutoffs, snap.perDraw)
	if err != nil {
		if !errors.Is(err, context.Canceled) {
			s.log.Warn("engagement backtest failed", "error", err)
		}
		return
	}
	s.mu.Lock()
	s.record = &record{backtest: b, today: snap.today}
	s.mu.Unlock()
}

// Overview is the latest page, computing it first if there is none yet.
func (s *Service) Overview(ctx context.Context) (Overview, error) {
	snap, err := s.current(ctx)
	if err != nil {
		return Overview{}, err
	}
	return snap.overview, nil
}

// Refresh recomputes now, unless a refresh ran in the last few seconds. refit also refits the models, and
// has the background refit and run the backtest again, whose result a later refresh brings.
func (s *Service) Refresh(ctx context.Context, refit bool) (Overview, error) {
	if !s.Enabled() {
		return Overview{}, ErrDisabled
	}
	if refit {
		select {
		case s.asked <- struct{}{}:
		default: // already waiting
		}
	}
	s.mu.RLock()
	snap := s.snapshot
	s.mu.RUnlock()
	if snap != nil && s.now().Sub(snap.overview.ComputedAt) < manualRefreshGap {
		return snap.overview, nil
	}
	snap, err := s.refresh(ctx, refit)
	if err != nil {
		return Overview{}, err
	}
	return snap.overview, nil
}

// ErrNotFound says the customer is not among those modelled.
var ErrNotFound = errors.New("engagement: customer not modelled")

// Customer is one customer's whole reading, simulated afresh with the day-by-day spend path.
func (s *Service) Customer(ctx context.Context, userID int64) (CustomerDetail, error) {
	snap, err := s.current(ctx)
	if err != nil {
		return CustomerDetail{}, err
	}
	p, ok := snap.prepared[userID]
	if !ok {
		return CustomerDetail{}, ErrNotFound
	}
	return p.detail(snap.models, snap.draws, snap.perDraw, snap.profiles[userID], snap.overview.ComputedAt), nil
}

func (s *Service) current(ctx context.Context) (*snapshot, error) {
	if !s.Enabled() {
		return nil, ErrDisabled
	}
	s.mu.RLock()
	snap := s.snapshot
	s.mu.RUnlock()
	if snap != nil {
		return snap, nil
	}
	return s.refresh(ctx, false)
}

// refresh recomputes every forecast; it re-reads the usage window and refits when asked, when the
// last fit is old, or on a new day.
func (s *Service) refresh(ctx context.Context, refit bool) (snap *snapshot, err error) {
	s.refreshMu.Lock()
	defer s.refreshMu.Unlock()
	defer func() {
		if r := recover(); r != nil {
			snap, err = nil, fmt.Errorf("engagement: refresh panicked: %v", r)
		}
	}()
	now := s.now()
	today := DayNumber(now)
	s.mu.RLock()
	last, checked := s.snapshot, s.record
	s.mu.RUnlock()
	refit = refit || last == nil || last.today != today || now.Sub(last.models.FittedAt) >= refitEvery
	customers, err := s.store.Customers(ctx)
	if err != nil {
		return nil, err
	}
	ledger, err := s.store.Ledger(ctx)
	if err != nil {
		return nil, err
	}
	moves, err := s.store.BalanceMoves(ctx)
	if err != nil {
		return nil, err
	}
	subs, err := s.store.Subscriptions(ctx)
	if err != nil {
		return nil, err
	}
	var recent map[int64]*RecentUse
	readAt := now
	if refit {
		if recent, err = s.store.RecentUse(ctx, trainingDays); err != nil {
			return nil, err
		}
	} else {
		recent, readAt = last.recent, last.readAt
	}
	through, err := s.store.LedgerThrough(ctx)
	if err != nil {
		return nil, err
	}
	registered := 0
	var cohort []*customerData
	for _, c := range customers {
		if c.Status != "active" {
			continue
		}
		registered++
		d := newCustomerData(c, ledger[c.ID], moves[c.ID], subs[c.ID], recent[c.ID], today)
		if d.modelled() {
			cohort = append(cohort, d)
		}
	}
	lines, live := timelines(cohort, today)
	perDraw := pathsPerDraw
	if len(cohort) > largeCohort {
		perDraw = pathsPerDrawLarge
	}
	var models Models
	if refit {
		models = fitModels(lines, live, today, now)
	} else {
		models = last.models
	}
	if checked != nil {
		models.Backtest = checked.backtest
	}
	snap = &snapshot{models: models, lines: lines, recent: recent, readAt: readAt, today: today, perDraw: perDraw,
		draws: drawCoefficients(models, drawsLive, uint64(today)), prepared: make(map[int64]prepared, len(cohort)), profiles: make(map[int64]Profile, len(cohort))}
	views := make([]CustomerView, 0, len(cohort))
	for _, t := range lines {
		if err := ctx.Err(); err != nil {
			return nil, err
		}
		p := prepare(t, models)
		snap.prepared[t.c.ID] = p
		views = append(views, p.view(models, snap.draws, perDraw, false, now))
	}
	classifyValue(views)
	summary := summarise(views, models, registered, today)
	for i := range views {
		views[i].Forecast.paths = pathTotals{}
		snap.profiles[views[i].UserID] = views[i].Profile
	}
	sort.SliceStable(views, func(i, j int) bool {
		if views[i].Forecast.PTopup7 != views[j].Forecast.PTopup7 {
			return views[i].Forecast.PTopup7 > views[j].Forecast.PTopup7
		}
		return views[i].UserID < views[j].UserID
	})
	snap.overview = Overview{ComputedAt: now, LedgerThrough: through, Paths: drawsLive * perDraw, Summary: summary, Model: models, Customers: views}
	s.mu.Lock()
	s.snapshot = snap
	s.mu.Unlock()
	return snap, nil
}
