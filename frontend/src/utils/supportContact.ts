import { sanitizeUrl } from '@/utils/url'

/** The site's contact line as the reader sees it: a link wears the name of the place it opens, anything else is its own words. */
export function supportContact(raw: string): { href: string; label: string } {
  const value = (raw || '').trim()
  const href = /\s/.test(value) ? '' : sanitizeUrl(value)
  if (!href) return { href: '', label: value }
  const host = new URL(href).hostname.replace(/^www\./, '')
  return { href, label: host === 't.me' || host === 'telegram.me' ? 'Telegram' : host }
}
