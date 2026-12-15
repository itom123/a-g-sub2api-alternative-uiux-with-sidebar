package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

func (b *Broker) bindDeliveryWallet(ctx context.Context, token string, groupID int64, initial grant) (int64, error) {
	if b.deliveries == nil {
		return 0, errInvalid
	}
	var keyID int64
	var rootID string
	err := b.deliveries.with(ctx, initial.DeliveryID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil || r.Phase != "active" || r.GrantID != initial.DeliveryGrantID || r.GrantExpires <= b.deliveries.clock() {
			return errInvalid
		}
		live, e := read(ctx, b.db, r.GrantID)
		if e != nil {
			return e
		}
		wallet := live.wallet(token)
		if live.DeliveryID != r.ID || live.Revoked || wallet == nil || wallet.GroupID != groupID || live.AccessEnd <= b.deliveries.clock() {
			return errInvalid
		}
		if _, e = b.checkPolicy(ctx, live, groupID); e != nil {
			return e
		}
		if _, _, _, e = b.current(ctx, live); e != nil {
			return e
		}
		found := -1
		for i, w := range r.Grant.Wallets {
			if w.GroupID == groupID {
				found = i
				break
			}
		}
		if found < 0 {
			return errAccess
		}
		existing := r.Grant.Wallets[found].KeyID
		if existing > 0 {
			stored := r.Grant.Wallets[found]
			key, e := b.walletKey(ctx, &stored)
			if e != nil {
				return e
			}
			keyID = key.ID
			rootID = r.GrantID
			return nil
		}
		current, _, _, e := b.subject(ctx, r.OwnerID, groupID)
		if e != nil {
			return e
		}
		if current != wallet.consent {
			return errAccess
		}
		if e = deliveryOwnerLock(ctx, client, r.OwnerID); e != nil {
			return e
		}
		days := int((r.GrantExpires - b.deliveries.clock() + 86399) / 86400)
		if days < 1 || days > grantDays {
			return errInvalid
		}
		expiry := time.Unix(r.GrantExpires, 0)
		created, e := b.keys.CreateDesktopKey(ctx, r.OwnerID, service.CreateAPIKeyRequest{Name: issuedNamePrefix + r.GrantID[:8] + " · #" + strconv.FormatInt(groupID, 10), GroupID: &wallet.GroupID, ExpiresInDays: &days, ExactExpiry: &expiry})
		if e != nil {
			return e
		}
		if created == nil || created.ID <= 0 || created.UserID != r.OwnerID || created.GroupID == nil || *created.GroupID != groupID || created.ExpiresAt == nil || created.ExpiresAt.After(expiry) {
			return errAccess
		}
		r.Grant.Wallets[found].KeyID = created.ID
		r.KeyIDs = append(r.KeyIDs, created.ID)
		r.Updated = b.deliveries.clock()
		if e = deliverySave(ctx, client, r, false); e != nil {
			return e
		}
		keyID = created.ID
		rootID = r.GrantID
		return b.deliveries.testPoint("wallet_before_commit")
	})
	if err != nil {
		return 0, err
	}
	if err = b.deliveries.testPoint("wallet_after_commit"); err != nil {
		return 0, deliveryUnavailable
	}
	// Publish only the key association into the current runtime, never a stale
	// copy of its credential hashes. Durable association survives failed publish.
	for attempts := 0; attempts < 4; attempts++ {
		err = b.db.Watch(ctx, func(tx *redis.Tx) error {
			live, e := read(ctx, tx, rootID)
			if e != nil {
				return e
			}
			wallet := live.wallet(token)
			if live.DeliveryID != initial.DeliveryID || wallet == nil || wallet.GroupID != groupID || live.Revoked || live.AccessEnd <= b.deliveries.clock() {
				return errInvalid
			}
			if _, e = b.checkPolicy(ctx, live, groupID); e != nil {
				return e
			}
			if e = b.deliveries.validateActive(ctx, live); e != nil {
				return e
			}
			if wallet.KeyID > 0 && wallet.KeyID != keyID {
				return errInvalid
			}
			wallet.KeyID = keyID
			payload, e := json.Marshal(live)
			if e != nil {
				return e
			}
			_, e = tx.TxPipelined(ctx, func(p redis.Pipeliner) error {
				p.Set(ctx, deliveryRuntimeKey(rootID), payload, time.Until(time.Unix(live.Expires, 0)))
				return nil
			})
			return e
		}, grantSlots(rootID)...)
		if !errors.Is(err, redis.TxFailedErr) {
			break
		}
	}
	if err != nil {
		return 0, err
	}
	return keyID, nil
}
func (b *Broker) cleanupDelivery(ctx context.Context, id string) error {
	s := b.deliveries
	if s == nil {
		return deliveryUnavailable
	}
	// Serialize the targeted cleanup with ACK/cancel/new wallet association.
	return s.with(ctx, id, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil {
			return nil
		}
		r.expire(s.clock())
		if !r.terminal() {
			return nil
		}
		markerTTL := time.Duration(max(int64(deliveryCancelLife), r.GrantExpires-s.clock())) * time.Second
		_, markerErr := b.db.TxPipelined(ctx, func(p redis.Pipeliner) error {
			p.Set(ctx, deliveryRuntimeCancelKey(r.GrantID), "1", markerTTL)
			p.Del(ctx, deliveryRuntimeKey(r.GrantID))
			return nil
		})
		if markerErr != nil {
			return markerErr
		}
		if r.Cleanup {
			for _, key := range r.KeyIDs {
				err := b.keys.Delete(ctx, key, r.OwnerID)
				if err != nil && !errors.Is(err, service.ErrAPIKeyNotFound) {
					return err
				}
			}
			if err := b.db.Del(ctx, deliveryRuntimeKey(r.GrantID)).Err(); err != nil {
				return err
			}
			r.Cleanup = false
			r.Updated = s.clock()
		}
		// A retry may finish after retention. Persist the cleared flag before
		// the guarded delete, in the same transaction as the key tombstones.
		if err := deliverySave(ctx, client, r, false); err != nil {
			return err
		}
		if r.RetainUntil > 0 && r.RetainUntil <= s.clock() {
			result, err := client.ExecContext(ctx, "DELETE FROM desktop_delivery_receipts WHERE id=$1 AND cleanup_pending=false", r.ID)
			if err != nil {
				return err
			}
			n, err := result.RowsAffected()
			if err != nil {
				return err
			}
			if n != 1 {
				return deliveryUnknown
			}
		}
		return nil
	})
}
func (b *Broker) SweepDeliveries(ctx context.Context) error {
	s := b.deliveries
	if s == nil || s.client == nil {
		return deliveryUnavailable
	}
	rows, err := s.client.QueryContext(ctx, "SELECT id FROM desktop_delivery_receipts WHERE cleanup_pending=true OR (phase IN ('pending','activating') AND ack_deadline<=$1) OR (phase='active' AND grant_expires<=$1) OR (phase IN ('cancelled','expired') AND retain_until<=$1) ORDER BY created_at LIMIT 100", s.clock())
	if err != nil {
		return err
	}
	var ids []string
	for rows.Next() {
		var id string
		if err = rows.Scan(&id); err != nil {
			break
		}
		ids = append(ids, id)
	}
	if err == nil {
		err = rows.Err()
	}
	_ = rows.Close()
	if err != nil {
		return err
	}
	var failures []error
	for _, id := range ids {
		// Persist closure first. A later deletion error must not roll back expiry.
		e := s.with(ctx, id, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
			if r == nil {
				return nil
			}
			r.expire(s.clock())
			return deliverySave(ctx, client, r, false)
		})
		if e == nil {
			e = b.cleanupDelivery(ctx, id)
		}
		if e != nil {
			failures = append(failures, e)
		}
	}
	return errors.Join(failures...)
}
