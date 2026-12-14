package harness

import (
	"crypto/ed25519"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"

	"golang.org/x/crypto/argon2"
)

var (
	devicePattern = regexp.MustCompile(`^[a-f0-9]{32}$`)
	pinPattern    = regexp.MustCompile(`^[0-9]{8}$`)
	secretPattern = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)
)

func randomSecret() string {
	var data [32]byte
	if _, err := rand.Read(data[:]); err != nil {
		panic("system random source unavailable")
	}
	return base64.RawURLEncoding.EncodeToString(data[:])
}

func digest(raw string) string { sum := sha256.Sum256([]byte(raw)); return hex.EncodeToString(sum[:]) }

func label(raw string, limit int, empty bool) bool {
	return utf8.ValidString(raw) && (empty || raw != "") && strings.TrimSpace(raw) == raw &&
		utf8.RuneCountInString(raw) <= limit && !strings.ContainsFunc(raw, func(r rune) bool {
		return unicode.IsControl(r) || unicode.In(r, unicode.Cf)
	})
}

func publicDeviceID(encoded string) (string, ed25519.PublicKey, error) {
	pub, err := base64.RawURLEncoding.Strict().DecodeString(encoded)
	if err != nil || len(pub) != ed25519.PublicKeySize || len(encoded) != 43 {
		return "", nil, ProofInvalid
	}
	sum := sha256.Sum256(pub)
	return hex.EncodeToString(sum[:16]), ed25519.PublicKey(pub), nil
}

// ProofMessage is independent of the existing personal desktop signing domain.
// The digest binds the exact transmitted bytes, not a reserialized JSON object.
func ProofMessage(method, path, nonce string, body []byte) []byte {
	sum := sha256.Sum256(body)
	return []byte("AG Harness managed v1\n" + method + "\n" + path + "\n" + nonce + "\n" + hex.EncodeToString(sum[:]))
}

func (b *Broker) pinMaterial(pin string) []byte {
	m := hmac.New(sha256.New, []byte(b.pepper))
	_, _ = m.Write([]byte("harness-pin-v1\n" + pin))
	return m.Sum(nil)
}

func (b *Broker) hashPIN(pin string) (string, error) {
	if !pinPattern.MatchString(pin) {
		return "", Invalid
	}
	salt := make([]byte, 16)
	if _, err := rand.Read(salt); err != nil {
		return "", Unavailable
	}
	value := argon2.IDKey(b.pinMaterial(pin), salt, 2, 19*1024, 1, 32)
	return "v1$" + base64.RawStdEncoding.EncodeToString(salt) + "$" + base64.RawStdEncoding.EncodeToString(value), nil
}

func (b *Broker) verifyPIN(encoded, pin string) bool {
	parts := strings.Split(encoded, "$")
	if !pinPattern.MatchString(pin) || len(parts) != 3 || parts[0] != "v1" {
		return false
	}
	salt, e1 := base64.RawStdEncoding.Strict().DecodeString(parts[1])
	want, e2 := base64.RawStdEncoding.Strict().DecodeString(parts[2])
	if e1 != nil || e2 != nil || len(salt) != 16 || len(want) != 32 {
		return false
	}
	got := argon2.IDKey(b.pinMaterial(pin), salt, 2, 19*1024, 1, 32)
	return subtle.ConstantTimeCompare(want, got) == 1
}

func matchingCode() string {
	// A visible comparison code is not the redemption secret.
	value := strings.ToUpper(randomSecret()[:8])
	return fmt.Sprintf("%s-%s", value[:4], value[4:])
}
