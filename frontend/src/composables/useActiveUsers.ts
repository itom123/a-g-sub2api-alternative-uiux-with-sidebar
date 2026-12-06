import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import { adminAPI } from '@/api/admin'

/**
 * Who is using AG_> right now: users with a call in the last five minutes (GET /admin/dashboard/active-users). One
 * shared poll serves every page that shows it (the dashboard's user trend, the users list); it pauses while the tab is
 * hidden and fails quietly (an administrator without dashboard access simply sees no presence marks).
 */
const POLL_MS = 30_000
const active = ref<Map<number, string>>(new Map())
let consumers = 0
let timer: ReturnType<typeof setInterval> | undefined
let inflight: Promise<void> | null = null

async function load(): Promise<void> {
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const response = await adminAPI.dashboard.getActiveUsers()
      const next = new Map<number, string>()
      for (const user of response.users ?? []) next.set(user.user_id, user.last_call_at)
      const same = next.size === active.value.size && [...next].every(([id, at]) => active.value.get(id) === at)
      if (!same) active.value = next
    } catch {
      // Presence is a nicety: keep what we had.
    } finally {
      inflight = null
    }
  })()
  return inflight
}

function onVisibility() {
  if (!document.hidden) void load()
}

function start() {
  void load()
  timer = setInterval(() => {
    if (!document.hidden) void load()
  }, POLL_MS)
  document.addEventListener('visibilitychange', onVisibility)
}

function stop() {
  if (timer) clearInterval(timer)
  timer = undefined
  document.removeEventListener('visibilitychange', onVisibility)
}

export function useActiveUsers(): { active: Ref<Map<number, string>>; refresh: () => Promise<void> } {
  onMounted(() => {
    if (consumers++ === 0) start()
  })
  onBeforeUnmount(() => {
    if (--consumers === 0) stop()
  })
  return { active, refresh: load }
}
