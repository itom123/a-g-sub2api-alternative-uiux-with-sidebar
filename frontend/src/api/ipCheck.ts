/**
 * The home page's IP check (backend `internal/ipcheck`): the report for the address this browser connects from. The
 * server checks nothing else; there is no parameter for another address.
 */
import { apiClient } from './client'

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
  type: 'datacenter' | 'mobile' | 'isp' | 'unknown'
  checks: IpCheckItem[]
  score: number
  verdict: IpCheckVerdict
  unverified: number
  checked_at: string
  cached: boolean
}

export async function checkMyIp(): Promise<IpCheckReport> {
  const { data } = await apiClient.get<IpCheckReport>('/ip-check')
  return data
}
