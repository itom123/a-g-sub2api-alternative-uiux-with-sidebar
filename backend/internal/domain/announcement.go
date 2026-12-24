package domain

import (
	"math"
	"slices"
	"strings"
	"time"

	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
)

const (
	AnnouncementStatusDraft    = "draft"
	AnnouncementStatusActive   = "active"
	AnnouncementStatusArchived = "archived"
)

const (
	AnnouncementNotifyModeSilent = "silent"
	AnnouncementNotifyModePopup  = "popup"
)

const (
	AnnouncementConditionTypeSubscription = "subscription"
	AnnouncementConditionTypeBalance      = "balance"
	// user: these accounts, or everyone but them.
	AnnouncementConditionTypeUser = "user"
	// recharged: how much the account has topped up in all.
	AnnouncementConditionTypeRecharged = "recharged"
	// registered / last_used: whole days since then. An account without a request has been unused for ever.
	AnnouncementConditionTypeRegistered = "registered_days"
	AnnouncementConditionTypeLastUsed   = "unused_days"
	// email_domain: the part after the @, without subdomains.
	AnnouncementConditionTypeEmailDomain = "email_domain"
	AnnouncementConditionTypeRole        = "role"
)

const (
	AnnouncementOperatorIn    = "in"
	AnnouncementOperatorNotIn = "not_in"
	AnnouncementOperatorGT    = "gt"
	AnnouncementOperatorGTE   = "gte"
	AnnouncementOperatorLT    = "lt"
	AnnouncementOperatorLTE   = "lte"
	AnnouncementOperatorEQ    = "eq"
)

var (
	ErrAnnouncementNotFound      = infraerrors.NotFound("ANNOUNCEMENT_NOT_FOUND", "announcement not found")
	ErrAnnouncementInvalidTarget = infraerrors.BadRequest("ANNOUNCEMENT_INVALID_TARGET", "invalid announcement targeting rules")
)

type AnnouncementTargeting struct {
	// AnyOf 表示 OR：任意一个条件组满足即可展示。
	AnyOf []AnnouncementConditionGroup `json:"any_of,omitempty"`
}

type AnnouncementConditionGroup struct {
	// AllOf 表示 AND：组内所有条件都满足才算命中该组。
	AllOf []AnnouncementCondition `json:"all_of,omitempty"`
}

type AnnouncementCondition struct {
	// Type: subscription | balance | user | recharged | registered_days | unused_days | email_domain | role
	Type string `json:"type"`

	// Operator:
	// - subscription, user, email_domain, role: in/not_in
	// - balance, recharged: gt/gte/lt/lte/eq
	// - registered_days, unused_days: gte/lte
	Operator string `json:"operator"`

	// subscription 条件：匹配的订阅套餐（group_id）
	GroupIDs []int64 `json:"group_ids,omitempty"`

	// user 条件：账号 ID
	UserIDs []int64 `json:"user_ids,omitempty"`

	// email_domain / role 条件：小写取值
	Values []string `json:"values,omitempty"`

	// balance / recharged 条件：比较阈值；registered_days / unused_days 条件：天数
	Value float64 `json:"value,omitempty"`
}

const (
	maxAnnouncementTargetUsers  = 1000
	maxAnnouncementTargetValues = 100
	maxAnnouncementTargetDays   = 36500
)

// AnnouncementAudience is what the rules can ask about one account.
type AnnouncementAudience struct {
	UserID                     int64
	Email                      string
	Role                       string
	Balance                    float64
	TotalRecharged             float64
	CreatedAt                  time.Time
	LastUsedAt                 *time.Time
	ActiveSubscriptionGroupIDs map[int64]struct{}
	Now                        time.Time
}

// Uses reports whether any rule asks for this condition, so costly facts are read only when needed.
func (t AnnouncementTargeting) Uses(conditionType string) bool {
	for _, group := range t.AnyOf {
		for _, cond := range group.AllOf {
			if cond.Type == conditionType {
				return true
			}
		}
	}
	return false
}

func (t AnnouncementTargeting) Matches(user AnnouncementAudience) bool {
	// 空规则：展示给所有用户
	if len(t.AnyOf) == 0 {
		return true
	}

	for _, group := range t.AnyOf {
		if len(group.AllOf) == 0 {
			// 空条件组不命中（避免 OR 中出现无条件 “全命中”）
			continue
		}
		allMatched := true
		for _, cond := range group.AllOf {
			if !cond.Matches(user) {
				allMatched = false
				break
			}
		}
		if allMatched {
			return true
		}
	}

	return false
}

func (c AnnouncementCondition) Matches(user AnnouncementAudience) bool {
	switch c.Type {
	case AnnouncementConditionTypeSubscription:
		if len(c.GroupIDs) == 0 {
			return false
		}
		return c.matchesMembership(slices.ContainsFunc(c.GroupIDs, func(id int64) bool {
			_, ok := user.ActiveSubscriptionGroupIDs[id]
			return ok
		}))

	case AnnouncementConditionTypeUser:
		return len(c.UserIDs) > 0 && c.matchesMembership(slices.Contains(c.UserIDs, user.UserID))

	case AnnouncementConditionTypeEmailDomain:
		return len(c.Values) > 0 && c.matchesMembership(slices.Contains(c.Values, emailDomain(user.Email)))

	case AnnouncementConditionTypeRole:
		return len(c.Values) > 0 && c.matchesMembership(slices.Contains(c.Values, user.Role))

	case AnnouncementConditionTypeBalance:
		return c.matchesNumber(user.Balance)

	case AnnouncementConditionTypeRecharged:
		return c.matchesNumber(user.TotalRecharged)

	case AnnouncementConditionTypeRegistered:
		return c.matchesNumber(wholeDays(user.CreatedAt, user.Now))

	case AnnouncementConditionTypeLastUsed:
		if user.LastUsedAt == nil {
			return c.Operator == AnnouncementOperatorGTE
		}
		return c.matchesNumber(wholeDays(*user.LastUsedAt, user.Now))

	default:
		return false
	}
}

func (c AnnouncementCondition) matchesMembership(member bool) bool {
	switch c.Operator {
	case AnnouncementOperatorIn:
		return member
	case AnnouncementOperatorNotIn:
		return !member
	default:
		return false
	}
}

func (c AnnouncementCondition) matchesNumber(actual float64) bool {
	switch c.Operator {
	case AnnouncementOperatorGT:
		return actual > c.Value
	case AnnouncementOperatorGTE:
		return actual >= c.Value
	case AnnouncementOperatorLT:
		return actual < c.Value
	case AnnouncementOperatorLTE:
		return actual <= c.Value
	case AnnouncementOperatorEQ:
		return actual == c.Value
	default:
		return false
	}
}

func wholeDays(from, now time.Time) float64 {
	return math.Floor(now.Sub(from).Hours() / 24)
}

func emailDomain(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 0 {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(email[at+1:]))
}

func (t AnnouncementTargeting) NormalizeAndValidate() (AnnouncementTargeting, error) {
	normalized := AnnouncementTargeting{AnyOf: make([]AnnouncementConditionGroup, 0, len(t.AnyOf))}

	// 允许空 targeting（展示给所有用户）
	if len(t.AnyOf) == 0 {
		return normalized, nil
	}

	if len(t.AnyOf) > 50 {
		return AnnouncementTargeting{}, ErrAnnouncementInvalidTarget
	}

	for _, g := range t.AnyOf {
		if len(g.AllOf) == 0 {
			return AnnouncementTargeting{}, ErrAnnouncementInvalidTarget
		}
		if len(g.AllOf) > 50 {
			return AnnouncementTargeting{}, ErrAnnouncementInvalidTarget
		}

		group := AnnouncementConditionGroup{AllOf: make([]AnnouncementCondition, 0, len(g.AllOf))}
		for _, c := range g.AllOf {
			cond := AnnouncementCondition{
				Type:     strings.TrimSpace(c.Type),
				Operator: strings.TrimSpace(c.Operator),
				Value:    c.Value,
			}
			for _, gid := range c.GroupIDs {
				if gid <= 0 {
					return AnnouncementTargeting{}, ErrAnnouncementInvalidTarget
				}
				cond.GroupIDs = append(cond.GroupIDs, gid)
			}
			for _, userID := range c.UserIDs {
				if userID <= 0 {
					return AnnouncementTargeting{}, ErrAnnouncementInvalidTarget
				}
				if !slices.Contains(cond.UserIDs, userID) {
					cond.UserIDs = append(cond.UserIDs, userID)
				}
			}
			for _, raw := range c.Values {
				value := strings.ToLower(strings.TrimSpace(raw))
				if cond.Type == AnnouncementConditionTypeEmailDomain {
					value = strings.TrimPrefix(value, "@")
				}
				if value != "" && !slices.Contains(cond.Values, value) {
					cond.Values = append(cond.Values, value)
				}
			}

			if err := cond.validate(); err != nil {
				return AnnouncementTargeting{}, err
			}
			group.AllOf = append(group.AllOf, cond)
		}

		normalized.AnyOf = append(normalized.AnyOf, group)
	}

	return normalized, nil
}

func (c AnnouncementCondition) validate() error {
	valid := false
	member := c.Operator == AnnouncementOperatorIn || c.Operator == AnnouncementOperatorNotIn
	switch c.Type {
	case AnnouncementConditionTypeSubscription:
		valid = member && len(c.GroupIDs) > 0

	case AnnouncementConditionTypeUser:
		valid = member && len(c.UserIDs) > 0 && len(c.UserIDs) <= maxAnnouncementTargetUsers

	case AnnouncementConditionTypeEmailDomain:
		valid = member && len(c.Values) > 0 && len(c.Values) <= maxAnnouncementTargetValues &&
			!slices.ContainsFunc(c.Values, func(domain string) bool { return strings.ContainsAny(domain, "@ ") })

	case AnnouncementConditionTypeRole:
		valid = member && len(c.Values) > 0 &&
			!slices.ContainsFunc(c.Values, func(role string) bool { return role != RoleAdmin && role != RoleUser })

	case AnnouncementConditionTypeBalance, AnnouncementConditionTypeRecharged:
		switch c.Operator {
		case AnnouncementOperatorGT, AnnouncementOperatorGTE, AnnouncementOperatorLT, AnnouncementOperatorLTE, AnnouncementOperatorEQ:
			valid = true
		}

	case AnnouncementConditionTypeRegistered, AnnouncementConditionTypeLastUsed:
		valid = (c.Operator == AnnouncementOperatorGTE || c.Operator == AnnouncementOperatorLTE) &&
			c.Value >= 0 && c.Value <= maxAnnouncementTargetDays && c.Value == math.Trunc(c.Value)
	}
	if !valid {
		return ErrAnnouncementInvalidTarget
	}
	return nil
}

type Announcement struct {
	ID         int64
	Title      string
	Content    string
	Status     string
	NotifyMode string
	Targeting  AnnouncementTargeting
	StartsAt   *time.Time
	EndsAt     *time.Time
	CreatedBy  *int64
	UpdatedBy  *int64
	CreatedAt  time.Time
	UpdatedAt  time.Time
}

func (a *Announcement) IsActiveAt(now time.Time) bool {
	if a == nil {
		return false
	}
	if a.Status != AnnouncementStatusActive {
		return false
	}
	if a.StartsAt != nil && now.Before(*a.StartsAt) {
		return false
	}
	if a.EndsAt != nil && !now.Before(*a.EndsAt) {
		// ends_at 语义：到点即下线
		return false
	}
	return true
}
