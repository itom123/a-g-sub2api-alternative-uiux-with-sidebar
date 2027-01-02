import { apiClient } from '../client'
import type { ModelCheckConfig, ModelCheckResult } from '../modelCheck'

export interface ModelCheckKey {
  id: number
  name: string
}

export interface ModelCheckLibrary {
  date: string
  commit: string
  models: number
  checked_at?: string
  problem?: string
}

export interface ModelCheckAdminResult {
  model: string
  done: boolean
  result: ModelCheckResult
  confidence: number
  closest?: string
  closest_by: number
  right: number
  answered: number
  asked: number
  effort: string
  input_tokens: number
  output_tokens: number
  stop?: string
}

export interface ModelCheckAdminRun {
  id: number
  kind: 'weekly' | 'single'
  /** The account that this run tests. */
  account?: number
  state: 'queued' | 'running' | 'finished' | 'stopped' | 'failed' | 'skipped'
  hidden: boolean
  note?: string
  due_at: string
  started_at?: string
  finished_at?: string
  test_version: number
  input_tokens: number
  output_tokens: number
  results: ModelCheckAdminResult[]
}

export interface ModelCheckAdminView {
  config: ModelCheckConfig
  next_at?: string
  keys: ModelCheckKey[] | null
  key_problem?: string
  known_models: string[] | null
  entries: string[] | null
  library: ModelCheckLibrary
  current?: ModelCheckAdminRun
  runs: ModelCheckAdminRun[]
  visible: boolean
  efforts: string[]
}

export interface ModelCheckAdminReply {
  model: string
  part: 'numbers' | 'question'
  round: number
  slot: number
  status: string
  answered_by?: string
  detail?: string
  request_id?: string
  effort: string
  seconds: number
  input_tokens: number
  output_tokens: number
  thinking_tokens?: number
  attempts: number
  at: string
}

export interface ModelCheckAdminDetail {
  run: ModelCheckAdminRun
  replies: ModelCheckAdminReply[]
}

export async function getAdminModelCheck(): Promise<ModelCheckAdminView> {
  const { data } = await apiClient.get<ModelCheckAdminView>('/admin/model-check')
  return data
}

export async function updateModelCheckConfig(config: ModelCheckConfig): Promise<void> {
  await apiClient.put('/admin/model-check/config', config)
}

export async function runModelCheckModel(model: string): Promise<void> {
  await apiClient.post('/admin/model-check/run', { model })
}

export async function stopModelCheck(): Promise<void> {
  await apiClient.post('/admin/model-check/stop')
}

export async function setModelCheckRunHidden(id: number | string, hidden: boolean): Promise<void> {
  await apiClient.put(`/admin/model-check/runs/${encodeURIComponent(String(id))}`, { hidden })
}

export async function getModelCheckAdminDetail(id: number | string): Promise<ModelCheckAdminDetail> {
  const { data } = await apiClient.get<ModelCheckAdminDetail>(`/admin/model-check/runs/${encodeURIComponent(String(id))}`)
  return data
}

/** What the numbers say: the model that was asked for, surely another one, or nothing sure. */
export type ModelCheckLook = 'same' | 'other' | 'unclear'

export interface ModelCheckAccountResult {
  model: string
  look: ModelCheckLook
  entry: string
  confidence: number
  closest?: string
  closest_by: number
  rounds: number
  numbers: number
  now?: number[]
  stop?: string
}

export interface ModelCheckAccountTest {
  id: number
  at: string
  results: ModelCheckAccountResult[]
}

export interface ModelCheckAccount {
  id: number
  name: string
  platform: string
  plan?: string
  serving: boolean
  /** It lately looked like another model, so it has the time for that. */
  strange: boolean
  /** From one test to the next; 0 when it is never tested by itself. */
  hours: number
  next_at?: string
  /** `queued`: its turn comes. `waiting`: it has no room. */
  stage?: 'testing' | 'queued' | 'waiting'
  /** An administrator put it in the queue. */
  asked: boolean
  warning?: ModelCheckWarning
  models: { name: string; requests: number }[]
  tests: ModelCheckAccountTest[]
}

/** How often the accounts are tested by themselves, in hours. `own`: accounts with a time of their own; 0 is never. */
export interface ModelCheckAccountPlan {
  enabled: boolean
  every: number
  strange: number
  own: Record<string, number>
}

/** An account that needs a look: it looks like another model, its last test brought no word about some models, it could not
 *  be tested for a day, or the gateway switched it off after an error. */
export interface ModelCheckWarning {
  account: number
  name: string
  kind: 'other' | 'silent' | 'late' | 'off'
  serving: boolean
  models: { model: string; closest?: string }[]
}

/** `shapes`: the library's counts of every name in the newest tests. */
export interface ModelCheckAccountsView {
  since: string
  accounts: ModelCheckAccount[]
  shapes: Record<string, number[]>
  busy: boolean
  plan: ModelCheckAccountPlan
}

export async function getModelCheckAccounts(): Promise<ModelCheckAccountsView> {
  const { data } = await apiClient.get<ModelCheckAccountsView>('/admin/model-check/accounts')
  return data
}

export async function getModelCheckAccountTest(id: number): Promise<{ test: ModelCheckAccountTest; shapes: Record<string, number[]> }> {
  const { data } = await apiClient.get<{ test: ModelCheckAccountTest; shapes: Record<string, number[]> }>(`/admin/model-check/accounts/tests/${id}`)
  return data
}

/** Puts accounts in front of all others. */
export async function runModelCheckAccounts(accounts: number[]): Promise<void> {
  await apiClient.post('/admin/model-check/accounts/run', { accounts })
}

/** Takes accounts out of the queue again. A test that runs goes on. */
export async function leaveModelCheckAccounts(accounts: number[]): Promise<void> {
  await apiClient.post('/admin/model-check/accounts/leave', { accounts })
}

export async function updateModelCheckAccountPlan(plan: ModelCheckAccountPlan): Promise<void> {
  await apiClient.put('/admin/model-check/accounts/plan', plan)
}

export async function getModelCheckWarnings(): Promise<ModelCheckWarning[]> {
  const { data } = await apiClient.get<ModelCheckWarning[]>('/admin/model-check/accounts/warnings')
  return data
}
