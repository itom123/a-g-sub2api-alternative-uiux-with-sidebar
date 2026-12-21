<template>
  <section class="ag-ipcheck" aria-labelledby="ag-ipcheck-title" data-testid="ip-check">
    <!-- The home page's IP check (owner, 6 December 2026: "模拟 cleanip.io 的逻辑 … 保留我们现有的 glitch effect + 黑客
         CLI 界面 … 检查自己的ip纯洁度（非侵入，界面内可以说明）"). One dark terminal in both themes, like the sign-in: the
         glitching mark, a command line, and — only after the visitor presses run — the checks typed out one per line with
         ASCII tags ([hit] [ok] [??] [--]), the score on the design meter and the facts the lists found. Every check is
         evidence: a list that could not be asked is "unverified", never clean. What is looked up, and where the IP goes,
         is spelled out under the terminal. On the public home it is the only thing (owner, 6 December 2026): kind words,
         nothing about the site's business, and a plain promise, always visible, that nothing is collected — which the
         backend keeps (no cache, no record, no access-log line; the fetch carries no credentials). -->
    <div class="ag-ipcheck-term">
      <header class="ag-ipcheck-bar">
        <AgGlitchMark :size="44" :label="t('ipCheck.title')" />
        <h2 id="ag-ipcheck-title" class="ag-ipcheck-title">{{ t('ipCheck.title') }}</h2>
      </header>
      <p class="ag-ipcheck-lead">{{ t('ipCheck.lead') }}</p>
      <p class="ag-ipcheck-promise" data-testid="ip-check-promise"><span aria-hidden="true">[ok]</span> {{ t('ipCheck.privacy.nothing') }}</p>

      <div class="ag-ipcheck-screen">
        <p class="ag-ipcheck-cmd"><span class="ag-ipcheck-prompt" aria-hidden="true">$</span> {{ t('ipCheck.command') }}<span v-if="phase === 'idle'" class="ag-ipcheck-cursor" aria-hidden="true" /></p>
        <p v-if="phase === 'idle'" class="ag-ipcheck-muted">{{ t('ipCheck.idle') }}</p>
        <p v-else-if="phase === 'running'" class="ag-ipcheck-muted" role="status">
          <span class="ag-ipcheck-spinner" aria-hidden="true">{{ SPINNER[spin % SPINNER.length] }}</span> {{ t('ipCheck.querying') }}…
        </p>
        <p v-else-if="phase === 'error'" class="ag-ipcheck-line" data-state="hit" role="alert"><span class="ag-ipcheck-tag">[x]</span> {{ errorText }}</p>

        <template v-if="phase === 'done' && report">
          <div class="ag-ipcheck-result" data-testid="ip-check-result">
            <div class="ag-ipcheck-score" :data-verdict="report.verdict">
              <p class="ag-ipcheck-score-label">{{ t('ipCheck.score') }}</p>
              <p class="ag-ipcheck-score-figure"><span data-testid="ip-check-score">{{ report.public ? report.score : '—' }}</span><small>/100</small><b v-if="report.public && report.grade" class="ag-ipcheck-grade" data-testid="ip-check-grade">{{ report.grade }}</b></p>
              <p class="ag-ipcheck-verdict">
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
        </template>
      </div>

      <div class="ag-ipcheck-actions">
        <button type="button" class="ag-ipcheck-run" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">
          <span aria-hidden="true">&gt;_</span> {{ phase === 'running' ? t('ipCheck.running') : phase === 'idle' ? t('ipCheck.run') : t('ipCheck.rerun') }}
        </button>
      </div>
    </div>

    <details class="ag-ipcheck-privacy">
      <summary>{{ t('ipCheck.privacyTitle') }}</summary>
      <ul>
        <li v-for="key in PRIVACY" :key="key">{{ t(`ipCheck.privacy.${key}`) }}</li>
      </ul>
    </details>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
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
const errorText = ref('')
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
  spinTimer = setInterval(() => { spin.value++ }, 110)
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
    errorText.value = status === 429 ? t('ipCheck.rateLimited') : t('ipCheck.failed')
    phase.value = 'error'
  } finally {
    if (spinTimer) { clearInterval(spinTimer); spinTimer = undefined }
  }
}

onBeforeUnmount(stopTimers)
</script>

<style scoped>
/* One fixed dark surface in both themes, as the sign-in terminal; colours are fixed against it. */
.ag-ipcheck { --term-bg: #0b0b0b; --term-ink: #f2f2f2; --term-muted: rgba(242, 242, 242, 0.7); --term-rule: #2a2a2a; --term-ok: #3cc46a; --term-hit: #ff6575; --term-warn: #f9a03f; --term-teal: #2a9d8f; margin: 24px 0; }
/* The signal forms read the site's state tokens; on this fixed dark surface they take their dark-surface values in both
   themes (light mode's crimson is 2.75:1 on it). */
.ag-ipcheck-term { --ag-live: var(--term-ok); --ag-warn: var(--term-warn); --ag-crit: var(--term-hit); }
.ag-ipcheck-term { padding: 20px clamp(16px, 3vw, 32px) 24px; border: 1px solid var(--term-rule) !important; background: var(--term-bg); color: var(--term-ink) !important; font-family: var(--ag-font-mono) !important; }
.ag-ipcheck-term * { color: inherit; }
.ag-ipcheck-bar { display: flex; align-items: center; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid var(--term-rule) !important; }
.ag-ipcheck-bar :deep(.ag-mark) { color: var(--term-ink) !important; }
.ag-ipcheck-title { margin: 0; font-size: 19px; font-weight: 700; line-height: 24px; letter-spacing: 0.02em; }
.ag-ipcheck-lead { margin: 12px 0 0; font-size: 13px; line-height: 21px; color: var(--term-muted) !important; }
.ag-ipcheck-promise { margin: 8px 0 0; font-size: 13px; line-height: 21px; }
.ag-ipcheck-promise > span { color: var(--term-ok) !important; font-weight: 700; }
.ag-ipcheck-screen { margin-top: 16px; font-size: 13px; line-height: 21px; }
.ag-ipcheck-screen p { margin: 0; }
.ag-ipcheck-prompt { color: var(--term-teal) !important; }
.ag-ipcheck-cmd { font-weight: 700; }
.ag-ipcheck-muted { color: var(--term-muted) !important; }
.ag-ipcheck-cursor { display: inline-block; width: 8px; height: 15px; margin-left: 4px; vertical-align: -2px; background: var(--term-ink); animation: ag-ipcheck-blink 1s steps(1, end) infinite; }
@keyframes ag-ipcheck-blink { 50% { opacity: 0; } }
.ag-ipcheck-spinner { display: inline-block; width: 1ch; color: var(--term-teal) !important; }

.ag-ipcheck-result { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 16px 32px; margin: 16px 0 8px; padding: 16px 0; border-block: 1px solid var(--term-rule) !important; }
.ag-ipcheck-score-label { font-size: 12px; color: var(--term-muted) !important; }
.ag-ipcheck-score-figure { font-size: 56px; font-weight: 700; line-height: 64px; font-variant-numeric: tabular-nums; }
.ag-ipcheck-score-figure small { margin-left: 4px; font-size: 15px; color: var(--term-muted) !important; }
/* The grade (A+ to F, the bands of the owner's other IP check) as a framed letter beside the figure. */
.ag-ipcheck-grade { display: inline-block; margin-left: 16px; padding: 0 8px; border: 1px solid var(--term-ink) !important; font-size: 24px; line-height: 36px; vertical-align: 10px; }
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
.ag-ipcheck-group-title { color: var(--term-teal) !important; }
.ag-ipcheck-lines { margin: 4px 0 0; padding: 0; list-style: none; }
.ag-ipcheck-line { display: grid; grid-template-columns: 5ch minmax(0, 1fr) auto; gap: 12px; align-items: baseline; padding: 2px 0; animation: ag-ipcheck-in 160ms steps(2, end) both; }
@keyframes ag-ipcheck-in { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.ag-ipcheck-tag { font-weight: 700; }
.ag-ipcheck-line[data-state='hit'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='hit'] .ag-ipcheck-state { color: var(--term-hit) !important; }
.ag-ipcheck-line[data-state='mismatch'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='mismatch'] .ag-ipcheck-state { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='clear'], [data-state='match']) .ag-ipcheck-tag { color: var(--term-ok) !important; }
.ag-ipcheck-line[data-state='unverified'] .ag-ipcheck-tag, .ag-ipcheck-line[data-state='unverified'] .ag-ipcheck-state { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='na'], [data-state='info']) .ag-ipcheck-tag, .ag-ipcheck-state { color: var(--term-muted) !important; }
/* Without enough evidence the figure is only what the finished checks allow: shown, but muted, never a clean bill. */
.ag-ipcheck-score[data-verdict='unverified'] .ag-ipcheck-score-figure > span { color: var(--term-muted) !important; }
.ag-ipcheck-label { min-width: 0; overflow-wrap: anywhere; }
.ag-ipcheck-detail { display: block; font-size: 12px; line-height: 19px; color: var(--term-muted) !important; }
.ag-ipcheck-state { white-space: nowrap; text-align: right; }

.ag-ipcheck-actions { margin-top: 20px; }
.ag-ipcheck-run { display: inline-flex; align-items: center; gap: 8px; min-height: 39px; padding: 0 16px; border: 1px solid var(--term-ink) !important; background: var(--term-ink); color: var(--term-bg) !important; font-family: var(--ag-font-mono) !important; font-size: 14px; font-weight: 700; cursor: pointer; }
.ag-ipcheck-run:hover:not(:disabled) { background: transparent; color: var(--term-ink) !important; }
.ag-ipcheck-run:focus-visible { outline: 2px solid var(--term-teal); outline-offset: 2px; }
.ag-ipcheck-run:disabled { opacity: 0.6; cursor: progress; }

.ag-ipcheck-privacy { margin-top: 12px; font-size: 13px; line-height: 21px; }
.ag-ipcheck-privacy summary { cursor: pointer; font-weight: 600; }
.ag-ipcheck-privacy ul { margin: 8px 0 0; padding-left: 20px; list-style: square; }
.ag-ipcheck-privacy li + li { margin-top: 4px; }

@media (max-width: 720px) {
  .ag-ipcheck-result { grid-template-columns: minmax(0, 1fr); }
  .ag-ipcheck-score-figure { font-size: 44px; line-height: 52px; }
}
@media (prefers-reduced-motion: reduce) {
  .ag-ipcheck-cursor, .ag-ipcheck-line { animation: none; }
}
</style>
