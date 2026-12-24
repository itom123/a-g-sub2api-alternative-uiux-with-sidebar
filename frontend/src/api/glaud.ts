import apiClient from './client'

export type Access = 'none' | 'pending' | 'rejected' | 'revoked' | 'approved' | 'expired'
export type ExportFormat = 'txt' | 'md' | 'docx'
export interface Preferences {
  language: string
  export_format: ExportFormat
  speaker_names: string[]
}
export interface GlaudState {
  enabled: boolean
  access: Access
  preferences: Preferences
}
export interface Recording {
  job_id: string
  name: string
  status: 'queued' | 'decoding' | 'transcribing' | 'analyzing' | 'done' | 'failed'
  created_at: string
  expires_at?: string
  duration_s?: number
}
export interface Transcript extends Recording {
  utterances: { start: number; text: string; speaker: string; display?: string }[]
  speaker_names: Record<string, string>
}
export interface Storage {
  used_bytes: number
  limit_bytes: number
  recordings: number
  recording_limit: number
}
export interface AdminEntry {
  revision: string
  user_id: number
  email: string
  username: string
  access: Access
  reason: string
  requested_at?: string
  delivery: 'none' | 'pending' | 'sending' | 'sent' | 'failed' | 'unknown' | 'cancelled'
}
export interface AdminOverview {
  enabled: boolean
  approved: number
  pending: number
  total: number
  page: number
  page_size: number
  entries: AdminEntry[]
}
export interface GlaudHealth {
  worker_configured: boolean
  worker_reachable: boolean
  engine_running: boolean | null
  last_cleanup_at: string | null
  last_reconciled_at: string | null
  pending_purges: number
  usage: { used_bytes: number; reserved_bytes: number; recordings: number } | null
  limits: {
    user_storage_bytes: number; total_storage_bytes: number; max_saved_jobs: number
    max_file_bytes: number; chunk_bytes: number; max_unfinished_uploads: number
    max_active_jobs: number; min_free_bytes: number; source_days: number; result_days: number
  } | null
}
export type AdminAction = 'approve' | 'reject' | 'revoke' | 'retry-email'
const base = '/glaud'
const admin = '/admin/glaud'
// AG normally adds a timezone query. Media routes are signed paths and accept no query.
const mediaRead = { paramsSerializer: { serialize: () => '' } }
const jobPath = (id: string) => base + '/jobs/' + encodeURIComponent(id)
const uploadPath = (id: string) => base + '/uploads/' + encodeURIComponent(id)
export const glaudAPI = {
  async state(signal?: AbortSignal) {
    return (await apiClient.get<GlaudState>(base + '/state', { signal })).data
  },
  async request(reason: string) {
    return (await apiClient.post<GlaudState>(base + '/request', { reason })).data
  },
  async preferences(value: Preferences) {
    return (await apiClient.put<Preferences>(base + '/preferences', value)).data
  },
  async recordings(signal?: AbortSignal) {
    return (await apiClient.get<{jobs: Recording[]}>(base + '/jobs', { ...mediaRead, signal })).data.jobs
  },
  async recording(id: string, signal?: AbortSignal) {
    return (await apiClient.get<Transcript>(jobPath(id), { ...mediaRead, signal })).data
  },
  async storage(signal?: AbortSignal) {
    return (await apiClient.get<Storage>(base + '/storage', { ...mediaRead, signal })).data
  },
  async rename(id: string, names: Record<string, string>) {
    await apiClient.post(jobPath(id) + '/speakers', { names })
  },
  async export(id: string, format: ExportFormat) {
    return (await apiClient.get<Blob>(jobPath(id) + '/export/' + format, { ...mediaRead, responseType: 'blob' })).data
  },
  async remove(id: string) {
    await apiClient.delete(jobPath(id))
  },
  async openUpload(file: File, idempotencyKey: string, signal: AbortSignal) {
    return (await apiClient.post<{upload_id: string; offset: number; chunk_size: number}>(base + '/uploads', {
      name: file.name, size: file.size, mime: file.type
    }, { signal, headers: { 'Idempotency-Key': idempotencyKey } })).data
  },
  async uploadStatus(id: string, signal: AbortSignal) {
    return (await apiClient.get<{ offset: number; size: number; job_id?: string }>(uploadPath(id), { ...mediaRead, signal })).data
  },
  async writeChunk(id: string, offset: number, chunk: Blob, signal: AbortSignal) {
    return (await apiClient.put<{offset: number}>(uploadPath(id), chunk, {
      headers: { 'Content-Type': 'application/octet-stream', 'X-Upload-Offset': String(offset) },
      timeout: 120000, signal
    })).data.offset
  },
  async finishUpload(id: string, signal: AbortSignal) {
    return (await apiClient.post<{job_id: string}>(uploadPath(id) + '/complete', {}, { timeout: 120000, signal })).data.job_id
  },
  async cancelUpload(id: string) {
    await apiClient.delete(uploadPath(id))
  },
  async health(signal: AbortSignal) {
    return (await apiClient.get<GlaudHealth>(admin + '/health', { signal })).data
  },
  async overview(params: { view: 'members' | 'requests'; search: string; page: number; page_size: number }, signal?: AbortSignal) {
    return (await apiClient.get<AdminOverview>(admin, { params, signal })).data
  },
  async decide(id: number, action: AdminAction, revision: string) {
    await apiClient.post(admin + '/members/' + id + '/' + action, { revision })
  }
}

/** What the service itself says. The transport's own English ("Request failed with status code 500") is left out: for that
 *  every place has a sentence in the reader's language. */
export function httpFailure(error: unknown) {
  const failure = (typeof error === 'object' && error !== null ? error : {}) as {
    status?: number; code?: string; reason?: string; error?: string; message?: string
  }
  return /^(Request failed with status code|Network error\b)/i.test(failure.message ?? '') ? { ...failure, message: undefined } : failure
}

export function isAccessDenied(error: unknown) {
  const status = httpFailure(error).status
  return status === 401 || status === 403
}
