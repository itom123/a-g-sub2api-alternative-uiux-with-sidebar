// Package uploadsink implements a bounded, authenticated discard endpoint.
package uploadsink

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"
)

const domain = "transport-probe/v1\n"

var identifier = regexp.MustCompile(`^[A-Za-z0-9_-]{1,96}$`)
var errToken = errors.New("invalid probe token")

// Claims are metadata only. Subject must be an opaque pseudonym, never a raw
// user ID, IP address or email. Each probe vantage has a separate signing key.
type Claims struct {
	Version     int    `json:"v"`
	KeyID       string `json:"kid"`
	Audience    string `json:"aud"`
	Edge        string `json:"edge"`
	Subject     string `json:"sub"`
	Nonce       string `json:"jti"`
	IssuedAt    int64  `json:"iat"`
	ExpiresAt   int64  `json:"exp"`
	MaxBytes    int64  `json:"max_bytes"`
	MaxRequests int    `json:"max_requests"`
}

type Key struct {
	Secret   []byte
	Audience string
	Subject  string // Required for probe keys; empty for browser keys.
}

// Sign is shared by issuers and tests. Signers must use a cryptographically
// random nonce, enforce issuer-side per-user quotas and keep the key private.
func Sign(c Claims, secret []byte) (string, error) {
	if len(secret) < 32 {
		return "", errToken
	}
	b, err := json.Marshal(c)
	if err != nil {
		return "", err
	}
	p := base64.RawURLEncoding.EncodeToString(b)
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(domain + p))
	return p + "." + base64.RawURLEncoding.EncodeToString(m.Sum(nil)), nil
}

func verify(token, edge string, keys map[string]Key, now time.Time, maxBytes int64, maxRequests int) (Claims, error) {
	var c Claims
	if len(token) > 2048 {
		return c, errToken
	}
	parts := strings.Split(token, ".")
	if len(parts) != 2 {
		return c, errToken
	}
	p, err := base64.RawURLEncoding.Strict().DecodeString(parts[0])
	if err != nil {
		return c, errToken
	}
	d := json.NewDecoder(bytes.NewReader(p))
	d.DisallowUnknownFields()
	if d.Decode(&c) != nil || d.Decode(new(any)) != io.EOF {
		return c, errToken
	}
	k, ok := keys[c.KeyID]
	if !ok || len(k.Secret) < 32 {
		return c, errToken
	}
	sig, err := base64.RawURLEncoding.Strict().DecodeString(parts[1])
	m := hmac.New(sha256.New, k.Secret)
	m.Write([]byte(domain + parts[0]))
	if err != nil || !hmac.Equal(sig, m.Sum(nil)) {
		return c, errToken
	}
	ttl := int64(120)
	if c.Audience == "probe" {
		ttl = 900
	}
	if c.Version != 1 || !identifier.MatchString(c.KeyID) ||
		!identifier.MatchString(c.Subject) || !identifier.MatchString(c.Nonce) ||
		!identifier.MatchString(c.Edge) || c.Edge != edge ||
		(c.Audience != "browser" && c.Audience != "probe") || c.Audience != k.Audience ||
		(c.Audience == "probe" && (k.Subject == "" || c.Subject != k.Subject)) ||
		c.IssuedAt > now.Unix()+5 || c.ExpiresAt <= now.Unix() ||
		c.ExpiresAt <= c.IssuedAt || c.ExpiresAt-c.IssuedAt > ttl ||
		c.MaxBytes < 1 || c.MaxBytes > maxBytes || c.MaxRequests < 1 || c.MaxRequests > maxRequests {
		return c, errToken
	}
	return c, nil
}
