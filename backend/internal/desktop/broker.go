// Package desktop binds browser consent to expiring, owner-scoped AG wallet keys.
// The desktop never receives the backing key. Redis stores grant metadata and proof digests.
package desktop

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

const (
	codeLife      = 2 * time.Minute
	accessLife    = 10 * time.Minute
	grantDays     = 30
	accessPrefix  = "agd1."
	refreshPrefix = "agdr1."
	namespace     = "ag:desktop:v1:"
)

var (
	encoded    = regexp.MustCompile("^[A-Za-z0-9_-]{43}$")
	errInvalid = errors.New("invalid desktop grant")
	errAccess  = errors.New("no eligible service group")
	errRequest = errors.New("invalid desktop request")
)

// Keys deliberately has no general user-management methods.
type Keys interface {
	DesktopIdentity(context.Context, int64, int64) (int64, string, *service.Group, error)
	GetByID(context.Context, int64) (*service.APIKey, error)
	CreateDesktopKey(context.Context, int64, service.CreateAPIKeyRequest) (*service.APIKey, error)
	Update(context.Context, int64, int64, service.UpdateAPIKeyRequest) (*service.APIKey, error)
	Delete(context.Context, int64, int64) error
}
type Broker struct {
	db         *redis.Client
	keys       Keys
	devices    registry
	deliveries *DeliveryStore
}

func New(db *redis.Client, keys Keys) *Broker { return &Broker{db: db, keys: keys} }

type consent struct {
	UserID, Version, GroupID int64
	Platform                 string
}
type grant struct {
	consent
	DeliveryID                   string  `json:",omitempty"`
	DeliveryGrantID              string  `json:",omitempty"`
	ImageGroupIDs                []int64 `json:",omitempty"`
	DeviceID                     string  `json:",omitempty"`
	Managed                      bool    `json:",omitempty"`
	ModeRevision, AccessRevision int64   `json:",omitempty"`
	KeyID                        int64
	Access, Refresh, Previous    string
	AccessEnd, Expires           int64
	Revoked                      bool
	Wallets                      []walletGrant `json:",omitempty"`
}
type session struct {
	ImageGroupIDs []int64       `json:"image_group_ids,omitempty"`
	DeviceID      string        `json:"device_id,omitempty"`
	Managed       bool          `json:"managed,omitempty"`
	AccessToken   string        `json:"access_token"`
	RefreshToken  string        `json:"refresh_token"`
	ExpiresIn     int64         `json:"expires_in"`
	GrantExpires  int64         `json:"grant_expires"`
	UserID        int64         `json:"user_id"`
	Label         string        `json:"label"`
	GroupID       int64         `json:"group_id"`
	GroupName     string        `json:"group_name"`
	GroupPlatform string        `json:"group_platform"`
	KeyID         int64         `json:"key_id"`
	Protocol      string        `json:"protocol"`
	Wallets       []walletProof `json:"wallets,omitempty"`
}

func nonce() string {
	var raw [32]byte
	_, _ = rand.Read(raw[:]) // crypto/rand.Read always fills the buffer or terminates the process.
	return base64.RawURLEncoding.EncodeToString(raw[:])
}
func digest(s string) string {
	hash := sha256.Sum256([]byte(s))
	return base64.RawURLEncoding.EncodeToString(hash[:])
}
func matches(want, token string) bool {
	return subtle.ConstantTimeCompare([]byte(want), []byte(digest(token))) == 1
}

func validLoopback(s string) bool {
	u, err := url.Parse(s)
	if err != nil {
		return false
	}
	port, err := strconv.Atoi(u.Port())
	return err == nil && port >= 1024 && port <= 65535 &&
		s == "http://127.0.0.1:"+strconv.Itoa(port)+"/ag/callback"
}

// Binding both PKCE and the exact redirect to the lookup means a wrong proof
// cannot consume somebody else's one-time code. Redis GETDEL makes redemption atomic.
func codeKey(code, challenge, uri string) string {
	return namespace + "code:" + digest(code+"|"+challenge+"|"+uri)
}
func (b *Broker) subject(ctx context.Context, uid, gid int64) (consent, string, *service.Group, error) {
	version, label, g, err := b.keys.DesktopIdentity(ctx, uid, gid)
	if errors.Is(err, service.ErrUserNotFound) {
		return consent{}, "", nil, errInvalid
	}
	if errors.Is(err, service.ErrGroupNotAllowed) {
		return consent{}, "", nil, errAccess
	}
	if err != nil {
		return consent{}, "", nil, err
	}
	if g == nil || g.ID != gid || !g.IsActive() || g.IsManagedOpenClaw() ||
		(!domain.UsesOpenAIGateway(g.Platform) && g.Platform != service.PlatformAnthropic && g.Platform != service.PlatformComposite) {
		return consent{}, "", nil, errAccess
	}
	if strings.TrimSpace(label) == "" {
		label = fmt.Sprintf("AG #%d", uid)
	}
	return consent{uid, version, gid, g.Platform}, label, g, nil
}

func (b *Broker) authorize(ctx context.Context, uid, gid int64, challenge, uri string, wallets ...int64) (string, error) {
	return b.authorizeWithImages(ctx, uid, gid, challenge, uri, wallets, nil)
}

func (b *Broker) authorizeWithImages(ctx context.Context, uid, gid int64, challenge, uri string, wallets, images []int64) (string, error) {
	if uid <= 0 || gid <= 0 || !encoded.MatchString(challenge) || !validLoopback(uri) {
		return "", errRequest
	}
	c, _, _, err := b.subject(ctx, uid, gid)
	if err != nil {
		return "", err
	}
	additional, err := b.approveWallets(ctx, c, wallets)
	if err != nil {
		return "", err
	}
	if err = b.validateImages(ctx, c, additional, images); err != nil {
		return "", err
	}
	code := nonce()
	data, err := json.Marshal(ticket{consent: c, Wallets: additional, ImageGroupIDs: images})
	if err != nil {
		return "", err
	}
	if err = b.db.Set(ctx, codeKey(code, challenge, uri), data, codeLife).Err(); err != nil {
		return "", err
	}
	return code, nil
}
func (g *grant) rotate(id, label, group string) session {
	access, refresh := accessPrefix+id+"."+nonce(), refreshPrefix+id+"."+nonce()
	g.Previous, g.Access, g.Refresh = g.Refresh, digest(access), digest(refresh)
	now := time.Now().Unix()
	g.AccessEnd = min(g.Expires, now+int64(accessLife/time.Second))
	return session{
		DeviceID: g.DeviceID, Managed: g.Managed,
		AccessToken: access, RefreshToken: refresh, ExpiresIn: g.AccessEnd - now, GrantExpires: g.Expires,
		UserID: g.UserID, Label: label, GroupID: g.GroupID, GroupName: group, GroupPlatform: g.Platform,
		KeyID: g.KeyID, Protocol: "openai-completions", Wallets: g.rotateWallets(id), ImageGroupIDs: g.ImageGroupIDs,
	}
}
func keyName(id string) string { return namespace + "grant:" + digest(id) }

// Separate runtime storage makes old-server rollback fail closed for receipts.
func deliveryRuntimeKey(id string) string { return "ag:desktop:delivery:v1:grant:" + digest(id) }

// Legacy servers delete backing keys on logout. They must never see a new
// supervisor assignment whose key is owned independently of this grant.
func supervisedRuntimeKey(id string) string { return "ag:desktop:supervised:v1:grant:" + digest(id) }

// An old server must not be able to rotate away device or policy checks.
func signedRuntimeKey(id string) string { return "ag:desktop:signed:v1:grant:" + digest(id) }

func grantSlots(id string) []string {
	return []string{keyName(id), signedRuntimeKey(id), deliveryRuntimeKey(id), supervisedRuntimeKey(id)}
}

func (g grant) runtimeKey(id string) string {
	switch {
	case g.DeliveryID != "":
		return deliveryRuntimeKey(id)
	case g.Managed:
		return supervisedRuntimeKey(id)
	case g.DeviceID != "" || g.ModeRevision != 0:
		return signedRuntimeKey(id)
	default:
		return keyName(id)
	}
}

// The record label is independent of the device proof and storage namespace.
const issuedNamePrefix = "AG_> · "

func (b *Broker) exchange(ctx context.Context, code, verifier, uri string) (*session, error) {
	return b.exchangeDevice(ctx, code, verifier, uri, nil)
}
func (b *Broker) exchangeDevice(ctx context.Context, code, verifier, uri string, proof *deviceProof) (*session, error) {
	deviceID, err := proof.verify(code)
	if err != nil {
		return nil, err
	}
	if !encoded.MatchString(code) || !encoded.MatchString(verifier) || !validLoopback(uri) {
		return nil, errRequest
	}
	data, err := b.db.GetDel(ctx, codeKey(code, digest(verifier), uri)).Bytes()
	if errors.Is(err, redis.Nil) {
		return nil, errInvalid
	}
	if err != nil {
		return nil, err
	}
	var c ticket
	if json.Unmarshal(data, &c) != nil || c.UserID <= 0 || c.GroupID <= 0 {
		return nil, errInvalid
	}
	current, label, group, err := b.subject(ctx, c.UserID, c.GroupID)
	if err != nil {
		return nil, err
	}
	if c.consent != current {
		return nil, errInvalid
	}
	if err = b.checkTicket(ctx, &c); err != nil {
		return nil, err
	}
	policy, err := b.issuance(ctx, &c, deviceID)
	if err != nil {
		return nil, err
	}
	id := nonce()
	g := grant{consent: c.consent, Wallets: c.Wallets, ImageGroupIDs: c.ImageGroupIDs, Expires: time.Now().Add(grantDays * 24 * time.Hour).Unix(),
		DeviceID: deviceID, Managed: policy.Managed, ModeRevision: policy.ModeRevision, AccessRevision: policy.AccessRevision}
	var key *service.APIKey
	if g.Managed {
		g.KeyID = policy.Assignments[c.GroupID]
		key, _, _, err = b.current(ctx, g)
	} else {
		days := grantDays
		key, err = b.keys.CreateDesktopKey(ctx, c.UserID, service.CreateAPIKeyRequest{
			Name: issuedNamePrefix + id[:8], GroupID: &c.GroupID, ExpiresInDays: &days,
		})
	}
	if err != nil {
		return nil, err
	}
	if key == nil || key.ID <= 0 || key.UserID != c.UserID || key.GroupID == nil || *key.GroupID != c.GroupID {
		return nil, errAccess
	}
	g.KeyID = key.ID
	if key.ExpiresAt != nil {
		g.Expires = min(g.Expires, key.ExpiresAt.Unix())
	}
	pair := g.rotate(id, label, group.Name)
	payload, err := json.Marshal(g)
	if err == nil {
		err = b.db.Set(ctx, g.runtimeKey(id), payload, time.Until(time.Unix(g.Expires, 0))).Err()
	}
	if err != nil {
		if g.Managed {
			return nil, err
		}
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		return nil, errors.Join(err, b.keys.Delete(cleanup, key.ID, c.UserID))
	}
	return &pair, nil
}

func tokenID(token, prefix string) (string, error) {
	if !strings.HasPrefix(token, prefix) || len(token) != len(prefix)+87 {
		return "", errInvalid
	}
	id, proof, ok := strings.Cut(token[len(prefix):], ".")
	if !ok || !encoded.MatchString(id) || !encoded.MatchString(proof) {
		return "", errInvalid
	}
	return id, nil
}
func read(ctx context.Context, db redis.Cmdable, id string) (grant, error) {
	g, _, err := readGrant(ctx, db, id)
	return g, err
}

func readGrant(ctx context.Context, db redis.Cmdable, id string) (grant, string, error) {
	var g grant
	slots := grantSlots(id)
	values, err := db.MGet(ctx, slots...).Result()
	if err != nil {
		return g, "", err
	}
	var key string
	for i, value := range values {
		if value == nil {
			continue
		}
		// Do not report successful idempotent logout if two records exist.
		if key != "" {
			return grant{}, "", errors.New("conflicting desktop grant records")
		}
		raw, ok := value.(string)
		if !ok || json.Unmarshal([]byte(raw), &g) != nil {
			return grant{}, "", errInvalid
		}
		key = slots[i]
	}
	if key == "" || g.Expires <= time.Now().Unix() || g.KeyID <= 0 || g.UserID <= 0 ||
		(g.Managed && (g.DeviceID == "" || g.DeliveryID != "")) ||
		(g.DeliveryID != "" && g.DeliveryGrantID != id) {
		return grant{}, "", errInvalid
	}
	// A previously signed personal grant can still occupy its legacy slot.
	// Its proof requirements remain intact until the atomic move on rotation.
	expected := g.runtimeKey(id)
	if key != expected && !(key == keyName(id) && expected == signedRuntimeKey(id)) {
		return grant{}, "", errInvalid
	}
	return g, key, nil
}

func (b *Broker) current(ctx context.Context, g grant) (*service.APIKey, string, string, error) {
	if g.Revoked {
		return nil, "", "", errInvalid
	}
	if g.DeliveryID != "" {
		if b.deliveries == nil {
			return nil, "", "", errInvalid
		}
		if err := b.deliveries.validateActive(ctx, g); err != nil {
			return nil, "", "", err
		}
	}
	k, err := b.keys.GetByID(ctx, g.KeyID)
	if errors.Is(err, service.ErrAPIKeyNotFound) {
		return nil, "", "", errInvalid
	}
	if err != nil {
		return nil, "", "", err
	}
	if k == nil || k.ID != g.KeyID || k.UserID != g.UserID || k.GroupID == nil || *k.GroupID != g.GroupID ||
		k.Key == "" || k.IsExpired() || (!k.IsActive() && k.Status != service.StatusAPIKeyQuotaExhausted) {
		return nil, "", "", errInvalid
	}
	c, label, group, err := b.subject(ctx, g.UserID, g.GroupID)
	if err != nil {
		return nil, "", "", err
	}
	if c != g.consent {
		return nil, "", "", errInvalid
	}
	return k, label, group.Name, nil
}
func (b *Broker) resolve(ctx context.Context, token string) (string, error) {
	return b.resolveRequest(ctx, token, false)
}

// Pausing blocks billable work. Keep a signed-in owner able to inspect the
// model directory, ledger and device controls needed to resume.
func (b *Broker) resolveRequest(ctx context.Context, token string, readOnly bool) (string, error) {
	return b.resolveGateway(ctx, token, readOnly, nil)
}

func (b *Broker) resolveGateway(ctx context.Context, token string, readOnly bool, catalog *service.DesktopCatalogScope) (string, error) {
	id, err := tokenID(token, accessPrefix)
	if err != nil {
		return "", err
	}
	g, err := read(ctx, b.db, id)
	if err != nil {
		return "", err
	}
	w := g.wallet(token)
	if g.AccessEnd <= time.Now().Unix() || (w == nil && !matches(g.Access, token)) {
		return "", errInvalid
	}
	gid := g.GroupID
	if w != nil {
		gid = w.GroupID
	}
	if _, err = b.checkPolicy(ctx, g, gid); err != nil && (!readOnly || !errors.Is(err, errPaused)) {
		return "", err
	}
	k, _, _, err := b.current(ctx, g)
	if err != nil {
		return "", err
	}
	if w != nil {
		k, err = b.walletKey(ctx, w)
		if err != nil {
			return "", err
		}
	}
	if catalog != nil {
		platform := g.Platform
		if w != nil {
			platform = w.Platform
		}
		// An assigned personal key still belongs to the personal protocol.
		*catalog = service.DesktopCatalogScope{
			UserID: k.UserID, KeyID: k.ID, GroupID: gid, DeviceID: g.DeviceID, Platform: platform,
			Expires: time.Unix(min(g.AccessEnd, g.Expires), 0),
		}
		catalog.LimitExpiry(k.ExpiresAt)
	}
	return k.Key, nil
}

// A rotation and a revocation must never resurrect one another. Mark a grant
// revoked before removing its backing record so a transient DB failure is safe
// and a client can retry cleanup with its original proof.
func (b *Broker) change(ctx context.Context, token string, revoke bool) (*session, error) {
	return b.rotateDevice(ctx, token, revoke, nil)
}

// A saved legacy grant can opt in at its next rotation. It may not change
// the subject, entitlement, expiry, current key or an existing installation.
// Logout still works with the refresh token even after loss of the signing key.
func (b *Broker) rotateDevice(ctx context.Context, token string, revoke bool, proof *deviceProof) (*session, error) {
	id, err := tokenID(token, refreshPrefix)
	if err != nil {
		return nil, err
	}
	deviceID, err := proof.verify(digest("AG Desktop refresh v1\n" + token))
	if err != nil || (deviceID != "" && (b.devices == nil || revoke)) {
		return nil, errRequest
	}
	var retiredKey string
	var pair session
	var retired grant
	err = b.db.Watch(ctx, func(tx *redis.Tx) error {
		g, key, e := readGrant(ctx, tx, id)
		if e != nil {
			return e
		}
		replay := matches(g.Previous, token)
		if !replay && !matches(g.Refresh, token) {
			return errInvalid
		}
		if !revoke && g.DeviceID != "" && deviceID != g.DeviceID {
			return errInvalid
		}
		if revoke || replay {
			if g.DeliveryID != "" {
				if e = b.closeReceiptGrant(ctx, g); e != nil {
					return e
				}
			}
			g.Revoked = true
			retired = g
		} else {
			if _, e = b.checkPolicy(ctx, g, 0); e != nil {
				return e
			}
			_, label, group, e := b.current(ctx, g)
			if e != nil {
				return e
			}
			if g.DeviceID == "" && deviceID != "" {
				if e = b.devices.enroll(ctx, g.UserID, deviceID); e != nil {
					return e
				}
				g.DeviceID = deviceID
				if _, e = b.checkPolicy(ctx, g, 0); e != nil {
					return e
				}
			}
			pair = g.rotate(id, label, group)
		}
		data, e := json.Marshal(g)
		if e != nil {
			return e
		}
		ttl := time.Until(time.Unix(g.Expires, 0))
		if ttl <= 0 {
			return errInvalid
		}
		target := g.runtimeKey(id)
		retiredKey = target
		_, e = tx.TxPipelined(ctx, func(p redis.Pipeliner) error {
			p.Set(ctx, target, data, ttl)
			if target != key {
				p.Del(ctx, key)
			}
			return nil
		})
		return e
	}, grantSlots(id)...)
	if err != nil {
		return nil, err
	}
	if retired.Revoked {
		if err = b.deleteGrantKeys(ctx, retired); err != nil {
			return nil, err
		}
		if err = b.db.Del(ctx, retiredKey).Err(); err != nil {
			return nil, err
		}
		if !revoke {
			return nil, errInvalid
		}
		return nil, nil
	}
	return &pair, nil
}
