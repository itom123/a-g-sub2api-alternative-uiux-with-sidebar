package desktop

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/require"
)

type deviceFixture struct {
	devicePolicy
	unavailable error
	signing     ed25519.PrivateKey
}

func (f *deviceFixture) enroll(_ context.Context, uid int64, id string) error {
	if f.unavailable != nil {
		return f.unavailable
	}
	if uid != 45 || id != f.DeviceID {
		return errApproval
	}
	return nil
}
func (f *deviceFixture) policy(_ context.Context, uid int64, id string) (devicePolicy, error) {
	if uid != 45 || (id != "" && id != f.DeviceID) {
		return devicePolicy{}, errAccess
	}
	p := f.devicePolicy
	if id == "" {
		p.DeviceID = ""
		p.Assignments = nil
	}
	return p, f.unavailable
}
func (f *deviceFixture) save(ctx context.Context, uid int64, id string, rev int64, note string, paused []int64) error {
	if _, e := f.policy(ctx, uid, id); e != nil {
		return e
	}
	if f.Revision != rev {
		return errConflict
	}
	f.Revision++
	f.Note = note
	f.Paused = paused
	return nil
}

func (f *deviceFixture) rotation(token string) *deviceProof {
	return signDevicePayload(f.signing, digest("AG Desktop refresh v1\n"+token))
}
func signDevicePayload(private ed25519.PrivateKey, payload string) *deviceProof {
	public, ok := private.Public().(ed25519.PublicKey)
	if !ok {
		panic("expected an Ed25519 key")
	}
	return &deviceProof{Public: base64.RawURLEncoding.EncodeToString(public),
		Signature: base64.RawURLEncoding.EncodeToString(ed25519.Sign(private, []byte("AG Desktop installation v1\n"+payload)))}
}
func signInstallation(t *testing.T, code string) (*deviceProof, string, ed25519.PrivateKey) {
	t.Helper()
	_, private, err := ed25519.GenerateKey(rand.Reader)
	require.NoError(t, err)
	proof := signDevicePayload(private, code)
	id, err := proof.verify(code)
	require.NoError(t, err)
	require.Regexp(t, deviceIDPattern, id)
	return proof, id, private
}

func TestDesktopDeviceProofIsBoundToOneLogin(t *testing.T) {
	b, keys := multiFixture(t)
	ctx := t.Context()
	v := nonce()
	code, err := b.authorize(ctx, 45, 7, digest(v), callback)
	require.NoError(t, err)
	p, id, _ := signInstallation(t, code)
	other, different, _ := signInstallation(t, code)
	require.NotEqual(t, id, different)
	_, err = p.verify(nonce())
	require.ErrorIs(t, err, errRequest)
	b.devices = &deviceFixture{devicePolicy: devicePolicy{DeviceID: id}}
	for _, bad := range []deviceProof{{}, {Public: p.Public, Signature: p.Signature + "="}, {Public: other.Public, Signature: p.Signature}, {Public: p.Public + "=", Signature: p.Signature}} {
		_, err = b.exchangeDevice(ctx, code, v, callback, &bad)
		require.ErrorIs(t, err, errRequest)
	}
	require.Empty(t, keys.keys)
	s, err := b.exchangeDevice(ctx, code, v, callback, p)
	require.NoError(t, err)
	require.Equal(t, id, s.DeviceID)
	require.False(t, s.Managed)
	grantID, err := tokenID(s.RefreshToken, refreshPrefix)
	require.NoError(t, err)
	require.ErrorIs(t, b.db.Get(ctx, keyName(grantID)).Err(), redis.Nil)
	require.NoError(t, b.db.Get(ctx, signedRuntimeKey(grantID)).Err())
	_, err = b.exchangeDevice(ctx, code, v, callback, p)
	require.ErrorIs(t, err, errInvalid)
	require.Len(t, keys.keys, 1)
	_, err = b.change(ctx, s.RefreshToken, true)
	require.NoError(t, err)
	require.Empty(t, keys.keys)
}

func supervisedFixture(t *testing.T) (*Broker, *scopedKeys, *deviceFixture, string, string, *deviceProof) {
	t.Helper()
	b, k := multiFixture(t)
	verifier := nonce()
	code, err := b.authorize(t.Context(), 45, 7, digest(verifier), callback, 8, 9)
	require.NoError(t, err)
	proof, id, signer := signInstallation(t, code)
	f := &deviceFixture{signing: signer, devicePolicy: devicePolicy{DeviceID: id, Managed: true, Revision: 1, ModeRevision: 1,
		Assignments: map[int64]int64{7: 51, 8: 52}}}
	b.devices = f
	for gid, kid := range f.Assignments {
		k.keys[kid] = &service.APIKey{ID: kid, UserID: 45, GroupID: &gid, Status: service.StatusActive, Name: "work", Key: nonce()}
	}
	return b, k, f, code, verifier, proof
}
func TestDesktopDeviceAssignmentIntersectsConsentAndPreservesOwnerKeys(t *testing.T) {
	b, k, f, code, v, p := supervisedFixture(t)
	ctx := t.Context()
	s, err := b.exchangeDevice(ctx, code, v, callback, p)
	require.NoError(t, err)
	require.True(t, s.Managed)
	id, err := tokenID(s.AccessToken, accessPrefix)
	require.NoError(t, err)
	require.ErrorIs(t, b.db.Get(ctx, keyName(id)).Err(), redis.Nil, "legacy logout must not see supervisor-owned keys")
	require.NoError(t, b.db.Get(ctx, supervisedRuntimeKey(id)).Err())
	require.Equal(t, int64(51), s.KeyID)
	require.Len(t, s.Wallets, 1)
	second := s.Wallets[0]
	require.Equal(t, int64(8), second.GroupID)
	require.Equal(t, int64(52), second.KeyID)
	linked, err := b.bindWallet(ctx, second.AccessToken, 8)
	require.NoError(t, err)
	require.Equal(t, int64(52), linked)
	require.Len(t, k.keys, 2)
	_, err = b.bindWallet(ctx, second.AccessToken, 9)
	require.ErrorIs(t, err, errInvalid)
	raw, err := b.resolve(ctx, second.AccessToken)
	require.NoError(t, err)
	require.True(t, raw == k.keys[52].Key)
	_, err = b.device(ctx, second.AccessToken, nil)
	require.ErrorIs(t, err, errInvalid)
	f.Paused = []int64{9}
	note := "Studio 甲"
	rev := f.Revision
	edit := &deviceEdit{Note: &note, Revision: &rev, Paused: &[]int64{8}}
	k.keys[51].Name = "key " + k.keys[51].Key
	view, err := b.device(ctx, s.AccessToken, edit)
	require.NoError(t, err)
	require.Empty(t, view.Keys[0].Name)
	require.True(t, view.Keys[1].Paused)
	require.ElementsMatch(t, []int64{8, 9}, f.Paused)
	_, err = b.device(ctx, s.AccessToken, edit)
	require.ErrorIs(t, err, errConflict)
	_, err = b.resolve(ctx, second.AccessToken)
	require.ErrorIs(t, err, errPaused)
	_, err = b.resolveRequest(ctx, second.AccessToken, true)
	require.NoError(t, err)
	_, err = b.bindWallet(ctx, second.AccessToken, 8)
	require.ErrorIs(t, err, errPaused)
	_, err = b.resolve(ctx, s.AccessToken)
	require.NoError(t, err)
	rotated, err := b.rotateDevice(ctx, s.RefreshToken, false, f.rotation(s.RefreshToken))
	require.NoError(t, err)
	require.Equal(t, s.DeviceID, rotated.DeviceID)
	_, err = b.rotateDevice(ctx, s.RefreshToken, false, f.rotation(s.RefreshToken)) // A replay revokes this grant only.
	require.ErrorIs(t, err, errInvalid)
	_, err = b.resolve(ctx, rotated.AccessToken)
	require.ErrorIs(t, err, errInvalid)
	require.Len(t, k.keys, 2)
}

func TestSupervisionRemovesImageScopeForUnassignedGroups(t *testing.T) {
	b, k, f, _, _, _ := supervisedFixture(t)
	b.keys = &stillKeys{k, map[int64]bool{7: true, 9: true}}
	v := nonce()
	code, err := b.authorizeWithImages(t.Context(), 45, 7, digest(v), callback, []int64{8, 9}, []int64{7, 9})
	require.NoError(t, err)
	s, err := b.exchangeDevice(t.Context(), code, v, callback, signDevicePayload(f.signing, code))
	require.NoError(t, err)
	require.Equal(t, []int64{7}, s.ImageGroupIDs)
	require.Len(t, s.Wallets, 1)
	require.Equal(t, int64(8), s.Wallets[0].GroupID)
	require.True(t, b.imageModelsAllowed(t.Context(), s.AccessToken))
	require.False(t, b.imageModelsAllowed(t.Context(), s.Wallets[0].AccessToken))
	s, err = b.rotateDevice(t.Context(), s.RefreshToken, false, f.rotation(s.RefreshToken))
	require.NoError(t, err)
	require.Equal(t, []int64{7}, s.ImageGroupIDs)
}

func TestDesktopDeviceAssignmentRequiresMatchingOwnerGroupAndDevice(t *testing.T) {
	cases := []struct {
		name   string
		change func(*scopedKeys, *deviceFixture)
	}{
		{"missing default", func(_ *scopedKeys, f *deviceFixture) { delete(f.Assignments, 7) }},
		{"foreign root", func(k *scopedKeys, _ *deviceFixture) { k.keys[51].UserID = 99 }},
		{"foreign secondary", func(k *scopedKeys, _ *deviceFixture) { k.keys[52].UserID = 99 }},
		{"disabled", func(k *scopedKeys, _ *deviceFixture) { k.keys[52].Status = "disabled" }},
		{"wrong group", func(_ *scopedKeys, f *deviceFixture) { f.Assignments[8] = 51 }},
		{"unassigned", func(_ *scopedKeys, f *deviceFixture) { f.DeviceID = strings.Repeat("0", 32) }},
		{"unavailable", func(_ *scopedKeys, f *deviceFixture) { f.unavailable = errors.New("policy offline") }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			b, k, f, code, v, p := supervisedFixture(t)
			tc.change(k, f)
			_, err := b.exchangeDevice(t.Context(), code, v, callback, p)
			require.Error(t, err)
			require.Len(t, k.keys, 2)
		})
	}
	b, k, _, code, v, _ := supervisedFixture(t)
	_, err := b.exchange(t.Context(), code, v, callback)
	require.ErrorIs(t, err, errApproval)
	require.Len(t, k.keys, 2)
}
func TestDesktopDeviceWithdrawalSurvivesUndoAndStorageFailures(t *testing.T) {
	b, k, f, code, v, p := supervisedFixture(t)
	ctx := t.Context()
	s, err := b.exchangeDevice(ctx, code, v, callback, p)
	require.NoError(t, err)
	f.unavailable = errors.New("policy unavailable")
	_, err = b.resolveRequest(ctx, s.AccessToken, true)
	require.ErrorIs(t, err, f.unavailable)
	_, err = b.rotateDevice(ctx, s.RefreshToken, false, f.rotation(s.RefreshToken))
	require.ErrorIs(t, err, f.unavailable)
	f.unavailable = nil
	f.Assignments[8] = 99
	_, err = b.resolve(ctx, s.Wallets[0].AccessToken)
	require.ErrorIs(t, err, errChanged)
	f.Assignments[8] = 52
	f.AccessRevision += 2
	_, err = b.resolve(ctx, s.AccessToken)
	require.ErrorIs(t, err, errChanged)
	_, err = b.rotateDevice(ctx, s.RefreshToken, false, f.rotation(s.RefreshToken))
	require.ErrorIs(t, err, errChanged)
	_, err = b.change(ctx, s.RefreshToken, true)
	require.NoError(t, err)
	require.Len(t, k.keys, 2)
}
func TestDesktopEnrolRememberedSessionWithoutGrantingNewKeys(t *testing.T) {
	ctx := t.Context()
	b, keys := multiFixture(t)
	old := login(t, b)
	_, id, signer := signInstallation(t, nonce())
	f := &deviceFixture{devicePolicy: devicePolicy{DeviceID: id}, signing: signer}
	b.devices = f
	grantID, err := tokenID(old.RefreshToken, refreshPrefix)
	require.NoError(t, err)
	require.NoError(t, b.db.Get(ctx, keyName(grantID)).Err())
	proof := f.rotation(old.RefreshToken)
	linked, err := b.rotateDevice(ctx, old.RefreshToken, false, proof)
	require.NoError(t, err)
	require.Equal(t, id, linked.DeviceID)
	require.ErrorIs(t, b.db.Get(ctx, keyName(grantID)).Err(), redis.Nil)
	require.NoError(t, b.db.Get(ctx, signedRuntimeKey(grantID)).Err())
	require.Equal(t, old.KeyID, linked.KeyID)
	require.Equal(t, old.GrantExpires, linked.GrantExpires)
	require.Len(t, keys.keys, 1)
	_, err = b.change(ctx, linked.RefreshToken, false)
	require.ErrorIs(t, err, errInvalid)
	_, err = b.rotateDevice(ctx, linked.RefreshToken, false, proof)
	require.ErrorIs(t, err, errRequest)
	other, _, _ := signInstallation(t, digest("AG Desktop refresh v1\n"+linked.RefreshToken))
	_, err = b.rotateDevice(ctx, linked.RefreshToken, false, other)
	require.ErrorIs(t, err, errInvalid)
	ok, err := b.rotateDevice(ctx, linked.RefreshToken, false, f.rotation(linked.RefreshToken))
	require.NoError(t, err)
	_, err = b.change(ctx, ok.RefreshToken, true)
	require.NoError(t, err)
	require.Empty(t, keys.keys)
}

func TestSignedLegacyRotationAndRevocationStayIsolated(t *testing.T) {
	ctx := t.Context()
	b, keys := multiFixture(t)
	s := multiConsent(t, b)
	id, err := tokenID(s.RefreshToken, refreshPrefix)
	require.NoError(t, err)
	_, device, signer := signInstallation(t, nonce())
	f := &deviceFixture{devicePolicy: devicePolicy{DeviceID: device}, signing: signer}
	b.devices = f
	linked, err := b.rotateDevice(ctx, s.RefreshToken, false, f.rotation(s.RefreshToken))
	require.NoError(t, err)
	signed := signedRuntimeKey(id)
	payload, err := b.db.Get(ctx, signed).Result()
	require.NoError(t, err)
	// Two records must never allow fallback to a less restrictive one.
	require.NoError(t, b.db.Set(ctx, keyName(id), payload, time.Hour).Err())
	_, err = b.resolve(ctx, linked.AccessToken)
	require.Error(t, err)
	_, err = b.change(ctx, linked.RefreshToken, true)
	require.Error(t, err)
	require.NotErrorIs(t, err, errInvalid)
	require.Len(t, keys.keys, 1)
	// Simulate a signed record written into the old slot before isolation.
	require.NoError(t, b.db.Del(ctx, signed).Err())
	_, err = b.change(ctx, linked.RefreshToken, false)
	require.ErrorIs(t, err, errInvalid)
	next, err := b.rotateDevice(ctx, linked.RefreshToken, false, f.rotation(linked.RefreshToken))
	require.NoError(t, err)
	w := next.Wallets[0]
	_, err = b.bindWallet(ctx, w.AccessToken, w.GroupID)
	require.NoError(t, err)
	require.ErrorIs(t, b.db.Get(ctx, keyName(id)).Err(), redis.Nil)
	require.NoError(t, b.db.Get(ctx, signed).Err())
	_, err = b.change(ctx, linked.RefreshToken, true)
	require.NoError(t, err)
	require.Empty(t, keys.keys)
	require.ErrorIs(t, b.db.Get(ctx, signed).Err(), redis.Nil)
}

func TestDesktopNoteOnlyAllowsDisplayText(t *testing.T) {
	for _, s := range []string{"note\nline", " space", "end ", "a\u202eb", "bad\x00", "\xff", strings.Repeat("人", 49)} {
		require.False(t, validNote(s))
	}
	for _, s := range []string{"", "设计台 · 02", strings.Repeat("人", 48)} {
		require.True(t, validNote(s))
	}
}
