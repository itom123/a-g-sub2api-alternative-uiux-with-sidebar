import { apiClient } from './client'

const proof = /^[a-zA-Z0-9_-]{43}$/
export function desktopRequest(query: Record<string, unknown>) {
  const { redirect_uri, state, code_challenge } = query
  if (query.client_id !== 'ag-desktop' || query.response_type !== 'code' ||
    query.code_challenge_method !== 'S256' || typeof redirect_uri !== 'string' ||
    typeof state !== 'string' || typeof code_challenge !== 'string' ||
    !proof.test(state) || !proof.test(code_challenge)) return null
  if (query.wallets !== undefined && query.wallets !== '1') return null
  if (query.images !== undefined && query.images !== '1') return null
  const port = Number(/^http:\/\/127\.0\.0\.1:(\d{4,5})\/ag\/callback$/.exec(redirect_uri)?.[1])
  if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
    redirect_uri !== 'http://127.0.0.1:' + port + '/ag/callback') return null
  return { redirect_uri, state, code_challenge, code_challenge_method: 'S256', wallets: query.wallets === '1', images: query.images === '1' }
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
  consent?: { userId: number; groupId: number; walletIds?: number[]; imageGroupIds?: number[] }
) {
  const url = new URL(request.redirect_uri)
  url.searchParams.set('state', request.state)
  if (consent === undefined) url.searchParams.set('error', 'access_denied')
  else {
    if (!Number.isSafeInteger(consent.userId) || consent.userId <= 0) throw Error('Invalid desktop account')
    const walletIds = consent.walletIds ?? []
    if ((!request.wallets && walletIds.length) || walletIds.length >= 64 ||
      new Set([...walletIds, consent.groupId]).size !== walletIds.length + 1 ||
      ![consent.groupId, ...walletIds].every(id => Number.isSafeInteger(id) && id > 0)) throw Error('Invalid desktop wallets')
    const images = consent.imageGroupIds ?? []
    const groups = new Set([consent.groupId, ...walletIds])
    if ((!request.images && images.length) || new Set(images).size !== images.length ||
      !images.every(id => groups.has(id))) throw Error('Invalid desktop image scope')
    const { data } = await apiClient.post<{ code: string }>('/desktop/authorize', {
      expected_user_id: consent.userId,
      group_id: consent.groupId,
      ...(walletIds.length ? { wallet_ids: walletIds } : {}),
      ...(images.length ? { image_group_ids: images } : {}),
      code_challenge: request.code_challenge,
      code_challenge_method: request.code_challenge_method,
      redirect_uri: request.redirect_uri
    })
    if (typeof data.code !== 'string' || !proof.test(data.code)) throw Error('Invalid desktop code')
    url.searchParams.set('code', data.code)
  }
  return url.href
}
