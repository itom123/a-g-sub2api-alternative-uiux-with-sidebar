package harness

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"net/http"
	"time"
)

func (b *Broker) Challenge(ctx context.Context, id string) (string, error) {
	if !b.retirementReady() || !devicePattern.MatchString(id) {
		return "", Unavailable
	}
	nonce := randomSecret()
	if err := b.cache.Set(ctx, "harness:nonce:"+digest(id+"\n"+nonce), "1", time.Minute).Err(); err != nil {
		return "", Unavailable
	}
	return nonce, nil
}

func (b *Broker) checkProof(ctx context.Context, r *http.Request, body []byte, pubEncoded string) error {
	id, pub, err := publicDeviceID(pubEncoded)
	if err != nil || r.URL.RawQuery != "" || r.Header.Get("Content-Encoding") != "" || r.Header.Get("X-Harness-Device") != id || len(r.Header.Values("X-Harness-Device")) != 1 {
		return ProofInvalid
	}
	nonce := r.Header.Get("X-Harness-Nonce")
	if len(nonce) != 43 || len(r.Header.Values("X-Harness-Nonce")) != 1 || len(r.Header.Values("X-Harness-Signature")) != 1 {
		return ProofInvalid
	}
	sig, err := base64.RawURLEncoding.Strict().DecodeString(r.Header.Get("X-Harness-Signature"))
	if err != nil || len(sig) != ed25519.SignatureSize || !ed25519.Verify(pub, ProofMessage(r.Method, r.URL.EscapedPath(), nonce, body), sig) {
		return ProofInvalid
	}
	value, err := b.cache.GetDel(ctx, "harness:nonce:"+digest(id+"\n"+nonce)).Result()
	if err != nil || value != "1" {
		return ProofInvalid
	}
	return nil
}
