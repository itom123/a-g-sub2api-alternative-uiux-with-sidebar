import type { Account } from '@/types'

/** An upstream login that the owner has to renew by hand. */
export interface LoginNotice {
  account: Account
  /** `ended`: the account takes no requests now. `ending`: it still does. */
  state: 'ended' | 'ending'
  /** When the login is expected to end. Only for `ending`. */
  endsAt?: Date
}

const DAY = 24 * 60 * 60 * 1000

// Anthropic does not publish how long a Claude login lasts. Observed ones
// ended 29 to 30 days after sign-in.
export const EXPECTED_LOGIN_DAYS = 29
export const REMIND_FROM_DAYS = 26
// A login still working this long after sign-in proves the estimate wrong for it.
export const REMIND_UNTIL_DAYS = 35

// The errors that only a new sign-in clears (token_refresh_service.go, ratelimit_service.go).
const ENDED_ERRORS = /Token refresh failed \(non-retryable\)|Token revoked \(401\)|Unauthorized \(401\)|Authentication failed \(401\)/

const holdsLogin = (account: Account) =>
  (account.type === 'oauth' || account.type === 'setup-token') && account.parent_account_id == null

/**
 * @param signIns account id -> time of the last re-authorization, from the audit log.
 *   An account never re-authorized signed in when it was added.
 */
export function loginNotices(accounts: Account[], signIns: Map<number, number>, now: number): LoginNotice[] {
  const notices: LoginNotice[] = []
  for (const account of accounts) {
    if (!holdsLogin(account)) continue
    if (account.status === 'error') {
      if (ENDED_ERRORS.test(account.error_message ?? '')) notices.push({ account, state: 'ended' })
      continue
    }
    // A setup token lasts a year; only a Claude sign-in ends after a month.
    if (account.platform !== 'anthropic' || account.type !== 'oauth' || account.status !== 'active') continue
    const signedIn = Math.max(Date.parse(account.created_at) || 0, signIns.get(account.id) ?? 0)
    const age = (now - signedIn) / DAY
    if (age >= REMIND_FROM_DAYS && age < REMIND_UNTIL_DAYS) {
      notices.push({ account, state: 'ending', endsAt: new Date(signedIn + EXPECTED_LOGIN_DAYS * DAY) })
    }
  }
  return notices.sort((a, b) => (a.state === b.state ? a.account.name.localeCompare(b.account.name) : a.state === 'ended' ? -1 : 1))
}

const HOUR = 60 * 60 * 1000

/** "Later" holds until this time, unless the list changes. */
export const laterUntil = (notices: LoginNotice[], now: number) =>
  now + (notices.some((notice) => notice.state === 'ended') ? HOUR : 24 * HOUR)

/** Changes when an account joins the list, changes state or leaves. */
export const noticeKey = (notices: LoginNotice[]) =>
  notices.map((notice) => `${notice.account.id}:${notice.state}`).join(',')
