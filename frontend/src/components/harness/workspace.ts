import type { HarnessCapabilities, HarnessDevice, HarnessEmployee, HarnessRequest, HarnessState } from '@/api/harness'

// Protocol support can veto a read. It cannot admit a user. Some v1 servers
// predate the feature map. Never ignore an explicit withdrawal of support.
export function supportsOwnerWorkspace(c: HarnessCapabilities | undefined) {
  return c?.enabled === true && c.protocol === 1 && c.client_protocol_min === 1 &&
    c.pin_digits === 8 && c.approval_poll_seconds === 5 &&
    (c.features === undefined || (c.features?.owner_inbox === true && c.features.employee_key_quota === true))
}

export type WorkspaceMode = 'personal' | 'setup' | 'team' | 'inactive' | 'history'

// Only writes pass through step-up middleware. An unknown 403 or a failed
// read must still go through the normal admission checks.
export function verificationHint(cause: unknown) {
  const error = cause as { status?: number; code?: unknown; reason?: unknown } | null
  if (error?.status !== 403) return
  const marker = typeof error.code === 'string' ? error.code : error.reason
  if (marker === 'STEP_UP_TOTP_NOT_ENABLED') return 'harness.enableVerification'
  if (marker === 'STEP_UP_REQUIRED') return 'harness.verifyAgain'
}

export type ManagedComputer = { employee: HarnessEmployee; device: HarnessDevice }

// Only owner/state registrations belong here. Personal desktop grants and
// request metadata are deliberately outside the set of enrolled identities.
export function computersOf(employee: HarnessEmployee) {
  return employee.devices.filter(d => d.id && d.employee_id === employee.id)
}

export function isApproved({ employee, device }: ManagedComputer) {
  return employee.status === 'active' && device.status === 'active' && device.reauthorize_required === false
}

export function workspaceOf(state: HarnessState) {
  const people = state.employees.filter(e => e.id && (e.status === 'active' || e.status === 'paused'))
  const devices = people.flatMap(employee => computersOf(employee).map(device => ({ employee, device })))
  const approved = devices.filter(isApproved)
  const enrolled = new Set(approved.map(row => row.employee.id))
  const assigned = new Set(people.map(employee => employee.key_id))
  const available = state.keys.filter(k => !assigned.has(k.id))
  const history = state.audit.some(a => a.employee_id) || state.requests.some(r => r.employee_id) ||
    state.employees.some(e => e.status === 'deleted')
  let mode: WorkspaceMode
  if (enrolled.size) mode = 'team'
  else if (people.some(e => e.status === 'active' && !computersOf(e).length)) mode = 'setup'
  else if (people.length) mode = 'inactive'
  else mode = history ? 'history' : 'personal'
  return { mode, people, devices, approved, enrolled, available }
}

// owner/requests omits invitations. Keep the snapshot's entries and prefer
// the newer revision so a slower inbox can never undo a decision.
export function mergeRequests(state: HarnessState, inbox: HarnessRequest[], serverTime: string) {
  const latest = new Map(state.requests.map(r => [r.id, r]))
  for (const row of inbox) {
    const prior = latest.get(row.id)
    if (!prior || prior.version < row.version) latest.set(row.id, row)
  }
  const now = Math.max(Date.parse(state.observed_at) || 0, Date.parse(serverTime) || 0)
  return Array.from(latest.values())
    .filter(r => !now || Date.parse(r.updated_at) >= now - 86400000)
    .map(r => ['pending', 'approved', 'invited'].includes(r.state) && Date.parse(r.expires_at) <= now
      ? { ...r, state: 'expired' as const } : r)
    .sort((a, b) => Number(b.state === 'pending') - Number(a.state === 'pending') ||
      Date.parse(b.updated_at) - Date.parse(a.updated_at))
}

export function includesQuery(query: string, ...values: string[]) {
  return values.join(' ').toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())
}

export function employeeMatches(e: HarnessEmployee, query: string, includeRevoked: boolean) {
  return includesQuery(query, e.name, e.team, e.key_name, e.group_name,
    ...computersOf(e).filter(d => includeRevoked || d.status !== 'revoked')
      .flatMap(d => [d.alias, d.hostname, d.id.slice(-8)]))
}

export function money(amount: number, locale: string) {
  return Number.isFinite(amount)
    ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 8 }).format(amount)
    : '—'
}

export function date(value: string, locale: string) {
  return Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString(locale) : '—'
}
