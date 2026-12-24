import { buildApiUrl } from './url'

export type IpCheckState = 'hit' | 'clear' | 'unverified' | 'na' | 'info'
export type IpCheckVerdict = 'clean' | 'caution' | 'risky' | 'unverified' | 'local'

export interface IpCheckItem {
  id: string
  group: 'anonymity' | 'threats' | 'lists' | 'route'
  state: IpCheckState
  detail?: string
  /** Why a list holds the address, where the list says so. */
  reason?: string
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
  allocated?: string
  ptr?: string
  type: 'datacenter' | 'mobile' | 'isp' | 'relay' | 'unknown'
  checks: IpCheckItem[]
  score: number
  grade?: string
  verdict: IpCheckVerdict
  unverified: number
  checked_at: string
}

export interface IpRouteHop { asn: number; name?: string }
export interface IpRouteTrace { code: string; lat: number; lon: number; hops: IpRouteHop[] }

/** How the internet reaches the visitor's network: asked about the announced block, never about the address. */
export interface IpRoute {
  /** Somewhere within radius_km of the point. Without a city it is the circle the people of the country live in. */
  location?: { country: string; city?: string; lat: number; lon: number; radius_km: number }
  first_seen?: string
  abuse?: string
  checks: IpCheckItem[]
  paths: IpRouteTrace[]
}

export class IpCheckError extends Error {
  constructor(public status: number) {
    super(`ip check failed: ${status}`)
  }
}

// Keep this request outside the authenticated API client so it cannot acquire account headers.
async function ask<T>(path: string): Promise<T> {
  const response = await fetch(buildApiUrl(path), {
    method: 'GET',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) throw new IpCheckError(response.status)
  const body = (await response.json()) as { code?: number; data?: T }
  if (body.code !== 0 || !body.data) throw new IpCheckError(response.status)
  return body.data
}

export const checkMyIp = () => ask<IpCheckReport>('/ip-check')
export const traceMyRoute = () => ask<IpRoute>('/ip-check/route')
