import { apiClient } from './client'

export const harnessBase = '/harness/managed/v1'
export const harnessApplicationBase = '/harness/application'
export type HarnessApplication = { revision: number; status: 'none' | 'pending' | 'approved' | 'rejected' | 'revoked'; reason: string; requested_at?: string; updated_at?: string }
export async function getHarnessApplication(signal?: AbortSignal) { return (await apiClient.get<HarnessApplication>(harnessApplicationBase, { signal })).data }
export async function requestHarnessApplication(reason: string) { return (await apiClient.post<HarnessApplication>(harnessApplicationBase, { reason })).data }
export type HarnessCapabilities = { protocol: number; enabled: boolean; client_protocol_min: number; pin_digits: number; approval_poll_seconds: number; features?: { device_keys_v2?: boolean; owner_inbox: boolean; employee_key_quota: boolean; images: boolean } }
export type HarnessWindow = { name: string; used: number; limit: number; remaining: number }
export type HarnessQuota = { employee_id: string; scope: 'employee_key'; shared_across_devices: true; unlimited: boolean; used: number; limit: number | null; remaining: number | null; windows: HarnessWindow[]; currency: 'USD'; observed_at: string }
export type HarnessDevice = { key_mode?: 'dedicated' | 'legacy'; issued_at?: string; id: string; employee_id: string; alias: string; hostname: string; os: 'windows' | 'macos'; app_version: string; status: 'active' | 'paused' | 'revoked'; version: number; registered_at: string; last_seen: string; usage_30d: number; requests_30d: number; reauthorize_required: boolean }
export type HarnessEmployee = { device_keys_only?: boolean; key_locked?: boolean; id: string; name: string; team: string; status: 'active' | 'paused' | 'deleted'; key_id: number; key_name: string; group_id: number; group_name: string; images: boolean; pin_set: boolean; version: number; security_version: number; devices: HarnessDevice[]; quota?: HarnessQuota; usage_30d: number; unattributed_30d: number }
export type HarnessRequest = { replace_device_id?: string; id: string; employee_id: string; employee_name: string; device_id: string; kind: 'pairing' | 'pin_reset'; state: 'invited' | 'pending' | 'approved' | 'consumed' | 'denied' | 'expired' | 'cancelled'; matching_code: string; alias: string; hostname: string; os: string; app_version: string; expires_at: string; updated_at: string; version: number }
export type HarnessKey = { id: number; name: string; group_id: number; group_name: string; limit: number; used: number }
export type HarnessAudit = { employee_id: string; device_id: string; action: string; at: string }
export type HarnessState = { employees: HarnessEmployee[]; keys: HarnessKey[]; requests: HarnessRequest[]; audit: HarnessAudit[]; observed_at: string; usage_from?: string; assignment_group?: { id: number; name: string; images: boolean } }
export type HarnessEmployeeEdit = Pick<HarnessEmployee, 'name' | 'team' | 'key_id' | 'status' | 'images' | 'version'> & {
  reauthorize?: boolean
  key_mode?: 'dedicated'
  group_id?: number
  limits?: HarnessLimits
  expires_at?: string
}
export type HarnessLimits = { quota: number; rate_limit_5h: number; rate_limit_1d: number; rate_limit_7d: number }
export type HarnessInvitation = { request_id: string; invitation: string; expires_at: string }

export async function getHarnessCapabilities(signal?: AbortSignal) {
  return (await apiClient.get<HarnessCapabilities>(harnessBase + '/capabilities', { signal })).data
}
export async function getHarnessState(owner: number, signal?: AbortSignal) {
  return (await apiClient.get<HarnessState>(harnessBase + '/owner/state', {
    signal, headers: { 'X-Harness-Owner': String(owner) }
  })).data
}
export async function getHarnessInbox(owner: number, signal?: AbortSignal) {
  return (await apiClient.get<{ requests: HarnessRequest[]; server_time: string }>(harnessBase + '/owner/requests', {
    signal, headers: { 'X-Harness-Owner': String(owner) }
  })).data
}
async function change<T>(owner: number, path: string, body: unknown) {
  return (await apiClient.post<T>(harnessBase + '/owner/' + path, body, { headers: { 'X-Harness-Owner': String(owner) } })).data
}
export function saveHarnessEmployee(owner: number, id: string | undefined, edit: HarnessEmployeeEdit) {
  if (!id && edit.key_mode === 'dedicated') {
    const { name, team, status, images, version, group_id, key_mode, limits, expires_at } = edit
    return change<{ id: string }>(owner, 'employees', {
      name, team, status, images, version, group_id, key_mode, limits,
      ...(expires_at ? { expires_at: new Date(expires_at).toISOString() } : {})
    })
  }
  return change<{ id: string }>(owner, 'employees' + (id ? '/' + encodeURIComponent(id) : ''), edit)
}
// Only positive windows are returned. Missing projection data is distinct
// from an explicitly disabled limit on a complete snapshot.
export function reviewedLimits(e: HarnessEmployee): HarnessLimits | undefined {
  const q = e.quota
  if (!q || q.employee_id !== e.id || !Array.isArray(q.windows) || q.limit === undefined) return
  const values: HarnessLimits = { quota: q.limit ?? 0, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0 }
  const seen = new Set<string>()
  for (const w of q.windows) {
    if (!['5h', '1d', '7d'].includes(w.name) || seen.has(w.name) || !(w.limit > 0)) return
    seen.add(w.name)
    values[`rate_limit_${w.name}` as keyof HarnessLimits] = w.limit
  }
  if (!Object.values(values).every(v => Number.isFinite(v) && v >= 0)) return
  if (q.unlimited !== Object.values(values).every(v => v === 0)) return
  return values
}
export function saveHarnessLimits(
  owner: number,
  employee: Pick<HarnessEmployee, 'id' | 'version' | 'key_id'>,
  edit: HarnessLimits & { unlimited: boolean },
  expectedLimits: HarnessLimits
) {
  return change(owner, 'limits/' + encodeURIComponent(employee.id), {
    ...edit, expected_limits: { ...expectedLimits }, version: employee.version, key_id: employee.key_id
  })
}
export function changeHarnessEmployeeStatus(owner: number, e: HarnessEmployee, status: HarnessEmployee['status']) {
  return change(owner, 'employee-status/' + encodeURIComponent(e.id), { status, version: e.version })
}
export function saveHarnessDevice(owner: number, d: HarnessDevice, alias: string, status: HarnessDevice['status']) {
  return change(owner, 'devices/' + encodeURIComponent(d.id), { alias, status, version: d.version })
}
export function inviteHarnessDevice(owner: number, employee: string, target?: HarnessDevice) {
  if (target) return change<HarnessInvitation>(owner, 'invitations', {
    employee_id: employee, replace_device_id: target.id, replace_version: target.version
  })
  return change<HarnessInvitation>(owner, 'invitations', { employee_id: employee })
}
export function decideHarnessRequest(owner: number, r: HarnessRequest, decision: 'approve' | 'deny') {
  return change<HarnessRequest>(owner, 'decisions/' + encodeURIComponent(r.id), { version: r.version, decision })
}
