import { apiClient } from '@/api/client'

export interface Score { rank: number; name: string; score: number }
export interface Rankings { entries: Score[]; total: number; mine: Score | null; my_name: string; aliases: string[] }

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
function isScore(row: Score | null): boolean {
  return typeof row?.name === 'string' && Number.isSafeInteger(row.rank) && Number.isSafeInteger(row.score)
}

export async function rankings(page: number): Promise<Rankings> {
  const { data } = await apiClient.get<Rankings>('/arcade/rankings', { params: { page }, headers: identity() })
  if (!Array.isArray(data?.entries) || !data.entries.every(isScore) || !Number.isSafeInteger(data.total)
    || (data.mine != null && !isScore(data.mine))
    || (data.aliases != null && (!Array.isArray(data.aliases) || !data.aliases.every(alias => typeof alias === 'string')))) {
    throw new Error('Invalid arcade rankings response')
  }
  // Older boards omit alias preferences. Their rows remain anonymous.
  return { ...data, aliases: data.aliases ?? [], my_name: data.my_name ?? 'Anonymous' }
}
export async function startRun() {
  return (await apiClient.post<{ run: string }>('/arcade/runs', {}, { headers: identity() })).data.run
}
export async function saveRun(run: string, moves: string) {
  await apiClient.post('/arcade/scores', { run, moves }, { headers: identity() })
}

export async function setAlias(alias: string) {
  return (await apiClient.put<{ name: string }>('/arcade/alias', { alias }, { headers: identity() })).data.name
}
