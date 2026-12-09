package town

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"math"
	"time"
)

// Called inside the existing settlement transaction, AFTER both outbox legs exist and BEFORE
// commit. No Node work or second pool connection occurs while the settlement mutex is held.
func (s *Service) scheduleAtlasJourney(ctx context.Context, tx *sql.Tx, p *AtlasProfile, profileErr error, id string, from, to int64, now time.Time) error {
	if !s.cfg.WorldEnabled {
		return nil
	}
	if profileErr != nil {
		return profileErr
	}
	if p == nil {
		return refuse("worldPreparing")
	}
	var a, b RegionTown
	var aSummary, bSummary []byte
	a.UserID, b.UserID = from, to
	err := tx.QueryRowContext(ctx, `SELECT a.public_id::text,a.region_x,a.region_y,a.summary,b.public_id::text,b.region_x,b.region_y,b.summary
	 FROM towns a CROSS JOIN towns b WHERE a.user_id=$1 AND b.user_id=$2`, from, to).Scan(&a.PublicID, &a.X, &a.Y, &aSummary, &b.PublicID, &b.X, &b.Y, &bSummary)
	if err != nil {
		return err
	}
	a.Founded, b.Founded = true, true
	ac, aOK := atlasTownCell(a)
	bc, bOK := atlasTownCell(b)
	if !aOK || !bOK {
		return refuse("worldPreparing")
	}
	rows, err := tx.QueryContext(ctx, `SELECT DISTINCT user_id FROM town_transfer_deliveries WHERE transfer_id=$1 ORDER BY user_id`, id)
	if err != nil {
		return err
	}
	recipients := []int64{}
	for rows.Next() {
		var user int64
		if err := rows.Scan(&user); err != nil {
			_ = rows.Close()
			return err
		}
		recipients = append(recipients, user)
	}
	err = rows.Err()
	_ = rows.Close()
	if err != nil {
		return err
	}
	if len(recipients) == 0 {
		return errors.New("atlas: journey has no reserved delivery")
	}
	for _, recipient := range recipients {
		sender, receiver, start, end, sent, got := a, b, ac, bc, aSummary, bSummary
		if recipient == from {
			sender, receiver, start, end, sent, got = b, a, bc, ac, bSummary, aSummary
		} else if recipient != to {
			return errors.New("atlas: unknown journey recipient")
		}
		// 水陆空: the way the shipment goes, by what both towns can ship from and the weather (atlas_network.go).
		var amount int
		if err := tx.QueryRowContext(ctx, `SELECT COALESCE(SUM(amount),0) FROM town_transfer_deliveries WHERE transfer_id=$1 AND user_id=$2`, id, recipient).Scan(&amount); err != nil {
			return err
		}
		options, err := p.journeyOptions(start, end, terminalsOf(sent), terminalsOf(got), amount, s.atlasWeather(&sender))
		if err != nil {
			return err
		}
		route, ok := chooseJourney(options, "auto")
		if !ok || route.Hours == nil {
			return refuse("routeClosed")
		}
		// The sender pays the freight from its treasury, as much as it holds; the shipment goes either way.
		if route.Freight > 0 {
			var saveGz, summary []byte
			if err := tx.QueryRowContext(ctx, `SELECT save_gz,summary FROM towns WHERE user_id=$1 AND save_gz IS NOT NULL FOR UPDATE`, sender.UserID).Scan(&saveGz, &summary); err == nil {
				nextSave, nextSummary, paid, err := debitSavedCoins(saveGz, summary, route.Freight)
				if err != nil {
					return err
				}
				if paid > 0 {
					if _, err := tx.ExecContext(ctx, `UPDATE towns SET save_gz=$2,summary=$3,version=version+1,caught_up=FALSE,updated_at=NOW() WHERE user_id=$1`, sender.UserID, nextSave, nextSummary); err != nil {
						return err
					}
				}
				route.Paid = paid
			} else if !errors.Is(err, sql.ErrNoRows) {
				return err
			}
		}
		if !math.IsNaN(*route.Hours) && !math.IsInf(*route.Hours, 0) && *route.Hours >= 0 && *route.Hours <= 720 {
			route.From, route.To = sender.PublicID, receiver.PublicID
			arrival := now.Add(time.Duration(math.Ceil(*route.Hours * float64(time.Hour))))
			raw, err := json.Marshal(route)
			if err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `INSERT INTO town_transfer_journeys(transfer_id,user_id,model,weather,route,departed_at,arrives_at) VALUES($1,$2,$3,$4,$5,$6,$7)`, id, recipient, route.Model, route.Weather, raw, now, arrival); err != nil {
				return err
			}
			if _, err = tx.ExecContext(ctx, `UPDATE town_transfer_deliveries SET next_attempt_at=$3 WHERE transfer_id=$1 AND user_id=$2 AND delivered=0`, id, recipient, arrival); err != nil {
				return err
			}
		} else {
			return errors.New("atlas: invalid journey duration")
		}
	}
	return nil
}
