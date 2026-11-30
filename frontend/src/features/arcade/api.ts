import { apiClient } from '@/api/client'

export interface Score { rank: number; name: string; tag: string; score: number }
export interface Rankings { entries: Score[]; total: number; mine: Score | null }

const guestKey = 'ag_arcade_player'
let temporaryID = ''
function identity() {
  let id = ''
  try { id = localStorage.getItem(guestKey) || '' } catch { /* Storage may be disabled. */ }
  if (!/^[a-f0-9]{32}$/.test(id)) {
    temporaryID ||= Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
    id = temporaryID
    try { localStorage.setItem(guestKey, id) } catch { /* Keep this tab's player. */ }
  }
  return { 'X-Arcade-Player': id }
}
export async function rankings(page: number) {
  return (await apiClient.get<Rankings>('/arcade/rankings', { params: { page }, headers: identity() })).data
}
export async function startRun() {
  return (await apiClient.post<{ run: string }>('/arcade/runs', {}, { headers: identity() })).data.run
}
export async function saveRun(run: string, moves: string, name: string) {
  await apiClient.post('/arcade/scores', { run, moves, name }, { headers: identity() })
}
