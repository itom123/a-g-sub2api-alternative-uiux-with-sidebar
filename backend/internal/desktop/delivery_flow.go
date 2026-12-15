package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

func (b *Broker) deliveryPrepare(ctx context.Context, in deliveryInput) (*deliveryView, error) {
	if err := validateDelivery(in, true); err != nil {
		return nil, err
	}
	if !b.DeliveryReady(ctx) {
		return nil, deliveryUnavailable
	}
	s := b.deliveries
	var out *deliveryRecord
	var terminal error
	requestHash := digest(in.Code + "|" + digest(in.Verifier) + "|" + in.Redirect)
	err := s.with(ctx, in.ID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r != nil {
			if err := r.authenticate(in); err != nil {
				return err
			}
			if r.RequestHash != requestHash {
				return deliveryConflict
			}
			r.expire(s.clock())
			out = r
			if r.Phase == "expired" {
				terminal = deliveryExpired
			}
			if r.Phase == "cancelled" {
				terminal = deliveryCancelled
			}
			return deliverySave(ctx, client, r, false)
		}
		cancelled, err := b.db.Exists(ctx, deliveryCancelKey(in)).Result()
		if err != nil {
			return err
		}
		if cancelled > 0 {
			return deliveryCancelled
		}
		raw, err := b.db.GetDel(ctx, codeKey(in.Code, digest(in.Verifier), in.Redirect)).Bytes()
		if errors.Is(err, redis.Nil) {
			return errInvalid
		}
		if err != nil {
			return err
		}
		var approved ticket
		if json.Unmarshal(raw, &approved) != nil || approved.UserID <= 0 || approved.GroupID <= 0 {
			return errInvalid
		}
		current, label, group, err := b.subject(ctx, approved.UserID, approved.GroupID)
		if err != nil {
			return err
		}
		if current != approved.consent {
			return errInvalid
		}
		if err = b.checkTicket(ctx, &approved); err != nil {
			return err
		}
		// Delivery v1 has no installation proof. A supervised account must
		// use signed exchange. Pin personal mode across prepare and ACK.
		policy, err := b.issuance(ctx, &approved, "")
		if err != nil {
			return err
		}
		approved.ModeRevision = policy.ModeRevision
		if err = deliveryOwnerLock(ctx, client, approved.UserID); err != nil {
			return err
		}
		count, err := deliveryPendingCount(ctx, client, approved.UserID, s.clock())
		if err != nil {
			return err
		}
		if count >= deliveryPendingLimit {
			return deliveryLimit
		}
		grantID := nonce()
		for tries := 0; tries < 8; tries++ {
			old, err := b.db.Exists(ctx, keyName(grantID), deliveryRuntimeKey(grantID), supervisedRuntimeKey(grantID)).Result()
			if err != nil {
				return err
			}
			if old == 0 {
				break
			}
			grantID = nonce()
			if tries == 7 {
				return deliveryConflict
			}
		}
		now := s.clock()
		images := append([]int64{}, approved.ImageGroupIDs...)
		wallets := make([]deliveryWallet, 0, len(approved.Wallets))
		for _, w := range approved.Wallets {
			wallets = append(wallets, deliveryWallet{GroupID: w.GroupID, Name: w.Label, Platform: w.Platform})
		}
		out = &deliveryRecord{ID: in.ID, SecretHash: digest(in.Secret), RequestHash: requestHash, GrantID: grantID, OwnerID: approved.UserID, Phase: "pending",
			AckDeadline: now + deliveryLease, Created: now, Updated: now, Ticket: approved, KeyIDs: []int64{},
			Profile: deliveryProfile{UserID: approved.UserID, Label: label, GroupID: group.ID, Name: group.Name, Platform: group.Platform, Images: images, Wallets: wallets}}
		if err = deliverySave(ctx, client, out, true); err != nil {
			return err
		}
		return s.testPoint("prepared_before_commit")
	})
	if err != nil {
		return nil, deliverySafe(err)
	}
	if terminal != nil {
		return nil, terminal
	}
	return b.deliveryView(ctx, out, in.Secret, false), nil
}
func (b *Broker) deliveryStatus(ctx context.Context, in deliveryInput) (*deliveryView, error) {
	if err := validateDelivery(in, false); err != nil {
		return nil, err
	}
	s := b.deliveries
	if s == nil {
		return nil, deliveryUnavailable
	}
	var out *deliveryRecord
	err := s.with(ctx, in.ID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil {
			return deliveryUnknown
		}
		if err := r.authenticate(in); err != nil {
			return err
		}
		r.expire(s.clock())
		out = r
		return deliverySave(ctx, client, r, false)
	})
	if err != nil {
		return nil, deliverySafe(err)
	}
	return b.deliveryView(ctx, out, in.Secret, false), nil
}
func (b *Broker) deliveryView(ctx context.Context, r *deliveryRecord, secret string, sessionRequested bool) *deliveryView {
	view := &deliveryView{Version: 1, ID: r.ID, GrantID: r.GrantID, Phase: r.Phase, AckDeadline: r.AckDeadline, GrantExpires: r.GrantExpires, Profile: r.Profile}
	if r.Phase != "active" {
		return view
	}
	current, err := read(ctx, b.db, r.GrantID)
	if err != nil || current.DeliveryID != r.ID || current.DeliveryGrantID != r.GrantID || current.Revoked {
		return view
	}
	if _, err = b.checkPolicy(ctx, current, 0); err != nil {
		return view
	}
	if _, _, _, err = b.current(ctx, current); err != nil {
		return view
	}
	view.RuntimeAvailable = true
	initial := current.deliverySession(r, secret, b.deliveries.clock())
	view.InitialRefreshUsable = matches(current.Refresh, initial.RefreshToken)
	if sessionRequested && view.InitialRefreshUsable && matches(current.Access, initial.AccessToken) && initial.ExpiresIn > 0 {
		view.Session = &initial
	}
	return view
}
func (b *Broker) deliveryAck(ctx context.Context, in deliveryInput) (*deliveryView, error) {
	if err := validateDelivery(in, false); err != nil {
		return nil, err
	}
	s := b.deliveries
	if s == nil {
		return nil, deliveryUnavailable
	}
	var out *deliveryRecord
	var terminal error
	err := s.with(ctx, in.ID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil {
			return deliveryUnknown
		}
		if err := r.authenticate(in); err != nil {
			return err
		}
		r.expire(s.clock())
		if r.terminal() {
			out = r
			if r.Phase == "cancelled" {
				terminal = deliveryCancelled
			} else {
				terminal = deliveryExpired
			}
			return deliverySave(ctx, client, r, false)
		}
		if r.Phase == "active" {
			out = r
			return nil
		}
		if !s.enabled {
			return deliveryUnavailable
		}
		if _, err := b.checkPolicy(ctx, grant{consent: r.Ticket.consent, ModeRevision: r.Ticket.ModeRevision}, 0); err != nil {
			return err
		}
		if r.Phase == "pending" {
			current, _, _, err := b.subject(ctx, r.Ticket.UserID, r.Ticket.GroupID)
			if err != nil {
				return err
			}
			if current != r.Ticket.consent {
				return errInvalid
			}
			approved := r.Ticket
			if err = b.checkTicket(ctx, &approved); err != nil {
				return err
			}
			if err = deliveryOwnerLock(ctx, client, r.OwnerID); err != nil {
				return err
			}
			days := grantDays
			expiry := time.Unix(s.clock()+grantDays*86400, 0)
			key, err := b.keys.Create(ctx, r.OwnerID, service.CreateAPIKeyRequest{Name: issuedNamePrefix + r.GrantID[:8], GroupID: &r.Ticket.GroupID, ExpiresInDays: &days, ExactExpiry: &expiry})
			if err != nil {
				return err
			}
			if key == nil || key.ID <= 0 || key.UserID != r.OwnerID || key.GroupID == nil || *key.GroupID != r.Ticket.GroupID {
				return errAccess
			}
			if b.devices != nil {
				if err = b.devices.markIssued(ctx, key.ID); err != nil {
					return err
				}
			}
			expires := expiry.Unix()
			if key.ExpiresAt != nil {
				expires = min(expires, key.ExpiresAt.Unix())
			}
			g := &grant{consent: approved.consent, ModeRevision: approved.ModeRevision, DeliveryID: r.ID, DeliveryGrantID: r.GrantID, KeyID: key.ID, Expires: expires, Wallets: approved.Wallets, ImageGroupIDs: approved.ImageGroupIDs}
			g.initializeDelivery(r, in.Secret, s.clock())
			r.Phase = "activating"
			r.Grant = g
			r.GrantExpires = expires
			r.KeyIDs = []int64{key.ID}
			r.Updated = s.clock()
			if err = deliverySave(ctx, client, r, false); err != nil {
				return err
			}
			if err = s.testPoint("allocated_before_commit"); err != nil {
				return err
			}
		}
		out = r
		return nil
	})
	if err != nil {
		return nil, deliverySafe(err)
	}
	if terminal != nil {
		return nil, terminal
	}
	if out.Phase == "active" {
		view := b.deliveryView(ctx, out, in.Secret, true)
		if !view.RuntimeAvailable {
			return nil, deliveryUnavailable
		}
		return view, nil
	}
	if err = s.testPoint("allocated_after_commit"); err != nil {
		return nil, deliveryUnavailable
	}
	payload, err := json.Marshal(out.Grant)
	if err != nil {
		return nil, deliveryUnavailable
	}
	ttl := time.Until(time.Unix(out.Grant.Expires, 0))
	if ttl <= 0 {
		return nil, deliveryExpired
	}
	publishedResult, publishErr := deliveryPublishScript.Run(ctx, b.db, []string{deliveryRuntimeKey(out.GrantID), deliveryRuntimeCancelKey(out.GrantID)}, payload, max(int64(1), ttl.Milliseconds())).Int64()
	err = publishErr
	if err != nil {
		return nil, deliveryUnavailable
	}
	if publishedResult < 0 {
		return nil, deliveryCancelled
	}
	published, err := read(ctx, b.db, out.GrantID)
	if err != nil || published.DeliveryID != out.ID || published.DeliveryGrantID != out.GrantID || published.KeyID != out.Grant.KeyID || published.Revoked {
		return nil, deliveryUnavailable
	}
	if err = s.testPoint("runtime_after_publish"); err != nil {
		return nil, deliveryUnavailable
	}
	err = s.with(ctx, in.ID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil {
			return deliveryUnknown
		}
		if err := r.authenticate(in); err != nil {
			return err
		}
		r.expire(s.clock())
		if r.terminal() {
			out = r
			if r.Phase == "cancelled" {
				terminal = deliveryCancelled
			} else {
				terminal = deliveryExpired
			}
			return deliverySave(ctx, client, r, false)
		}
		if r.Phase == "activating" {
			r.Phase = "active"
			r.Updated = s.clock()
			if err := deliverySave(ctx, client, r, false); err != nil {
				return err
			}
		}
		out = r
		return nil
	})
	if err != nil {
		return nil, deliverySafe(err)
	}
	if terminal != nil {
		return nil, terminal
	}
	if err = s.testPoint("active_after_commit"); err != nil {
		return nil, deliveryUnavailable
	}
	view := b.deliveryView(ctx, out, in.Secret, true)
	if !view.RuntimeAvailable {
		return nil, deliveryUnavailable
	}
	return view, nil
}
func (b *Broker) deliveryCancel(ctx context.Context, in deliveryInput) error {
	if err := validateDelivery(in, false); err != nil {
		return err
	}
	s := b.deliveries
	if s == nil {
		return deliveryUnavailable
	}
	err := s.with(ctx, in.ID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil {
			return b.db.Set(ctx, deliveryCancelKey(in), "1", deliveryCancelLife*time.Second).Err()
		}
		if err := r.authenticate(in); err != nil {
			return err
		}
		r.cancel(s.clock())
		return deliverySave(ctx, client, r, false)
	})
	if err != nil {
		return deliverySafe(err)
	}
	// Durable closure is authoritative even when these cleanup attempts fail.
	_ = b.cleanupDelivery(ctx, in.ID)
	return nil
}
func (b *Broker) closeReceiptGrant(ctx context.Context, g grant) error {
	if b.deliveries == nil {
		return errInvalid
	}
	return b.deliveries.with(ctx, g.DeliveryID, func(ctx context.Context, client *dbent.Client, r *deliveryRecord) error {
		if r == nil || r.GrantID != g.DeliveryGrantID || r.OwnerID != g.UserID || r.Grant == nil || r.Grant.KeyID != g.KeyID {
			return errInvalid
		}
		r.cancel(b.deliveries.clock())
		return deliverySave(ctx, client, r, false)
	})
}
