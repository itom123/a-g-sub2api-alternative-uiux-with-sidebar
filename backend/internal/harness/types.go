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
	Invalid           Code = "MANAGED_INVALID_REQUEST"
	Unavailable       Code = "MANAGED_NOT_AVAILABLE"
	Denied            Code = "MANAGED_OWNER_DENIED"
	Pending           Code = "MANAGED_PAIRING_PENDING"
	PairDenied        Code = "MANAGED_PAIRING_DENIED"
	Expired           Code = "MANAGED_REQUEST_EXPIRED"
	Used              Code = "MANAGED_REQUEST_USED"
	Conflict          Code = "MANAGED_REVISION_CONFLICT"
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
	db      *sql.DB
	client  *dbent.Client
	cache   *redis.Client
	keys    Keys
	groupID int64
	cutover *time.Time
	pepper  string
	now     func() time.Time
}

func New(db *sql.DB, cache *redis.Client, keys Keys, client *dbent.Client) *Broker {
	gid, _ := strconv.ParseInt(os.Getenv("HARNESS_MANAGED_GROUP_ID"), 10, 64)
	return &Broker{db: db, client: client, cache: cache, keys: keys, groupID: gid, cutover: desktopkeys.Cutover(),
		pepper: os.Getenv("HARNESS_MANAGED_PIN_PEPPER"), now: time.Now}
}

// Provide keeps infrastructure construction outside the HTTP handler layer.
func Provide(db *sql.DB, cache *redis.Client, keys *service.APIKeyService, client *dbent.Client) *Broker {
	return New(db, cache, keys, client)
}

func (b *Broker) Enabled() bool {
	return b != nil && b.db != nil && b.cache != nil && b.keys != nil && b.groupID > 0 && b.groupID <= 9007199254740991 && len(b.pepper) >= 32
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
	Devices         []Device `json:"devices"`
	Quota           *Quota   `json:"quota,omitempty"`
	Usage30d        float64  `json:"usage_30d"`
	Unattributed30d float64  `json:"unattributed_30d"`
}

type Device struct {
	ID           string    `json:"id"`
	EmployeeID   string    `json:"employee_id"`
	Alias        string    `json:"alias"`
	Hostname     string    `json:"hostname"`
	OS           string    `json:"os"`
	AppVersion   string    `json:"app_version"`
	Status       string    `json:"status"`
	Version      int64     `json:"version"`
	RegisteredAt time.Time `json:"registered_at"`
	LastSeen     time.Time `json:"last_seen"`
	Usage30d     float64   `json:"usage_30d"`
	Requests30d  int64     `json:"requests_30d"`
	Reauthorize  bool      `json:"reauthorize_required"`
}

type Request struct {
	ID           string    `json:"id"`
	EmployeeID   string    `json:"employee_id"`
	EmployeeName string    `json:"employee_name"`
	DeviceID     string    `json:"device_id"`
	Kind         string    `json:"kind"`
	State        string    `json:"state"`
	Code         string    `json:"matching_code"`
	Alias        string    `json:"alias"`
	Hostname     string    `json:"hostname"`
	OS           string    `json:"os"`
	AppVersion   string    `json:"app_version"`
	ExpiresAt    time.Time `json:"expires_at"`
	UpdatedAt    time.Time `json:"updated_at"`
	Version      int64     `json:"version"`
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
