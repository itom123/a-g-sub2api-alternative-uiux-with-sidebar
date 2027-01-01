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
