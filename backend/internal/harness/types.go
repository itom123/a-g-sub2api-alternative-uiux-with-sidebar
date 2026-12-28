// Package harness implements customer-owned employee and installation access.
// It is independent of personal desktop grants and never sends owner finances
// or the underlying API key to a managed client.
package harness

import (
	"context"
	"database/sql"
	"errors"
	"os"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/pkg/desktopkeys"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
)

const BasePath = "/api/v1/harness/managed/v1"

type Code string

func (c Code) Error() string { return string(c) }

const (
	UpgradeRequired   Code = "MANAGED_DEVICE_KEY_UPGRADE_REQUIRED"
	Invalid           Code = "MANAGED_INVALID_REQUEST"
	Unavailable       Code = "MANAGED_NOT_AVAILABLE"
	Denied            Code = "MANAGED_OWNER_DENIED"
	Pending           Code = "MANAGED_PAIRING_PENDING"
	PairDenied        Code = "MANAGED_PAIRING_DENIED"
	Expired           Code = "MANAGED_REQUEST_EXPIRED"
	Used              Code = "MANAGED_REQUEST_USED"
	Conflict          Code = "MANAGED_REVISION_CONFLICT"
	AssignmentBlocked Code = "MANAGED_ASSIGNMENT_UNAVAILABLE"
	Revoked           Code = "MANAGED_DEVICE_REVOKED"
	Paused            Code = "MANAGED_EMPLOYEE_PAUSED"
	Reauthorize       Code = "MANAGED_REAUTHORIZE_REQUIRED"
	PINRequired       Code = "MANAGED_PIN_REQUIRED"
	PINInvalid        Code = "MANAGED_PIN_INVALID"
	PINLocked         Code = "MANAGED_PIN_LOCKED"
	ProofInvalid      Code = "MANAGED_PROOF_INVALID"
	SessionExpired    Code = "MANAGED_SESSION_EXPIRED"
	LimitReached      Code = "MANAGED_LIMIT_REACHED"
	AccessUnavailable Code = "MANAGED_ACCESS_UNAVAILABLE"
	ModelUnavailable  Code = "MANAGED_MODEL_UNAVAILABLE"
)

type Keys interface {
	GetByID(context.Context, int64) (*service.APIKey, error)
	GetRateLimitData(context.Context, int64) (*service.APIKeyRateLimitData, error)
	Update(context.Context, int64, int64, service.UpdateAPIKeyRequest) (*service.APIKey, error)
	DesktopIdentity(context.Context, int64, int64) (int64, string, *service.Group, error)
}

type Catalog interface {
	DesktopModels(context.Context, *service.Group) ([]string, error)
	DesktopImageModels(context.Context, *service.Group) ([]string, error)
}

type Broker struct {
	db               *sql.DB
	client           *dbent.Client
	cache            *redis.Client
	keys             Keys
	groupID          int64
	owners           map[int64]struct{}
	cutover          *time.Time
	pepper           string
	applicationTable bool
	now              func() time.Time
}

func New(db *sql.DB, cache *redis.Client, keys Keys, client *dbent.Client) *Broker {
	gid, _ := strconv.ParseInt(os.Getenv("HARNESS_MANAGED_GROUP_ID"), 10, 64)
	b := &Broker{db: db, client: client, cache: cache, groupID: gid, cutover: desktopkeys.Cutover(), applicationTable: true,
		owners: parseOwnerIDs(os.Getenv("HARNESS_MANAGED_OWNER_IDS")),
		pepper: os.Getenv("HARNESS_MANAGED_PIN_PEPPER"), now: time.Now}
	for owner := range b.owners {
		_, _ = db.Exec("INSERT INTO harness_access_applications(user_id,status,reason) VALUES($1,'approved','migrated owner approval') ON CONFLICT(user_id) DO NOTHING", owner)
	}
	return b
}

// Provide keeps infrastructure construction outside the HTTP handler layer.
func Provide(db *sql.DB, cache *redis.Client, keys *service.APIKeyService, client *dbent.Client) *Broker {
	return New(db, cache, keys, client)
}

// Any malformed member disables admission for this entire process. Never log
// or return the configured IDs. A reload requires replacing the instance.
func parseOwnerIDs(raw string) map[int64]struct{} {
	if len(raw) == 0 || len(raw) > 1024 {
		return nil
	}
	ids := strings.Split(raw, ",")
	if len(ids) > 64 {
		return nil
	}
	owners := make(map[int64]struct{}, len(ids))
	for _, value := range ids {
		id, err := strconv.ParseInt(value, 10, 64)
		if err != nil || id <= 0 || id > 9007199254740991 || strconv.FormatInt(id, 10) != value {
			return nil
		}
		if _, exists := owners[id]; exists {
			return nil
		}
		owners[id] = struct{}{}
	}
	return owners
}

func (b *Broker) retirementReady() bool {
	return b != nil && b.db != nil && b.cache != nil
}

func (b *Broker) Enabled() bool {
	return b.retirementReady() && b.keys != nil && b.groupID > 0 && b.groupID <= 9007199254740991 &&
		len(b.pepper) >= 32 && (b.applicationTable || len(b.owners) > 0)
}

func (b *Broker) admitted(uid int64) bool {
	if !b.Enabled() {
		return false
	}
	var status string
	if err := b.db.QueryRowContext(context.Background(), `SELECT CASE WHEN u.applications_enabled=TRUE AND u.status='active' AND u.deleted_at IS NULL THEN COALESCE(a.status,'') ELSE 'disabled' END
 FROM users u LEFT JOIN harness_access_applications a ON a.user_id=u.id WHERE u.id=$1`, uid).Scan(&status); err != nil {
		// Older isolated fixtures do not include the application table. Keep their
		// private admission proof available while deployed databases use approvals.
		_, legacy := b.owners[uid]
		return legacy
	}
	return status == "approved"
}

func (b *Broker) ownerGroup(ctx context.Context, uid int64) *service.Group {
	if !b.admitted(uid) {
		return nil
	}
	// For exclusive standard groups DesktopIdentity requires the current
	// active user's explicit group membership, independent of subscriptions.
	_, _, group, err := b.keys.DesktopIdentity(ctx, uid, b.groupID)
	if err != nil || group == nil || group.ID != b.groupID || !group.IsActive() || !group.IsExclusive ||
		group.Platform != service.PlatformComposite || group.SubscriptionType != service.SubscriptionTypeStandard {
		return nil
	}
	return group
}

// OwnerEligible is a private projection of current access. No positive result
// is cached or used as authority for a later owner or employee request.
func (b *Broker) OwnerEligible(ctx context.Context, uid int64) bool {
	return b.ownerGroup(ctx, uid) != nil
}

func safeCode(err error) Code {
	var c Code
	if errors.As(err, &c) {
		return c
	}
	return Unavailable
}

type Employee struct {
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	Team            string   `json:"team"`
	Status          string   `json:"status"`
	KeyID           int64    `json:"key_id"`
	KeyName         string   `json:"key_name"`
	GroupID         int64    `json:"group_id"`
	GroupName       string   `json:"group_name"`
	Images          bool     `json:"images"`
	PINSet          bool     `json:"pin_set"`
	Version         int64    `json:"version"`
	SecurityVersion int64    `json:"security_version"`
	DeviceKeysOnly  bool     `json:"device_keys_only,omitempty"`
	KeyLocked       bool     `json:"key_locked,omitempty"`
	Devices         []Device `json:"devices"`
	Quota           *Quota   `json:"quota,omitempty"`
	Usage30d        float64  `json:"usage_30d"`
	Unattributed30d float64  `json:"unattributed_30d"`
}

type Device struct {
	ID           string     `json:"id"`
	EmployeeID   string     `json:"employee_id"`
	Alias        string     `json:"alias"`
	Hostname     string     `json:"hostname"`
	OS           string     `json:"os"`
	AppVersion   string     `json:"app_version"`
	Status       string     `json:"status"`
	Version      int64      `json:"version"`
	RegisteredAt time.Time  `json:"registered_at"`
	LastSeen     time.Time  `json:"last_seen"`
	Usage30d     float64    `json:"usage_30d"`
	Requests30d  int64      `json:"requests_30d"`
	Reauthorize  bool       `json:"reauthorize_required"`
	KeyMode      string     `json:"key_mode"`
	IssuedAt     *time.Time `json:"issued_at,omitempty"`
}

type Request struct {
	ID              string    `json:"id"`
	EmployeeID      string    `json:"employee_id"`
	EmployeeName    string    `json:"employee_name"`
	DeviceID        string    `json:"device_id"`
	Kind            string    `json:"kind"`
	State           string    `json:"state"`
	Code            string    `json:"matching_code"`
	Alias           string    `json:"alias"`
	Hostname        string    `json:"hostname"`
	OS              string    `json:"os"`
	AppVersion      string    `json:"app_version"`
	ExpiresAt       time.Time `json:"expires_at"`
	UpdatedAt       time.Time `json:"updated_at"`
	Version         int64     `json:"version"`
	ReplaceDeviceID string    `json:"replace_device_id,omitempty"`
}

// Quota is a deliberately narrow allowlist. Never embed a User/APIKey object.
type Quota struct {
	EmployeeID string        `json:"employee_id"`
	Scope      string        `json:"scope"`
	Shared     bool          `json:"shared_across_devices"`
	Unlimited  bool          `json:"unlimited"`
	Used       float64       `json:"used"`
	Limit      *float64      `json:"limit"`
	Remaining  *float64      `json:"remaining"`
	Windows    []QuotaWindow `json:"windows"`
	Currency   string        `json:"currency"`
	ObservedAt time.Time     `json:"observed_at"`
}

type QuotaWindow struct {
	Name      string  `json:"name"`
	Used      float64 `json:"used"`
	Limit     float64 `json:"limit"`
	Remaining float64 `json:"remaining"`
}

func employeeQuota(id string, key *service.APIKey, limits *service.APIKeyRateLimitData, at time.Time) Quota {
	q := Quota{EmployeeID: id, Scope: "employee_key", Shared: true, Unlimited: true,
		Used: key.QuotaUsed, Windows: []QuotaWindow{}, Currency: "USD", ObservedAt: at}
	q.Unlimited = key.Quota <= 0 && key.RateLimit5h <= 0 && key.RateLimit1d <= 0 && key.RateLimit7d <= 0
	if key.Quota > 0 {
		limit, left := key.Quota, max(0, key.Quota-key.QuotaUsed)
		q.Limit, q.Remaining, q.Unlimited = &limit, &left, false
	}
	if limits != nil {
		for _, w := range []QuotaWindow{
			{Name: "5h", Used: limits.EffectiveUsage5h(), Limit: key.RateLimit5h},
			{Name: "1d", Used: limits.EffectiveUsage1d(), Limit: key.RateLimit1d},
			{Name: "7d", Used: limits.EffectiveUsage7d(), Limit: key.RateLimit7d},
		} {
			if w.Limit > 0 {
				w.Remaining = max(0, w.Limit-w.Used)
				q.Windows = append(q.Windows, w)
				q.Unlimited = false
			}
		}
	}
	return q
}

type employeeRecord struct {
	Employee
	issued      bool
	OwnerID     int64
	Fingerprint string
	PINHash     string
	PINVersion  int64
	Failed      int
	Locked      bool
}

type deviceRecord struct {
	Device
	Generation      string
	accessEnd       time.Time
	OwnerID         int64
	PublicKey       string
	SecretHash      string
	SecurityVersion int64
}

type Session struct {
	Mode             string    `json:"mode"`
	Protocol         int       `json:"protocol"`
	EmployeeID       string    `json:"employee_id"`
	EmployeeName     string    `json:"employee_name"`
	DeviceID         string    `json:"device_id"`
	Alias            string    `json:"alias"`
	GroupID          int64     `json:"group_id"`
	GroupName        string    `json:"group_name"`
	AccessToken      string    `json:"access_token"`
	RefreshToken     string    `json:"refresh_token"`
	ExpiresAt        time.Time `json:"expires_at"`
	RefreshExpiresAt time.Time `json:"refresh_expires_at"`
}
