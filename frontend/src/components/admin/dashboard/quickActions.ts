import type { PaletteEntry } from '@/navigation/palette'

/**
 * Quick actions on the admin dashboard, in priority order. Each one is a page the sidebar already offers, so it
 * reuses the sidebar's label, icon and gates (feature flags, simple mode): a page this console hides never appears.
 * `desc` names the one-line description under `admin.dashboard.quickDesc`.
 */
export const QUICK_ACTIONS: ReadonlyArray<{ path: string; desc: string }> = [
  { path: '/admin/ops', desc: 'ops' },
  { path: '/admin/usage', desc: 'usage' },
  { path: '/admin/accounts', desc: 'accounts' },
  { path: '/admin/groups', desc: 'groups' },
  { path: '/admin/users', desc: 'users' },
  { path: '/admin/redeem', desc: 'codes' },
  { path: '/admin/orders/dashboard', desc: 'orders' },
  { path: '/admin/announcements', desc: 'announcements' },
  { path: '/batch-image', desc: 'batchImage' },
  { path: '/admin/channels/pricing', desc: 'channelPricing' },
  { path: '/admin/subscriptions', desc: 'subscriptions' },
  { path: '/admin/settings', desc: 'settings' },
]

/** Whole rows only: 8, 6 or 4 tiles (fewer only when fewer exist), so the card never ends in a half-empty row. */
export function quickActionCount(available: number): number {
  if (available >= 8) return 8
  if (available >= 6) return 6
  if (available >= 4) return 4
  return Math.max(0, available)
}

export interface QuickAction {
  path: string
  desc: string
  entry: PaletteEntry
}

export function pickQuickActions(entries: readonly PaletteEntry[]): QuickAction[] {
  const byPath = new Map<string, PaletteEntry>()
  for (const entry of entries) if (!entry.query && !byPath.has(entry.path)) byPath.set(entry.path, entry)
  const available = QUICK_ACTIONS.flatMap((action) => {
    const entry = byPath.get(action.path)
    return entry ? [{ ...action, entry }] : []
  })
  return available.slice(0, quickActionCount(available.length))
}
