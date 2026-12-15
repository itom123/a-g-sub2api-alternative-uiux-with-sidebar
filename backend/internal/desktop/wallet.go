package desktop

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

// One signed-in device, one refresh lifecycle, and a separate opaque proof per
// approved wallet. The browser consents to a fixed set. New groups on the site
// do not become accessible to an existing device.
const maxWallets = 64

type ticket struct {
	ModeRevision  int64         `json:",omitempty"` // Pinned only for unbound delivery receipts.
	consent
	ImageGroupIDs []int64       `json:",omitempty"`
	Wallets       []walletGrant `json:",omitempty"`
}
type walletGrant struct {
	consent
	Label  string
	KeyID  int64
	Access string
}
type walletProof struct {
	GroupID       int64  `json:"group_id"`
	GroupName     string `json:"group_name"`
	GroupPlatform string `json:"group_platform"`
	KeyID         int64  `json:"key_id,omitempty"`
	AccessToken   string `json:"access_token"`
}

func (b *Broker) approveWallets(ctx context.Context, root consent, ids []int64) ([]walletGrant, error) {
	if len(ids) >= maxWallets {
		return nil, errRequest
	}
	seen := map[int64]bool{root.GroupID: true}
	var wallets []walletGrant
	for _, id := range ids {
		if id <= 0 || seen[id] {
			return nil, errRequest
		}
		seen[id] = true
		scope, _, group, err := b.subject(ctx, root.UserID, id)
		if err != nil {
			return nil, err
		}
		if scope.Version != root.Version {
			return nil, errInvalid
		}
		wallets = append(wallets, walletGrant{consent: scope, Label: group.Name})
	}
	return wallets, nil
}

func (b *Broker) checkTicket(ctx context.Context, t *ticket) error {
	ids := make([]int64, len(t.Wallets))
	for i, w := range t.Wallets {
		ids[i] = w.GroupID
	}
	live, err := b.approveWallets(ctx, t.consent, ids)
	if err != nil {
		return err
	}
	for i, w := range live {
		if w.consent != t.Wallets[i].consent {
			return errInvalid
		}
	}
	t.Wallets = live
	return b.validateImages(ctx, t.consent, live, t.ImageGroupIDs)
}

func (g *grant) rotateWallets(id string) []walletProof {
	var proofs []walletProof
	for i := range g.Wallets {
		w := &g.Wallets[i]
		token := accessPrefix + id + "." + nonce()
		w.Access = digest(token)
		proofs = append(proofs, walletProof{GroupID: w.GroupID, GroupName: w.Label, GroupPlatform: w.Platform, KeyID: w.KeyID, AccessToken: token})
	}
	return proofs
}

func (g *grant) wallet(token string) *walletGrant {
	for i := range g.Wallets {
		w := &g.Wallets[i]
		if w.UserID == g.UserID && w.Version == g.Version && w.GroupID != g.GroupID && matches(w.Access, token) {
			return w
		}
	}
	return nil
}

func (b *Broker) walletKey(ctx context.Context, w *walletGrant) (*service.APIKey, error) {
	if w.KeyID <= 0 {
		return nil, errAccess
	}
	key, _, _, err := b.current(ctx, grant{consent: w.consent, KeyID: w.KeyID})
	// Retiring a single secondary key must not expire unrelated wallets.
	if errors.Is(err, errInvalid) {
		return nil, errAccess
	}
	return key, err
}

// Linking is an explicit POST on first selection. Listing groups, consent,
// subsequent switches and all GET requests never provision secondary keys.
// There is no mutable "current group" on the server. Concurrent tasks can
// safely route the same model through different wallets.
func (b *Broker) bindWallet(ctx context.Context, token string, groupID int64) (int64, error) {
	id, err := tokenID(token, accessPrefix)
	if err != nil {
		return 0, err
	}
	initial, err := read(ctx, b.db, id)
	if err != nil {
		return 0, err
	}
	if initial.DeliveryID != "" {
		return b.bindDeliveryWallet(ctx, token, groupID, initial)
	}
	key := keyName(id)
	var created *service.APIKey
	var owner, linked int64
	err = b.db.Watch(ctx, func(tx *redis.Tx) error {
		g, e := read(ctx, tx, id)
		if e != nil {
			return e
		}
		w := g.wallet(token)
		if g.AccessEnd <= time.Now().Unix() || w == nil || w.GroupID != groupID {
			return errInvalid
		}
		if _, e = b.checkPolicy(ctx, g, w.GroupID); e != nil {
			return e
		}
		if _, _, _, e = b.current(ctx, g); e != nil {
			return e
		}
		if w.KeyID > 0 {
			linked = w.KeyID
			_, e = b.walletKey(ctx, w)
			return e
		}
		if g.Managed {
			return errAccess
		}
		scope, _, _, e := b.subject(ctx, g.UserID, w.GroupID)
		if e != nil {
			return e
		}
		if w.consent != scope {
			return errAccess
		}
		// Bound the additional key to the remaining device lifetime.
		days := int((g.Expires - time.Now().Unix() + 86399) / 86400)
		if days < 1 || days > grantDays {
			return errInvalid
		}
		owner = g.UserID
		created, e = b.keys.Create(ctx, owner, service.CreateAPIKeyRequest{
			Name:    issuedNamePrefix + fmt.Sprintf("%s · #%d", id[:8], w.GroupID),
			GroupID: &w.GroupID, ExpiresInDays: &days,
		})
		if e != nil {
			return e
		}
		if created == nil || created.ID <= 0 || created.UserID != g.UserID || created.GroupID == nil || *created.GroupID != w.GroupID {
			return errAccess
		}
		if b.devices != nil {
			if e = b.devices.markIssued(ctx, created.ID); e != nil {
				return e
			}
		}
		// The existing create API accepts whole days. Clamp the new key to
		// the exact grant expiry without extending an earlier policy cutoff.
		deadline := time.Unix(g.Expires, 0).UTC()
		if created.ExpiresAt == nil || created.ExpiresAt.After(deadline) {
			updated, updateErr := b.keys.Update(ctx, created.ID, owner, service.UpdateAPIKeyRequest{ExpiresAt: &deadline})
			if updateErr != nil {
				return updateErr
			}
			if updated == nil || updated.ID != created.ID || updated.UserID != owner ||
				updated.GroupID == nil || *updated.GroupID != w.GroupID ||
				updated.ExpiresAt == nil || updated.ExpiresAt.After(deadline) {
				return errAccess
			}
		}
		w.KeyID = created.ID
		linked = created.ID
		data, e := json.Marshal(g)
		if e != nil {
			return e
		}
		ttl := time.Until(time.Unix(g.Expires, 0))
		if ttl <= 0 || g.AccessEnd <= time.Now().Unix() {
			return errInvalid
		}
		_, e = tx.TxPipelined(ctx, func(p redis.Pipeliner) error {
			p.Set(ctx, key, data, ttl)
			return nil
		})
		return e
	}, key)
	if err != nil && created != nil && created.ID > 0 && created.UserID == owner && owner > 0 {
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if e := b.keys.Delete(cleanup, created.ID, owner); e != nil && !errors.Is(e, service.ErrAPIKeyNotFound) {
			err = errors.Join(err, e)
		}
	}
	if err != nil {
		return 0, err
	}
	return linked, nil
}

func (b *Broker) deleteGrantKeys(ctx context.Context, g grant) error {
	// Supervisor-selected keys predate the grant and may be in use elsewhere.
	if g.Managed {
		return nil
	}
	// Keep the revoked record until all deletes succeed. Every retry tolerates
	// keys already removed, including keys disabled or deleted on the site.
	var failures []error
	ids := []int64{g.KeyID}
	for _, w := range g.Wallets {
		if w.KeyID > 0 {
			ids = append(ids, w.KeyID)
		}
	}
	for _, id := range ids {
		if e := b.keys.Delete(ctx, id, g.UserID); e != nil && !errors.Is(e, service.ErrAPIKeyNotFound) {
			failures = append(failures, e)
		}
	}
	return errors.Join(failures...)
}
