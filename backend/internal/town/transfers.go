package town

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"regexp"
	"sort"
	"strconv"
	"time"
)

// The mutex covers short DB commits only, never Node execution. A consistent lock order protects
// escrow, fund caps, pair quotas and relation changes, including when several gateways run.
const townSettlementLock int64 = 0x4147544f574e

var requestKeyPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{16,64}$`)
var ErrTownChanged = errors.New("town changed during engine execution; retry from its current save")

// All policy/state reads in a settlement use its own connection and fixed time. Acquiring another
// pool connection while every other transaction waits for the mutex would deadlock a small pool.
func (s *Service) transactionView(tx *sql.Tx) *Service {
	at := s.now()
	return &Service{cfg: s.cfg, store: Store{DB: s.store.DB, txReader: tx}, ladder: s.ladder, now: func() time.Time { return at }}
}

type Delivery struct {
	ID     string `json:"id"`
	Good   string `json:"good"`
	Amount int    `json:"amount"`
}

type DeliveryReceipt struct {
	ID     string `json:"id"`
	Amount int    `json:"amount"`
}

type transferReply struct {
	OK     bool            `json:"ok"`
	Data   json.RawMessage `json:"data,omitempty"`
	Reason string          `json:"reason,omitempty"`
	Next   *time.Time      `json:"next,omitempty"`
}

func settlementLock(ctx context.Context, tx *sql.Tx) error {
	_, err := tx.ExecContext(ctx, `SELECT pg_advisory_xact_lock($1)`, townSettlementLock)
	return err
}

// request performs and receipts one command in the same transaction. A refused command is rolled
// back to its savepoint before its refusal receipt is stored; a failed DB operation stores nothing.
// Retrying the same key/payload returns the original result. Reusing it for another command is refused.
func (s Store) transferRequest(ctx context.Context, userID int64, key string, payload any,
	operation func(*sql.Tx) (any, string, error)) (json.RawMessage, error) {
	if !requestKeyPattern.MatchString(key) {
		return nil, refuse("requestKey")
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return nil, err
	}
	sum := sha256.Sum256(body)
	hash := hex.EncodeToString(sum[:])
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	if err := settlementLock(ctx, tx); err != nil {
		return nil, err
	}
	var previousHash string
	var response []byte
	err = tx.QueryRowContext(ctx, `SELECT request_hash, response FROM town_transfer_requests WHERE user_id=$1 AND request_key=$2`, userID, key).Scan(&previousHash, &response)
	if err == nil {
		if previousHash != hash {
			return nil, refuse("requestMismatch")
		}
		var reply transferReply
		if err := json.Unmarshal(response, &reply); err != nil {
			return nil, err
		}
		if !reply.OK {
			return nil, &DealingError{Reason: reply.Reason, Next: reply.Next}
		}
		return reply.Data, nil
	}
	if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `SAVEPOINT command`); err != nil {
		return nil, err
	}
	result, transferID, operationErr := operation(tx)
	reply := transferReply{OK: operationErr == nil}
	if operationErr != nil {
		var refused *DealingError
		if !errors.As(operationErr, &refused) {
			return nil, operationErr
		}
		if command, ok := payload.(transferCommand); ok && !command.Chosen {
			// An official may try later when a quota opens or production supplies the stock.
			// Successful system commands still have durable exactly-once receipts.
			return nil, operationErr
		}
		if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT command`); err != nil {
			return nil, err
		}
		reply.Reason, reply.Next, transferID = refused.Reason, refused.Next, ""
	} else {
		reply.Data, err = json.Marshal(result)
		if err != nil {
			return nil, err
		}
	}
	response, err = json.Marshal(reply)
	if err != nil {
		return nil, err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO town_transfer_requests (user_id,request_key,request_hash,transfer_id,response)
		VALUES ($1,$2,$3,NULLIF($4,''),$5)`, userID, key, hash, transferID, response); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return reply.Data, operationErr
}

type lockedTown struct {
	UserID    int64
	PublicID  string
	Name      string
	Condition string
	KeptHomes float64
	Version   int64
	SaveGz    []byte
	Summary   json.RawMessage
	Pending   map[string]int
}

func lockTransferTowns(ctx context.Context, tx *sql.Tx, ids ...int64) (map[int64]*lockedTown, error) {
	ids = append([]int64(nil), ids...)
	sort.Slice(ids, func(i, j int) bool { return ids[i] < ids[j] })
	towns := map[int64]*lockedTown{}
	for _, id := range ids {
		if towns[id] != nil {
			continue
		}
		t := &lockedTown{UserID: id}
		var pending []byte
		err := tx.QueryRowContext(ctx, `SELECT t.public_id::text,t.name,t.condition,t.kept_homes,t.version,t.save_gz,t.summary,t.pending_goods
			FROM towns t JOIN users u ON u.id=t.user_id
			WHERE t.user_id=$1 AND u.deleted_at IS NULL AND t.save_gz IS NOT NULL
			FOR UPDATE OF t,u`, id).Scan(&t.PublicID, &t.Name, &t.Condition, &t.KeptHomes, &t.Version, &t.SaveGz, &t.Summary, &pending)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, refuse("notFounded")
		}
		if err != nil {
			return nil, err
		}
		t.Pending = map[string]int{}
		if err := json.Unmarshal(pending, &t.Pending); err != nil {
			return nil, err
		}
		towns[id] = t
	}
	return towns, nil
}

func reserveTown(ctx context.Context, tx *sql.Tx, t *lockedTown, goods map[string]int) error {
	var summary Summary
	if err := json.Unmarshal(t.Summary, &summary); err != nil {
		return err
	}
	for good, amount := range goods {
		if available(summary.Stock, t.Pending, good) < amount {
			return refuse("noGoods")
		}
	}
	save, summaryJSON, err := reserveSavedGoods(t.SaveGz, t.Summary, goods)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE towns SET save_gz=$2,summary=$3,version=version+1,caught_up=FALSE,updated_at=NOW() WHERE user_id=$1`, t.UserID, save, summaryJSON); err != nil {
		return err
	}
	t.SaveGz, t.Summary = save, summaryJSON
	t.Version++
	return nil
}

func claimTransferTurn(ctx context.Context, tx *sql.Tx, from, to int64, kind string, now time.Time) error {
	var previous time.Time
	err := tx.QueryRowContext(ctx, `SELECT at FROM town_region_links WHERE from_user=$1 AND to_user=$2 AND kind=$3 FOR UPDATE`, from, to, kind).Scan(&previous)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	if !previous.IsZero() && now.Before(previous.Add(interactEvery)) {
		next := previous.Add(interactEvery)
		return &DealingError{Reason: "waiting", Next: &next}
	}
	_, err = tx.ExecContext(ctx, `INSERT INTO town_region_links(from_user,to_user,kind,at) VALUES($1,$2,$3,$4)
		ON CONFLICT(from_user,to_user,kind) DO UPDATE SET at=EXCLUDED.at`, from, to, kind, now)
	return err
}

func enqueueDelivery(ctx context.Context, tx *sql.Tx, id string, userID int64, good string, amount int, now time.Time) error {
	if !isGood(good) || amount < 1 || amount > 1000 {
		return errors.New("invalid reserved shipment")
	}
	_, err := tx.ExecContext(ctx, `INSERT INTO town_transfer_deliveries(transfer_id,user_id,good,amount,created_at,next_attempt_at)
		VALUES($1,$2,$3,$4,$5,$5)`, id, userID, good, amount, now)
	return err
}

// PendingDeliveries is a bounded outbox read. New shipments after this read remain queued, while a
// new reservation changes the town version and invalidates an engine computation already underway.
func (s Store) PendingDeliveries(ctx context.Context, userID int64, now time.Time) ([]Delivery, error) {
	rows, err := s.DB.QueryContext(ctx, `SELECT id,good,amount-delivered FROM town_transfer_deliveries
		WHERE user_id=$1 AND delivered<amount AND next_attempt_at<=$2 ORDER BY id LIMIT 100`, userID, now)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []Delivery{}
	for rows.Next() {
		var d Delivery
		var id int64
		if err := rows.Scan(&id, &d.Good, &d.Amount); err != nil {
			return nil, err
		}
		d.ID = strconv.FormatInt(id, 10)
		out = append(out, d)
	}
	return out, rows.Err()
}

// confirmDeliveries runs in the SAME transaction as the recipient's new world. A partial/full
// warehouse keeps its undelivered remainder and backs off; a stale/crashed engine confirms nothing.
func confirmDeliveries(ctx context.Context, tx *sql.Tx, userID int64, sent []Delivery, receipts []DeliveryReceipt, now time.Time) error {
	requested := map[string]Delivery{}
	for _, d := range sent {
		if _, duplicate := requested[d.ID]; duplicate {
			return errors.New("duplicate outgoing delivery id")
		}
		requested[d.ID] = d
	}
	confirmed := map[string]int{}
	for _, r := range receipts {
		d, ok := requested[r.ID]
		if _, duplicate := confirmed[r.ID]; !ok || duplicate || r.Amount < 1 || r.Amount > d.Amount {
			return errors.New("invalid engine delivery receipt")
		}
		confirmed[r.ID] = r.Amount
	}
	for _, d := range sent {
		amount := confirmed[d.ID]
		res, err := tx.ExecContext(ctx, `UPDATE town_transfer_deliveries SET delivered=delivered+$3,
			delivered_at=CASE WHEN delivered+$3=amount THEN $4::timestamptz ELSE NULL END,
			next_attempt_at=CASE WHEN delivered+$3=amount THEN $4::timestamptz ELSE $4::timestamptz+INTERVAL '5 minutes' END
			WHERE id=$1::bigint AND user_id=$2 AND good=$5 AND amount-delivered=$6`, d.ID, userID, amount, now, d.Good, d.Amount)
		if err != nil {
			return err
		}
		n, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if n != 1 {
			return ErrTownChanged
		}
	}
	_, err := tx.ExecContext(ctx, `UPDATE town_transfers t SET state=CASE WHEN state='dispatched' THEN 'confirmed' ELSE state END,
		confirmed_at=$1,updated_at=$1 WHERE confirmed_at IS NULL AND state<>'reserved'
		AND EXISTS(SELECT 1 FROM town_transfer_deliveries d WHERE d.transfer_id=t.id)
		AND NOT EXISTS(SELECT 1 FROM town_transfer_deliveries d WHERE d.transfer_id=t.id AND d.delivered<d.amount)`, now)
	return err
}

func (s Store) expireTransfers(ctx context.Context, now time.Time) error {
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if err := settlementLock(ctx, tx); err != nil {
		return err
	}
	rows, err := tx.QueryContext(ctx, `SELECT id,from_user,give_good,give_amount FROM town_transfers
		WHERE state='reserved' AND expires_at<=$1 ORDER BY id FOR UPDATE LIMIT 100`, now)
	if err != nil {
		return err
	}
	type refund struct {
		id     string
		user   sql.NullInt64
		good   string
		amount int
	}
	refunds := []refund{}
	for rows.Next() {
		var r refund
		if err := rows.Scan(&r.id, &r.user, &r.good, &r.amount); err != nil {
			_ = rows.Close()
			return err
		}
		refunds = append(refunds, r)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return err
	}
	for _, r := range refunds {
		if r.user.Valid {
			if err := enqueueDelivery(ctx, tx, r.id, r.user.Int64, r.good, r.amount, now); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `UPDATE town_transfers SET state='expired',updated_at=$2 WHERE id=$1`, r.id, now); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func systemRequestKey(kind string, from, to int64, now time.Time) string {
	hash := sha256.Sum256([]byte(fmt.Sprintf("%s:%d:%d:%s", kind, from, to, now.In(shanghai).Format("2006-01-02"))))
	return "official_" + hex.EncodeToString(hash[:20])
}

// Only this customer's incoming quantities are exposed; delivery row IDs and peer inventories
// stay private. Ready-at backoff distinguishes goods waiting for capacity from a new dispatch.
func (s Store) IncomingShipments(ctx context.Context, userID int64, now time.Time) ([]ShipmentView, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT d.good,SUM(d.amount-d.delivered),
		CASE WHEN j.arrives_at>$2 THEN 'travelling' WHEN d.next_attempt_at>$2 THEN 'storage' ELSE 'arriving' END,
		CASE WHEN j.arrives_at>$2 THEN j.arrives_at END,
		COALESCE(j.route->>'mode','')
		FROM town_transfer_deliveries d LEFT JOIN town_transfer_journeys j ON j.transfer_id=d.transfer_id AND j.user_id=d.user_id
		WHERE d.user_id=$1 AND d.delivered<d.amount
		GROUP BY d.good,3,4,5 ORDER BY d.good,3,4,5`, userID, now)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []ShipmentView{}
	for rows.Next() {
		var x ShipmentView
		var arrival sql.NullTime
		if err := rows.Scan(&x.Good, &x.Amount, &x.State, &arrival, &x.Mode); err != nil {
			return nil, err
		}
		if arrival.Valid {
			x.ArrivesAt = &arrival.Time
		}
		out = append(out, x)
	}
	return out, rows.Err()
}

// JourneyView is one of a town's shipments by water or air under way or due, as the viewer plays it: its way,
// whether it leaves this town or comes to it, its times, and the other town's bearing on the grid (radians).
type JourneyView struct {
	ID        string    `json:"id"`
	Mode      string    `json:"mode"`
	Out       bool      `json:"out"`
	DepartsAt time.Time `json:"departsAt"`
	ArrivesAt time.Time `json:"arrivesAt"`
	Bearing   float64   `json:"bearing"`
	// What it carries (good and amount), the craft, a trip's load and the trips, and the freight (what the sender's
	// treasury paid of it).
	Cargo   []JourneyCargo `json:"cargo"`
	Vessel  string         `json:"vessel,omitempty"`
	Load    int            `json:"load,omitempty"`
	Trips   int            `json:"trips,omitempty"`
	Freight int            `json:"freight"`
	Paid    int            `json:"paid"`
	// When its way itself starts (the vessel casts off, the aircraft rolls) and ends (it berths, the wheels touch):
	// before and after, the goods go to and from the quay or apron by lorry and are loaded and unloaded.
	MovesAt *time.Time `json:"movesAt,omitempty"`
	MovedAt *time.Time `json:"movedAt,omitempty"`
}

// movingLeg is when a journey's way itself runs, its legs laid over the real departure and arrival.
func movingLeg(route AtlasRoute, departed, arrives time.Time) (*time.Time, *time.Time) {
	total, before, moving := 0.0, 0.0, -1.0
	for _, l := range route.Legs {
		if l.Hours < 0 || math.IsNaN(l.Hours) || math.IsInf(l.Hours, 0) {
			return nil, nil
		}
		if moving < 0 && len(l.Cells) > 0 {
			moving = l.Hours
			before = total
		}
		total += l.Hours
	}
	if moving < 0 || total <= 0 || !arrives.After(departed) {
		return nil, nil
	}
	span := float64(arrives.Sub(departed))
	from := departed.Add(time.Duration(span * before / total))
	to := departed.Add(time.Duration(span * (before + moving) / total))
	return &from, &to
}

// JourneyCargo is one good a shipment carries.
type JourneyCargo struct {
	Good   string `json:"good"`
	Amount int    `json:"amount"`
}

// journeyID names one leg of a transfer for the pages and the map: the transfer, and which way the leg goes (":to" its
// addressee, ":from" back to its sender in a barter). Stable for the leg, the same from either town, and it carries no
// customer's internal number (the leg used to be named by its recipient's users.id, the other customer's on an outgoing
// or barter leg).
func journeyID(transfer string, toAddressee bool) string {
	if toAddressee {
		return transfer + ":to"
	}
	return transfer + ":from"
}

// Journeys are a town's shipments by water or air that left in the last day or are still to arrive: those it
// sends and those coming to it. Road journeys are left to the walkers; only the way and the bearing leave the
// server, never the other town's owner or place.
func (s Store) Journeys(ctx context.Context, userID int64, now time.Time) ([]JourneyView, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT j.transfer_id,j.user_id,t.to_user,j.route,j.departed_at,j.arrives_at,
		  COALESCE((SELECT json_agg(json_build_object('good',d.good,'amount',d.amount) ORDER BY d.good)
		    FROM town_transfer_deliveries d WHERE d.transfer_id=j.transfer_id AND d.user_id=j.user_id),'[]'::json)
		FROM town_transfer_journeys j JOIN town_transfers t ON t.id=j.transfer_id
		WHERE (j.user_id=$1 OR (j.user_id<>$1 AND (t.from_user=$1 OR t.to_user=$1)))
		  AND j.arrives_at>$2::timestamptz - INTERVAL '1 hour' AND j.departed_at>$2::timestamptz - INTERVAL '1 day'
		  AND j.route->>'mode' IN ('barge','ship','air')
		ORDER BY j.departed_at,j.transfer_id,j.user_id LIMIT 24`, userID, now)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []JourneyView{}
	for rows.Next() {
		var id string
		var recipient, addressee int64
		var raw, cargoJSON []byte
		var departed, arrives time.Time
		if err := rows.Scan(&id, &recipient, &addressee, &raw, &departed, &arrives, &cargoJSON); err != nil {
			return nil, err
		}
		var route AtlasRoute
		if json.Unmarshal(raw, &route) != nil || len(route.Cells) == 0 {
			continue
		}
		cargo := []JourneyCargo{}
		if err := json.Unmarshal(cargoJSON, &cargo); err != nil {
			return nil, err
		}
		start, end := route.Cells[0], route.Cells[len(route.Cells)-1]
		incoming := recipient == userID
		// Towards the other town: the sender for a shipment coming in, the recipient for one going out.
		dx, dy := float64(end[0]-start[0]), float64(end[1]-start[1])
		if incoming {
			dx, dy = -dx, -dy
		}
		movesAt, movedAt := movingLeg(route, departed, arrives)
		out = append(out, JourneyView{
			ID: journeyID(id, recipient == addressee), Mode: route.Mode, Out: !incoming, DepartsAt: departed, ArrivesAt: arrives,
			Bearing: math.Round(math.Atan2(dy, dx)*1000) / 1000, Cargo: cargo, Vessel: route.Vessel, Load: route.Load, Trips: route.Trips,
			Freight: route.Freight, Paid: route.Paid, MovesAt: movesAt, MovedAt: movedAt,
		})
	}
	return out, rows.Err()
}

// AtlasJourneyView is one of a customer's shipments on the atlas: its way, out or in, its times, and the cells
// it crosses (a straight line for a flight), so the map can draw it and the craft on it now.
type AtlasJourneyView struct {
	ID        string    `json:"id"`
	Mode      string    `json:"mode"`
	Out       bool      `json:"out"`
	DepartsAt time.Time `json:"departsAt"`
	ArrivesAt time.Time `json:"arrivesAt"`
	Cells     AtlasPath `json:"cells"`
	// Its stretches in order, each way and its hours (the hand by lorry to the quay or apron, the way itself, the
	// hand from it), so the map moves the craft along the cells only while that stretch is under way.
	Legs   []AtlasJourneyLeg `json:"legs"`
	Vessel string            `json:"vessel,omitempty"`
}

// AtlasJourneyLeg is a stretch of a journey on the map: its way, and its hours.
type AtlasJourneyLeg struct {
	Mode  string  `json:"mode"`
	Hours float64 `json:"hours"`
	// Whether the craft moves along the journey's cells in it (the way itself, not a hand to or from it).
	Moves bool `json:"moves"`
}

// AtlasJourneys are a customer's shipments still under way (or arrived within the hour), every way, for the map.
func (s Store) AtlasJourneys(ctx context.Context, userID int64, now time.Time) ([]AtlasJourneyView, error) {
	rows, err := s.read().QueryContext(ctx, `SELECT j.transfer_id,j.user_id,t.to_user,j.route,j.departed_at,j.arrives_at
		FROM town_transfer_journeys j JOIN town_transfers t ON t.id=j.transfer_id
		WHERE (j.user_id=$1 OR (j.user_id<>$1 AND (t.from_user=$1 OR t.to_user=$1)))
		  AND j.arrives_at>$2::timestamptz - INTERVAL '1 hour' AND j.departed_at>$2::timestamptz - INTERVAL '2 days'
		ORDER BY j.departed_at,j.transfer_id,j.user_id LIMIT 24`, userID, now)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	out := []AtlasJourneyView{}
	for rows.Next() {
		var id string
		var recipient, addressee int64
		var raw []byte
		var departed, arrives time.Time
		if err := rows.Scan(&id, &recipient, &addressee, &raw, &departed, &arrives); err != nil {
			return nil, err
		}
		var route AtlasRoute
		if json.Unmarshal(raw, &route) != nil || len(route.Cells) == 0 {
			continue
		}
		mode := route.Mode
		if mode == "" {
			mode = "cart"
		}
		legs := []AtlasJourneyLeg{}
		for _, l := range route.Legs {
			legs = append(legs, AtlasJourneyLeg{Mode: l.Mode, Hours: l.Hours, Moves: len(l.Cells) > 0})
		}
		if len(legs) == 0 {
			legs = append(legs, AtlasJourneyLeg{Mode: mode, Hours: arrives.Sub(departed).Hours(), Moves: true})
		}
		out = append(out, AtlasJourneyView{ID: journeyID(id, recipient == addressee), Mode: mode, Out: recipient != userID, DepartsAt: departed, ArrivesAt: arrives, Cells: route.Cells, Legs: legs, Vessel: route.Vessel})
	}
	return out, rows.Err()
}
