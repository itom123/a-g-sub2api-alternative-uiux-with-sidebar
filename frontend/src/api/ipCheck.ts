import { buildApiUrl } from './url'

export type IpCheckState = 'hit' | 'clear' | 'unverified' | 'na'
export type IpCheckVerdict = 'clean' | 'caution' | 'risky' | 'unverified' | 'local'

export interface IpCheckItem {
  id: string
  group: 'anonymity' | 'lists' | 'network'
  state: IpCheckState
  detail?: string
  weight: number
}

export interface IpCheckReport {
  ip: string
  version: 4 | 6
  public: boolean
  asn?: number
  as_name?: string
  prefix?: string
  country?: string
  registry?: string
  ptr?: string
  type: 'datacenter' | 'mobile' | 'isp' | 'relay' | 'unknown'
  checks: IpCheckItem[]
  score: number
  grade?: string
  verdict: IpCheckVerdict
  unverified: number
  checked_at: string
}

export class IpCheckError extends Error {
  constructor(public status: number) {
    super(`ip check failed: ${status}`)
  }
}

// Keep this request outside the authenticated API client so it cannot acquire account headers.
export async function checkMyIp(): Promise<IpCheckReport> {
  const response = await fetch(buildApiUrl('/ip-check'), {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new IpCheckError(response.status)
  const body = (await response.json()) as { code?: number; data?: IpCheckReport }
  if (body.code !== 0 || !body.data) throw new IpCheckError(response.status)
  return body.data
}
