package modelcheck

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/modelcheck/fingerprint"
	"github.com/Wei-Shaw/sub2api/internal/modelcheck/quiz"
	"github.com/lib/pq"
)

// ErrBusy says that another run is queued or running, or that this week's run exists.
var ErrBusy = errors.New("modelcheck: another run is open")

// ErrNotFound says that there is no such run.
var ErrNotFound = errors.New("modelcheck: not found")

// Store keeps the runs in the three tables of migration 916.
type Store struct{ DB *sql.DB }

const lockName = "sub2api:model-check"

// Lock takes the job's lock on a connection of its own, so that it lasts as long as the run and ends with the process.
// It returns nil without an error when another process has it.
func (s Store) Lock(ctx context.Context) (*Lock, error) {
	conn, err := s.DB.Conn(ctx)
	if err != nil {
		return nil, err
	}
	var got bool
	err = conn.QueryRowContext(ctx, `SELECT pg_try_advisory_lock(hashtextextended($1, 0))`, lockName).Scan(&got)
	if err != nil || !got {
		_ = conn.Close()
		return nil, err
	}
	return &Lock{conn: conn}, nil
}

// Lock is held until Release.
type Lock struct{ conn *sql.Conn }

// Alive says whether the connection, and with it the lock, still stands. A caller that stops in the middle must not break
// the connection: the database would then give the lock back a moment later than Release says.
func (l *Lock) Alive(ctx context.Context) bool {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	var one int
	return l.conn.QueryRowContext(ctx, `SELECT 1`).Scan(&one) == nil
}

// Release gives the lock back. If the server cannot be asked, the connection is thrown away, and the lock with it.
func (l *Lock) Release() {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if _, err := l.conn.ExecContext(ctx, `SELECT pg_advisory_unlock(hashtextextended($1, 0))`, lockName); err != nil {
		_ = l.conn.Raw(func(any) error { return driver.ErrBadConn })
	}
	_ = l.conn.Close()
}

const runColumns = `id, kind, state, due_at, seed, test_version, questions, library, library_date, models, model_budget, run_budget, hidden, note, created_at, started_at, finished_at`

type scanner interface{ Scan(...any) error }

func scanRun(row scanner) (*Run, error) {
	var r Run
	var questions, models []byte
	err := row.Scan(&r.ID, &r.Kind, &r.State, &r.DueAt, &r.Seed, &r.TestVersion, &questions, &r.Library, &r.LibraryDate, &models,
		&r.ModelBudget, &r.RunBudget, &r.Hidden, &r.Note, &r.CreatedAt, &r.StartedAt, &r.FinishedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(questions, &r.Questions); err != nil {
		return nil, fmt.Errorf("questions of run %d: %w", r.ID, err)
	}
	if err := json.Unmarshal(models, &r.Models); err != nil {
		return nil, fmt.Errorf("models of run %d: %w", r.ID, err)
	}
	return &r, nil
}

// Create writes a new run with an empty result for each model. The indexes of the table refuse a second open run and a
// second run for one planned time; Create then returns ErrBusy.
func (s Store) Create(ctx context.Context, r *Run) error {
	questions, err := json.Marshal(r.Questions)
	if err != nil {
		return err
	}
	models, err := json.Marshal(r.Models)
	if err != nil {
		return err
	}
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	err = tx.QueryRowContext(ctx, `INSERT INTO model_check_runs
		(kind, state, due_at, seed, test_version, questions, library, library_date, models, model_budget, run_budget, note, finished_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id, created_at`,
		r.Kind, r.State, r.DueAt, r.Seed, r.TestVersion, questions, r.Library, r.LibraryDate, models, r.ModelBudget, r.RunBudget, r.Note, r.FinishedAt,
	).Scan(&r.ID, &r.CreatedAt)
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == "23505" {
		return ErrBusy
	}
	if err != nil {
		return err
	}
	r.Results = make([]Result, len(r.Models))
	for i, m := range r.Models {
		res := Result{RunID: r.ID, Model: m.Model, Place: i, Outcome: fingerprint.Incomplete, Effort: m.Effort, Marks: strings.Repeat(string(MarkNone), len(r.Questions))}
		if _, err := tx.ExecContext(ctx, `INSERT INTO model_check_results (run_id, model, place, outcome, effort, marks) VALUES ($1,$2,$3,$4,$5,$6)`,
			res.RunID, res.Model, res.Place, res.Outcome, res.Effort, res.Marks); err != nil {
			return err
		}
		r.Results[i] = res
	}
	return tx.Commit()
}

// Open returns the queued or running run with its results, or nil.
func (s Store) Open(ctx context.Context) (*Run, error) {
	r, err := scanRun(s.DB.QueryRowContext(ctx, `SELECT `+runColumns+` FROM model_check_runs WHERE state IN ('queued','running')`))
	if errors.Is(err, ErrNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return r, s.fill(ctx, []*Run{r}, true)
}

// HasWeekly says whether the run of this planned time exists.
func (s Store) HasWeekly(ctx context.Context, due time.Time) (found bool, err error) {
	err = s.DB.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM model_check_runs WHERE kind = 'weekly' AND due_at = $1)`, due).Scan(&found)
	return found, err
}

// Get returns one run with its results.
func (s Store) Get(ctx context.Context, id int64) (*Run, error) {
	r, err := scanRun(s.DB.QueryRowContext(ctx, `SELECT `+runColumns+` FROM model_check_runs WHERE id = $1`, id))
	if err != nil {
		return nil, err
	}
	return r, s.fill(ctx, []*Run{r}, true)
}

// Ended returns the newest ended runs with their results but without drawings, newest first. With public it leaves out single runs and hidden
// weeks: what customers may see. The runs of single accounts are never in it; OfAccounts has them.
func (s Store) Ended(ctx context.Context, public bool, limit int) ([]*Run, error) {
	return s.list(ctx, `models->0->'account' IS NULL AND (NOT $1 OR (kind = 'weekly' AND NOT hidden)) ORDER BY due_at DESC, id DESC LIMIT $2`, public, limit)
}

// OfAccounts returns the newest ended runs of every single account, without drawings, newest first.
func (s Store) OfAccounts(ctx context.Context, each int) ([]*Run, error) {
	return s.list(ctx, `id IN (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (PARTITION BY models->0->>'account' ORDER BY id DESC) AS place FROM model_check_runs
		WHERE models->0->'account' IS NOT NULL AND state NOT IN ('queued','running')) newest WHERE place <= $1) ORDER BY id DESC`, each)
}

// Forget deletes the runs of single accounts from before a time. An account can be tested every hour, and each reply is kept.
func (s Store) Forget(ctx context.Context, before time.Time) error {
	_, err := s.DB.ExecContext(ctx, `DELETE FROM model_check_runs WHERE models->0->'account' IS NOT NULL AND state NOT IN ('queued','running') AND created_at < $1`, before)
	return err
}

// Tested says when the newest run of each account was made, whatever came of it.
func (s Store) Tested(ctx context.Context) (map[int64]time.Time, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT (models->0->>'account')::bigint, MAX(created_at) FROM model_check_runs WHERE models->0->'account' IS NOT NULL GROUP BY 1`)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	tested := map[int64]time.Time{}
	for rows.Next() {
		var id int64
		var at time.Time
		if err := rows.Scan(&id, &at); err != nil {
			return nil, err
		}
		tested[id] = at
	}
	return tested, rows.Err()
}

// Traffic counts what customers asked each account since a time, for each of these models. Requests with our own key do
// not count.
func (s Store) Traffic(ctx context.Context, since time.Time, models []string, ownKey int64) (map[int64]map[string]int, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT account_id, requested_model, COUNT(*) FROM usage_logs
		WHERE created_at >= $1 AND requested_model = ANY($2) AND api_key_id <> $3 GROUP BY 1, 2`, since, pq.Array(models), ownKey)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	traffic := map[int64]map[string]int{}
	for rows.Next() {
		var id int64
		var model string
		var n int
		if err := rows.Scan(&id, &model, &n); err != nil {
			return nil, err
		}
		if traffic[id] == nil {
			traffic[id] = map[string]int{}
		}
		traffic[id][model] = n
	}
	return traffic, rows.Err()
}

func (s Store) list(ctx context.Context, which string, args ...any) ([]*Run, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT `+runColumns+` FROM model_check_runs WHERE state NOT IN ('queued','running') AND `+which, args...)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	runs := []*Run{}
	for rows.Next() {
		r, err := scanRun(rows)
		if err != nil {
			return nil, err
		}
		runs = append(runs, r)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return runs, s.fill(ctx, runs, false)
}

func (s Store) fill(ctx context.Context, runs []*Run, drawings bool) error {
	byID, ids := map[int64]*Run{}, []int64{}
	for _, r := range runs {
		byID[r.ID] = r
		ids = append(ids, r.ID)
	}
	rows, err := s.DB.QueryContext(ctx, `SELECT run_id, model, place, done, entry, outcome, confidence, closest, closest_by, rounds, numbers,
		CASE WHEN $2 THEN drawing ELSE '{}' END, effort, marks, input_tokens, output_tokens, thinking_tokens, stop, finished_at FROM model_check_results WHERE run_id = ANY($1) ORDER BY run_id, place`, pq.Array(ids), drawings)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	for rows.Next() {
		var r Result
		var drawing []byte
		if err := rows.Scan(&r.RunID, &r.Model, &r.Place, &r.Done, &r.Entry, &r.Outcome, &r.Confidence, &r.Closest, &r.ClosestBy, &r.Rounds, &r.Numbers,
			&drawing, &r.Effort, &r.Marks, &r.Input, &r.Output, &r.Thinking, &r.Stop, &r.FinishedAt); err != nil {
			return err
		}
		if err := json.Unmarshal(drawing, &r.Drawing); err != nil {
			return fmt.Errorf("drawing of run %d: %w", r.RunID, err)
		}
		byID[r.RunID].Results = append(byID[r.RunID].Results, r)
	}
	return rows.Err()
}

// Begin marks the run as running. A run that is running already keeps its first start.
func (s Store) Begin(ctx context.Context, id int64) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE model_check_runs SET state = 'running', started_at = COALESCE(started_at, NOW()) WHERE id = $1 AND state IN ('queued','running')`, id)
	return err
}

// End closes a run. A run that has ended stays as it is.
func (s Store) End(ctx context.Context, id int64, state State, note string) error {
	_, err := s.DB.ExecContext(ctx, `UPDATE model_check_runs SET state = $2, note = $3, finished_at = NOW() WHERE id = $1 AND state IN ('queued','running')`, id, state, note)
	return err
}

// Hide takes a week off the customers' page, or puts it back.
func (s Store) Hide(ctx context.Context, id int64, hidden bool) error {
	res, err := s.DB.ExecContext(ctx, `UPDATE model_check_runs SET hidden = $2 WHERE id = $1 AND kind = 'weekly'`, id, hidden)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n == 0 {
		return errors.Join(err, ErrNotFound)
	}
	return nil
}

// SaveResult writes what is known about one model so far.
func (s Store) SaveResult(ctx context.Context, r Result) error {
	drawing, err := json.Marshal(r.Drawing)
	if err != nil {
		return err
	}
	_, err = s.DB.ExecContext(ctx, `UPDATE model_check_results SET done=$3, entry=$4, outcome=$5, confidence=$6, closest=$7, closest_by=$8, rounds=$9, numbers=$10,
		drawing=$11, effort=$12, marks=$13, input_tokens=$14, output_tokens=$15, thinking_tokens=$16, stop=$17, finished_at=$18 WHERE run_id=$1 AND model=$2`,
		r.RunID, r.Model, r.Done, r.Entry, r.Outcome, r.Confidence, r.Closest, r.ClosestBy, r.Rounds, r.Numbers,
		drawing, r.Effort, r.Marks, r.Input, r.Output, r.Thinking, r.Stop, r.FinishedAt)
	return err
}

// SaveReply writes one request. A second request for the same place replaces the text; its tokens are added, because both
// were paid for.
func (s Store) SaveReply(ctx context.Context, r Reply) error {
	var mark, challenge []byte
	var err error
	if r.Mark != nil {
		if mark, err = json.Marshal(r.Mark); err != nil {
			return err
		}
	}
	if len(r.Challenge) > 0 {
		challenge = r.Challenge
	}
	_, err = s.DB.ExecContext(ctx, `INSERT INTO model_check_replies AS old
		(run_id, model, part, round, slot, challenge, status, text, mark, answered_by, detail, request_id, effort, input_tokens, output_tokens, thinking_tokens, took_ms)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
		ON CONFLICT (run_id, model, part, round, slot) DO UPDATE SET challenge=EXCLUDED.challenge, status=EXCLUDED.status, text=EXCLUDED.text, mark=EXCLUDED.mark,
			answered_by=EXCLUDED.answered_by, detail=EXCLUDED.detail, request_id=EXCLUDED.request_id, effort=EXCLUDED.effort, took_ms=EXCLUDED.took_ms,
			input_tokens=old.input_tokens+EXCLUDED.input_tokens, output_tokens=old.output_tokens+EXCLUDED.output_tokens,
			thinking_tokens=CASE WHEN old.thinking_tokens IS NULL AND EXCLUDED.thinking_tokens IS NULL THEN NULL ELSE COALESCE(old.thinking_tokens,0)+COALESCE(EXCLUDED.thinking_tokens,0) END,
			attempts=old.attempts+1, at=NOW()`,
		r.RunID, r.Model, r.Part, r.Round, r.Slot, nullJSON(challenge), r.Status, plain(r.Text), nullJSON(mark), clip(plain(r.AnsweredBy), 200), plain(r.Detail),
		clip(plain(r.RequestID), 200), r.Effort, r.Usage.Input, r.Usage.Output, r.Usage.Thinking, r.Took.Milliseconds())
	return err
}

// Replies returns the requests of a run, or of one model of it.
func (s Store) Replies(ctx context.Context, runID int64, model string) ([]Reply, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT run_id, model, part, round, slot, challenge, status, text, mark, answered_by, detail, request_id, effort,
		input_tokens, output_tokens, thinking_tokens, took_ms, attempts, at FROM model_check_replies WHERE run_id = $1 AND ($2 = '' OR model = $2) ORDER BY model, part, round, slot`, runID, model)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []Reply{}
	for rows.Next() {
		var r Reply
		var challenge, mark []byte
		var ms int64
		if err := rows.Scan(&r.RunID, &r.Model, &r.Part, &r.Round, &r.Slot, &challenge, &r.Status, &r.Text, &mark, &r.AnsweredBy, &r.Detail, &r.RequestID, &r.Effort,
			&r.Usage.Input, &r.Usage.Output, &r.Usage.Thinking, &ms, &r.Attempts, &r.At); err != nil {
			return nil, err
		}
		r.Took, r.Challenge = time.Duration(ms)*time.Millisecond, challenge
		if mark != nil {
			r.Mark = &quiz.Mark{}
			if err := json.Unmarshal(mark, r.Mark); err != nil {
				return nil, fmt.Errorf("mark of run %d: %w", r.RunID, err)
			}
		}
		list = append(list, r)
	}
	return list, rows.Err()
}

// nullJSON turns an empty document into NULL.
func nullJSON(b []byte) any {
	if len(b) == 0 {
		return nil
	}
	return string(b)
}

// plain makes a text storable: Postgres takes neither NUL nor broken UTF-8.
func plain(s string) string {
	return strings.ReplaceAll(strings.ToValidUTF8(s, "\uFFFD"), "\x00", "")
}

func clip(s string, n int) string {
	if r := []rune(s); len(r) > n {
		return string(r[:n])
	}
	return s
}
