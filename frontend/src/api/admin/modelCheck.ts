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
  /** It lately answered with another model, so it is tested every day. */
  daily: boolean
  models: { name: string; requests: number }[]
  tests: ModelCheckAccountTest[]
}

/** `shapes`: the library's counts of every name in the newest tests. */
export interface ModelCheckAccountsView {
  since: string
  accounts: ModelCheckAccount[]
  shapes: Record<string, number[]>
  busy: boolean
  testing?: number
}

export async function getModelCheckAccounts(): Promise<ModelCheckAccountsView> {
  const { data } = await apiClient.get<ModelCheckAccountsView>('/admin/model-check/accounts')
  return data
}

export async function getModelCheckAccountTest(id: number): Promise<{ test: ModelCheckAccountTest; shapes: Record<string, number[]> }> {
  const { data } = await apiClient.get<{ test: ModelCheckAccountTest; shapes: Record<string, number[]> }>(`/admin/model-check/accounts/tests/${id}`)
  return data
}

export async function runModelCheckAccount(id: number): Promise<void> {
  await apiClient.post(`/admin/model-check/accounts/${id}/run`)
}
