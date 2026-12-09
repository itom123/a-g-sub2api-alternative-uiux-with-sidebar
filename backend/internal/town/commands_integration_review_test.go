package town

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestCommandReviewConcurrentKeysStayScopedToTheirTown(t *testing.T) {
	s, db, _ := atomicFixture(t)
	ctx := t.Context()
	const writers = 24
	start := make(chan struct{})
	type answer struct {
		view  CommandView
		fresh bool
		err   error
	}
	results := make(chan answer, writers)
	// Two Store values share only the real PostgreSQL pool, not an application lock.
	stores := []Store{s.store, s.store}
	for i := 0; i < writers; i++ {
		go func(index int) {
			<-start
			v, fresh, err := stores[index%len(stores)].QueueCommand(ctx, 1, "concurrent-order-0001", "switch", json.RawMessage(`{"switch":{"domain":"build","mode":"manual"}}`))
			results <- answer{v, fresh, err}
		}(i)
	}
	close(start)
	identities := map[string]bool{}
	created := 0
	for i := 0; i < writers; i++ {
		r := <-results
		require.NoError(t, r.err)
		identities[r.view.ID] = true
		if r.fresh {
			created++
		}
	}
	require.Len(t, identities, 1)
	require.Equal(t, 1, created)
	var queued int
	require.NoError(t, db.QueryRow(`SELECT COUNT(*) FROM town_commands WHERE user_id=1`).Scan(&queued))
	require.Equal(t, 1, queued)
	other, fresh, err := s.store.QueueCommand(ctx, 2, "concurrent-order-0001", "policy", json.RawMessage(`{"policy":"grain"}`))
	require.NoError(t, err)
	require.True(t, fresh, "a different town has its own key namespace")
	require.NotContains(t, identities, other.ID)
	mine, err := s.store.RecentCommands(ctx, 1, 30)
	require.NoError(t, err)
	require.Len(t, mine, 1)
	require.True(t, identities[mine[0].ID])
	theirs, err := s.store.RecentCommands(ctx, 2, 30)
	require.NoError(t, err)
	require.Len(t, theirs, 1)
	require.Equal(t, other.ID, theirs[0].ID)
}

func TestCommandReviewInvalidReceiptRollsBackSaveAndRetrySettlesOnce(t *testing.T) {
	for _, duplicate := range []bool{false, true} {
		name := "unknown-order"
		if duplicate {
			name = "duplicate-receipt"
		}
		t.Run(name, func(t *testing.T) {
			s, db, _ := atomicFixture(t)
			ctx := t.Context()
			order, _, err := s.store.QueueCommand(ctx, 1, "atomic-order-0001", "policy", json.RawMessage(`{"policy":"grain"}`))
			require.NoError(t, err)
			id, err := strconv.ParseInt(order.ID, 10, 64)
			require.NoError(t, err)
			before, err := s.store.Town(ctx, 1)
			require.NoError(t, err)
			// A controlled answer isolates the save transaction; the existing real-Node test
			// independently checks that actual commands produce the intended town state.
			out, save := creditAnswer(t, before, "fish", 0, nil)
			out.EngineVersion = s.ladder.EngineVersion
			good := CommandReceipt{ID: order.ID, Applied: true}
			out.Receipts = []CommandReceipt{{ID: "999999999", Applied: true}}
			if duplicate {
				out.Receipts = []CommandReceipt{good, good}
			}
			applied := Applied{Condition: before.Condition, KeptHomes: before.KeptHomes, Hungry: before.Hungry, Commands: []int64{id}}
			err = s.store.Advanced(ctx, 1, out, save, before.Points+1, nil, applied, nil, before.Version, nil)
			require.ErrorContains(t, err, "invalid town command receipt")
			after, err := s.store.Town(ctx, 1)
			require.NoError(t, err)
			require.Equal(t, before.Version, after.Version)
			require.Equal(t, before.Points, after.Points)
			require.Equal(t, before.SaveGz, after.SaveGz)
			var state string
			require.NoError(t, db.QueryRow(`SELECT state FROM town_commands WHERE id=$1`, id).Scan(&state))
			require.Equal(t, "queued", state, "a failed save cannot consume its order")
			out.Receipts = []CommandReceipt{good}
			require.NoError(t, s.store.Advanced(ctx, 1, out, save, before.Points+1, nil, applied, nil, before.Version, nil))
			require.NoError(t, db.QueryRow(`SELECT state FROM town_commands WHERE id=$1`, id).Scan(&state))
			require.Equal(t, "applied", state)
			require.ErrorIs(t, s.store.Advanced(ctx, 1, out, save, before.Points+1, nil, applied, nil, before.Version, nil), ErrTownChanged)
			final, err := s.store.Town(ctx, 1)
			require.NoError(t, err)
			require.Equal(t, before.Version+1, final.Version)
			require.Equal(t, before.Points+1, final.Points)
		})
	}
}

func TestCommandReviewMigration906RepeatLeavesExistingTownsUntouched(t *testing.T) {
	_, db, _ := atomicFixture(t)
	fingerprint := func() string {
		var sum string
		require.NoError(t, db.QueryRow(`SELECT md5(COALESCE(json_agg(row_to_json(t) ORDER BY user_id)::text,'[]')) FROM towns t`).Scan(&sum))
		return sum
	}
	before := fingerprint()
	sql, err := os.ReadFile(filepath.Join("..", "..", "migrations", "906_fork_town_commands.sql"))
	require.NoError(t, err)
	for i := 0; i < 2; i++ {
		_, err = db.Exec(string(sql))
		require.NoError(t, err)
		require.Equal(t, before, fingerprint())
	}
}
