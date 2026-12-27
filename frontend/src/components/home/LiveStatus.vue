<template>
  <!-- The landing page of who is signed in (owner, 25 December 2026: "when user is logged in, it become both aesthetic and
       functionally useful"): the turning earth is live. London, the entries of the API and the lines between them have the
       colours of the last check; the headline says it in words, and each entry has a room with its hour. -->
  <NetworkGlobe class="ag-live-globe" :plan="plan" />
  <p class="ag-ipcheck-cmd"><span class="ag-ipcheck-prompt" aria-hidden="true">$ </span>{{ t('home.live.command') }}</p>
  <h1 :id="titleId"><span role="status" :data-state="verdict">{{ t(`home.live.${verdict}`) }}</span></h1>
  <!-- The strips have the same slots: one moment is read in all rooms, and its time is said once, here. -->
  <p class="ag-ipcheck-lead" data-testid="live-time">{{ time ? t('nav.apiStatus.checked', { time }) : t('nav.apiStatus.missing') }}</p>
  <div
    class="ag-rooms ag-frame ag-live-rooms" data-stack :style="{ '--ag-rooms': rows.length }" data-testid="live-status"
    role="group" tabindex="0" :aria-label="t('nav.apiStatus.hour')" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)"
  >
    <section v-for="row in rows" :key="row.id" :data-entry="row.id">
      <h2>{{ row.id }}<span :data-state="row.state">{{ t('nav.apiStatus.' + row.state) }}</span></h2>
      <StatusCells :cells="row.cells.map(({ state }) => ({ state, lines: [] }))" :label="row.label" :chosen="moment" @point="choose" @pick="choose($event, true)" />
      <p><span v-for="(line, index) in howItWent(row.rounds[moment], t)" :key="index">{{ line }}</span></p>
    </section>
  </div>
  <p class="sr-only" aria-live="polite">{{ spoken }}</p>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusCells from '@/components/user/monitor/StatusCells.vue'
import { useApiStatus } from '@/composables/useApiStatus'
import { clock, howItWent, latest, ROUNDS, type Entry, type RoundState } from '@/utils/apiStatus'
import NetworkGlobe from './NetworkGlobe.vue'
import type { City, GlobePlan } from './networkGlobe'

defineOptions({ inheritAttrs: false })
defineProps<{ titleId: string }>()
const { t } = useI18n()
const { rows } = useApiStatus()

/** All good, all down, or something between: one entry that fails is not the API. */
const verdict = computed<RoundState>(() => {
  const states = rows.value.map((row) => row.state)
  const known = states.filter((state) => state !== 'unknown')
  if (known.length && known.every((state) => state === 'fail')) return 'fail'
  if (known.some((state) => state !== 'pass')) return 'part'
  return known.length === states.length ? 'pass' : 'unknown'
})

// A check passes an entry and is answered in London, so a good line is good from end to end.
const LONDON: City = { code: 'UK', lat: 51.51, lon: -0.13, note: '' }
const PLACES: Record<Entry, { lat: number; lon: number }> = {
  US: { lat: 34.05, lon: -118.24 },
  NL: { lat: 52.37, lon: 4.9 },
  SG: { lat: 1.35, lon: 103.82 },
  JP: { lat: 34.69, lon: 135.5 },
}
const TONES: Record<RoundState, City['tone']> = { pass: undefined, part: 'warn', fail: 'crit', unknown: 'off' }
const plan = computed<GlobePlan>(() => ({
  cities: [LONDON, ...rows.value.map(({ id, state }) => ({ code: id, ...PLACES[id], note: t('nav.apiStatus.' + state), tone: TONES[state] }))],
  lines: rows.value.map(({ id }): [string, string] => [LONDON.code, id]),
  signals: true,
  // The point the four places are nearest to together: it opens with every one in sight, then it turns.
  front: rows.value.some(({ id }) => id === 'US') ? { lat: 60, lon: 142 } : { lat: 44, lon: 76 },
}))

// By its slot and not its place: the hour moves on under the reader.
const slot = ref<number>()
const slotOf = (at: number) => Math.floor(at / 300)
/** The moment the rooms speak about: the chosen one, else the newest with an answer. */
const moment = computed(() => {
  const rounds = rows.value[0]?.rounds ?? []
  const at = rounds.findIndex((round) => round.at > 0 && slotOf(round.at) === slot.value)
  return at >= 0 ? at : Math.max(...rows.value.map((row) => latest(row.rounds)))
})
const time = computed(() => {
  const at = Math.max(0, ...rows.value.map((row) => row.rounds[moment.value]?.at ?? 0))
  return at ? clock(at).slice(0, 5) : ''
})
// Said aloud only when it was asked for, not at every new round.
const spoken = ref('')
function choose(index: number, aloud = false) {
  const at = rows.value[0]?.rounds[index]?.at
  if (!at) return
  slot.value = index === ROUNDS - 1 ? undefined : slotOf(at)
  if (aloud) spoken.value = [time.value, ...rows.value.map((row) => `${row.id} ${t('nav.apiStatus.' + row.rounds[moment.value]!.state)}`)].join(', ')
}
const step = (by: number) => choose(Math.min(ROUNDS - 1, Math.max(0, moment.value + by)), true)
</script>

<style scoped>
/* The globe takes what the window leaves over the headline, the rooms and the button. */
.ag-live-globe { width: 100%; max-width: 1200px; height: clamp(320px, 100dvh - 520px, 640px); }
.ag-live-rooms { width: 100%; max-width: 960px; margin-top: var(--ag-space-06); }
.ag-live-rooms > section { padding: var(--ag-space-05) var(--ag-space-06); }
:root body .ag-live-rooms h2:not(#ag) { display: flex; justify-content: space-between; margin: 0 0 var(--ag-space-04); font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); }
h2 > [data-state='part'] { color: var(--ag-warn-ink) !important; }
h2 > [data-state='fail'] { color: var(--ag-crit-ink) !important; }
h2 > [data-state='unknown'] { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
section :deep(.status-cells) { --ag-zone: var(--ag-good); --status-none: 24px; --status-align: space-between; }
.ag-live-rooms:focus-visible { outline: 2px solid var(--ag-ink); outline-offset: 2px; }
section :deep(.status-cell) { cursor: pointer; }
/* The lines have their place, so another round moves nothing. */
:root body .ag-live-rooms p:not(#ag) { display: grid; align-content: start; min-height: calc(2 * var(--ag-lead-caption)); margin: var(--ag-space-04) 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); font-variant-numeric: tabular-nums; }
@media (max-width: 767px) {
  .ag-live-globe { height: 280px; }
  .ag-live-rooms > section { padding: var(--ag-space-05); }
}
</style>
