<template>
  <section class="ag-ipcheck" :data-phase="phase" aria-labelledby="ag-ipcheck-title" data-testid="ip-check">
    <!-- The answer: the score is its star; the readings, the lists and the way to ask again follow it. It stays while it
         is asked again, and when that fails. -->
    <div v-if="report" class="ag-ipcheck-answer" data-testid="ip-check-result" :aria-busy="phase === 'running'">
      <div class="ag-set">
        <!-- The name stands free over the score it names; the readings and the lists are sections of their own. -->
        <div class="ag-part">
          <h1 id="ag-ipcheck-title" class="ag-ipcheck-title ag-frameless">{{ t('ipCheck.title') }}</h1>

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
            </p>
            <p class="ag-ipcheck-note">{{ t(`ipCheck.verdictNotes.${report.verdict}`) }}<template v-if="report.verdict === 'unverified' && report.public"> {{ t('ipCheck.partialScore') }}</template></p>
            <!-- What to do stands at the end, so that nothing jumps; its number stands here, where the reader looks first. -->
            <p v-if="report.public" class="ag-ipcheck-todo" role="status">
              <a v-if="settled && advice.length" href="#ip-check-advice" data-testid="ip-check-todo" @click.prevent="toAdvice">{{ t('ipCheck.todo', advice.length) }}</a>
              <template v-else-if="settled">{{ t('ipCheck.nothingToDo') }}</template>
            </p>
          </div>
        </div>

        <!-- The way to the visitor's network, on the same earth as the poster (owner, 24 December 2026: "the globe design will
             also be one of the results"). The rooms under it say in words what the picture shows. -->
        <div v-if="report.public" class="ag-ipcheck-route" data-testid="ip-check-route" :aria-busy="!settled">
          <h2>{{ t('ipCheck.route.title') }}</h2>
          <NetworkGlobe class="ag-ipcheck-earth" :plan="plan" />
          <!-- On a phone the picture says it first and the six rooms wait behind their name; on a desktop they stand open. -->
          <details v-if="traces.length" class="ag-ipcheck-ways" :open="!phone">
            <summary>{{ t('ipCheck.route.ways') }}</summary>
            <ol class="ag-rooms ag-ipcheck-traces" data-stack :style="{ '--ag-rooms': traces.length % 3 ? Math.min(2, traces.length) : 3 }">
              <li v-for="trace in traces" :key="trace.code" :data-trace="trace.code">
                <h3>{{ t(`ipCheck.cities.${trace.code}`) }}</h3>
                <ol>
                  <li v-for="hop in trace.hops" :key="hop.asn" :class="{ 'ag-ipcheck-home': hop.asn === report.asn }"><span>AS{{ hop.asn }}</span><span>{{ hopName(hop) }}</span></li>
                  <li v-if="!settled" class="ag-ipcheck-wait" aria-hidden="true" />
                </ol>
              </li>
            </ol>
          </details>
          <p v-else class="ag-ipcheck-lost" role="status">{{ t('ipCheck.route.lost') }}</p>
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
                <span class="ag-ipcheck-state">{{ word(line) }}</span>
              </li>
            </ol>
          </div>
        </div>

        <div v-if="advice.length" id="ip-check-advice" ref="adviceRoom" class="ag-ipcheck-group" data-testid="ip-check-advice">
          <h2 tabindex="-1">{{ t('ipCheck.advice.title') }}</h2>
          <ul class="ag-ipcheck-advice">
            <li v-for="item in advice" :key="item.key">
              <p>{{ t(`ipCheck.advice.${item.key}`) }}</p>
              <p v-if="item.links.length">
                <a v-for="link in item.links" :key="link.href" :href="link.href" target="_blank" rel="noopener noreferrer">{{ link.name }}</a>
              </p>
            </li>
          </ul>
        </div>

        <div class="ag-part">
          <div class="ag-floor">
            <button v-if="report.public" type="button" class="btn btn-secondary" :disabled="!settled" data-testid="ip-check-copy" @click="copyToClipboard(asText())">{{ copied ? t('ipCheck.copied') : t('ipCheck.copy') }}</button>
            <button type="button" class="btn btn-primary" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">{{ phase === 'running' ? t('ipCheck.running') : t('ipCheck.rerun') }}</button>
          </div>
          <p v-if="phase === 'error'" class="ag-ipcheck-error ag-frameless" role="alert">[x] {{ t(errorKey) }}</p>
        </div>
      </div>
    </div>

    <!-- Before the answer: a poster. Everything on it stands on the axis. -->
    <div v-else class="ag-ipcheck-poster" :data-frozen="!live || undefined">
      <LiveStatus v-if="live" title-id="ag-ipcheck-title" />
      <template v-else>
        <EarthJourney />
        <p class="ag-ipcheck-cmd">
          <span class="ag-ipcheck-prompt" aria-hidden="true">$ </span>{{ t('ipCheck.command') }}<span v-if="phase === 'idle'" class="ag-ipcheck-cursor" aria-hidden="true" />
        </p>
        <h1 id="ag-ipcheck-title">{{ t('ipCheck.title') }}</h1>
        <p class="ag-ipcheck-lead">{{ t('ipCheck.lead') }}</p>
      </template>
      <button type="button" class="btn btn-primary ag-ipcheck-run" :disabled="phase === 'running'" data-testid="ip-check-run" @click="run">
        {{ phase === 'running' ? t('ipCheck.running') : phase !== 'idle' ? t('ipCheck.rerun') : t(live ? 'ipCheck.runMine' : 'ipCheck.run') }}
      </button>
      <p v-if="phase === 'running'" class="ag-ipcheck-hint" role="status">
        <span class="ag-ipcheck-spinner" aria-hidden="true">{{ SPINNER[spin % SPINNER.length] }}</span>{{ t('ipCheck.querying') }}…
      </p>
      <p v-else-if="phase === 'error'" class="ag-ipcheck-error" role="alert">[x] {{ t(errorKey) }}</p>
      <p v-else-if="!live" class="ag-ipcheck-hint">{{ t('ipCheck.idle') }}</p>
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
import EarthJourney from './EarthJourney.vue'
import NetworkGlobe from './NetworkGlobe.vue'
import LiveStatus from './LiveStatus.vue'
import SignalIcon from '@/components/common/SignalIcon.vue'
import Sentences from '@/components/auth/Sentences.vue'
import { glitchNow } from '@/components/brand/glitchClock'
import { useClipboard } from '@/composables/useClipboard'
import { checkMyIp, IpCheckError, traceMyRoute, type IpCheckItem, type IpCheckReport, type IpRoute, type IpRouteTrace } from '@/api/ipCheck'
import { exposedAddresses, exposure, localSignals, transport } from './ipCheckLocal'
import type { GlobePlan } from './networkGlobe'

type Phase = 'idle' | 'running' | 'done' | 'error'
type LineState = 'hit' | 'clear' | 'unverified' | 'na' | 'match' | 'mismatch' | 'info' | 'pending'
interface Line { id: string; label: string; detail?: string; state: LineState; index: number }

/** Signed in: the poster is the live state of the API, and the check of the own address is what can be done on it. */
defineProps<{ live?: boolean }>()

const { t, te, locale } = useI18n()
const { copied, copyToClipboard } = useClipboard()
const SPINNER = ['|', '/', '-', '\\']
const TAGS: Record<LineState, string> = { hit: '[hit]', clear: '[ok]', unverified: '[??]', na: '[--]', match: '[ok]', mismatch: '[!]', info: '[i]', pending: '[..]' }
const PRIVACY = ['self', 'dns', 'route', 'browser', 'webrtc', 'fair', 'knowledge', 'sources'] as const
const GROUP_ORDER = ['anonymity', 'threats', 'lists', 'route', 'browser'] as const
const ROUTE_CHECKS = ['rpki', 'origin', 'visibility'] as const
// The six cities the ways are read from, until the answer names its own.
const FROM = ['LON', 'NYC', 'PAO', 'TYO', 'SIN', 'SAO']
const REGISTRIES: Record<string, string> = { ripencc: 'RIPE NCC', arin: 'ARIN', apnic: 'APNIC', lacnic: 'LACNIC', afrinic: 'AFRINIC' }

const phase = ref<Phase>('idle')
const report = ref<IpCheckReport | null>(null)
/** The route and the browser's own addresses arrive after the report; undefined is "on its way". */
const route = ref<IpRoute | null>()
const exposed = ref<string[] | null>()
const settled = computed(() => route.value !== undefined && exposed.value !== undefined)
const errorKey = ref('ipCheck.failed')
const revealed = ref(0)
const spin = ref(0)
let spinTimer: ReturnType<typeof setInterval> | undefined
let asked = 0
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
  const checks: Array<Omit<IpCheckItem, 'state' | 'weight'> & { state: LineState }> = [...current.checks]
  if (current.public) {
    const traced = route.value?.checks ?? []
    // Before the reverse name, which comes with the report: the route's own lines have their place from the start.
    checks.splice(checks.findIndex((check) => check.group === 'route') >>> 0, 0, ...ROUTE_CHECKS.map((id) =>
      traced.find((check) => check.id === id) ?? { id, group: 'route' as const, state: route.value === undefined ? 'pending' as const : 'unverified' as const }))
  }
  const lines: Array<Line & { group: string }> = checks.map((check) => ({
    id: check.id, group: check.group, label: t(`ipCheck.checks.${check.id.replace(/^dnsbl:/, '')}`), detail: explain(check), state: check.state, index: 0,
  }))
  if (current.public) {
    // Where the network stands is a better answer than where it is registered.
    const country = route.value?.location?.country || current.country
    const local = localSignals(country)
    lines.push({
      id: 'timezone',
      group: 'browser',
      label: t('ipCheck.checks.timezone'),
      detail: `${local.timeZone}${local.timeZoneCountry ? ` (${local.timeZoneCountry})` : ''} / ${country || '—'}`,
      state: route.value === undefined ? 'pending' : local.timeZoneState,
      index: 0,
    })
    const shown = exposed.value === undefined ? undefined : exposure(current.ip, exposed.value)
    lines.push({ id: 'webrtc', group: 'browser', label: t('ipCheck.checks.webrtc'), detail: shown?.address, state: shown?.state ?? 'pending', index: 0 })
    const way = transport()
    lines.push({ id: 'transport', group: 'browser', label: t('ipCheck.checks.transport'), detail: way.protocol, state: way.encrypted ? 'match' : 'mismatch', index: 0 })
    lines.push({ id: 'language', group: 'browser', label: t('ipCheck.checks.language'), detail: local.language || '—', state: 'info', index: 0 })
  }
  let index = 0
  return GROUP_ORDER.map((id) => ({ id, lines: lines.filter((line) => line.group === id).map((line) => ({ ...line, index: index++ })) }))
    .filter((group) => group.lines.length)
})

/** What stands under a line: why a list holds the address, the range it names, or the count behind the word. */
function explain(check: { id: string; state: LineState; detail?: string; reason?: string }): string | undefined {
  if (check.reason && te(`ipCheck.reasons.${check.reason}`)) return t(`ipCheck.reasons.${check.reason}`)
  if (check.id === 'feeds') return check.state === 'hit' ? t('ipCheck.feeds', { count: check.detail }) : undefined
  if (check.id === 'visibility') return check.detail && t('ipCheck.peers', { count: check.detail })
  if (check.id.startsWith('dnsbl:')) return undefined
  return check.state === 'hit' || check.state === 'info' ? check.detail || undefined : undefined
}

/** The answer in one word: a line's own where it has one, else the common one. */
function word(line: { id: string; state: LineState }) {
  const own = `ipCheck.words.${line.id}.${line.state}`
  return t(te(own) ? own : `ipCheck.states.${line.state}`)
}

const traces = computed<IpRouteTrace[]>(() => {
  if (route.value === undefined) return FROM.map((code) => ({ code, lat: 0, lon: 0, hops: [] }))
  const all = route.value?.paths ?? []
  // The rooms are always full: five ways are shown as four.
  return all.length === 5 ? all.slice(0, 4) : all
})

/** Behind a VPN, a relay or a server the place on the map is where the traffic comes out, not where the visitor is. */
const exit = computed(() => report.value?.checks.some((check) => check.group === 'anonymity' && check.state === 'hit') ?? false)

const plan = computed<GlobePlan>(() => {
  const current = report.value
  const at = route.value?.location
  if (!current || !route.value) return { cities: [], lines: [] }
  const cities: GlobePlan['cities'] = traces.value.map(({ code, lat, lon }) => ({ code, lat, lon }))
  if (!at) return { cities, lines: [] }
  const you = t(exit.value ? 'ipCheck.exit' : 'ipCheck.you')
  return {
    // A long IPv6 address has no room beside the earth; its announced block does.
    cities: [{ code: you, lat: at.lat, lon: at.lon, main: true, reach: at.radius_km, note: current.ip.length <= 21 ? current.ip : current.prefix }, ...cities],
    lines: cities.map((city): [string, string] => [city.code, you]),
  }
})

// What can be done about a mark. The links go to each list's own page and carry nothing, not even the address.
const LISTS: Record<string, { name: string; href: string }> = {
  'dnsbl:dronebl': { name: 'DroneBL', href: 'https://dronebl.org/lookup' },
  'dnsbl:spamcop': { name: 'SpamCop', href: 'https://www.spamcop.net/bl.shtml' },
  'dnsbl:s5h': { name: 's5h', href: 'https://s5h.net/rbl' },
  'dnsbl:psbl': { name: 'PSBL', href: 'https://psbl.org/' },
  attacks: { name: 'blocklist.de', href: 'https://www.blocklist.de/en/delist.html' },
  drop: { name: 'Spamhaus', href: 'https://check.spamhaus.org/' },
}
const ADVICE: Array<{ key: string; of: string[] }> = [
  { key: 'webrtc', of: ['webrtc'] },
  { key: 'transport', of: ['transport'] },
  { key: 'drop', of: ['drop'] },
  { key: 'threats', of: ['compromised', 'attacks', 'feeds'] },
  { key: 'lists', of: ['dnsbl:dronebl', 'dnsbl:spamcop', 'dnsbl:s5h', 'dnsbl:psbl'] },
  { key: 'rpki', of: ['rpki'] },
  { key: 'tor', of: ['tor'] },
  { key: 'vpn', of: ['vpn'] },
  { key: 'relay', of: ['relay'] },
  { key: 'datacenter', of: ['datacenter'] },
  { key: 'timezone', of: ['timezone'] },
]
const advice = computed(() => {
  const marked = groups.value.flatMap((group) => group.lines).filter((line) => line.state === 'hit' || line.state === 'mismatch').map((line) => line.id)
  // A Tor exit or a VPN in a server network is one thing to do, not two.
  const covered = marked.includes('tor') ? ['vpn', 'datacenter'] : marked.includes('vpn') ? ['datacenter'] : []
  return ADVICE.flatMap(({ key, of }) => {
    const ids = of.filter((id) => marked.includes(id) && !covered.includes(id))
    return ids.length ? [{ key, links: ids.flatMap((id) => LISTS[id] ?? []) }] : []
  })
})

const adviceRoom = ref<HTMLElement | null>(null)
function toAdvice() {
  adviceRoom.value?.scrollIntoView({ behavior: quiet() ? 'auto' : 'smooth', block: 'start' })
  adviceRoom.value?.querySelector('h2')?.focus({ preventScroll: true })
}

/** The registered name of the visitor's network, "Amazon.com, Inc." of "AMAZON-02 - Amazon.com, Inc., US": the rooms of the
    cities have its short name, and the country has a room of its own. */
const network = computed(() => report.value?.as_name?.replace(/^\S+ - /, '').replace(/, [A-Z]{2}$/, ''))

/** A network without a short name of its own has none in the way; the visitor's has at least the registered one. */
function hopName(hop: { asn: number; name?: string }) {
  if (hop.name && hop.name !== `AS${hop.asn}`) return hop.name
  return hop.asn === report.value?.asn ? network.value : ''
}

/** The whole answer as plain text, for a ticket to a provider or a list. */
function asText(): string {
  const current = report.value
  if (!current) return ''
  return [
    `${t('ipCheck.title')} · ${current.checked_at}`,
    `${t('ipCheck.score')}: ${current.score}/100 ${current.grade ?? ''} · ${t(`ipCheck.verdicts.${current.verdict}`)}`,
    ...facts.value.map((fact) => `${t(`ipCheck.facts.${fact.key}`)}: ${fact.value}`),
    ...groups.value.flatMap((group) => ['', t(`ipCheck.groups.${group.id}`), ...group.lines.map((line) => `${TAGS[line.state].padEnd(5)} ${line.label}: ${word(line)}${line.detail ? ` (${line.detail})` : ''}`)]),
    ...(route.value?.paths.length ? ['', t('ipCheck.route.title'), ...traces.value.map((trace) => `${t(`ipCheck.cities.${trace.code}`)}: ${trace.hops.map((hop) => `AS${hop.asn}`).join(' > ')}`)] : []),
  ].join('\n')
}

/** An address that needs two lines breaks after one of its own marks. */
const marked = (value?: string) => value?.match(/[^:.]+[:.]*|[:.]+/g) ?? undefined

// Nine readings of a public address, two of a local one: the rooms are always full, and what is not known is a dash.
const facts = computed<Array<{ key: string; value: string; parts?: string[] }>>(() => {
  const current = report.value
  if (!current) return []
  const type = { key: 'type', value: t(`ipCheck.types.${current.type}`) }
  const ip = { key: 'ip', value: current.ip, parts: marked(current.ip) }
  if (!current.public) return [ip, type]
  const traced = route.value
  const later = (value?: string) => (traced === undefined ? '…' : value || '—')
  const place = traced?.location
  const country = place?.country || current.country
  const registry = [REGISTRIES[current.registry ?? ''] ?? current.registry?.toUpperCase(), current.allocated?.slice(0, 4)].filter(Boolean).join(' · ')
  return [
    ip,
    type,
    { key: exit.value ? 'exit' : 'location', value: later(country && (place?.city ? t('ipCheck.near', { city: place.city, country: countryName(country) }) : countryName(country))) },
    { key: 'network', value: current.asn ? [`AS${current.asn}`, network.value].filter(Boolean).join(' · ') : '—' },
    { key: 'prefix', value: current.prefix || '—', parts: marked(current.prefix) },
    { key: 'registry', value: registry || '—' },
    { key: 'ptr', value: current.ptr || t('ipCheck.none'), parts: marked(current.ptr) },
    { key: 'abuse', value: later(traced?.abuse), parts: traced?.abuse?.match(/[^@.]+[@.]?/g) ?? undefined },
    { key: 'seen', value: later(traced?.first_seen) },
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

const narrow = typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia('(max-width: 767px)') : undefined
const phone = ref(narrow?.matches ?? false)
const measure = () => { phone.value = narrow?.matches ?? false }
narrow?.addEventListener?.('change', measure)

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
    const next = await checkMyIp()
    route.value = exposed.value = undefined
    report.value = next
    if (next.public) void follow()
    else route.value = exposed.value = null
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

/** What takes longer than the lists: the way to the network, and the addresses the browser gives away. */
async function follow() {
  const turn = ++asked
  const mine = () => turn === asked
  await Promise.all([
    traceMyRoute().catch(() => null).then((found) => { if (mine()) route.value = found }),
    exposedAddresses().then((found) => { if (mine()) exposed.value = found }),
  ])
}

onBeforeUnmount(() => { stopTimers(); narrow?.removeEventListener?.('change', measure) })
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
.ag-ipcheck-poster { position: relative; isolation: isolate; flex: 1; display: grid; align-content: center; justify-items: center; padding: var(--ag-margin); text-align: center; }
/* The globe takes what the window leaves over the words under it. */
.ag-ipcheck-poster :deep(.ag-ipcheck-globe) { width: 100%; max-width: 1200px; height: clamp(200px, 100dvh - 524px, 640px); }
.ag-ipcheck-poster :deep(.ag-ipcheck-cmd) { position: relative; margin-top: var(--ag-space-06) !important; font-weight: 600; }
.ag-ipcheck-poster :deep(.ag-ipcheck-prompt), .ag-ipcheck-spinner, .ag-ipcheck-promise > [aria-hidden] { color: var(--term-ok) !important; font-weight: 600; }
/* The prompt and the cursor hang outside the words, so the words stand on the axis. */
.ag-ipcheck-poster :deep(.ag-ipcheck-prompt) { position: absolute; right: 100%; white-space: pre; }
.ag-ipcheck-cursor { position: absolute; left: calc(100% + 4px); top: 3px; width: 8px; height: 18px; background: var(--ag-zone-connect); animation: ag-ipcheck-blink 1s steps(1, end) infinite; }
@keyframes ag-ipcheck-blink { 50% { opacity: 0; } }
:root body .ag-ipcheck-poster > :deep(h1:not(#ag)) { margin: var(--ag-space-02) 0; font-size: var(--ag-type-display); font-weight: 600; line-height: var(--ag-lead-display); text-wrap: balance; }
.ag-ipcheck-poster :deep(.ag-ipcheck-lead) { max-width: 60ch; text-wrap: balance; }
:root body .ag-ipcheck-run:not(#ag) { justify-content: center; width: 240px; max-width: 100%; height: var(--ag-band); margin-top: var(--ag-space-06); }
/* While it works the button keeps its place and its walls and only loses its ink. */
:root body .ag-ipcheck-run:disabled:not(#ag):not(#ag-busy) { opacity: 1 !important; border-style: solid; background: var(--ag-paper) !important; color: var(--ag-ink) !important; }
:root body .ag-ipcheck :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
:root body .ag-ipcheck-poster > :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { position: relative; margin-top: var(--ag-space-04); }
:root body .ag-ipcheck-answer .ag-ipcheck-error:not(#ag) { padding: var(--ag-space-04) var(--ag-space-05) var(--ag-space-04); text-align: center; }
.ag-ipcheck-spinner { position: absolute; right: calc(100% + 1ch); }
:root body .ag-ipcheck :deep(.ag-ipcheck-lead:not(#ag)), :root body .ag-ipcheck :is(.ag-ipcheck-hint, .ag-ipcheck-caption, .ag-ipcheck-note):not(#ag) { color: var(--muted) !important; }
:root body .ag-ipcheck-error:not(#ag) { color: var(--term-hit) !important; }

/* ---- the answer */
.ag-ipcheck-answer { flex: 1; width: 100%; max-width: calc(960px + 2 * var(--ag-margin)); margin-inline: auto; padding: var(--ag-margin); }
:root body .ag-ipcheck-title:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-05); min-height: var(--ag-band); font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); text-align: center; }
.ag-ipcheck-title::before, .ag-ipcheck-title::after { content: ''; flex: none; width: 8px; height: 8px; background: var(--ag-zone); }
.ag-ipcheck-caption, .ag-ipcheck-note { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-ipcheck-note { text-wrap: balance; }
/* The grade and the scale are twins of one width; the score between them is on the axis. */
.ag-ipcheck-figure { display: grid; grid-template-columns: 48px auto 48px; align-items: center; justify-items: center; gap: var(--ag-space-05); }
:root body .ag-ipcheck-figure > [data-testid='ip-check-score']:not(#ag) { font-size: var(--ag-type-display); font-weight: 600; line-height: var(--ag-lead-display); font-variant-numeric: tabular-nums; }
.ag-ipcheck-grade { display: grid; place-items: center; width: 32px; height: 32px; border: 1px solid var(--ag-ink); font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
:root body .ag-ipcheck-figure > small:not(#ag) { font-size: var(--ag-type-body); color: var(--muted) !important; }
.ag-ipcheck-meter { position: relative; height: 12px; border: 1px solid var(--ag-rule); }
.ag-ipcheck-meter > span { position: absolute; inset: 0 auto 0 0; background: var(--ag-good); }
.ag-ipcheck-meter[data-verdict='caution'] > span { background: var(--ag-warn); }
.ag-ipcheck-meter[data-verdict='risky'] > span { background: var(--ag-crit); }
.ag-ipcheck-meter[data-verdict='unverified'] > span { background: repeating-linear-gradient(135deg, var(--ag-warn) 0 2px, transparent 2px 6px); }
.ag-ipcheck-verdict { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); }
/* The line keeps its place while the route is on its way. */
.ag-ipcheck-todo { min-height: var(--ag-lead-body); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.ag-ipcheck-todo > a { text-decoration: underline; text-underline-offset: 4px; }
/* The state's form is drawn on a grid of 18. */
.ag-ipcheck-verdict > :deep(.ag-signal) { flex: none; width: 18px; height: 18px; }
/* ---- the route: the earth, and under it one room for each city it is seen from */
.ag-ipcheck-route { background: var(--ag-paper); }
:root body :is(.ag-ipcheck-route, .ag-ipcheck-group) > h2:not(#ag) { margin: 0; padding: var(--ag-space-06) var(--ag-space-05) var(--ag-space-05); border: 0 !important; font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); text-align: center; text-wrap: balance; }
:root body .ag-ipcheck-group > h2:focus:not(#ag) { outline: none; }
.ag-ipcheck-earth { display: block; width: 100%; height: 480px; }
.ag-ipcheck-traces { margin: 0; padding: 0; list-style: none; }
/* Four networks have their place from the start, so the answer moves nothing. */
.ag-ipcheck-traces > li { min-height: calc(var(--ag-space-06) * 2 + var(--ag-lead-subtitle) + var(--ag-space-05) + 4 * var(--ag-space-06)); padding: var(--ag-space-06); }
:root body .ag-ipcheck-traces h3:not(#ag) { margin: 0 0 var(--ag-space-05); font-size: var(--ag-type-subtitle); font-weight: 600; line-height: var(--ag-lead-subtitle); text-align: center; }
.ag-ipcheck-traces ol { margin: 0; padding: 0; list-style: none; }
.ag-ipcheck-traces ol > li { display: grid; grid-template-columns: 9ch minmax(0, 1fr); gap: var(--ag-space-04); align-items: center; min-height: var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.ag-ipcheck-traces ol > li > :last-child { overflow: hidden; text-align: right; text-overflow: ellipsis; white-space: nowrap; color: var(--muted) !important; }
:root body .ag-ipcheck-traces ol > .ag-ipcheck-home > span:not(#ag) { color: var(--term-ok) !important; font-weight: 600; }
.ag-ipcheck-traces ol > .ag-ipcheck-wait { height: var(--ag-space-06); background: linear-gradient(var(--ag-wall), var(--ag-wall)) center / 100% 1px no-repeat; }
:root body .ag-ipcheck-lost:not(#ag) { padding: var(--ag-space-06); border-top: 1px solid var(--ag-wall) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; }

/* The names of a row stand on one line, and so do the first words under them, whether a value needs one line or two. */
:root body .ag-ipcheck-facts dd:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); overflow-wrap: anywhere; text-wrap: balance; }
.ag-ipcheck-group { background: var(--ag-paper); }
.ag-ipcheck-groups > :last-child:nth-child(odd) { grid-column: 1 / -1; }
@media (min-width: 768px) { .ag-ipcheck-groups > :last-child:nth-child(odd) > ol { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); } }
.ag-ipcheck-group > ol { margin: 0; padding: 0 0 var(--ag-space-05); list-style: none; }
/* Every line has the height of two, so the lines of twin rooms stand level whatever they have to say. */
.ag-ipcheck-line { display: grid; grid-template-columns: 5ch minmax(0, 1fr) auto; gap: var(--ag-space-04); align-items: center; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-06); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); animation: ag-ipcheck-in 160ms steps(2, end) both; }
.ag-ipcheck-later { visibility: hidden; animation: none; }
@keyframes ag-ipcheck-in { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0); } }
.ag-ipcheck-tag { font-weight: 600; }
.ag-ipcheck-label { min-width: 0; overflow-wrap: anywhere; }
.ag-ipcheck-detail { display: block; color: var(--muted) !important; }
.ag-ipcheck-state { text-align: right; }
.ag-ipcheck-line[data-state='hit'] > :is(.ag-ipcheck-tag, .ag-ipcheck-state) { color: var(--term-hit) !important; }
.ag-ipcheck-line:is([data-state='mismatch'], [data-state='unverified']) > :is(.ag-ipcheck-tag, .ag-ipcheck-state) { color: var(--term-warn) !important; }
.ag-ipcheck-line:is([data-state='clear'], [data-state='match']) > .ag-ipcheck-tag { color: var(--term-ok) !important; }
.ag-ipcheck-line:is([data-state='na'], [data-state='info'], [data-state='pending']) > .ag-ipcheck-tag, .ag-ipcheck-state { color: var(--muted) !important; }

/* What can be done: one sentence a mark, on the axis like the verdict it answers. */
.ag-ipcheck-advice { display: grid; gap: var(--ag-space-05); margin: 0; padding: 0 var(--ag-space-06) var(--ag-space-06); list-style: none; text-align: center; }
.ag-ipcheck-advice > li { max-width: 72ch; margin-inline: auto; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-wrap: balance; }
.ag-ipcheck-advice a { display: inline-block; min-height: var(--ag-space-06); margin: 0 var(--ag-space-03); text-decoration: underline; text-underline-offset: 4px; }

/* ---- the promise, and what stands behind it: two bands across the page */
/* Where a screen is too low for all of it, the poster stays under the bar and the lines below it come up over its foot. */
.ag-ipcheck-poster[data-frozen] { position: sticky; top: 65px; }
@media (max-width: 767px) { .ag-ipcheck-poster[data-frozen] { top: 57px; } }
.ag-ipcheck-notice { position: relative; z-index: 1; background: var(--ag-paper); }
.ag-ipcheck-notice { display: grid; border-top: 1px solid var(--ag-wall) !important; text-align: center; }
@media (min-width: 640px) { .ag-ipcheck-notice { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); } }
.ag-ipcheck-promise { padding: var(--ag-space-04) var(--ag-margin); }
.ag-ipcheck-promise :deep(.ag-sentence) { display: inline; }
@media (max-width: 639px) { .ag-ipcheck-promise :deep(.ag-sentence + .ag-sentence) { display: block; } }
.ag-ipcheck-privacy { border-top: 1px solid var(--ag-wall) !important; }
@media (min-width: 768px) { :root body .ag-ipcheck-ways > summary:not(#ag):not(#ag):not(#ag) { display: none; } }
.ag-ipcheck-ways { border-top: 1px solid var(--ag-wall) !important; }
:root body :is(.ag-ipcheck-privacy, .ag-ipcheck-ways) > summary:not(#ag):not(#ag) { display: grid; place-items: center; min-height: var(--ag-band); padding: 0 var(--ag-margin); list-style: none; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-decoration: underline; text-underline-offset: 4px; cursor: pointer; }
:root body :is(.ag-ipcheck-privacy, .ag-ipcheck-ways) > summary:not(#ag)::before, .ag-ipcheck-privacy > summary::-webkit-details-marker, .ag-ipcheck-ways > summary::-webkit-details-marker { content: none; display: none; }
:root body :is(.ag-ipcheck-privacy, .ag-ipcheck-ways) > summary:focus-visible:not(#ag) { outline-offset: -5px; }
.ag-ipcheck-privacy > ul { display: grid; gap: var(--ag-space-03); max-width: 72ch; margin: 0 auto; padding: var(--ag-space-02) var(--ag-margin) var(--ag-space-06); list-style: none; }
.ag-ipcheck-privacy li { text-wrap: balance; }
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .ag-ipcheck .ag-ipcheck-note:not(#ag), :root:lang(zh) body .ag-ipcheck .ag-ipcheck-advice li:not(#ag), :root:lang(zh) body .ag-ipcheck .ag-ipcheck-privacy li:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }

@media (max-width: 1023px) { .ag-ipcheck-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) {
  .ag-ipcheck-poster { padding-block: var(--ag-space-06); }
  .ag-ipcheck-poster :deep(.ag-ipcheck-globe) { height: clamp(160px, 100dvh - 580px, 320px); }
  :root body .ag-ipcheck-poster > :deep(h1:not(#ag)) { font-size: var(--ag-type-hero); line-height: var(--ag-lead-hero); }
  :root body .ag-ipcheck-run:not(#ag) { width: 100%; }
  .ag-ipcheck-earth { height: 280px; }
  .ag-ipcheck-traces { border-top: 1px solid var(--ag-wall) !important; }
  .ag-ipcheck-traces > li { min-height: calc(var(--ag-space-05) * 3 + var(--ag-lead-subtitle) + 4 * var(--ag-space-06)); padding: var(--ag-space-05); }
  .ag-ipcheck-line { gap: var(--ag-space-03); padding-inline: var(--ag-space-05); }
  /* One under the other each reading has the whole line, so none needs a second one kept for it. */
  .ag-ipcheck-facts { grid-template-columns: minmax(0, 1fr); }
  /* The line under the button keeps two lines, so a longer answer moves nothing. */
  :root body .ag-ipcheck-poster > :is(.ag-ipcheck-hint, .ag-ipcheck-error):not(#ag) { min-height: 40px; }
}
/* A phone with its browser's bars leaves about 660px: the earth stays, smaller, and the promise is one short scroll away. */
@media (max-width: 767px) and (max-height: 760px) { .ag-ipcheck-poster :deep(.ag-ipcheck-globe) { height: 200px; } .ag-ipcheck-poster { padding-block: var(--ag-space-05); } }
@media (max-height: 520px) { .ag-ipcheck-poster :deep(.ag-ipcheck-globe) { display: none; } }
@media (prefers-reduced-motion: reduce) { .ag-ipcheck-cursor, .ag-ipcheck-line { animation: none; } }
</style>
