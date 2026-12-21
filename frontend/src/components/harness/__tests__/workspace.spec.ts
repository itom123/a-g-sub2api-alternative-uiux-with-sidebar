import { describe, expect, it } from 'vitest'
import type { HarnessCapabilities, HarnessDevice, HarnessEmployee, HarnessRequest, HarnessState } from '@/api/harness'
import { employeeMatches, mergeRequests, supportsOwnerWorkspace, workspaceOf } from '../workspace'

const at = '2026-12-15T12:00:00Z'
const first = { id: 'computer-A', employee_id: 'person-A', alias: 'North', hostname: 'laptop',
  status: 'active', reauthorize_required: false } as HarnessDevice
const person = { id: 'person-A', name: 'Fixture', team: 'Design', status: 'active', key_id: 41,
  key_name: 'Work', group_name: 'Studio', devices: [first] } as HarnessEmployee
const request = { id: 'request-A', employee_id: person.id, device_id: first.id, state: 'invited', kind: 'pairing',
  version: 1, updated_at: at, expires_at: '2026-12-15T12:05:00Z' } as HarnessRequest
const state = (employees: HarnessEmployee[] = []): HarnessState =>
  ({ employees, keys: [], requests: [], audit: [], observed_at: at })

describe('owner presentation from managed v1 relationships', () => {
  it('ignores any number of personal grants, tabs and self-declared employee editions', () => {
    const snapshot = { ...state(), edition: 'employee', sessions: 8,
      personal_devices: Array.from({ length: 7 }, (_, i) => ({ id: i, user_id: 2, edition: 'personal' })) }
    expect(workspaceOf(snapshot)).toMatchObject({ mode: 'personal', people: [], devices: [] })
  })
  it.each(['invited', 'pending', 'approved', 'expired', 'denied', 'cancelled'] as const)(
    'keeps %s without redemption in setup', status => {
      const result = workspaceOf({ ...state([{ ...person, devices: [] }]), requests: [{ ...request, state: status }] })
      expect(result.mode).toBe('setup')
      expect(result.enrolled.size).toBe(0)
    })
  it('counts two bound computers once and ignores a mismatched employee ID', () => {
    const d = { ...first, id: 'computer-B' }
    const result = workspaceOf(state([{ ...person, devices: [first, d, { ...d, id: 'other', employee_id: 'person-B' }] }]))
    expect(result.mode).toBe('team')
    expect([...result.enrolled]).toEqual([person.id])
    expect(result.approved).toHaveLength(2)
    expect(workspaceOf(state([{ ...person, devices: [{ ...first, employee_id: 'person-B' }] }])).mode).toBe('setup')
  })
  it('counts distinct enrolled employees even when names and teams are identical', () => {
    const second = { ...person, id: 'person-B', key_id: 42, devices: [{ ...first, id: 'computer-B', employee_id: 'person-B' }] }
    expect(workspaceOf(state([person, second])).enrolled.size).toBe(2)
  })
  it.each([
    ['paused employee', { ...person, status: 'paused' }],
    ['paused computer', { ...person, devices: [{ ...first, status: 'paused' }] }],
    ['revoked computer', { ...person, devices: [{ ...first, status: 'revoked' }] }],
    ['replaced key', { ...person, devices: [{ ...first, reauthorize_required: true }] }]
  ] as const)('retains management without reporting active enrollment for a %s', (_, row) => {
    const result = workspaceOf(state([row as HarnessEmployee]))
    expect(result.mode).toBe('inactive')
    expect(result.people).toHaveLength(1)
    expect(result.approved).toHaveLength(0)
  })
  it('shows prior management when the service omits deleted profiles', () => {
    const snapshot = state()
    snapshot.audit.push({ employee_id: person.id, device_id: '', action: 'employee.deleted', at })
    expect(workspaceOf(snapshot).mode).toBe('history')
    expect(workspaceOf(state([{ ...person, status: 'deleted' }])).people).toEqual([])
  })
  it('reserves already assigned keys including paused assignments', () => {
    const snapshot = state([{ ...person, status: 'paused' }])
    snapshot.keys = [41, 42].map(id => ({ id, name: 'Work', group_id: 8, group_name: 'Studio', limit: 10, used: 1 }))
    expect(workspaceOf(snapshot).available.map(k => k.id)).toEqual([42])
  })
  it('keeps invitations, deduplicates revisions and expires against server time', () => {
    const snapshot = state([person])
    snapshot.requests = [request]
    expect(mergeRequests(snapshot, [], at)).toEqual([request])
    const approved = { ...request, version: 3, state: 'approved' as const }
    expect(mergeRequests(snapshot, [approved], at)).toEqual([approved])
    snapshot.requests = [approved]
    expect(mergeRequests(snapshot, [request], at)).toEqual([approved])
    expect(mergeRequests(snapshot, [], request.expires_at)[0].state).toBe('expired')
  })
  it('searches teams, groups and visible devices without leaking a hidden revoked match', () => {
    const e = { ...person, devices: [{ ...first, status: 'revoked' as const }] }
    expect(employeeMatches(e, ' DESIGN ', false)).toBe(true)
    expect(employeeMatches(e, 'studio', false)).toBe(true)
    expect(employeeMatches(e, 'north', false)).toBe(false)
    expect(employeeMatches(e, 'north', true)).toBe(true)
  })
  it('requires compatible protocol support independently of private admission', () => {
    const valid: HarnessCapabilities = { enabled: true, protocol: 1, client_protocol_min: 1, pin_digits: 8,
      approval_poll_seconds: 5, features: { images: false, employee_key_quota: true, owner_inbox: true } }
    expect(supportsOwnerWorkspace(valid)).toBe(true)
    for (const change of [{ enabled: false }, { protocol: 2 }, { client_protocol_min: 2 }, { client_protocol_min: undefined },
      { pin_digits: 4 }, { approval_poll_seconds: 60 }, { features: { owner_inbox: false } }]) {
      expect(supportsOwnerWorkspace({ ...valid, ...change } as HarnessCapabilities)).toBe(false)
    }
  })
})
