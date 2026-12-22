<template>
  <section class="ag-ipcheck" :data-phase="phase" aria-labelledby="ag-ipcheck-title" data-testid="ip-check">
    <div class="ag-ipcheck-intro">
      <div class="ag-ipcheck-copy">
        <p class="ag-ipcheck-cmd">
          <span class="ag-ipcheck-prompt" aria-hidden="true">$</span> {{ t('ipCheck.command') }}<span v-if="phase === 'idle'" class="ag-ipcheck-cursor" aria-hidden="true" />
        </p>
        <h1 id="ag-ipcheck-title">{{ t('ipCheck.title') }}</h1>
        <p v-if="phase !== 'done'" class="ag-ipcheck-lead">{{ t('ipCheck.lead') }}</p>
      </div>

      <NetworkGlobe v-if="phase !== 'done'" class="ag-ipcheck-globe" />

      <div class="ag-ipcheck-actions">
        <button type="button" class="ag-ipcheck-run" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">
          <span aria-hidden="true">&gt;_</span> {{ phase === 'running' ? t('ipCheck.running') : phase === 'idle' ? t('ipCheck.run') : t('ipCheck.rerun') }}
        </button>
        <p v-if="phase === 'idle'" class="ag-ipcheck-hint">{{ t('ipCheck.idle') }}</p>
        <p v-else-if="phase === 'running'" class="ag-ipcheck-hint" role="status">
          <span class="ag-ipcheck-spinner" aria-hidden="true">{{ SPINNER[spin % SPINNER.length] }}</span> {{ t('ipCheck.querying') }}…
        </p>
        <p v-else-if="phase === 'error'" class="ag-ipcheck-error" role="alert">[x] {{ t(errorKey) }}</p>
      </div>
    </div>

    <template v-if="phase === 'done' && report">
      <div class="ag-ipcheck-result" data-testid="ip-check-result">
        <div class="ag-ipcheck-score" :data-verdict="report.verdict">
          <p class="ag-ipcheck-score-label">{{ t('ipCheck.score') }}</p>
          <p class="ag-ipcheck-score-figure"><span data-testid="ip-check-score">{{ report.public ? report.score : '—' }}</span><small>/100</small><b v-if="report.public && report.grade" class="ag-ipcheck-grade" data-testid="ip-check-grade">{{ report.grade }}</b></p>
          <p class="ag-ipcheck-verdict" role="status">
            <SignalIcon v-if="signal" :aspect="signal" :label="t(`ipCheck.verdicts.${report.verdict}`)" />
            <strong data-testid="ip-check-verdict">{{ t(`ipCheck.verdicts.${report.verdict}`) }}</strong>
          </p>
          <div class="ag-ipcheck-meter" :data-verdict="report.verdict" aria-hidden="true"><span :style="{ width: `${report.public ? report.score : 0}%` }" /></div>
          <p class="ag-ipcheck-muted">{{ t(`ipCheck.verdictNotes.${report.verdict}`) }}<template v-if="report.verdict === 'unverified' && report.public"> {{ t('ipCheck.partialScore') }}</template></p>
        </div>
        <dl class="ag-ipcheck-facts">
          <div><dt>{{ t('ipCheck.facts.ip') }}</dt><dd class="ag-ipcheck-ip">{{ report.ip }}</dd></div>
          <div v-if="report.asn"><dt>{{ t('ipCheck.facts.network') }}</dt><dd>AS{{ report.asn }}<template v-if="report.as_name"> · {{ report.as_name }}</template></dd></div>
          <div v-if="report.prefix"><dt>{{ t('ipCheck.facts.prefix') }}</dt><dd>{{ report.prefix }}</dd></div>
          <div v-if="report.country"><dt>{{ t('ipCheck.facts.country') }}</dt><dd>{{ countryName(report.country) }}</dd></div>
          <div v-if="report.public"><dt>{{ t('ipCheck.facts.ptr') }}</dt><dd>{{ report.ptr || t('ipCheck.none') }}</dd></div>
          <div><dt>{{ t('ipCheck.facts.type') }}</dt><dd>{{ t(`ipCheck.types.${report.type}`) }}</dd></div>
        </dl>
      </div>

      <div class="ag-ipcheck-groups">
        <div v-for="group in groups" :key="group.id" class="ag-ipcheck-group">
          <p class="ag-ipcheck-group-title"># {{ t(`ipCheck.groups.${group.id}`) }}</p>
          <ol class="ag-ipcheck-lines">
            <li
              v-for="line in group.lines"
              v-show="line.index < revealed"
              :key="line.id"
              class="ag-ipcheck-line"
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
    </template>

    <div class="ag-ipcheck-notice">
      <p class="ag-ipcheck-promise" data-testid="ip-check-promise"><span aria-hidden="true">[ok]</span> {{ t('ipCheck.privacy.nothing') }}</p>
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
  revealed.value = 0
  if (!quiet()) spinTimer = setInterval(() => { spin.value++ }, 110)
  try {
    report.value = await checkMyIp()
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
  --term-muted: rgb(var(--ag-ink-rgb) / 72%);
  --term-rule: rgb(var(--ag-ink-rgb) / 22%);
  --term-ok: var(--ag-good-ink);
  --term-hit: var(--ag-crit-ink);
  --term-warn: var(--ag-warn-ink);
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  padding-inline: var(--gutter);
  background: var(--ag-paper);
  font-size: clamp(14px, 1.1vw, 20px);
  line-height: 1.6;
}
.ag-ipcheck p { margin: 0; }
.ag-ipcheck-intro {
  flex: 1;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 48%;
  grid-template-rows: auto auto;
  align-content: center;
  align-items: end;
  gap: clamp(24px, 4vh, 56px) 3%;
  padding-block: clamp(24px, 4vh, 80px);
}
.ag-ipcheck-globe {
  grid-area: 1 / 2 / 3;
  width: min(100%, 62vh);
  place-self: center;
}
.ag-ipcheck-cmd { font-size: clamp(15px, 1.3vw, 24px); font-weight: 600; }
.ag-ipcheck-prompt, .ag-ipcheck-spinner, .ag-ipcheck-promise > span { color: var(--term-ok) !important; font-weight: 700; }
.ag-ipcheck-cursor { display: inline-block; width: .55em; height: 1.1em; margin-left: .25em; vertical-align: -.15em; background: var(--term-ok); animation: ag-ipcheck-blink 1s steps(1, end) infinite; }
@keyframes ag-ipcheck-blink { 50% { opacity: 0; } }
.ag-ipcheck-spinner { display: inline-block; width: 1ch; }
.ag-ipcheck h1 { margin: .2em 0; font-size: clamp(52px, 8vw, 160px); font-weight: 800; line-height: 1.16; }
.ag-ipcheck h1:lang(zh) { font-size: clamp(40px, 6.1vw, 128px); }
.ag-ipcheck-lead { max-width: 46ch; font-size: clamp(17px, 1.45vw, 28px); }
.ag-ipcheck-actions { align-self: start; }
.ag-ipcheck-run {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 1em;
  min-height: 52px;
  padding: .8em 1.6em;
  border: 1px solid;
  background: var(--ag-ink);
  color: var(--ag-paper) !important;
  font-size: clamp(16px, 1.35vw, 24px);
  font-weight: 700;
  cursor: pointer;
}
.ag-ipcheck-run:hover:not(:disabled) { background: var(--ag-paper); color: var(--ag-ink) !important; }
.ag-ipcheck-run:disabled { cursor: progress; }
.ag-ipcheck-actions p { margin-top: 14px; font-size: .94em; }
.ag-ipcheck-error { color: var(--term-hit) !important; }
.ag-ipcheck-hint, .ag-ipcheck-muted, .ag-ipcheck-lead { color: var(--term-muted) !important; }
.ag-ipcheck[data-phase='done'] .ag-ipcheck-intro {
  flex: none;
  grid-template-columns: 1fr auto;
  grid-template-rows: auto;
  padding-block: 24px;
}
.ag-ipcheck[data-phase='done'] h1 { margin-bottom: 0; font-size: clamp(32px, 3.5vw, 72px); }
.ag-ipcheck[data-phase='done'] .ag-ipcheck-actions { align-self: center; }
.ag-ipcheck-groups { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 24px 5vw; margin-bottom: 32px; }
.ag-ipcheck-result { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 16px 32px; margin: 0 0 14px; padding: 24px 0; border-block: 1px solid var(--term-rule) !important; }
.ag-ipcheck-score-label { font-size: .9em; color: var(--term-muted) !important; }
.ag-ipcheck-score-figure { font-size: clamp(56px, 5vw, 96px); font-weight: 700; line-height: 1.15; font-variant-numeric: tabular-nums; }
.ag-ipcheck-score-figure small { margin-left: 4px; font-size: 15px; color: var(--term-muted) !important; }
.ag-ipcheck-grade { display: inline-block; margin-left: 16px; padding: 0 8px; border: 1px solid var(--ag-ink) !important; font-size: 24px; line-height: 36px; vertical-align: 10px; }
.ag-ipcheck-verdict { display: flex; align-items: center; gap: 8px; margin: 4px 0 8px !important; font-size: 15px; }
.ag-ipcheck-verdict :deep(.ag-signal) { width: 18px; height: 18px; }
.ag-ipcheck-meter { position: relative; height: 9px; margin-bottom: 8px; border: 1px solid var(--term-rule) !important; }
.ag-ipcheck-meter > span { position: absolute; inset: 0 auto 0 0; background: var(--term-ok); }
.ag-ipcheck-meter[data-verdict='caution'] > span { background: var(--term-warn); }
.ag-ipcheck-meter[data-verdict='risky'] > span { background: var(--term-hit); }
.ag-ipcheck-meter[data-verdict='unverified'] > span { background: repeating-linear-gradient(135deg, var(--term-warn) 0 2px, transparent 2px 6px); }
.ag-ipcheck-facts { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 6px 16px; margin: 0; align-content: start; }
.ag-ipcheck-facts > div { display: contents; }
.ag-ipcheck-facts dt { color: var(--term-muted) !important; white-space: nowrap; }
.ag-ipcheck-facts dd { margin: 0; overflow-wrap: anywhere; }
.ag-ipcheck-ip { font-weight: 700; }

.ag-ipcheck-group { margin-top: 12px; }
.ag-ipcheck-group-title { color: var(--term-ok) !important; }
.ag-ipcheck-lines { margin: 4px 0 0; padding: 0; list-style: none; }
.ag-ipcheck-line { display: grid; grid-template-columns: 5ch minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 2px 0; animation: ag-ipcheck-in 160ms steps(2, end) both; }
@keyframes ag-ipcheck-in { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.ag-ipcheck-tag { font-weight: 700; }
.ag-ipcheck-line[data-state='hit'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='hit'] .ag-ipcheck-state { color: var(--term-hit) !important; }
.ag-ipcheck-line[data-state='mismatch'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='mismatch'] .ag-ipcheck-state { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='clear'], [data-state='match']) .ag-ipcheck-tag { color: var(--term-ok) !important; }
.ag-ipcheck-line[data-state='unverified'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='unverified'] .ag-ipcheck-state { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='na'], [data-state='info']) .ag-ipcheck-tag, .ag-ipcheck-state { color: var(--term-muted) !important; }
.ag-ipcheck-score[data-verdict='unverified'] .ag-ipcheck-score-figure > span { color: var(--term-muted) !important; }
.ag-ipcheck-label { min-width: 0; overflow-wrap: anywhere; }
.ag-ipcheck-detail { display: block; font-size: .9em; line-height: 19px; color: var(--term-muted) !important; }
.ag-ipcheck-state { white-space: nowrap; text-align: right; }

.ag-ipcheck-notice {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px 4vw;
  margin-top: auto;
  padding-block: 22px;
  border-top: 1px solid var(--term-rule) !important;
}
.ag-ipcheck-promise { max-width: 80ch; }
.ag-ipcheck-privacy summary { cursor: pointer; font-weight: 600; white-space: nowrap; }
.ag-ipcheck-privacy[open] { max-width: 72ch; }
.ag-ipcheck-privacy ul { margin: 12px 0 0; padding-left: 20px; list-style: square; }
.ag-ipcheck-privacy li + li { margin-top: 8px; }

@media (max-width: 900px) {
  .ag-ipcheck-groups { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .ag-ipcheck-notice { flex-direction: column; padding-block: 16px; }
}
@media (max-width: 720px) {
  .ag-ipcheck-intro, .ag-ipcheck[data-phase='done'] .ag-ipcheck-intro {
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: stretch;
    gap: 16px;
    padding-block: 24px;
  }
  .ag-ipcheck h1 { font-size: min(17vw, 84px); }
  .ag-ipcheck h1:lang(zh) { font-size: min(12vw, 64px); }
  .ag-ipcheck-globe { order: -1; width: min(70vw, 29dvh, calc(100dvh - 632px)); }
  .ag-ipcheck-actions, .ag-ipcheck-run { width: 100%; }
  .ag-ipcheck-actions p { margin-top: 8px; }
  .ag-ipcheck-result { grid-template-columns: minmax(0, 1fr); }
  .ag-ipcheck-score-figure { font-size: 44px; line-height: 52px; }
  .ag-ipcheck-line { gap: 6px; }
  .ag-ipcheck-state { white-space: normal; max-width: 10ch; }
}
@media (max-width: 720px) and (max-height: 720px) {
  .ag-ipcheck-globe { display: none; }
  .ag-ipcheck-intro { padding-block: 14px; gap: 12px; }
}
@media (max-height: 480px) and (orientation: landscape) {
  .ag-ipcheck-intro { padding-block: 14px; gap: 12px; }
  .ag-ipcheck h1 { font-size: 40px; }
  .ag-ipcheck-lead { font-size: 15px; }
}
@media (prefers-reduced-motion: reduce) {
  .ag-ipcheck-cursor, .ag-ipcheck-line { animation: none; }
}
</style>
