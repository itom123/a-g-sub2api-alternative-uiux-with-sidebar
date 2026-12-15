package desktop

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"regexp"
	"strconv"
	"sync"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/service"
)

const deliveryLease = 300
const deliveryCancelLife = 600
const deliveryRetention = 86400
const deliveryPendingLimit = 16

type deliveryCode string

func (c deliveryCode) Error() string { return string(c) }

const (
	deliveryInvalid     deliveryCode = "DESKTOP_DELIVERY_INVALID_REQUEST"
	deliveryUnknown     deliveryCode = "DESKTOP_DELIVERY_UNKNOWN"
	deliveryConflict    deliveryCode = "DESKTOP_DELIVERY_CONFLICT"
	deliveryExpired     deliveryCode = "DESKTOP_DELIVERY_EXPIRED"
	deliveryLimit       deliveryCode = "DESKTOP_DELIVERY_LIMIT"
	deliveryUnavailable deliveryCode = "DESKTOP_DELIVERY_UNAVAILABLE"
	deliveryCancelled   deliveryCode = "DESKTOP_DELIVERY_CANCELLED"
)

var deliveryIDPattern = regexp.MustCompile("^[a-f0-9]{32}$")

type deliveryInput struct {
	ID       string `json:"delivery_id"`
	Secret   string `json:"delivery_secret"`
	Code     string `json:"code,omitempty"`
	Verifier string `json:"code_verifier,omitempty"`
	Redirect string `json:"redirect_uri,omitempty"`
}
type deliveryWallet struct {
	GroupID  int64  `json:"group_id"`
	Name     string `json:"group_name"`
	Platform string `json:"group_platform"`
}
type deliveryProfile struct {
	UserID   int64            `json:"user_id"`
	Label    string           `json:"label"`
	GroupID  int64            `json:"group_id"`
	Name     string           `json:"group_name"`
	Platform string           `json:"group_platform"`
	Images   []int64          `json:"image_group_ids"`
	Wallets  []deliveryWallet `json:"wallets"`
}
type deliveryView struct {
	Version              int             `json:"version"`
	ID                   string          `json:"delivery_id"`
	GrantID              string          `json:"grant_id"`
	Phase                string          `json:"phase"`
	AckDeadline          int64           `json:"ack_deadline"`
	GrantExpires         int64           `json:"grant_expires"`
	Profile              deliveryProfile `json:"profile"`
	Session              *session        `json:"session"`
	InitialRefreshUsable bool            `json:"initial_refresh_usable"`
	RuntimeAvailable     bool            `json:"runtime_available"`
}
type deliveryRecord struct {
	ID, SecretHash, RequestHash, GrantID, Phase                       string
	OwnerID, AckDeadline, GrantExpires, Created, Updated, RetainUntil int64
	Ticket                                                            ticket
	Profile                                                           deliveryProfile
	Grant                                                             *grant
	KeyIDs                                                            []int64
	Cleanup                                                           bool
}

// DeliveryStore owns only negotiated personal receipts. Legacy grants never
// access it. The worker's cancellation is owned by application cleanup.
type DeliveryStore struct {
	client   *dbent.Client
	enabled  bool
	now      func() time.Time
	hook     func(string) error // deterministic private test crash boundaries; nil normally
	stop     context.CancelFunc
	done     chan struct{}
	workerMu sync.Mutex
}

func NewDeliveryStore(client *dbent.Client) *DeliveryStore {
	return &DeliveryStore{client: client, now: time.Now}
}
func (b *Broker) WithDeliveryStore(store *DeliveryStore) *Broker { b.deliveries = store; return b }
func (s *DeliveryStore) clock() int64                            { return s.now().Unix() }
func (s *DeliveryStore) testPoint(name string) error {
	if s.hook != nil {
		return s.hook(name)
	}
	return nil
}
func canonicalSecret(secret string) ([]byte, error) {
	value, err := base64.RawURLEncoding.DecodeString(secret)
	if err != nil || len(value) != 32 || base64.RawURLEncoding.EncodeToString(value) != secret {
		return nil, deliveryInvalid
	}
	return value, nil
}
func validateDelivery(in deliveryInput, prepare bool) error {
	if !deliveryIDPattern.MatchString(in.ID) {
		return deliveryInvalid
	}
	if _, err := canonicalSecret(in.Secret); err != nil {
		return err
	}
	if prepare {
		if !encoded.MatchString(in.Code) || !encoded.MatchString(in.Verifier) || !validLoopback(in.Redirect) {
			return deliveryInvalid
		}
	} else if in.Code != "" || in.Verifier != "" || in.Redirect != "" {
		return deliveryInvalid
	}
	return nil
}
func deliveryNonce(secret, grantID, purpose string, groupID int64) (string, error) {
	key, err := canonicalSecret(secret)
	if err != nil {
		return "", err
	}
	mac := hmac.New(sha256.New, key)
	_, _ = mac.Write([]byte("AG-Desktop-Delivery-v1\n" + grantID + "\n" + purpose + "\n" + strconv.FormatInt(groupID, 10)))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil)), nil
}
func deliveryProof(secret, id, purpose, prefix string, gid int64) string {
	value, _ := deliveryNonce(secret, id, purpose, gid)
	return prefix + id + "." + value
}
func (g *grant) deliverySession(r *deliveryRecord, secret string, now int64) session {
	access := deliveryProof(secret, r.GrantID, "access", accessPrefix, g.GroupID)
	refresh := deliveryProof(secret, r.GrantID, "refresh", refreshPrefix, g.GroupID)
	wallets := make([]walletProof, 0, len(g.Wallets))
	for _, w := range g.Wallets {
		wallets = append(wallets, walletProof{GroupID: w.GroupID, GroupName: w.Label, GroupPlatform: w.Platform, KeyID: w.KeyID,
			AccessToken: deliveryProof(secret, r.GrantID, "wallet", accessPrefix, w.GroupID)})
	}
	return session{AccessToken: access, RefreshToken: refresh, ExpiresIn: max(int64(0), g.AccessEnd-now), GrantExpires: g.Expires,
		UserID: g.UserID, Label: r.Profile.Label, GroupID: g.GroupID, GroupName: r.Profile.Name, GroupPlatform: g.Platform,
		KeyID: g.KeyID, Protocol: "openai-completions", ImageGroupIDs: g.ImageGroupIDs, Wallets: wallets}
}
func (g *grant) initializeDelivery(r *deliveryRecord, secret string, now int64) {
	g.AccessEnd = min(g.Expires, now+600)
	s := g.deliverySession(r, secret, now)
	g.Access, g.Refresh = digest(s.AccessToken), digest(s.RefreshToken)
	for i := range g.Wallets {
		g.Wallets[i].Access = digest(s.Wallets[i].AccessToken)
	}
}
func deliveryCancelKey(in deliveryInput) string {
	return namespace + "delivery-cancel:" + digest(in.ID+"|"+digest(in.Secret))
}
func (r *deliveryRecord) terminal() bool { return r.Phase == "cancelled" || r.Phase == "expired" }
func (r *deliveryRecord) expire(now int64) {
	if r.terminal() {
		return
	}
	if (r.Phase != "active" && r.AckDeadline <= now) || (r.Phase == "active" && r.GrantExpires <= now) {
		r.Phase = "expired"
		r.Cleanup = len(r.KeyIDs) > 0
		r.RetainUntil = now + deliveryRetention
		r.Updated = now
	}
}
func (r *deliveryRecord) cancel(now int64) {
	if r.Phase == "cancelled" {
		return
	}
	wasTerminal := r.terminal()
	r.Phase = "cancelled"
	r.Cleanup = len(r.KeyIDs) > 0
	r.RetainUntil = now + deliveryRetention
	r.Updated = now
	if wasTerminal {
		r.RetainUntil = now + deliveryRetention
	}
}
func (r *deliveryRecord) authenticate(in deliveryInput) error {
	if !matches(r.SecretHash, in.Secret) {
		return deliveryUnknown
	}
	return nil
}
func deliverySafe(err error) error {
	var code deliveryCode
	if errors.As(err, &code) {
		return code
	}
	if errors.Is(err, errInvalid) || errors.Is(err, errAccess) {
		return err
	}
	for _, allowed := range []error{errApproval, errChanged, service.ErrGroupNotAllowed, service.ErrAPIKeyCountExceeded, service.ErrAPIKeyCreateLimited, service.ErrAPIKeyRateLimited} {
		if errors.Is(err, allowed) {
			return allowed
		}
	}
	return deliveryUnavailable
}
