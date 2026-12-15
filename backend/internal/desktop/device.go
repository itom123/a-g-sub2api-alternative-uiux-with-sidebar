package desktop

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/Wei-Shaw/sub2api/internal/service"
)

var (
	errApproval     = errors.New("desktop supervisor assignment required")
	errPaused       = errors.New("desktop group paused")
	errChanged      = errors.New("desktop policy changed")
	errConflict     = errors.New("desktop version conflict")
	deviceIDPattern = regexp.MustCompile("^[a-f0-9]{32}$")
)

// Prove possession at PKCE exchange. Signing a fresh code prevents claiming
// another installation by copying its visible id or replaying an old proof.
// A device proof never substitutes for web consent or an AG credential.
type deviceProof struct {
	Public    string `json:"public_key"`
	Signature string `json:"signature"`
}

func (p *deviceProof) verify(code string) (string, error) {
	if p == nil {
		return "", nil
	}
	decode := base64.RawURLEncoding.Strict()
	pub, err := decode.DecodeString(p.Public)
	if err != nil || len(pub) != ed25519.PublicKeySize || len(p.Public) != 43 {
		return "", errRequest
	}
	sig, err := decode.DecodeString(p.Signature)
	if err != nil || len(sig) != ed25519.SignatureSize || len(p.Signature) != 86 || !ed25519.Verify(pub, []byte("AG Desktop installation v1\n"+code), sig) {
		return "", errRequest
	}
	sum := sha256.Sum256(pub)
	return hex.EncodeToString(sum[:16]), nil
}

type devicePolicy struct {
	Managed                                bool
	ModeRevision, AccessRevision, Revision int64
	DeviceID, Note                         string
	Assignments                            map[int64]int64
	Paused                                 []int64
}

type registry interface {
	markIssued(context.Context, int64) error
	enroll(context.Context, int64, string) error
	policy(context.Context, int64, string) (devicePolicy, error)
	save(context.Context, int64, string, int64, string, []int64) error
}

func (b *Broker) issuance(ctx context.Context, c *ticket, deviceID string) (devicePolicy, error) {
	if b.devices == nil {
		if deviceID != "" {
			return devicePolicy{}, errRequest
		}
		return devicePolicy{}, nil
	}
	if deviceID != "" {
		if err := b.devices.enroll(ctx, c.UserID, deviceID); err != nil {
			return devicePolicy{}, err
		}
	}
	policy, err := b.devices.policy(ctx, c.UserID, deviceID)
	if err != nil {
		return devicePolicy{}, err
	}
	if !policy.Managed {
		return policy, nil
	}
	if deviceID == "" || policy.Assignments[c.GroupID] <= 0 {
		return devicePolicy{}, errApproval
	}
	// Consent is an upper bound, even when an administrator assigned more groups.
	// Only intersect. Never silently route the default to a different group.
	active := make([]walletGrant, 0, len(c.Wallets))
	for _, w := range c.Wallets {
		if id := policy.Assignments[w.GroupID]; id > 0 {
			w.KeyID = id
			if _, err := b.walletKey(ctx, &w); err != nil {
				return devicePolicy{}, err
			}
			active = append(active, w)
		}
	}
	c.Wallets = active
	c.ImageGroupIDs = slices.DeleteFunc(c.ImageGroupIDs, func(gid int64) bool {
		return policy.Assignments[gid] <= 0
	})
	return policy, nil
}

// Validate against durable state on every gateway resolution, first bind
// and refresh. A policy edit invalidates grants even after a later undo.
// Never read the Redis grant alone as authority for managed assignments.
func (b *Broker) checkPolicy(ctx context.Context, g grant, gid int64) (devicePolicy, error) {
	var state devicePolicy
	var err error
	if b.devices != nil {
		state, err = b.devices.policy(ctx, g.UserID, g.DeviceID)
		if err != nil {
			return devicePolicy{}, err
		}
	}
	if state.DeviceID != g.DeviceID || state.Managed != g.Managed || state.ModeRevision != g.ModeRevision ||
		(g.Managed && (g.DeviceID == "" || state.AccessRevision != g.AccessRevision || state.Assignments[g.GroupID] != g.KeyID)) {
		return devicePolicy{}, errChanged
	}
	if g.Managed && gid != 0 && gid != g.GroupID {
		i := slices.IndexFunc(g.Wallets, func(w walletGrant) bool { return w.GroupID == gid })
		if i < 0 || g.Wallets[i].KeyID <= 0 || state.Assignments[gid] != g.Wallets[i].KeyID {
			return devicePolicy{}, errChanged
		}
	}
	if gid > 0 && slices.Contains(state.Paused, gid) {
		return devicePolicy{}, errPaused
	}
	return state, nil
}

func validNote(s string) bool {
	return utf8.ValidString(s) && utf8.RuneCountInString(s) <= 48 && strings.TrimSpace(s) == s && !strings.ContainsFunc(s, func(r rune) bool {
		return unicode.IsControl(r) || unicode.Is(unicode.Cf, r) || unicode.Is(unicode.Zl, r) || unicode.Is(unicode.Zp, r)
	})
}

type credentialView struct {
	GroupID int64  `json:"group_id"`
	KeyID   int64  `json:"key_id,omitempty"`
	Name    string `json:"name,omitempty"`
	Paused  bool   `json:"paused"`
}
type deviceView struct {
	ID       string           `json:"device_id"`
	Note     string           `json:"note"`
	Managed  bool             `json:"managed"`
	Revision int64            `json:"revision"`
	Keys     []credentialView `json:"keys"`
}
type deviceEdit struct {
	Note     *string  `json:"note"`
	Revision *int64   `json:"revision"`
	Paused   *[]int64 `json:"paused_groups"`
}

func (b *Broker) device(ctx context.Context, token string, edit *deviceEdit) (deviceView, error) {
	id, err := tokenID(token, accessPrefix)
	if err != nil {
		return deviceView{}, err
	}
	g, err := read(ctx, b.db, id)
	if err != nil {
		return deviceView{}, err
	}
	// Only the primary proof of this grant may change its owner's opt-ins.
	if b.devices == nil || g.DeviceID == "" || !matches(g.Access, token) || g.AccessEnd <= time.Now().Unix() {
		return deviceView{}, errInvalid
	}
	root, _, _, err := b.current(ctx, g)
	if err != nil {
		return deviceView{}, err
	}
	state, err := b.checkPolicy(ctx, g, 0)
	if err != nil {
		return deviceView{}, err
	}
	groups := map[int64]int64{g.GroupID: g.KeyID}
	for _, w := range g.Wallets {
		groups[w.GroupID] = w.KeyID
	}
	if edit != nil {
		if edit.Note == nil || edit.Revision == nil || edit.Paused == nil || !validNote(*edit.Note) || len(*edit.Paused) > len(groups) {
			return deviceView{}, errRequest
		}
		if state.Revision != *edit.Revision {
			return deviceView{}, errConflict
		}
		next := make([]int64, 0, len(groups))
		// Preserve locks on groups outside the current consent.
		for _, gid := range state.Paused {
			if _, ok := groups[gid]; !ok {
				next = append(next, gid)
			}
		}
		for _, gid := range *edit.Paused {
			if _, ok := groups[gid]; !ok || slices.Contains(next, gid) {
				return deviceView{}, errRequest
			}
			next = append(next, gid)
		}
		if err = b.devices.save(ctx, g.UserID, g.DeviceID, state.Revision, *edit.Note, next); err != nil {
			return deviceView{}, err
		}
		state, err = b.checkPolicy(ctx, g, 0)
		if err != nil {
			return deviceView{}, err
		}
	}
	v := deviceView{ID: g.DeviceID, Note: state.Note, Managed: g.Managed, Revision: state.Revision}
	add := func(gid, kid int64, k *service.APIKey) {
		key := credentialView{GroupID: gid, KeyID: kid, Paused: slices.Contains(state.Paused, gid)}
		if k != nil && k.ID == kid && k.UserID == g.UserID && k.GroupID != nil && *k.GroupID == gid && !strings.Contains(k.Name, k.Key) {
			key.Name = k.DisplayName()
		}
		v.Keys = append(v.Keys, key)
	}
	add(g.GroupID, g.KeyID, root)
	for _, w := range g.Wallets {
		var k *service.APIKey
		if w.KeyID > 0 {
			k, err = b.keys.GetByID(ctx, w.KeyID)
			if errors.Is(err, service.ErrAPIKeyNotFound) {
				k = nil
			} else if err != nil {
				return deviceView{}, err
			}
		}
		add(w.GroupID, w.KeyID, k)
	}
	return v, nil
}
