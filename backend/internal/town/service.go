package town

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"log/slog"
	"math"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// Credit is the NOTICE the vendored Inkline Town asks every copy to carry (Apache-2.0, §4(d)).
const Credit = "Town drawn and simulated with Inkline Town, Copyright 2026 Sandro Maglione (https://typeonce.games), Apache License 2.0."

// Config turns the town on and tells it where Node is. Off unless TOWN_ENABLED=true.
type Config struct {
	Enabled      bool
	WorldEnabled bool
	NodePath     string
	CacheDir     string
	Secret       []byte
	TickEvery    time.Duration
	RegionEvery  time.Duration
	TickBudget   time.Duration
}

// ConfigFromEnv reads TOWN_ENABLED, TOWN_WORLD_ENABLED, TOWN_NODE and TOWN_CACHE_DIR.
// The world follows the Town feature unless explicitly disabled; the seed secret is the caller's.
func ConfigFromEnv(secret string) Config {
	return Config{
		Enabled:      strings.EqualFold(strings.TrimSpace(os.Getenv("TOWN_ENABLED")), "true"),
		WorldEnabled: !strings.EqualFold(strings.TrimSpace(os.Getenv("TOWN_WORLD_ENABLED")), "false"),
		NodePath:     strings.TrimSpace(os.Getenv("TOWN_NODE")),
		CacheDir:     strings.TrimSpace(os.Getenv("TOWN_CACHE_DIR")),
		Secret:       []byte(secret),
	}
}

// nodeFallbacks are where Node is usually installed, tried when TOWN_NODE does not name it
// (launchd's PATH often lacks them); then PATH.
var nodeFallbacks = []string{"/usr/local/bin/node", "/opt/homebrew/bin/node", "/usr/bin/node"}

// Service keeps the ledger, advances towns and runs the region.
type Service struct {
	cfg     Config
	store   Store
	ladder  Ladder
	engine  *Engine
	atlasMu sync.RWMutex
	atlas   *AtlasProfile
	now     func() time.Time
	log     *slog.Logger

	kick   chan struct{}
	stop   chan struct{}
	done   chan struct{}
	once   sync.Once
	cancel context.CancelFunc

	// After an engine call fails (Node missing, out of memory, killed), the engine rests: no call
	// before restUntil, a minute after the first failure, doubling to half an hour.
	restUntil time.Time
	failures  int

	// tick is the work a tick does (Tick; tests watch the scheduler with their own).
	tick func(context.Context) error
}

// NewService prepares the town; Start runs it.
func NewService(db *sql.DB, cfg Config) *Service {
	if cfg.TickEvery <= 0 {
		cfg.TickEvery = time.Minute
	}
	if cfg.RegionEvery <= 0 {
		cfg.RegionEvery = time.Hour
	}
	if cfg.TickBudget <= 0 {
		cfg.TickBudget = 45 * time.Second
	}
	s := &Service{cfg: cfg, store: Store{DB: db}, now: time.Now, log: slog.Default().With("component", "town"),
		kick: make(chan struct{}, 1), stop: make(chan struct{}), done: make(chan struct{})}
	s.store.afterDeliveries = s.learnAtlasDeliveries
	s.tick = s.Tick
	ladder, err := LoadLadder()
	if err != nil {
		s.log.Error("town ladder unreadable; town disabled", "error", err)
		s.cfg.Enabled = false
		return s
	}
	s.ladder = ladder
	if cfg.Enabled && cfg.NodePath == "" {
		for _, p := range nodeFallbacks {
			if info, err := os.Stat(p); err == nil && !info.IsDir() {
				cfg.NodePath = p
				break
			}
		}
	}
	s.cfg = cfg
	if cfg.Enabled && db != nil {
		engine, err := NewEngine(cfg.NodePath, cfg.CacheDir, 0)
		if err != nil {
			s.log.Warn("town engine unavailable; towns will not advance", "error", err)
		}
		s.engine = engine
	}
	return s
}

// Enabled says whether the town is switched on.
func (s *Service) Enabled() bool { return s != nil && s.cfg.Enabled && s.store.DB != nil }

// Ladder is the engine's ladder.
func (s *Service) Ladder() Ladder { return s.ladder }

// Start runs the ticks in the background (no-op when the town is off).
func (s *Service) Start() {
	if !s.Enabled() {
		close(s.done)
		return
	}
	root, cancel := context.WithCancel(context.Background())
	s.cancel = cancel
	go s.loop(root)
}

// Stop ends the ticks, cancelling the one under way (its engine run is killed; every write is
// a transaction, so nothing is left half done), and waits for it.
func (s *Service) Stop() {
	s.once.Do(func() {
		close(s.stop)
		if s.cancel != nil {
			s.cancel()
		}
	})
	<-s.done
}

// Kick asks for a tick soon (a customer opened their town).
func (s *Service) Kick() {
	select {
	case s.kick <- struct{}{}:
	default:
	}
}

// tickGrace is how far past its budget one tick may run before its context ends: an engine call
// started inside the budget finishes (or is killed, with its Node process, at this bound).
const tickGrace = 30 * time.Second

// nextTick is the earliest a new tick may start after one that ran from started to ended: one tick
// per TickEvery at most, and never sooner than TickEvery - TickBudget after the last one ended. So
// the engine works at most TickBudget of every TickEvery, give or take the last call (see loop).
func nextTick(started, ended time.Time, every, budget time.Duration) time.Time {
	next := started.Add(every)
	if rested := ended.Add(every - budget); rested.After(next) {
		next = rested
	}
	return next
}

// loop runs the town's ticks and the region's. Ticks come from the minute's timer, from a tick that
// ran out of budget, and from customers opening their towns (Kick); all of them are gated, so they
// coalesce into at most one new tick per TickEvery (see nextTick). What the gate guarantees:
//   - soft: a tick stops starting engine calls once TickBudget (45 s) has passed, so a tick's work
//     is the budget plus the one call under way when it ran out (calls take 0.3-15 s);
//   - hard: a tick's context ends TickBudget + tickGrace (75 s) after it began, which kills a call
//     still running (its Node process with it) and writes nothing for that town;
//   - between ticks: at least TickEvery - TickBudget (15 s) of rest after a tick, and one tick start
//     per TickEvery (60 s). So the engine runs about 45 s of every minute while work is owed, and at
//     worst 75 s of every 90 s if every tick were cut by the hard bound.
//
// Stopping cancels the tick under way at once, whatever the gate is waiting for.
func (s *Service) loop(root context.Context) {
	defer close(s.done)
	timer := time.NewTicker(s.cfg.TickEvery)
	region := time.NewTicker(s.cfg.RegionEvery)
	defer timer.Stop()
	defer region.Stop()
	run := func(f func(context.Context) error, name string) {
		ctx, cancel := context.WithTimeout(root, s.cfg.TickBudget+tickGrace)
		defer cancel()
		if err := f(ctx); err != nil {
			s.log.Warn("town "+name+" failed", "error", err)
		}
	}
	var next time.Time
	var wake <-chan time.Time // armed while a tick is owed but the gate is shut
	tick := func() {
		started := time.Now()
		run(s.tick, "tick")
		next = nextTick(started, time.Now(), s.cfg.TickEvery, s.cfg.TickBudget)
	}
	owed := func() {
		if wait := time.Until(next); wait > 0 {
			if wake == nil {
				wake = time.After(wait)
			}
			return
		}
		wake = nil
		tick()
	}
	// At start: catch up, and put any new towns on the map at once rather than in an hour.
	tick()
	run(s.RegionTick, "region")
	for {
		select {
		case <-s.stop:
			return
		case <-timer.C:
			owed()
		case <-s.kick:
			owed()
		case <-wake:
			wake = nil
			owed()
		case <-region.C:
			run(s.RegionTick, "region")
		}
	}
}

// SeedOf is a customer's island: an HMAC of their id, fixed when the town is first made.
func (s *Service) SeedOf(userID int64) int64 {
	mac := hmac.New(sha256.New, s.cfg.Secret)
	_, _ = mac.Write([]byte("ag-town:"))
	var id [8]byte
	binary.BigEndian.PutUint64(id[:], uint64(userID))
	_, _ = mac.Write(id[:])
	seed := int64(binary.BigEndian.Uint32(mac.Sum(nil)[:4]) & 0x7fffffff)
	if seed == 0 {
		seed = 1
	}
	return seed
}

// ensure makes a customer's town row (to be founded by the next tick) unless it exists, with a
// name stem no other town has. Two towns made at once may reach for the same stem; the loser tries
// the next free one.
func (s *Service) ensure(ctx context.Context, userID int64) error {
	if ok, err := s.store.HasTown(ctx, userID); err != nil || ok {
		return err
	}
	seed := s.SeedOf(userID)
	for attempt := 0; attempt < 8; attempt++ {
		used, err := s.store.UsedStems(ctx)
		if err != nil {
			return err
		}
		err = s.store.EnsureTown(ctx, userID, seed, uuid.NewString(), s.ladder.FreeStem(seed, used))
		if !isStemTaken(err) {
			return err
		}
	}
	return errors.New("town: no free name stem after retries")
}

const ingestBatch = 5000

// Tick reads new usage into the ledger, makes towns for customers who have none, and advances
// the towns that need it, within the tick's budget. One instance at a time.
func (s *Service) Tick(ctx context.Context) error {
	if !s.Enabled() {
		return nil
	}
	release, ok, err := s.store.TryLock(ctx)
	if err != nil || !ok {
		return err
	}
	defer release()
	if err := s.store.expireTransfers(ctx, s.now()); err != nil {
		return err
	}
	rate, err := s.store.CNYRate(ctx)
	if err != nil {
		return err
	}
	if rate <= 0 {
		s.log.Warn("no usable CNY rate; the ledger waits")
	} else {
		for i := 0; i < 40; i++ {
			n, err := s.store.Ingest(ctx, ingestBatch, rate)
			if err != nil {
				return err
			}
			if n < ingestBatch {
				break
			}
		}
	}
	missing, err := s.store.UsersWithoutTown(ctx, 200)
	if err != nil {
		return err
	}
	for _, id := range missing {
		if err := s.ensure(ctx, id); err != nil {
			return err
		}
	}
	if s.engine == nil {
		return nil
	}
	deadline := s.now().Add(s.cfg.TickBudget)
	candidates, err := s.store.Candidates(ctx, 500, s.ladder.EngineVersion, s.today())
	if err != nil {
		return err
	}
	for _, id := range candidates {
		for s.now().Before(deadline) {
			more, err := s.Advance(ctx, id)
			var failed engineFailure
			if errors.As(err, &failed) {
				// Nothing was written for this town; the engine rests and every town waits for it.
				s.rest()
				s.log.Warn("town engine failed; resting", "user_id", id, "until", s.restUntil, "error", failed.err)
				break
			}
			if err != nil {
				s.log.Warn("town advance failed", "user_id", id, "error", err)
				break
			}
			if !more {
				break
			}
		}
		if !s.now().Before(deadline) {
			// More is owed: ask for another tick, which the loop's gate starts when it may.
			s.Kick()
			break
		}
	}
	return nil
}

// engineFailure is an engine call that failed (as opposed to the database): the engine rests.
type engineFailure struct{ err error }

func (e engineFailure) Error() string { return e.err.Error() }
func (e engineFailure) Unwrap() error { return e.err }

// rest keeps the engine idle for a while after a failure, longer each time in a row.
func (s *Service) rest() {
	s.failures++
	wait := time.Minute << min(s.failures-1, 5)
	if wait > 30*time.Minute {
		wait = 30 * time.Minute
	}
	s.restUntil = s.now().Add(wait)
}

// resting says whether the engine is resting after a failure.
func (s *Service) resting() bool { return s.now().Before(s.restUntil) }

// state is what the service knows about a town before asking the engine anything: its row and its
// upkeep today (with its lifetime points).
type state struct {
	town     *TownRow
	up       Upkept
	activity Engagement
	asOf     time.Time
}

func (s *Service) state(ctx context.Context, userID int64) (*state, error) {
	t, err := s.store.Town(ctx, userID)
	if err != nil || t == nil {
		return nil, err
	}
	days, err := s.store.Days(ctx, userID)
	if err != nil {
		return nil, err
	}
	aid, err := s.store.Aid(ctx, userID)
	if err != nil {
		return nil, err
	}
	spent, err := s.store.Spent(ctx, userID)
	if err != nil {
		return nil, err
	}
	now := s.now()
	capacityFrom, err := capacityFromSave(t.SaveGz, dayNumber(now))
	if err != nil {
		return nil, err
	}
	return &state{town: t, up: s.ladder.MaintainFrom(days, aid, spent, now, capacityFrom), activity: s.ladder.EngagementOf(days, now), asOf: now}, nil
}

// Huddles (碰头会, the official's council sessions): while a fed town shows "!" markers, an upgrade
// arrow, damage to repair or rubble to rebuild, its official holds one every few hours (a diligent
// official more often, a careless one less: its temperament's huddleHours), paid from the purse;
// with a well-filled purse, one a day anyway for upgrades, parks and paving.
const (
	improveEvery = 24 * time.Hour
	improvePurse = 50.0
	councilLeast = 1.0
)

// today is the calendar day (Asia/Shanghai) now.
func (s *Service) today() int64 { return dayNumber(s.now()) }

// official is the official in office in a town today: its temperament and term.
func (s *Service) official(t *TownRow) (Temperament, int64) {
	return s.ladder.Official(t.Seed, t.Tier, s.today())
}

// area is a town's weather area.
func (s *Service) area(t *TownRow) [2]int {
	var x, y *int64
	if t.RegionX.Valid && t.RegionY.Valid {
		x, y = &t.RegionX.Int64, &t.RegionY.Int64
	}
	return s.ladder.townArea(t.Seed, x, y)
}

// disasterDue says whether a disaster the town has not had struck it in the last few days.
func (s *Service) disasterDue(t *TownRow) bool {
	today := s.today()
	from := today - CatchUpDays + 1
	if t.WeatherDay.Valid && t.WeatherDay.Int64+1 > from {
		from = t.WeatherDay.Int64 + 1
	}
	area := s.area(t)
	for d := from; d <= today; d++ {
		if s.ladder.DisasterOn(t.Seed, s.ladder.WeatherOn(d, area[0], area[1])) != nil {
			return true
		}
	}
	return false
}

// councilDue says whether a town's official should hold a council session now.
func (s *Service) councilDue(st *state) bool {
	t := st.town
	if t.SaveGz == nil || !st.up.Started || st.up.Hungry() || st.up.Purse < councilLeast {
		return false
	}
	since := time.Duration(math.MaxInt64)
	if t.CouncilAt.Valid {
		since = s.now().Sub(t.CouncilAt.Time)
	}
	var sum Summary
	_ = json.Unmarshal(t.Summary, &sum)
	official, _ := s.official(t)
	every := time.Duration(official.HuddleHours * float64(time.Hour))
	if (sum.Problems > 0 || (sum.Wish != nil && *sum.Wish != "") || sum.Damaged > 0 || t.RepairMinutes > 1e-9) && since >= every {
		return true
	}
	return st.up.Purse >= improvePurse && since >= improveEvery
}

// needsEngine says whether a town must go to the engine: never founded, unfinished, goods waiting,
// a new engine, new usage (including after the construction cap), an hourly ordinary-production
// update, upkeep that changes the homes it keeps or stops or restarts its works, or a raid it has
// not been handed (ideology.go). The engine persists fractional construction credit; looking at a
// town never discards that earned work.
func (s *Service) needsEngine(st *state) bool {
	t := st.town
	if t.SaveGz == nil || !t.CaughtUp || len(t.PendingGoods) > 0 || t.EngineVersion != s.ladder.EngineVersion {
		return true
	}
	if s.ladder.TierOf(st.up.Points).Index != t.Tier || st.up.Points > t.Points+1e-9 {
		return true
	}
	var summary Summary
	_ = json.Unmarshal(t.Summary, &summary)
	// 武斗 the region stored for it since its last call (today's, or yesterday's after midnight): now, not after the hour.
	if raidsOwed(t.IdeologyInputs, summary, s.today()) {
		return true
	}
	lastWork := t.AdvancedAt
	if summary.Operations != nil && summary.Operations.Version == 1 && summary.Operations.Through > 0 {
		lastWork = sql.NullTime{Time: time.UnixMilli(summary.Operations.Through), Valid: true}
	}
	if !lastWork.Valid || s.now().Sub(lastWork.Time) >= time.Hour {
		return true
	}
	if st.activity.Commitment > 0 && (summary.Development == nil || summary.Development.Commitment < st.activity.Commitment) {
		return true
	}
	if s.ladder.KeptCap(t.KeptHomes) != s.ladder.KeptCap(st.up.Kept) || t.Hungry != st.up.Hungry() || s.councilDue(st) {
		return true
	}
	// A new official in office (a new term, or a new tier), or a disaster the town has not had yet.
	official, term := s.official(t)
	if t.Official != official.ID || !t.OfficialTerm.Valid || t.OfficialTerm.Int64 != term {
		return true
	}
	return !st.up.Hungry() && s.disasterDue(t)
}

// changes are the journal lines a change of condition writes: the granary running empty, the town
// whole again, its last residents gone.
func changes(from, to string, wasHungry, hungry bool, at time.Time) []Event {
	line := func(kind string) Event {
		return Event{At: at, Kind: kind, Data: eventData(map[string]any{"kind": kind})}
	}
	var out []Event
	if hungry && !wasHungry && to != "abandoned" {
		out = append(out, line("famineBegan"))
	}
	if to == from {
		return out
	}
	switch {
	case to == "abandoned":
		out = append(out, line("abandoned"))
	case to == "thriving" && from != "founding":
		out = append(out, line("recovered"))
	}
	return out
}

// Advance moves one town by one engine call if anything is owed; it says whether more is owed.
func (s *Service) Advance(ctx context.Context, userID int64) (bool, error) {
	if s.engine == nil {
		return false, errors.New("town engine unavailable")
	}
	st, err := s.state(ctx, userID)
	if err != nil || st == nil {
		return false, err
	}
	t := st.town
	up := st.up
	// A rollback may still serve a newer town for viewing, but must not even update its
	// upkeep metadata or consume deliveries. This is local to this town, not an engine outage.
	if err := checkTownSaveWriter(t.SaveGz); err != nil {
		return false, err
	}
	now := st.asOf
	deliveries, err := s.store.PendingDeliveries(ctx, userID, now)
	if err != nil {
		return false, err
	}
	// The player's orders waiting for the town (commands.go): a town with any goes to the engine now.
	queued, err := s.store.QueuedCommands(ctx, userID, commandsPerCall)
	if err != nil {
		return false, err
	}
	if !s.needsEngine(st) && len(deliveries) == 0 && len(queued) == 0 {
		err := s.store.Looked(ctx, userID, up.Condition, up.Kept, changes(t.Condition, up.Condition, t.Hungry, up.Hungry(), now), t.Version)
		if errors.Is(err, ErrTownChanged) {
			return true, nil
		}
		return false, err
	}
	if s.resting() {
		return false, nil
	}
	in := AdvanceInput{
		Seed: t.Seed, Stem: t.Stem, Points: up.Points, GrowthMinutes: t.GrowthMinutes, RebuildMinutes: t.RebuildMinutes,
		Commitment: st.activity.Commitment,
		KeptHomes:  up.Kept, Vitality: up.Vitality, Hungry: up.Hungry(), Relief: t.SaveGz != nil && t.Hungry && !up.Hungry(),
		Purse: up.Purse, Council: s.councilDue(st),
		BudgetMinutes: s.ladder.BudgetMinutes, SavedAt: now.UnixMilli(),
		Deliveries:    deliveries,
		RepairMinutes: t.RepairMinutes,
	}
	// The land around the town (ag-town-19): read from the stored world, never drawn on the server.
	atlas, err := s.currentAtlas(ctx)
	if err != nil {
		return false, err
	}
	in.Geography = s.geographyFor(atlas, t)
	today := dayNumber(now)
	area := s.area(t)
	in.Day, in.Area = &today, &area
	if t.WeatherDay.Valid {
		from := t.WeatherDay.Int64
		in.WeatherFrom = &from
	}
	if t.SaveGz != nil {
		save := base64.StdEncoding.EncodeToString(t.SaveGz)
		in.SaveGzB64 = &save
	}
	if len(t.PendingGoods) > 0 {
		in.Goods = t.PendingGoods
	}
	if in.Commands, err = engineCommands(queued); err != nil {
		return false, err
	}
	// 事件 between towns: the pull of its linked towns and today's raids, as the region tick left them (ideology.go).
	in.Influence, in.Raids = ideologyInputs(t.IdeologyInputs, today)
	out, err := s.engine.Advance(ctx, in)
	if err != nil {
		return false, engineFailure{err}
	}
	saveGz, err := base64.StdEncoding.DecodeString(out.SaveGzB64)
	if err != nil {
		return false, engineFailure{err}
	}
	s.failures = 0
	events := make([]Event, 0, len(out.Events)+2)
	for _, raw := range out.Events {
		var head struct {
			Kind string `json:"kind"`
		}
		if json.Unmarshal(raw, &head) == nil && head.Kind != "" {
			events = append(events, Event{At: now, Kind: head.Kind, Data: raw})
		}
	}
	events = append(events, changes(t.Condition, up.Condition, t.Hungry, up.Hungry(), now)...)
	harmed := false
	for _, e := range events {
		if e.Kind != "disaster" {
			continue
		}
		var d struct {
			Lost    int `json:"lost"`
			Damaged int `json:"damaged"`
		}
		if json.Unmarshal(e.Data, &d) == nil && d.Lost+d.Damaged > 0 {
			harmed = true
		}
	}
	if out.Official != nil && (t.Official != out.Official.Temperament || !t.OfficialTerm.Valid || t.OfficialTerm.Int64 != out.Official.Term || t.Tier != out.Tier) {
		events = append(events, s.termBegan(t.Seed, out.Tier, out.Official.Term, now))
	}
	applied := Applied{Condition: up.Condition, KeptHomes: up.Kept, Hungry: up.Hungry(), Council: in.Council, Spent: math.Min(out.Spent, up.Purse), Harmed: harmed}
	for _, c := range queued {
		applied.Commands = append(applied.Commands, c.ID)
	}
	for good, n := range out.GoodsApplied {
		asked := in.Goods[good]
		if (asked >= 0 && (n < 0 || n > asked)) || (asked < 0 && (n > 0 || n < asked)) {
			return false, engineFailure{errors.New("invalid legacy goods receipt")}
		}
	}
	if err := s.store.Advanced(ctx, userID, out, saveGz, up.Points, out.GoodsApplied, applied, events, t.Version, deliveries); err != nil {
		if errors.Is(err, ErrTownChanged) {
			return true, nil
		}
		return false, err
	}
	return !out.Done, nil
}

// termBegan is the journal line for a new official in office: its temperament and term.
func (s *Service) termBegan(seed int64, tier int, term int64, at time.Time) Event {
	t := s.ladder.TemperamentOf(seed, tier, term)
	since := dayStart(s.ladder.TermStart(seed, term))
	return Event{At: at, Kind: "termBegan", Data: eventData(map[string]any{
		"kind": "termBegan", "tier": tier, "temperament": t.ID, "zh": t.ZH, "en": t.EN, "term": term, "since": since.Format("2006-01-02"),
	})}
}
