package harness

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/Wei-Shaw/sub2api/internal/pkg/response"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
)

func fail(c *gin.Context, err error) {
	code := safeCode(err)
	status := http.StatusForbidden
	switch code {
	case Invalid:
		status = 400
	case ProofInvalid, SessionExpired, PINInvalid:
		status = 401
	case Conflict, Used, AssignmentBlocked, UpgradeRequired:
		status = 409
	case LimitReached, PINLocked:
		status = 429
	case Unavailable, AccessUnavailable:
		status = 503
	case Pending:
		status = 202
	case Expired:
		status = 410
	}
	c.AbortWithStatusJSON(status, gin.H{"code": code, "message": code})
}

func readBody(c *gin.Context) ([]byte, error) {
	if c.Request.Method == http.MethodGet {
		if c.Request.ContentLength != 0 || len(c.Request.TransferEncoding) != 0 {
			return nil, Invalid
		}
		return nil, nil
	}
	if c.ContentType() != "application/json" || c.GetHeader("Content-Encoding") != "" {
		return nil, Invalid
	}
	raw, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, 16<<10))
	if err != nil {
		return nil, Invalid
	}
	c.Request.Body = io.NopCloser(bytes.NewReader(raw))
	return raw, nil
}

func decode(raw []byte, out any) error {
	// Control/image DTOs are flat objects. Reject duplicate names so a gateway
	// parser cannot interpret a different n/model from the verified envelope.
	keys := json.NewDecoder(bytes.NewReader(raw))
	if first, err := keys.Token(); err != nil || first != json.Delim('{') {
		return Invalid
	}
	seen := map[string]bool{}
	for keys.More() {
		token, err := keys.Token()
		if err != nil {
			return Invalid
		}
		name, ok := token.(string)
		if !ok || seen[name] {
			return Invalid
		}
		seen[name] = true
		var value json.RawMessage
		if keys.Decode(&value) != nil {
			return Invalid
		}
	}
	if _, err := keys.Token(); err != nil {
		return Invalid
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if d.Decode(out) != nil || d.Decode(&struct{}{}) != io.EOF {
		return Invalid
	}
	return nil
}

func bearer(c *gin.Context) string {
	if len(c.Request.Header.Values("Authorization")) != 1 {
		return ""
	}
	value, _ := strings.CutPrefix(c.GetHeader("Authorization"), "Bearer ")
	return value
}

func owner(c *gin.Context) (int64, error) {
	s, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok || s.UserID <= 0 || c.GetString("auth_method") != "jwt" {
		return 0, Denied
	}
	expected := strconv.FormatInt(s.UserID, 10)
	if c.Request.Method == http.MethodGet {
		// Older readers omitted this header. A supplied binding must match
		// the JWT actually sent, even if a different tab changed accounts.
		values := c.Request.Header.Values("X-Harness-Owner")
		if len(values) > 0 && (len(values) != 1 || values[0] != expected) {
			return 0, Denied
		}
	} else if c.GetHeader("X-Harness-Owner") != expected {
		return 0, Denied
	}
	return s.UserID, nil
}

func (b *Broker) Capabilities(c *gin.Context) {
	c.Header("Cache-Control", "private, no-store")
	c.JSON(200, gin.H{"protocol": 1, "client_protocol_min": 1, "enabled": b.Enabled(), "pin_digits": 8,
		"approval_poll_seconds": 5, "heartbeat_seconds": 60, "presence_stale_seconds": 180,
		"features":      gin.H{"employee_key_quota": true, "owner_inbox": true, "images": true, "device_keys_v2": true},
		"gateway_paths": []string{"GET /v1/models", "POST /v1/chat/completions", "POST /v1/images/generations"}})
}

func (b *Broker) ApplicationHTTP(c *gin.Context) {
	uid, ok := middleware.GetAuthSubjectFromContext(c)
	if !ok {
		fail(c, Denied)
		return
	}
	if c.Request.Method == http.MethodGet {
		a, err := b.ApplicationState(c.Request.Context(), uid.UserID)
		if err != nil {
			fail(c, Unavailable)
			return
		}
		response.Success(c, a)
		return
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := c.ShouldBindJSON(&in); err != nil {
		fail(c, Invalid)
		return
	}
	a, err := b.RequestApplication(c.Request.Context(), uid.UserID, in.Reason)
	if err != nil {
		fail(c, err)
		return
	}
	response.Success(c, a)
}

func (b *Broker) AdminApplications(c *gin.Context) {
	if c.Request.Method == http.MethodGet {
		rows, err := b.db.QueryContext(c.Request.Context(), `SELECT a.user_id,u.email,u.username,a.revision,a.status,a.reason,a.requested_at,a.updated_at
 FROM harness_access_applications a JOIN users u ON u.id=a.user_id ORDER BY a.updated_at DESC`)
		if err != nil {
			fail(c, Unavailable)
			return
		}
		defer func() { _ = rows.Close() }()
		out := make([]gin.H, 0)
		for rows.Next() {
			var uid, revision int64
			var email, username string
			var a Application
			if err := rows.Scan(&uid, &email, &username, &revision, &a.Status, &a.Reason, &a.RequestedAt, &a.UpdatedAt); err != nil {
				fail(c, Unavailable)
				return
			}
			out = append(out, gin.H{"user_id": uid, "email": email, "username": username, "revision": revision, "status": a.Status, "reason": a.Reason, "requested_at": a.RequestedAt, "updated_at": a.UpdatedAt})
		}
		if err := rows.Err(); err != nil {
			fail(c, Unavailable)
			return
		}
		response.Success(c, out)
		return
	}
	var in struct {
		UserID           int64  `json:"user_id"`
		Action           string `json:"action"`
		ExpectedRevision int64  `json:"revision"`
	}
	if err := c.ShouldBindJSON(&in); err != nil || in.UserID <= 0 {
		fail(c, Invalid)
		return
	}
	admin, _ := middleware.GetAuthSubjectFromContext(c)
	a, err := b.ReviewApplication(c.Request.Context(), in.UserID, admin.UserID, in.Action, in.ExpectedRevision)
	if err != nil {
		fail(c, err)
		return
	}
	response.Success(c, a)
}

// RequireOwnerWrite runs before step-up. Each operation checks its own
// binding again, including at the transaction that changes permissions.
func (b *Broker) RequireOwnerWrite(c *gin.Context) {
	uid, err := owner(c)
	if err != nil || !b.OwnerEligible(c.Request.Context(), uid) {
		fail(c, Denied)
		return
	}
	c.Next()
}

func (b *Broker) OwnerHTTP(c *gin.Context) {
	uid, err := owner(c)
	if err != nil {
		fail(c, err)
		return
	}
	ctx := c.Request.Context()
	kind := c.Param("operation")
	if c.Request.Method == http.MethodGet {
		if kind == "requests" {
			list, er := b.Inbox(ctx, uid)
			if er != nil {
				fail(c, er)
				return
			}
			response.Success(c, gin.H{"requests": list, "server_time": b.now()})
			return
		}
		if kind != "state" {
			fail(c, Invalid)
			return
		}
		s, er := b.OwnerSnapshot(ctx, uid)
		if er != nil {
			fail(c, er)
			return
		}
		response.Success(c, s)
		return
	}
	raw, err := readBody(c)
	if err != nil {
		fail(c, err)
		return
	}
	var result any = gin.H{"ok": true}
	switch kind {
	case "employees":
		var in EmployeeEdit
		if err = decode(raw, &in); err == nil {
			var id string
			id, err = b.EditEmployee(ctx, uid, c.Param("id"), in)
			// The selected key or image permission may have changed since
			// owner/state. Keep a real loss of admission indistinguishable
			// from any other owner denial. Never retry a write here.
			if err != nil && safeCode(err) == Denied && b.OwnerEligible(ctx, uid) {
				err = AssignmentBlocked
			}
			result = gin.H{"id": id}
		}
	case "limits":
		var in LimitsEdit
		if err = decode(raw, &in); err == nil {
			err = b.EditLimits(ctx, uid, c.Param("id"), in)
		}
	case "employee-status":
		var in EmployeeStatusEdit
		if err = decode(raw, &in); err == nil {
			err = b.ChangeEmployeeStatus(ctx, uid, c.Param("id"), in)
		}
	case "devices":
		var in DeviceEdit
		if err = decode(raw, &in); err == nil {
			err = b.EditDevice(ctx, uid, c.Param("id"), in)
		}
	case "invitations":
		var in struct {
			EmployeeID      string `json:"employee_id"`
			ReplaceDeviceID string `json:"replace_device_id,omitempty"`
			ReplaceVersion  int64  `json:"replace_version,omitempty"`
		}
		if err = decode(raw, &in); err == nil {
			result, err = b.inviteDevice(ctx, uid, in.EmployeeID, in.ReplaceDeviceID, in.ReplaceVersion)
		}
	case "decisions":
		var in struct {
			Version  int64  `json:"version"`
			Decision string `json:"decision"`
		}
		if err = decode(raw, &in); err == nil {
			result, err = b.Decide(ctx, uid, c.Param("id"), in.Version, in.Decision)
		}
	default:
		err = Invalid
	}
	if err != nil {
		fail(c, err)
		return
	}
	middleware.SetAuditAction(c, "user.harness."+kind)
	response.Success(c, result)
}

func (b *Broker) Inbox(ctx context.Context, uid int64) ([]Request, error) {
	if !b.OwnerEligible(ctx, uid) {
		return nil, Denied
	}
	if err := b.expireRequests(ctx, uid); err != nil {
		return nil, err
	}
	rows, err := b.db.QueryContext(ctx, "SELECT "+requestColumns+` FROM harness_requests r JOIN harness_employees e ON e.id=r.employee_id
 WHERE r.owner_id=$1 AND r.updated_at>NOW()-INTERVAL '1 day' AND r.state<>'invited' ORDER BY r.updated_at DESC,r.id`, uid)
	if err != nil {
		return nil, err
	}
	defer func() { _ = rows.Close() }()
	list := []Request{}
	for rows.Next() {
		r, e := scanRequest(rows)
		if e != nil {
			return nil, e
		}
		list = append(list, *r)
	}
	if err = rows.Err(); err != nil {
		return nil, err
	}
	if !b.OwnerEligible(ctx, uid) {
		return nil, Denied
	}
	return list, nil
}

func (b *Broker) DeviceHTTP(c *gin.Context, catalog Catalog) {
	c.Header("Cache-Control", "private, no-store")
	operation := c.Param("operation")
	retire := operation == "challenge" || operation == "lock" || operation == "signout" || operation == "disconnect"
	if !b.Enabled() && (!retire || !b.retirementReady()) {
		fail(c, Unavailable)
		return
	}
	read := operation == "binding" || operation == "allowance" || operation == "policy" || operation == "quota" || operation == "models"
	if (read && c.Request.Method != http.MethodGet) || (!read && c.Request.Method != http.MethodPost) {
		fail(c, Invalid)
		return
	}
	ctx := c.Request.Context()
	raw, err := readBody(c)
	if err != nil {
		fail(c, err)
		return
	}
	token := bearer(c)
	var result any = gin.H{"ok": true}
	switch c.Param("operation") {
	case "challenge":
		var in struct {
			DeviceID string `json:"device_id"`
		}
		if err = decode(raw, &in); err == nil {
			var nonce string
			nonce, err = b.Challenge(ctx, in.DeviceID)
			result = gin.H{"nonce": nonce, "expires_in": 60}
		}
	case "pair-start":
		var in PairStart
		if err = decode(raw, &in); err == nil {
			result, err = b.PairStart(ctx, c.Request, raw, in)
		}
	case "pair-status", "pair-redeem":
		var in PairPoll
		if err = decode(raw, &in); err == nil {
			if c.Param("operation") == "pair-status" {
				result, err = b.PairStatus(ctx, c.Request, raw, in)
			} else {
				result, err = b.RedeemPair(ctx, c.Request, raw, in)
			}
		}
	case "pin-signin":
		var in struct {
			PIN string `json:"pin"`
		}
		if err = decode(raw, &in); err == nil {
			result, err = b.SignIn(ctx, c.Request, raw, token, in.PIN)
		}
	case "pin-set":
		var in PINEdit
		if err = decode(raw, &in); err == nil {
			err = b.SetPIN(ctx, c.Request, raw, token, in)
		}
	case "pin-reset":
		var in struct{}
		if err = decode(raw, &in); err == nil {
			result, err = b.ResetRequest(ctx, c.Request, raw, token)
		}
	case "refresh":
		var in struct {
			Token string `json:"refresh_token"`
		}
		if err = decode(raw, &in); err == nil {
			result, err = b.Refresh(ctx, c.Request, raw, in.Token)
		}
	case "lock", "signout", "disconnect":
		var in struct{}
		if err = decode(raw, &in); err == nil {
			err = b.Retire(ctx, c.Request, raw, token, c.Param("operation") == "disconnect")
		}
	case "binding":
		result, err = b.binding(ctx, c.Request, token)
	case "policy", "heartbeat":
		if c.Request.Method != http.MethodGet {
			var in struct{}
			if err = decode(raw, &in); err != nil {
				break
			}
		}
		var d *deviceRecord
		var e *employeeRecord
		d, e, err = b.enrolled(ctx, c.Request, raw, token)
		if err == nil {
			_, err = b.db.ExecContext(ctx, `UPDATE harness_devices SET last_seen=NOW() WHERE id=$1`, d.ID)
			result = gin.H{"protocol": 1, "employee_id": e.ID, "employee_name": e.Name, "device_id": d.ID, "alias": d.Alias,
				"group_id": e.GroupID, "group_name": e.GroupName, "pin_set": e.PINSet, "pin_locked": e.Locked,
				"images":           e.Images,
				"security_version": e.SecurityVersion, "policy_version": e.Version, "server_time": b.now()}
		}
	case "quota", "allowance", "models":
		var d *deviceRecord
		var e *employeeRecord
		var key *service.APIKey
		d, e, key, err = b.access(ctx, c.Request, raw, token)
		if err == nil && operation != "models" {
			var limits *service.APIKeyRateLimitData
			limits, err = b.keys.GetRateLimitData(ctx, key.ID)
			if err == nil && limits == nil && key.HasRateLimits() {
				err = Unavailable
			}
			if err == nil && operation == "allowance" {
				a := deviceAllowance(d, e, key, limits, b.now())
				a.HistoryLocator = b.historyLocator(ctx, d, e, token)
				result = a
			} else if err == nil {
				result = employeeQuota(e.ID, key, limits, b.now())
			}
		} else if err == nil {
			if catalog == nil {
				err = Unavailable
				break
			}
			var chat, images []string
			chat, err = catalog.DesktopModels(ctx, key.Group)
			images = []string{}
			if err == nil && e.Images && key.Group.AllowImageGeneration {
				images, err = catalog.DesktopImageModels(ctx, key.Group)
			}
			if chat == nil {
				chat = []string{}
			}
			if images == nil {
				images = []string{}
			}
			result = gin.H{"group_id": e.GroupID, "source": "authenticated_group_catalogue", "chat_models": chat, "image_models": images,
				"max_reasoning_effort": key.Group.MaxReasoningEffort, "observed_at": b.now(), "availability": "configured_not_live_verified"}
		}
	default:
		err = Invalid
	}
	if err != nil {
		fail(c, err)
		return
	}
	c.JSON(200, result)
}
