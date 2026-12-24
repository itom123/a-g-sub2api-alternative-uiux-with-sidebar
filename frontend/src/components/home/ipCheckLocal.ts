// Compare locally. A missing time zone mapping is unverified.
const ZONE_COUNTRY: Record<string, string> = {
  'Asia/Shanghai': 'CN', 'Asia/Chongqing': 'CN', 'Asia/Harbin': 'CN', 'Asia/Urumqi': 'CN', 'PRC': 'CN',
  'Asia/Hong_Kong': 'HK', 'Asia/Macau': 'MO', 'Asia/Taipei': 'TW', 'Asia/Tokyo': 'JP', 'Asia/Seoul': 'KR',
  'Asia/Singapore': 'SG', 'Asia/Kuala_Lumpur': 'MY', 'Asia/Bangkok': 'TH', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Saigon': 'VN',
  'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH', 'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Dubai': 'AE',
  'Asia/Jerusalem': 'IL', 'Europe/Istanbul': 'TR',
  'Europe/London': 'GB', 'Europe/Dublin': 'IE', 'Europe/Paris': 'FR', 'Europe/Berlin': 'DE', 'Europe/Amsterdam': 'NL',
  'Europe/Brussels': 'BE', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Zurich': 'CH', 'Europe/Vienna': 'AT',
  'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Europe/Helsinki': 'FI', 'Europe/Warsaw': 'PL',
  'Europe/Prague': 'CZ', 'Europe/Lisbon': 'PT', 'Europe/Moscow': 'RU', 'Europe/Kiev': 'UA', 'Europe/Kyiv': 'UA',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Phoenix': 'US',
  'America/Los_Angeles': 'US', 'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Detroit': 'US',
  'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Montreal': 'CA', 'America/Mexico_City': 'MX',
  'America/Sao_Paulo': 'BR', 'America/Argentina/Buenos_Aires': 'AR', 'America/Bogota': 'CO', 'America/Lima': 'PE',
  'America/Santiago': 'CL',
  'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Brisbane': 'AU', 'Australia/Perth': 'AU',
  'Australia/Adelaide': 'AU', 'Pacific/Auckland': 'NZ', 'Africa/Johannesburg': 'ZA', 'Africa/Cairo': 'EG',
  'Asia/Riyadh': 'SA', 'Asia/Qatar': 'QA', 'Asia/Kuwait': 'KW', 'Asia/Tehran': 'IR', 'Asia/Baghdad': 'IQ', 'Asia/Karachi': 'PK',
  'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK', 'Asia/Kathmandu': 'NP', 'Asia/Katmandu': 'NP', 'Asia/Yangon': 'MM', 'Asia/Phnom_Penh': 'KH',
  'Asia/Vientiane': 'LA', 'Asia/Ulaanbaatar': 'MN', 'Asia/Almaty': 'KZ', 'Asia/Tashkent': 'UZ', 'Asia/Tbilisi': 'GE',
  'Europe/Athens': 'GR', 'Europe/Budapest': 'HU', 'Europe/Bucharest': 'RO', 'Europe/Sofia': 'BG', 'Europe/Belgrade': 'RS',
  'Europe/Zagreb': 'HR', 'Europe/Ljubljana': 'SI', 'Europe/Bratislava': 'SK', 'Europe/Vilnius': 'LT', 'Europe/Riga': 'LV',
  'Europe/Tallinn': 'EE', 'Europe/Luxembourg': 'LU', 'Atlantic/Reykjavik': 'IS', 'Europe/Malta': 'MT', 'Europe/Minsk': 'BY',
  'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA', 'America/Monterrey': 'MX', 'America/Tijuana': 'MX',
  'America/Buenos_Aires': 'AR', 'America/Caracas': 'VE', 'America/Montevideo': 'UY', 'America/Panama': 'PA',
  'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Casablanca': 'MA', 'Africa/Algiers': 'DZ', 'Africa/Tunis': 'TN', 'Africa/Accra': 'GH',
}

export type LocalState = 'match' | 'mismatch' | 'unverified'

export interface LocalSignals {
  timeZone: string
  timeZoneCountry: string
  timeZoneState: LocalState
  language: string
}

export function zoneCountry(zone: string): string {
  return ZONE_COUNTRY[zone] ?? ''
}

/** Compares this browser's time zone with the IP's country; nothing leaves the page. */
export function localSignals(ipCountry: string | undefined, zone = currentZone(), language = currentLanguage()): LocalSignals {
  const country = zoneCountry(zone)
  const expected = (ipCountry ?? '').toUpperCase()
  const timeZoneState: LocalState = !country || !expected ? 'unverified' : country === expected ? 'match' : 'mismatch'
  return { timeZone: zone || '—', timeZoneCountry: country, timeZoneState, language }
}

function currentZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

function currentLanguage(): string {
  return typeof navigator !== 'undefined' ? navigator.language || '' : ''
}

/**
 * The public addresses WebRTC gives away, null where the browser has no WebRTC. A VPN or proxy that carries only the
 * browser's web traffic leaves this way open, and any site can ask. The question goes to a public STUN server and carries
 * nothing but the packet itself.
 */
export function exposedAddresses(wait = 3000): Promise<string[] | null> {
  if (typeof RTCPeerConnection === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const found = new Set<string>()
    let connection: RTCPeerConnection | undefined
    const end = () => {
      clearTimeout(timer)
      if (connection) { connection.onicecandidate = null; connection.close() }
      resolve([...found])
    }
    const timer = setTimeout(end, wait)
    try {
      connection = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] })
      connection.onicecandidate = ({ candidate }) => {
        if (!candidate) return end()
        // "candidate:… 1 udp 1677729535 203.0.113.24 61000 typ srflx …": only the address the server saw counts.
        const parts = candidate.candidate.split(' ')
        if (parts[7] === 'srflx' && parts[4]) found.add(parts[4])
      }
      connection.createDataChannel('')
      connection.createOffer().then((offer) => connection!.setLocalDescription(offer)).catch(end)
    } catch {
      end()
    }
  })
}

/** The part of an address that one home or office shares: three numbers of IPv4, four groups of IPv6. */
function shared(address: string): string {
  if (!address.includes(':')) return address.split('.').slice(0, 3).join('.')
  const [head = '', tail] = address.toLowerCase().split('::')
  const groups = head ? head.split(':') : []
  const rest = tail ? tail.split(':') : []
  const all = tail === undefined ? groups : [...groups, ...Array<string>(Math.max(0, 8 - groups.length - rest.length)).fill('0'), ...rest]
  return all.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':')
}

export interface Exposure { state: LocalState | 'info'; address?: string }

/** A second address of the same kind is a leak; one of the other kind (IPv6 beside IPv4) is worth knowing. */
export function exposure(ip: string, addresses: string[] | null): Exposure {
  if (addresses === null) return { state: 'match' }
  if (!addresses.length) return { state: 'unverified' }
  const six = ip.includes(':')
  const leaked = addresses.find((address) => address.includes(':') === six && shared(address) !== shared(ip))
  if (leaked) return { state: 'mismatch', address: leaked }
  const other = addresses.find((address) => address.includes(':') !== six)
  return other ? { state: 'info', address: other } : { state: 'match' }
}

/** How this page arrived: encrypted or not, and over which HTTP. */
export function transport(): { encrypted: boolean; protocol: string } {
  const [entry] = typeof performance === 'undefined' ? [] : (performance.getEntriesByType?.('navigation') ?? []) as PerformanceNavigationTiming[]
  const name = { h3: 'HTTP/3', h2: 'HTTP/2', 'http/1.1': 'HTTP/1.1' }[entry?.nextHopProtocol ?? '']
  const encrypted = location.protocol === 'https:'
  return { encrypted, protocol: [encrypted ? 'HTTPS' : 'HTTP', name].filter(Boolean).join(' · ') }
}
