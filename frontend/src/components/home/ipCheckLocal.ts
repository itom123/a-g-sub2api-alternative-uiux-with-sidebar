/**
 * The IP check's browser-side signals. They are computed here and never sent anywhere: the browser's time zone and
 * language are compared with the country the server found for the IP. A time zone outside the table below is
 * "unverified", never a match.
 */

/** IANA time zone → ISO country, for the places AG_>'s visitors most often connect from. */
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
