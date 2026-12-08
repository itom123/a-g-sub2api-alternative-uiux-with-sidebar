package town

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"time"
)

type transferCommand struct {
	Action string     `json:"action"`
	To     string     `json:"to,omitempty"`
	Days   float64    `json:"days,omitempty"`
	Give   GoodAmount `json:"give"`
	Want   GoodAmount `json:"want"`
	Offer  string     `json:"offer,omitempty"`
	Answer string     `json:"answer,omitempty"`
	Chosen bool       `json:"chosen"`
}

func insertTransfer(ctx context.Context, tx *sql.Tx, id string, from, to int64, kind, state string, give, want GoodAmount, points float64, chosen bool, now time.Time, until *time.Time) error {
	_, err := tx.ExecContext(ctx, `INSERT INTO town_transfers(id,creator_user,from_user,to_user,kind,state,give_good,give_amount,want_good,want_amount,aid_points,chosen,created_at,expires_at,updated_at)
		VALUES($1,$2,$2,$3,$4,$5,NULLIF($6,''),$7,NULLIF($8,''),$9,$10,$11,$12,$13,$12)`, id, from, to, kind, state, give.Good, give.Amount, want.Good, want.Amount, points, chosen, now, until)
	return err
}

func bumpTransferRelation(ctx context.Context, tx *sql.Tx, a, b *lockedTown, change float64, reason string, now time.Time) error {
	lo, hi := pairOf(a.UserID, b.UserID)
	var r Relation
	err := tx.QueryRowContext(ctx, `SELECT score,deals,updated_at FROM town_relations WHERE a_user=$1 AND b_user=$2 FOR UPDATE`, lo, hi).Scan(&r.Score, &r.Deals, &r.UpdatedAt)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}
	was := drifted(r, now)
	is := was
	is.Score = math.Max(-100, math.Min(100, was.Score+change))
	if change > 0 {
		is.Deals++
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO town_relations(a_user,b_user,score,deals,updated_at) VALUES($1,$2,$3,$4,$5)
		ON CONFLICT(a_user,b_user) DO UPDATE SET score=EXCLUDED.score,deals=EXCLUDED.deals,updated_at=EXCLUDED.updated_at`, lo, hi, is.Score, is.Deals, now); err != nil {
		return err
	}
	if relationLevel(was.Score) == relationLevel(is.Score) {
		return nil
	}
	for _, pair := range [][2]*lockedTown{{a, b}, {b, a}} {
		if err := insertEvents(ctx, tx, pair[0].UserID, []Event{{At: now, Kind: "relationChanged", Data: eventData(map[string]any{
			"kind": "relationChanged", "with": pair[1].Name, "withId": pair[1].PublicID, "level": relationLevel(is.Score), "was": relationLevel(was.Score), "score": math.Round(is.Score), "reason": reason,
		})}}); err != nil {
			return err
		}
	}
	return nil
}

// dispatchGoods is shared by gifts and official two-way trades. Both real debits and both durable
// credits commit together. Caller limits and neighbourhood checks happen before and inside the lock.
func (s *Service) dispatchGoods(ctx context.Context, userID int64, to string, give, want GoodAmount, key, kind, turn string, chosen bool, gain float64) error {
	world, worldErr := s.currentAtlas(ctx)
	_, err := s.store.transferRequest(ctx, userID, key, transferCommand{Action: kind, To: to, Give: give, Want: want, Chosen: chosen}, func(tx *sql.Tx) (any, string, error) {
		txView := s.transactionView(tx)
		p, n, err := txView.dealingStart(ctx, userID, to)
		if err != nil {
			return nil, "", err
		}
		towns, err := lockTransferTowns(ctx, tx, userID, n.UserID)
		if err != nil {
			return nil, "", err
		}
		from, receiver := towns[userID], towns[n.UserID]
		most := giftMost
		if !chosen {
			most = 1000
		}
		if why := amountRefusal(give, most, 1_000_000_000); why != "" {
			return nil, "", refuse(why)
		}
		if want.Amount > 0 {
			if why := amountRefusal(want, 1000, 1_000_000_000); why != "" {
				return nil, "", refuse(why)
			}
			if give.Good == want.Good {
				return nil, "", refuse("sameGood")
			}
		}
		now := txView.now()
		quotaFrom, quotaTo := userID, n.UserID
		if turn == "barter" {
			quotaFrom, quotaTo = pairOf(userID, n.UserID)
		}
		if err := claimTransferTurn(ctx, tx, quotaFrom, quotaTo, turn, now); err != nil {
			return nil, "", err
		}
		if err := reserveTown(ctx, tx, from, map[string]int{give.Good: give.Amount}); err != nil {
			return nil, "", err
		}
		if want.Amount > 0 {
			if err := reserveTown(ctx, tx, receiver, map[string]int{want.Good: want.Amount}); err != nil {
				return nil, "", err
			}
		}
		id, err := newOfferID()
		if err != nil {
			return nil, "", err
		}
		if err := insertTransfer(ctx, tx, id, userID, n.UserID, kind, "dispatched", give, want, 0, chosen, now, nil); err != nil {
			return nil, "", err
		}
		if err := enqueueDelivery(ctx, tx, id, n.UserID, give.Good, give.Amount, now); err != nil {
			return nil, "", err
		}
		if want.Amount > 0 {
			if err := enqueueDelivery(ctx, tx, id, userID, want.Good, want.Amount, now); err != nil {
				return nil, "", err
			}
			if err := barterEvents(ctx, tx, from, receiver, give, want, id, chosen, now); err != nil {
				return nil, "", err
			}
		} else {
			sent, received := "tradeSent", "tradeReceived"
			if kind == "relief" {
				sent, received = "reliefSent", "reliefReceived"
			}
			if err := insertEvents(ctx, tx, userID, []Event{{At: now, Kind: sent, Data: eventData(map[string]any{"kind": sent, "to": n.Name, "toId": n.PublicID, "good": give.Good, "amount": give.Amount, "chosen": chosen, "transfer": id})}}); err != nil {
				return nil, "", err
			}
			if err := insertEvents(ctx, tx, n.UserID, []Event{{At: now, Kind: received, Data: eventData(map[string]any{"kind": received, "from": p.me.Name, "fromId": p.me.PublicID, "good": give.Good, "amount": give.Amount, "chosen": chosen, "transfer": id, "pending": true})}}); err != nil {
				return nil, "", err
			}
		}
		if err := bumpTransferRelation(ctx, tx, from, receiver, gain, kind, now); err != nil {
			return nil, "", err
		}
		if err := s.scheduleAtlasJourney(ctx, tx, world, worldErr, id, userID, n.UserID, now); err != nil {
			return nil, "", err
		}
		return struct{}{}, id, nil
	})
	if err == nil {
		s.Kick()
	}
	return err
}

func barterEvents(ctx context.Context, tx *sql.Tx, from, to *lockedTown, give, want GoodAmount, id string, chosen bool, now time.Time) error {
	for _, party := range []struct {
		me, other *lockedTown
		gave, got GoodAmount
		initiator bool
	}{{from, to, give, want, true}, {to, from, want, give, false}} {
		if err := insertEvents(ctx, tx, party.me.UserID, []Event{{At: now, Kind: "barter", Data: eventData(map[string]any{"kind": "barter", "with": party.other.Name, "withId": party.other.PublicID, "initiator": party.initiator, "chosen": chosen, "offer": id, "gave": party.gave, "got": party.got, "pending": true})}}); err != nil {
			return err
		}
	}
	return nil
}

func (s *Service) reserveOffer(ctx context.Context, userID int64, to string, give, want GoodAmount, key string) (OfferView, error) {
	raw, err := s.store.transferRequest(ctx, userID, key, transferCommand{Action: "offer", To: to, Give: give, Want: want, Chosen: true}, func(tx *sql.Tx) (any, string, error) {
		txView := s.transactionView(tx)
		_, n, err := txView.dealingStart(ctx, userID, to)
		if err != nil {
			return nil, "", err
		}
		towns, err := lockTransferTowns(ctx, tx, userID, n.UserID)
		if err != nil {
			return nil, "", err
		}
		if why := offerRefusal(give, want, 1_000_000_000); why != "" {
			return nil, "", refuse(why)
		}
		now := txView.now()
		if err := claimTransferTurn(ctx, tx, userID, n.UserID, "offer", now); err != nil {
			return nil, "", err
		}
		if err := reserveTown(ctx, tx, towns[userID], map[string]int{give.Good: give.Amount}); err != nil {
			return nil, "", err
		}
		id, err := newOfferID()
		if err != nil {
			return nil, "", err
		}
		until := now.Add(offerLife)
		if err := insertTransfer(ctx, tx, id, userID, n.UserID, "barter", "reserved", give, want, 0, true, now, &until); err != nil {
			return nil, "", err
		}
		for _, party := range []struct {
			me, other *lockedTown
			kind      string
		}{{towns[userID], towns[n.UserID], "offerMade"}, {towns[n.UserID], towns[userID], "offerReceived"}} {
			data := offerData{Kind: party.kind, Offer: id, With: party.other.Name, WithID: party.other.PublicID, Give: give, Want: want, Until: until}
			b, err := json.Marshal(data)
			if err != nil {
				return nil, "", err
			}
			if err := insertEvents(ctx, tx, party.me.UserID, []Event{{At: now, Kind: party.kind, Data: b}}); err != nil {
				return nil, "", err
			}
		}
		return OfferView{ID: id, With: n.Name, WithID: n.PublicID, Give: give, Want: want, At: now, Until: until}, id, nil
	})
	if err != nil {
		return OfferView{}, err
	}
	var view OfferView
	if err := json.Unmarshal(raw, &view); err != nil {
		return OfferView{}, err
	}
	return view, nil
}

func (s *Service) answerReservedOffer(ctx context.Context, userID int64, id, answer, key string) error {
	world, worldErr := s.currentAtlas(ctx)
	_, err := s.store.transferRequest(ctx, userID, key, transferCommand{Action: "answer", Offer: id, Answer: answer, Chosen: true}, func(tx *sql.Tx) (any, string, error) {
		txView := s.transactionView(tx)
		if !s.Enabled() {
			return nil, "", refuse("notFounded")
		}
		if !validOfferID(id) || (answer != "accept" && answer != "decline" && answer != "withdraw") {
			return nil, "", refuse("noOffer")
		}
		var from, to sql.NullInt64
		var state string
		var give, want GoodAmount
		var until time.Time
		err := tx.QueryRowContext(ctx, `SELECT from_user,to_user,state,give_good,give_amount,want_good,want_amount,expires_at
			FROM town_transfers WHERE id=$1 AND kind='barter' AND (from_user=$2 OR to_user=$2) FOR UPDATE`, id, userID).Scan(&from, &to, &state, &give.Good, &give.Amount, &want.Good, &want.Amount, &until)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, "", refuse("noOffer")
		}
		if err != nil {
			return nil, "", err
		}
		if (answer == "withdraw" && (!from.Valid || from.Int64 != userID)) || (answer != "withdraw" && (!to.Valid || to.Int64 != userID)) {
			return nil, "", refuse("noOffer")
		}
		if state != "reserved" {
			return nil, "", refuse("settled")
		}
		now := txView.now()
		if !now.Before(until) {
			return nil, "", refuse("expired")
		}
		if answer != "accept" {
			// Cancellation requires only the caller's town. A deleted or promoted peer must not
			// trap the caller's escrow until expiry; already dispatched deliveries remain intact.
			if _, err := lockTransferTowns(ctx, tx, userID); err != nil {
				return nil, "", err
			}
			if from.Valid {
				if err := enqueueDelivery(ctx, tx, id, from.Int64, give.Good, give.Amount, now); err != nil {
					return nil, "", err
				}
			}
			nextState, kind, target, other := "declined", "offerDeclined", from, to
			if answer == "withdraw" {
				nextState, kind, target, other = "withdrawn", "offerWithdrawn", to, from
			}
			if target.Valid && other.Valid {
				_, err := tx.ExecContext(ctx, `INSERT INTO town_events(user_id,kind,data,at)
					SELECT t.user_id,$2::text,jsonb_build_object('kind',$2::text,'offer',$3::text,'with',o.name,'withId',o.public_id::text),$4
					FROM towns t JOIN users u ON u.id=t.user_id CROSS JOIN towns o
					WHERE t.user_id=$1 AND o.user_id=$5 AND u.role<>'admin' AND u.deleted_at IS NULL`, target.Int64, kind, id, now, other.Int64)
				if err != nil {
					return nil, "", err
				}
			}
			if _, err := tx.ExecContext(ctx, `UPDATE town_transfers SET state=$2,updated_at=$3 WHERE id=$1`, id, nextState, now); err != nil {
				return nil, "", err
			}
			return struct{}{}, id, nil
		}
		if !from.Valid || !to.Valid {
			return nil, "", refuse("noOffer")
		}
		towns, err := lockTransferTowns(ctx, tx, from.Int64, to.Int64)
		if err != nil {
			return nil, "", err
		}
		sender, receiver := towns[from.Int64], towns[to.Int64]
		nextState := "declined"
		switch answer {
		case "accept":
			if _, _, err := txView.dealingStart(ctx, to.Int64, sender.PublicID); err != nil {
				return nil, "", err
			}
			lo, hi := pairOf(from.Int64, to.Int64)
			if err := claimTransferTurn(ctx, tx, lo, hi, "barter", now); err != nil {
				return nil, "", err
			}
			if err := reserveTown(ctx, tx, receiver, map[string]int{want.Good: want.Amount}); err != nil {
				return nil, "", err
			}
			if err := enqueueDelivery(ctx, tx, id, to.Int64, give.Good, give.Amount, now); err != nil {
				return nil, "", err
			}
			if err := enqueueDelivery(ctx, tx, id, from.Int64, want.Good, want.Amount, now); err != nil {
				return nil, "", err
			}
			if err := barterEvents(ctx, tx, sender, receiver, give, want, id, true, now); err != nil {
				return nil, "", err
			}
			if err := bumpTransferRelation(ctx, tx, sender, receiver, barterGain, "barter", now); err != nil {
				return nil, "", err
			}
			if err := s.scheduleAtlasJourney(ctx, tx, world, worldErr, id, from.Int64, to.Int64, now); err != nil {
				return nil, "", err
			}
			nextState = "dispatched"
		}
		if _, err := tx.ExecContext(ctx, `UPDATE town_transfers SET state=$2,updated_at=$3 WHERE id=$1`, id, nextState, now); err != nil {
			return nil, "", err
		}
		return struct{}{}, id, nil
	})
	if err == nil {
		s.Kick()
	}
	return err
}

func (s *Service) transferAid(ctx context.Context, userID int64, to string, days float64, key string, chosen bool) error {
	_, err := s.store.transferRequest(ctx, userID, key, transferCommand{Action: "aid", To: to, Days: days, Chosen: chosen}, func(tx *sql.Tx) (any, string, error) {
		txView := s.transactionView(tx)
		_, n, err := txView.dealingStart(ctx, userID, to)
		if err != nil {
			return nil, "", err
		}
		towns, err := lockTransferTowns(ctx, tx, userID, n.UserID)
		if err != nil {
			return nil, "", err
		}
		// The settlement mutex also protects official spending commits; refresh the fund while it
		// is held. Usage ingestion can only add available funds, never debit this reservation.
		st, err := txView.state(ctx, userID)
		if err != nil {
			return nil, "", err
		}
		if st == nil {
			return nil, "", refuse("notFounded")
		}
		least := aidLeast
		if !chosen {
			least = 0
			days = math.Min(days, aidMost)
		}
		if math.IsNaN(days) || math.IsInf(days, 0) || days < least || days > aidMost {
			return nil, "", refuse("badAmount")
		}
		now := txView.now()
		upkeep := s.ladder.UpkeepFor(towns[n.UserID].KeptHomes)
		var already float64
		day := now.In(shanghai).Format("2006-01-02")
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(aid_points),0)::float8 FROM town_aid_daily WHERE user_id=$1 AND bucket_date=$2::date`, n.UserID, day).Scan(&already); err != nil {
			return nil, "", err
		}
		n.Condition = towns[n.UserID].Condition
		if why := aidRefusal(n, st.up.Purse, upkeep, already); why != "" {
			return nil, "", refuse(why)
		}
		if err := claimTransferTurn(ctx, tx, userID, n.UserID, "aid", now); err != nil {
			return nil, "", err
		}
		points := aidPoints(days, st.up.Purse, upkeep, already)
		if !chosen {
			points = math.Max(0, math.Floor(math.Min(days*upkeep, math.Min(st.up.Purse, aidLimitOfUpkeep*upkeep-already))*1e4)/1e4)
		}
		if points <= 0 {
			return nil, "", refuse("full")
		}
		id, err := newOfferID()
		if err != nil {
			return nil, "", err
		}
		if err := insertTransfer(ctx, tx, id, userID, n.UserID, "aid", "confirmed", GoodAmount{}, GoodAmount{}, points, chosen, now, nil); err != nil {
			return nil, "", err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE town_transfers SET confirmed_at=$2 WHERE id=$1`, id, now); err != nil {
			return nil, "", err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO town_aid_daily(user_id,bucket_date,aid_points) VALUES($1,$2::date,$3)
			ON CONFLICT(user_id,bucket_date) DO UPDATE SET aid_points=town_aid_daily.aid_points+EXCLUDED.aid_points,updated_at=NOW()`, n.UserID, day, points); err != nil {
			return nil, "", err
		}
		if err := addSpend(ctx, tx, userID, now, "aid", points); err != nil {
			return nil, "", err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE towns SET version=version+1,caught_up=FALSE,updated_at=NOW() WHERE user_id IN($1,$2)`, userID, n.UserID); err != nil {
			return nil, "", err
		}
		sent := round2(points / upkeep)
		if err := insertEvents(ctx, tx, userID, []Event{{At: now, Kind: "aidSent", Data: eventData(map[string]any{"kind": "aidSent", "to": n.Name, "toId": n.PublicID, "points": points, "days": sent, "chosen": chosen, "transfer": id})}}); err != nil {
			return nil, "", err
		}
		if err := insertEvents(ctx, tx, n.UserID, []Event{{At: now, Kind: "aidReceived", Data: eventData(map[string]any{"kind": "aidReceived", "from": towns[userID].Name, "fromId": towns[userID].PublicID, "points": points, "days": sent, "chosen": chosen, "transfer": id})}}); err != nil {
			return nil, "", err
		}
		if err := bumpTransferRelation(ctx, tx, towns[userID], towns[n.UserID], aidGain, "aid", now); err != nil {
			return nil, "", err
		}
		return struct{}{}, id, nil
	})
	if err == nil {
		s.Kick()
	}
	return err
}

func (s *Service) snubNeighbour(ctx context.Context, from, to RegionTown, turn string, now time.Time) error {
	_, err := s.store.transferRequest(ctx, from.UserID, systemRequestKey("snub-"+turn, from.UserID, to.UserID, now),
		transferCommand{Action: "snub-" + turn, To: to.PublicID, Chosen: false}, func(tx *sql.Tx) (any, string, error) {
			towns, err := lockTransferTowns(ctx, tx, from.UserID, to.UserID)
			if err != nil {
				return nil, "", err
			}
			if err := claimTransferTurn(ctx, tx, from.UserID, to.UserID, turn, now); err != nil {
				return nil, "", err
			}
			if err := bumpTransferRelation(ctx, tx, towns[from.UserID], towns[to.UserID], -snubLoss, "snub", now); err != nil {
				return nil, "", err
			}
			return struct{}{}, "", nil
		})
	return err
}
