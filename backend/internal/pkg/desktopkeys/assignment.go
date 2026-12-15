// Package desktopkeys shares the lending boundary for employee and supervisor
// assignments. Ordinary account key use does not depend on these checks.
package desktopkeys

import (
	"os"
	"time"
)

const (
	Migration = "910_fork_desktop_devices.sql"
	Checksum  = "5d5547c35c746199395dd31f7ba89d7977c1d154c9eb843a0116c9c7ca187be7"

	// Both callers use k for api_keys. Names are never proof of issuance.
	Unissued = ` NOT EXISTS (SELECT 1 FROM desktop_issued_keys i WHERE i.key_id=k.id)`

	// $1 is the optional operator-attested UTC cutoff. The ledger identifies
	// the schema, never the end of legacy issuance. Keep the 30-day window
	// plus clock margin for every unregistered key without a verified cutoff.
	Assignable = Unissued + `
 AND position(k.key in k.name)=0
 AND EXISTS (SELECT 1 FROM schema_migrations m
   WHERE m.filename='` + Migration + `' AND m.checksum='` + Checksum + `'
   AND m.applied_at <= NOW() AND k.created_at IS NOT NULL
   AND (k.created_at < NOW() - INTERVAL '720 hours 5 minutes'
     OR ($1::timestamptz > m.applied_at AND $1::timestamptz <= NOW()
       AND k.created_at > $1::timestamptz + INTERVAL '5 minutes'
       AND k.created_at <= NOW() + INTERVAL '5 minutes')))`
)

// Cutover is read at construction. Set only after confirmed retirement of all
// legacy writers and verification of the five-minute clock and cleanup margin.
// Clear before any legacy rollback. Re-establish a new cutoff after retirement.
// 仅在确认旧版签发进程全部退出、时钟偏差及清理延迟合计不超过五分钟后设置。
// 回滚旧版本前清空，重新完成切换后再设置新的 UTC 时间。默认只允许满 720 小时又 5 分钟的密钥。
func Cutover() *time.Time {
	return parseCutover(os.Getenv("DESKTOP_ISSUANCE_CUTOVER_AT"), time.Now())
}

func parseCutover(value string, now time.Time) *time.Time {
	// UTC whole seconds only. Never round down fractional operator input.
	const layout = "2006-01-02T15:04:05Z"
	if len(value) != len(layout) {
		return nil
	}
	at, err := time.Parse(layout, value)
	if err != nil || at.IsZero() || at.After(now) || at.Format(layout) != value {
		return nil
	}
	return &at
}
