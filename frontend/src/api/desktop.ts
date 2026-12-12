import { apiClient } from './client'

const proof = /^[a-zA-Z0-9_-]{43}$/
export function desktopRequest(query: Record<string, unknown>) {
  const { redirect_uri, state, code_challenge } = query
  if (query.client_id !== 'ag-desktop' || query.response_type !== 'code' ||
    query.code_challenge_method !== 'S256' || typeof redirect_uri !== 'string' ||
    typeof state !== 'string' || typeof code_challenge !== 'string' ||
    !proof.test(state) || !proof.test(code_challenge)) return null
  const port = Number(/^http:\/\/127\.0\.0\.1:(\d{4,5})\/ag\/callback$/.exec(redirect_uri)?.[1])
  if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
    redirect_uri !== 'http://127.0.0.1:' + port + '/ag/callback') return null
  return { redirect_uri, state, code_challenge, code_challenge_method: 'S256' }
}

export type DesktopCatalog = 'available' | 'empty' | 'after_grant'

export async function desktopCatalog(userId: number, groupId: number, signal: AbortSignal): Promise<DesktopCatalog> {
  const { data } = await apiClient.post<{ status: DesktopCatalog }>('/desktop/catalog', {
    expected_user_id: userId, group_id: groupId
  }, { signal })
  if (!['available', 'empty', 'after_grant'].includes(data?.status)) throw Error('Invalid desktop catalog')
  return data.status
}

export async function desktopCallback(
  request: NonNullable<ReturnType<typeof desktopRequest>>,
  consent?: { userId: number; groupId: number }
) {
  const url = new URL(request.redirect_uri)
  url.searchParams.set('state', request.state)
  if (consent === undefined) url.searchParams.set('error', 'access_denied')
  else {
    if (!Number.isSafeInteger(consent.userId) || consent.userId <= 0) throw Error('Invalid desktop account')
    const { data } = await apiClient.post<{ code: string }>('/desktop/authorize', {
      expected_user_id: consent.userId,
      group_id: consent.groupId,
      code_challenge: request.code_challenge,
      code_challenge_method: request.code_challenge_method,
      redirect_uri: request.redirect_uri
    })
    if (typeof data.code !== 'string' || !proof.test(data.code)) throw Error('Invalid desktop code')
    url.searchParams.set('code', data.code)
  }
  return url.href
}
