<template>
  <section class="ag-ipcheck" :data-phase="phase" aria-labelledby="ag-ipcheck-title" data-testid="ip-check">
    <!-- The answer: one frame. The score is its star; the readings, the lists and the way to ask again are its rooms. It
         stays while it is asked again, and when that fails. -->
    <div v-if="report" class="ag-ipcheck-answer" data-testid="ip-check-result" :aria-busy="phase === 'running'">
      <div class="ag-set">
        <h1 id="ag-ipcheck-title" class="ag-ipcheck-title">{{ t('ipCheck.title') }}</h1>

        <div class="ag-star" :data-verdict="report.verdict">
          <p class="ag-ipcheck-caption">{{ t('ipCheck.score') }}</p>
          <p class="ag-ipcheck-figure">
            <b v-if="report.public && report.grade" class="ag-ipcheck-grade" data-testid="ip-check-grade">{{ report.grade }}</b><span v-else />
            <span data-testid="ip-check-score">{{ report.public ? report.score : '—' }}</span>
            <small v-if="report.public">/100</small><span v-else />
          </p>
          <div v-if="report.public" class="ag-ipcheck-meter" data-span="half" :data-verdict="report.verdict" aria-hidden="true"><span :style="{ width: `${report.public ? report.score : 0}%` }" /></div>
          <p class="ag-ipcheck-verdict" role="status">
            <SignalIcon v-if="signal" :aspect="signal" :label="t(`ipCheck.verdicts.${report.verdict}`)" />
            <strong data-testid="ip-check-verdict">{{ t(`ipCheck.verdicts.${report.verdict}`) }}</strong>
            <span v-if="signal" class="ag-ipcheck-twin" aria-hidden="true" />
          </p>
          <p class="ag-ipcheck-note">{{ t(`ipCheck.verdictNotes.${report.verdict}`) }}<template v-if="report.verdict === 'unverified' && report.public"> {{ t('ipCheck.partialScore') }}</template></p>
        </div>

        <dl class="ag-figures ag-rooms ag-ipcheck-facts" data-stack :style="{ '--ag-rooms': facts.length === 2 ? 2 : 3 }">
          <div v-for="fact in facts" :key="fact.key">
            <dt>{{ t(`ipCheck.facts.${fact.key}`) }}</dt>
            <dd><span><template v-for="(part, index) in fact.parts ?? [fact.value]" :key="index"><wbr v-if="index" />{{ part }}</template></span></dd>
          </div>
        </dl>

        <div v-if="groups.length" class="ag-rooms ag-ipcheck-groups" data-stack :style="{ '--ag-rooms': 2 }">
          <div v-for="group in groups" :key="group.id" class="ag-ipcheck-group">
            <h2>{{ t(`ipCheck.groups.${group.id}`) }}</h2>
            <!-- Every line has its place from the start and only shows itself in turn, so the frame does not grow. -->
            <ol>
              <li
                v-for="line in group.lines"
                :key="line.id"
                class="ag-ipcheck-line"
                :class="{ 'ag-ipcheck-later': line.index >= revealed }"
                :data-state="line.state"
                :data-check="line.id"
              >
                <span class="ag-ipcheck-tag" aria-hidden="true">{{ TAGS[line.state] }}</span>
                <span class="ag-ipcheck-label">{{ line.label }}<span v-if="line.detail" class="ag-ipcheck-detail">{{ line.detail }}</span></span>
                <span class="ag-ipcheck-state">{{ t(`ipCheck.states.${line.state}`) }}</span>
              </li>
            </ol>
          </div>
        </div>

        <div class="ag-floor">
          <button type="button" class="btn btn-primary" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">{{ phase === 'running' ? t('ipCheck.running') : t('ipCheck.rerun') }}</button>
        </div>
        <p v-if="phase === 'error'" class="ag-ipcheck-error" role="alert">[x] {{ t(errorKey) }}</p>
      </div>
    </div>

    <!-- Before the answer: a poster. Everything on it stands on the axis. -->
    <div v-else class="ag-ipcheck-poster">
      <NetworkGlobe class="ag-ipcheck-globe" />
      <p class="ag-ipcheck-cmd">
        <span class="ag-ipcheck-prompt" aria-hidden="true">$ </span>{{ t('ipCheck.command') }}<span v-if="phase === 'idle'" class="ag-ipcheck-cursor" aria-hidden="true" />
      </p>
      <h1 id="ag-ipcheck-title">{{ t('ipCheck.title') }}</h1>
      <p class="ag-ipcheck-lead">{{ t('ipCheck.lead') }}</p>
      <button type="button" class="btn btn-primary ag-ipcheck-run" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">
        {{ phase === 'running' ? t('ipCheck.running') : phase === 'idle' ? t('ipCheck.run') : t('ipCheck.rerun') }}
      </button>
      <p v-if="phase === 'running'" class="ag-ipcheck-hint" role="status">
        <span class="ag-ipcheck-spinner" aria-hidden="true">{{ SPINNER[spin % SPINNER.length] }}</span>{{ t('ipCheck.querying') }}…
      </p>
      <p v-else-if="phase === 'error'" class="ag-ipcheck-error" role="alert">[x] {{ t(errorKey) }}</p>
      <p v-else class="ag-ipcheck-hint">{{ t('ipCheck.idle') }}</p>
    </div>

    <div class="ag-ipcheck-notice">
      <p class="ag-ipcheck-promise" data-testid="ip-check-promise"><span aria-hidden="true">[ok]</span> <Sentences :text="t('ipCheck.privacy.nothing')" /></p>
      <details class="ag-ipcheck-privacy">
        <summary>{{ t('ipCheck.privacyTitle') }}</summary>
        <ul>
          <li v-for="key in PRIVACY" :key="key">{{ t(`ipCheck.privacy.${key}`) }}</li>
        </ul>
      </details>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import NetworkGlobe from './NetworkGlobe.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import Sentences from '@/components/auth/Sentences.vue'
import { glitchNow } from '@/components/brand/glitchClock'
import { checkMyIp, IpCheckError, type IpCheckReport } from '@/api/ipCheck'
import { localSignals } from './ipCheckLocal'

type Phase = 'idle' | 'running' | 'done' | 'error'
type LineState = 'hit' | 'clear' | 'unverified' | 'na' | 'match' | 'mismatch' | 'info'
interface Line { id: string; label: string; detail?: string; state: LineState; index: number }

const { t, locale } = useI18n()
const SPINNER = ['|', '/', '-', '\\']
const TAGS: Record<LineState, string> = { hit: '[hit]', clear: '[ok]', unverified: '[??]', na: '[--]', match: '[ok]', mismatch: '[!]', info: '[i]' }
const PRIVACY = ['self', 'dns', 'browser', 'fair', 'knowledge'] as const
const GROUP_ORDER = ['anonymity', 'lists', 'network', 'browser'] as const

const phase = ref<Phase>('idle')
const report = ref<IpCheckReport | null>(null)
const errorKey = ref('ipCheck.failed')
const revealed = ref(0)
const spin = ref(0)
let spinTimer: ReturnType<typeof setInterval> | undefined
let revealTimer: ReturnType<typeof setInterval> | undefined

const signal = computed(() => {
  switch (report.value?.verdict) {
    case 'clean': return 'go' as const
    case 'caution': case 'unverified': return 'caution' as const
    case 'risky': return 'stop' as const
    default: return null
  }
})

const groups = computed(() => {
  const current = report.value
  if (!current) return []
  const lines: Array<Line & { group: string }> = current.checks.map((check) => {
    const key = check.id.replace(/^dnsbl:/, '')
    const detail = check.state === 'hit' && check.detail && !check.id.startsWith('dnsbl:') ? check.detail : undefined
    return { id: check.id, group: check.group, label: t(`ipCheck.checks.${key}`), detail, state: check.state, index: 0 }
  })
  if (current.public) {
    const local = localSignals(current.country)
    lines.push({
      id: 'timezone',
      group: 'browser',
      label: t('ipCheck.checks.timezone'),
      detail: `${local.timeZone}${local.timeZoneCountry ? ` (${local.timeZoneCountry})` : ''} / ${current.country || '—'}`,
      state: local.timeZoneState === 'match' ? 'match' : local.timeZoneState === 'mismatch' ? 'mismatch' : 'unverified',
      index: 0,
    })
    lines.push({ id: 'language', group: 'browser', label: t('ipCheck.checks.language'), detail: local.language || '—', state: 'info', index: 0 })
  }
  let index = 0
  return GROUP_ORDER.map((id) => ({ id, lines: lines.filter((line) => line.group === id).map((line) => ({ ...line, index: index++ })) }))
    .filter((group) => group.lines.length)
})

/** An address that needs two lines breaks after one of its own marks. */
const marked = (value?: string) => value?.match(/[^:.]+[:.]*|[:.]+/g) ?? undefined

// Six readings of a public address, two of a local one: the rooms are always full, and what is not known is a dash.
const facts = computed<Array<{ key: string; value: string; parts?: string[] }>>(() => {
  const current = report.value
  if (!current) return []
  const type = { key: 'type', value: t(`ipCheck.types.${current.type}`) }
  const ip = { key: 'ip', value: current.ip, parts: marked(current.ip) }
  if (!current.public) return [ip, type]
  return [
    ip,
    { key: 'network', value: current.asn ? `AS${current.asn}${current.as_name ? ` · ${current.as_name}` : ''}` : '—' },
    { key: 'prefix', value: current.prefix || '—' },
    { key: 'country', value: current.country ? countryName(current.country) : '—' },
    { key: 'ptr', value: current.ptr || t('ipCheck.none'), parts: marked(current.ptr) },
    type,
  ]
})

function countryName(code: string) {
  try {
    const name = new Intl.DisplayNames([locale.value], { type: 'region' }).of(code)
    return name && name !== code ? `${name} (${code})` : code
  } catch {
    return code
  }
}

function stopTimers() {
  if (spinTimer) clearInterval(spinTimer)
  if (revealTimer) clearInterval(revealTimer)
  spinTimer = revealTimer = undefined
}

function quiet() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

async function run() {
  if (phase.value === 'running') return
  stopTimers()
  glitchNow()
  phase.value = 'running'
  if (!quiet()) spinTimer = setInterval(() => { spin.value++ }, 110)
  try {
    report.value = await checkMyIp()
    revealed.value = 0
    phase.value = 'done'
    const total = groups.value.reduce((sum, group) => sum + group.lines.length, 0)
    if (quiet()) {
      revealed.value = total
    } else {
      revealTimer = setInterval(() => {
        revealed.value++
        if (revealed.value >= total && revealTimer) { clearInterval(revealTimer); revealTimer = undefined }
      }, 90)
    }
  } catch (error) {
    const status = error instanceof IpCheckError ? error.status : 0
    errorKey.value = status === 429 ? 'ipCheck.rateLimited' : 'ipCheck.failed'
    phase.value = 'error'
  } finally {
    if (spinTimer) { clearInterval(spinTimer); spinTimer = undefined }
  }
}

onBeforeUnmount(stopTimers)
</script>

<style scoped>
.ag-ipcheck {
  --term-ok: var(--ag-good-ink);
  --term-hit: var(--ag-crit-ink);
  --term-warn: var(--ag-warn-ink);
  --muted: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent);
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  background: var(--ag-paper);
  font-size: var(--ag-type-body);
  line-height: var(--ag-lead-body);
}
:root body .ag-ipcheck p:not(#ag) { margin: 0; }

/* ---- the poster */
.ag-ipcheck-poster { flex: 1; display: grid; align-content: center; justify-items: center; padding: var(--ag-margin); text-align: center; }
/* The globe takes what the window leaves over the words under it. */
.ag-ipcheck-globe { width: 360px; height: auto; aspect-ratio: 1; }
@supports (width: round(down, 1px, 4px)) { .ag-ipcheck-globe { width: round(down, clamp(160px, 100dvh - 540px, 640px), 4px); } }
.ag-ipcheck-cmd { position: relative; margin-top: calc(var(--ag-u) * 1.5) !important; font-weight: 600; }
.ag-ipcheck-prompt, .ag-ipcheck-spinner, .ag-ipcheck-promise > [aria-hidden] { color: var(--term-ok) !important; font-weight: 700; }
/* The prompt and the cursor hang outside the words, so the words stand on the axis. */
.ag-ipcheck-prompt { position: absolute; right: 100%; white-space: pre; }
.ag-ipcheck-cursor { position: absolute; left: calc(100% + 4px); top: 3px; width: 8px; height: 18px; background: var(--ag-zone-connect); animation: ag-ipcheck-blink 1s steps(1, end) infinite; }
@keyframes ag-ipcheck-blink { 50% { opacity: 0; } }
:root body .ag-ipcheck-poster > h1:not(#ag) { margin: 4px 0; font-size: var(--ag-type-display); font-weight: 800; line-height: var(--ag-lead-display); text-wrap: balance; }
.ag-ipcheck-lead { max-width: 60ch; text-wrap: balance; }
:root body .ag-ipcheck-run:not(#ag) { justify-content: center; width: 240px; max-width: 100%; height: var(--ag-band); margin-top: calc(var(--ag-u) * 1.5); }
/* While it works the button keeps its place and its walls and only loses its ink. */
:root body .ag-ipcheck-run:disabled:not(#ag):not(#ag-busy) { opacity: 1 !important; border-style: solid; background: var(--ag-paper) !important; color: var(--ag-ink) !important; }
:root body .ag-ipcheck :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
:root body .ag-ipcheck-poster > :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { position: relative; margin-top: 12px; }
:root body .ag-ipcheck-answer .ag-ipcheck-error:not(#ag) { padding: 14px var(--ag-u) 13px; text-align: center; }
.ag-ipcheck-spinner { position: absolute; right: calc(100% + 1ch); }
:root body .ag-ipcheck :is(.ag-ipcheck-hint, .ag-ipcheck-lead, .ag-ipcheck-caption, .ag-ipcheck-note):not(#ag) { color: var(--muted) !important; }
:root body .ag-ipcheck-error:not(#ag) { color: var(--term-hit) !important; }

/* ---- the answer */
.ag-ipcheck-answer { flex: 1; width: 100%; max-width: calc(960px + 2 * var(--ag-margin)); margin-inline: auto; padding: var(--ag-margin); }
:root body .ag-ipcheck-title:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-u); min-height: var(--ag-band); font-size: var(--ag-type-title); font-weight: 700; line-height: var(--ag-lead-title); text-align: center; }
.ag-ipcheck-title::before, .ag-ipcheck-title::after { content: ''; flex: none; width: 8px; height: 8px; background: var(--ag-zone); }
.ag-ipcheck-caption, .ag-ipcheck-note { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-ipcheck-note { text-wrap: balance; }
/* The grade and the scale are twins of one width; the score between them is on the axis. */
.ag-ipcheck-figure { display: grid; grid-template-columns: 48px auto 48px; align-items: center; justify-items: center; gap: var(--ag-u); }
:root body .ag-ipcheck-figure > [data-testid='ip-check-score']:not(#ag) { font-size: var(--ag-g-64); font-weight: 700; line-height: 80px; font-variant-numeric: tabular-nums; }
.ag-ipcheck-grade { display: grid; place-items: center; width: 32px; height: 32px; border: 1px solid var(--ag-ink); font-size: var(--ag-type-title); line-height: 24px; }
:root body .ag-ipcheck-figure > small:not(#ag) { font-size: var(--ag-type-body); color: var(--muted) !important; }
.ag-ipcheck-meter { position: relative; height: 12px; border: 1px solid var(--ag-rule); }
.ag-ipcheck-meter > span { position: absolute; inset: 0 auto 0 0; background: var(--ag-good); }
.ag-ipcheck-meter[data-verdict='caution'] > span { background: var(--ag-warn); }
.ag-ipcheck-meter[data-verdict='risky'] > span { background: var(--ag-crit); }
.ag-ipcheck-meter[data-verdict='unverified'] > span { background: repeating-linear-gradient(135deg, var(--ag-warn) 0 2px, transparent 2px 6px); }
.ag-ipcheck-verdict { display: flex; align-items: center; justify-content: center; gap: 8px; }
.ag-ipcheck-verdict > :is(.ag-ipcheck-twin, :deep(.ag-signal)) { flex: none; width: 18px; height: 18px; }
/* Six equal rooms: the names of a row stand on one line and their values around one line, whether they need one or two. */
.ag-ipcheck-facts { grid-auto-rows: 1fr; }
:root body .ag-ipcheck-facts > div:not(#ag) { justify-content: start; gap: 0; padding: calc(var(--ag-u) * 1.5) calc(var(--ag-u) * 1.5) 20px; }
:root body .ag-ipcheck-facts dd:not(#ag) { display: grid; place-items: center; min-height: 56px; padding-block: 4px; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-wrap: balance; }
.ag-ipcheck-group { background: var(--ag-paper); }
.ag-ipcheck-group:last-child:nth-child(odd) { grid-column: 1 / -1; }
:root body .ag-ipcheck-group > h2:not(#ag) { display: grid; place-items: center; min-height: calc(var(--ag-band) + 1px); margin: 0; padding: 4px var(--ag-u); border-bottom: 1px solid var(--ag-rule); font-size: var(--ag-type-body); font-weight: 700; line-height: 20px; text-align: center; text-wrap: balance; }
.ag-ipcheck-group > ol { margin: 0; padding: 8px 0; list-style: none; }
.ag-ipcheck-line { display: grid; grid-template-columns: 5ch minmax(0, 1fr) auto; gap: 12px; align-items: center; min-height: var(--ag-control); padding: 4px calc(var(--ag-u) * 1.5); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); animation: ag-ipcheck-in 160ms steps(2, end) both; }
.ag-ipcheck-later { visibility: hidden; animation: none; }
@keyframes ag-ipcheck-in { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.ag-ipcheck-tag { font-weight: 700; }
.ag-ipcheck-label { min-width: 0; overflow-wrap: anywhere; }
.ag-ipcheck-detail { display: block; color: var(--muted) !important; }
.ag-ipcheck-state { text-align: right; }
.ag-ipcheck-line[data-state='hit'] > :is(.ag-ipcheck-tag, .ag-ipcheck-state) { color: var(--term-hit) !important; }
.ag-ipcheck-line:is([data-state='mismatch'], [data-state='unverified']) > :is(.ag-ipcheck-tag, .ag-ipcheck-state) { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='clear'], [data-state='match']) > .ag-ipcheck-tag { color: var(--term-ok) !important; }
.ag-ipcheck-line:is([data-state='na'], [data-state='info']) > .ag-ipcheck-tag, .ag-ipcheck-state { color: var(--muted) !important; }

/* ---- the promise, and what stands behind it: two bands across the page */
.ag-ipcheck-notice { display: grid; border-top: 1px solid var(--ag-rule); text-align: center; }
@media (min-width: 640px) { .ag-ipcheck-notice { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); } }
.ag-ipcheck-promise { padding: 14px var(--ag-margin); }
.ag-ipcheck-promise :deep(.ag-sentence) { display: inline; }
@media (max-width: 639px) { .ag-ipcheck-promise :deep(.ag-sentence + .ag-sentence) { display: block; } }
.ag-ipcheck-privacy { border-top: 1px solid var(--ag-rule); }
:root body .ag-ipcheck-privacy > summary:not(#ag):not(#ag) { display: grid; place-items: center; min-height: var(--ag-band); padding: 0 var(--ag-margin); list-style: none; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
:root body .ag-ipcheck-privacy > summary:not(#ag)::before, .ag-ipcheck-privacy > summary::-webkit-details-marker { content: none; display: none; }
:root body .ag-ipcheck-privacy > summary:focus-visible:not(#ag) { outline-offset: -5px; }
.ag-ipcheck-privacy > ul { display: grid; gap: 8px; max-width: 72ch; margin: 0 auto; padding: 4px var(--ag-margin) calc(var(--ag-u) * 1.5); list-style: none; }
.ag-ipcheck-privacy li { text-wrap: balance; }

@media (max-width: 1023px) { .ag-ipcheck-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) {
  .ag-ipcheck-poster { padding-block: calc(var(--ag-u) * 1.5); }
  .ag-ipcheck-globe { width: 224px; }
  @supports (width: round(down, 1px, 4px)) { .ag-ipcheck-globe { width: round(down, clamp(120px, 100dvh - 604px, 280px), 4px); } }
  :root body .ag-ipcheck-poster > h1:not(#ag) { font-size: var(--ag-type-hero); line-height: var(--ag-lead-hero); }
  :root body .ag-ipcheck-run:not(#ag) { width: 100%; }
  .ag-ipcheck-line { gap: 8px; padding-inline: var(--ag-u); }
  /* One under the other each reading has the whole line, so none needs a second one kept for it. */
  .ag-ipcheck-facts { grid-template-columns: minmax(0, 1fr); grid-auto-rows: auto; }
  :root body .ag-ipcheck-facts > div:not(#ag) { min-height: 76px; padding: var(--ag-u) var(--ag-u) 12px; }
  :root body .ag-ipcheck-facts dd:not(#ag) { min-height: 0; }
  /* The line under the button keeps two lines, so a longer answer moves nothing. */
  :root body .ag-ipcheck-poster > :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { min-height: 40px; }
}
@media (max-width: 767px) and (max-height: 720px), (max-height: 560px) { .ag-ipcheck-globe { display: none; } .ag-ipcheck-poster { padding-block: var(--ag-u); } }
@media (prefers-reduced-motion: reduce) { .ag-ipcheck-cursor, .ag-ipcheck-line { animation: none; } }
</style>
