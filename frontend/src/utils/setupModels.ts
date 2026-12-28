import type { ApiKey } from '@/types'

export function usableSetupKey(key: ApiKey): boolean {
  return key.status === 'active' && Boolean(key.group) && Boolean(key.key) && !/[*•…]/.test(key.key) &&
    (!key.expires_at || Date.parse(key.expires_at) > Date.now())
}

/** Model catalogs can contain routing patterns and a catch-all entry. */
export function isConcreteModelId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id !== '__other__' && !/[\s*]/.test(id) &&
    !Array.from(id).some(char => char.charCodeAt(0) < 32)
}

/** Dedicated media and embedding endpoints cannot serve as chat defaults. */
export function isChatModelId(id: string): boolean {
  return !/(?:^|[\/_-])(?:image|imagine|video|embedding|embeddings|whisper|tts|stt|audio|realtime|moderation)(?:$|[\/_-])/i.test(id)
}
