import { computed, ref, watch } from 'vue'
import { useDocumentVisibility, useMediaQuery } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import { apiClient } from '@/api/client'
import type { StatusState } from '@/components/user/monitor/statusCells'
import { clock, ENTRIES, howItWent, latest, MAX_AGE_MS, noRounds, validSample, type ApiSample, type EntryRow, type RoundState } from '@/utils/apiStatus'

const CELLS: Record<RoundState, StatusState> = { pass: 'ok', part: 'warn', fail: 'bad', unknown: 'none' }

/** The checks of the API entries, read again every 30 seconds while the page is in sight. Only for signed-in readers. */
export function useApiStatus() {
  const { t } = useI18n()
  const visibility = useDocumentVisibility()
  // A finger has nothing to point with: its cells carry no hint.
  const pointer = useMediaQuery('(hover: hover) and (pointer: fine)')
  const sample = ref<ApiSample | null>(null)

  const rows = computed<EntryRow[]>(() => ENTRIES.filter((id) => id === 'SG' || id === 'JP' || sample.value?.rounds[id]).map((id) => {
    const rounds = sample.value?.rounds[id] ?? noRounds()
    return {
      id,
      state: rounds[latest(rounds)]!.state,
      rounds,
      cells: rounds.map((round) => ({ state: CELLS[round.state], lines: pointer.value && round.at ? [clock(round.at), ...howItWent(round, t)] : [] })),
      label: t('nav.apiStatus.strip', { well: rounds.filter((round) => round.state === 'pass').length, not: rounds.filter((round) => round.state === 'part' || round.state === 'fail').length }),
    }
  }))

  watch(visibility, (visible, _, cleanup) => {
    if (visible !== 'visible') return
    const controller = new AbortController()
    const { signal } = controller
    let expiry: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const { data } = await apiClient.get<ApiSample | null>('/user/api-status', { signal, timeout: 8000 })
        if (signal.aborted) return
        clearTimeout(expiry)
        const now = Date.now()
        if (!validSample(data, now)) {
          sample.value = null
          return
        }
        sample.value = data
        expiry = setTimeout(() => { sample.value = null }, MAX_AGE_MS - (now - data.checked_at * 1000))
      } catch {
        if (!signal.aborted) sample.value = null
      }
    }
    void refresh()
    const poll = setInterval(refresh, 30000)
    cleanup(() => {
      controller.abort()
      clearInterval(poll)
      clearTimeout(expiry)
      sample.value = null
    })
  }, { immediate: true })

  return { sample, rows }
}
