import { apiClient } from './client'

export type ModelCheckResult = 'match' | 'similar' | 'unconfirmed' | 'not_in_library' | 'incomplete'
export type ModelCheckMarkState = 'right' | 'wrong' | 'none'

export interface ModelCheckMark {
  id: string
  skill: string
  state: ModelCheckMarkState
}

export interface ModelCheckDrawing {
  now: number[]
  expected?: number[]
  other?: string
  other_counts?: number[]
}

export interface ModelCheckWeekModel {
  name: string
  result: ModelCheckResult
  entry?: string
  confidence?: number
  closest?: string
  closest_by?: number
  rounds: number
  numbers: number
  effort: string
  right: number
  answered: number
  marks: ModelCheckMark[]
  tested_at?: string
  drawing?: ModelCheckDrawing
}

export interface ModelCheckWeek {
  id: number
  date: string
  test_version: number
  library_date: string
  models: ModelCheckWeekModel[]
}

export interface ModelCheckPage {
  admin_only?: boolean
  weeks: ModelCheckWeek[]
  week?: ModelCheckWeek
}

export interface ModelCheckQuestion {
  id: string
  skill: string
  state: ModelCheckMarkState
  reason?: string
  prompt: string
  want: string
  given?: string
  reply?: string
  seconds?: number
  output_tokens?: number
  thinking_tokens?: number
}

export interface ModelCheckNumbersReply {
  round: number
  asked: number
  numbers: number[]
  counts: boolean
}

export interface ModelCheckDetail {
  questions: ModelCheckQuestion[]
  replies: ModelCheckNumbersReply[]
}

export interface ModelCheckChoice {
  model: string
  effort: string
  entry?: string
}

export interface ModelCheckConfig {
  enabled: boolean
  weekday: number
  hour: number
  minute: number
  models: ModelCheckChoice[]
  model_budget: number
  run_budget: number
  key_id: number
  since: string
}

function idPath(id: number | string): string {
  return encodeURIComponent(String(id))
}

export async function getModelCheck(): Promise<ModelCheckPage> {
  const { data } = await apiClient.get<ModelCheckPage>('/model-check')
  return data
}

export async function getModelCheckWeek(id: number | string): Promise<ModelCheckWeek> {
  const { data } = await apiClient.get<ModelCheckWeek>(`/model-check/weeks/${idPath(id)}`)
  return data
}

export async function getModelCheckDetail(id: number | string, model: string): Promise<ModelCheckDetail> {
  const { data } = await apiClient.get<ModelCheckDetail>(`/model-check/weeks/${idPath(id)}/models/${idPath(model)}`)
  return data
}
