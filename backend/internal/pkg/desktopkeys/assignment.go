// Package desktopkeys shares the lending boundary for employee and supervisor
// assignments. Ordinary account key use does not depend on these checks.
package desktopkeys

const (
	Migration = "910_fork_desktop_devices.sql"
	Checksum  = "5d5547c35c746199395dd31f7ba89d7977c1d154c9eb843a0116c9c7ca187be7"

	// Both callers use k for api_keys. Names are never proof of issuance.
	Unissued = ` NOT EXISTS (SELECT 1 FROM desktop_issued_keys i WHERE i.key_id=k.id)`

	// Drain all old writers before 910. A legacy grant can delete a key
	// for at most 30 days after issue, even if the key's expiry is edited.
	// Include five minutes of overlap for clock skew on both boundaries.
	// Missing or mismatched ledger evidence must never enable new lending.
	Assignable = Unissued + `
 AND position(k.key in k.name)=0
 AND EXISTS (SELECT 1 FROM schema_migrations m
   WHERE m.filename='` + Migration + `' AND m.checksum='` + Checksum + `'
   AND k.created_at IS NOT NULL AND m.applied_at <= NOW() + INTERVAL '5 minutes'
   AND (k.created_at > m.applied_at + INTERVAL '5 minutes'
     OR NOW() > LEAST(k.created_at,m.applied_at) + INTERVAL '720 hours 5 minutes'))`
)
