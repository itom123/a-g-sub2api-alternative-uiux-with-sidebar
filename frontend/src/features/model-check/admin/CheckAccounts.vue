<template>
  <!-- Only administrators: the same fingerprint for every single account. One account can answer with another model while
       the others are fine, and the gateway's choice hides it from the weekly test. -->
  <div ref="root" data-testid="model-check-accounts">
    <EmptyState v-if="failed" role="alert" :title="copy.accountsFailed" retry @retry="load" />
    <CheckWaiting v-else-if="!view" accounts />
    <EmptyState v-else-if="!view.accounts.length" :title="copy.accountsEmpty" />
    <div v-else class="ag-sections">
    <div class="ins check">
      <div v-if="platforms.length > 1" class="check-segment" role="tablist" :aria-label="copy.provider" @keydown="navigateOptions">
        <button v-for="name in platforms" :key="name" type="button" role="tab" :aria-selected="name === platform" :tabindex="name === platform ? 0 : -1" @click="platform = name">{{ TITLES[name] ?? platformLabel(name) }}</button>
      </div>
      <p class="check-say check-part" data-strong data-testid="model-check-share">{{ headline }}</p>
      <div class="check-accounts check-part" role="tablist" :aria-label="words.accounts" :style="{ '--n': columns, '--last': list.length % columns ? columns - list.length % columns + 1 : 1 }" @keydown="navigateOptions" @pointerleave="peek = null">
        <button v-for="(room, place) in rooms" :key="room.id" type="button" role="tab" :aria-selected="place === group" :tabindex="place === group ? 0 : -1" :aria-label="`${room.name}: ${room.said}`" :data-lit="near(place) || undefined" @pointerenter="$event.pointerType === 'mouse' && (peek = { group: place })" @click="group = place; peek = null">
          <b>{{ room.name }}</b><strong>{{ room.figure }}</strong>
          <span class="check-lamps" aria-hidden="true"><i v-for="lamp in room.lamps" :key="lamp.model" class="ins-lamp" :data-state="lamp.look" :data-dim="dim(place, lamp.model) || undefined" /></span>
          <small>{{ room.note }}</small>
        </button>
      </div>
      <CheckBoard v-model:group="group" v-model:model="model" v-model:peek="peek" class="check-part" :lines="lines" :models="models" :groups="list.length" :also="also" :left="when" :about="about" />
      <div class="check-foot check-part"><button type="button" class="btn btn-secondary" :aria-disabled="account.stage === 'testing' || starting || undefined" data-testid="model-check-retest" @click="retest">{{ account.stage === 'testing' ? `${account.name} · ${copy.stages.testing}` : fill(account.asked ? copy.leave : copy.retest, { name: account.name }) }}</button><small aria-live="polite" data-testid="model-check-next">{{ account.stage === 'waiting' ? copy.waitingFor : account.stage ? copy.stages[account.stage] : rhythm(account) }}</small></div>
      <CheckWeeks :tests="past" :shown="tested?.id ?? 0" :title="`${account.name} · ${fill(copy.past, { n: 12 })}`" @choose="choose" />
      <p class="ins-foot check-about">{{ copy.accountsAbout }}</p>
    </div>
    <CheckSchedule :view="view" @changed="load" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getModelCheckAccounts, getModelCheckAccountTest, leaveModelCheckAccounts, runModelCheckAccounts, type ModelCheckAccount, type ModelCheckAccountsView, type ModelCheckAccountTest } from '@/api/admin/modelCheck'
import EmptyState from '@/components/common/EmptyState.vue'
import { useAppStore } from '@/stores/app'
import { formatDateTimeToMinute as moment } from '@/utils/format'
import { navigateOptions } from '@/utils/optionNavigation'
import { platformLabel } from '@/utils/platformColors'
import { lineKey, ofAccount, summary, type Line, type Look, type Peek } from '../board'
import CheckBoard from '../CheckBoard.vue'
import CheckWaiting from '../CheckWaiting.vue'
import CheckWeeks from '../CheckWeeks.vue'
import { fill, useCopy } from '../messages'
import { percent } from '../shape'
import CheckSchedule from './CheckSchedule.vue'
import { useAdminCopy } from './messages'

/** The account that a warning led to. */
const props = defineProps<{ first?: number }>()

/** The product that the accounts belong to, as customers know it. */
const TITLES: Record<string, string> = { openai: 'ChatGPT', anthropic: 'Claude', deepseek: 'DeepSeek' }
/** More accounts than this stand in two rows or more. */
const IN_A_ROW = 6
const copy = useAdminCopy()
const words = useCopy()
const app = useAppStore()
const view = shallowRef<ModelCheckAccountsView | null>(null)
const failed = ref(false)
const starting = ref(false)
const platform = ref('')
/** The chosen account by its number, so that it stays chosen when another one leaves the list. */
const chosen = ref(props.first ?? 0)
const model = ref('')
const peek = ref<Peek>(null)

/** While a test runs the page is read again, so that the result appears by itself. */
let timer: ReturnType<typeof setTimeout> | undefined
let left = false
function again(wait: number) { clearTimeout(timer); if (!left) timer = setTimeout(load, wait) }
async function load() {
  clearTimeout(timer)
  try {
    const answer = await getModelCheckAccounts()
    peek.value = null
    view.value = answer
    failed.value = false
    if (!platforms.value.includes(platform.value)) platform.value = answer.accounts.find(one => one.id === chosen.value)?.platform ?? platforms.value[0] ?? ''
    if (answer.busy) again(10_000)
    else if (answer.accounts.some(one => one.stage)) again(60_000)
  } catch { failed.value = !view.value; if (view.value) again(30_000) }
}
onMounted(load)
onBeforeUnmount(() => { left = true; clearTimeout(timer) })

const ORDER = Object.keys(TITLES)
const platforms = computed(() => [...new Set((view.value?.accounts ?? []).map(account => account.platform))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)))
const list = computed(() => (view.value?.accounts ?? []).filter(account => account.platform === platform.value))
const group = computed({ get: () => Math.max(0, list.value.findIndex(one => one.id === chosen.value)), set: place => { chosen.value = list.value[place]?.id ?? 0 } })
const account = computed(() => list.value[group.value]!)
const models = computed(() => [...new Set(list.value.flatMap(one => one.models.map(entry => entry.name)))])
const columns = computed(() => list.value.length <= IN_A_ROW ? list.value.length : Math.ceil(list.value.length / Math.ceil(list.value.length / IN_A_ROW)))
watch(platform, () => { if (!list.value.some(one => one.id === chosen.value)) chosen.value = 0; peek.value = null })
watch(models, () => { if (!models.value.includes(model.value)) model.value = models.value[0] ?? '' }, { immediate: true })

/* ----- An earlier test of the chosen account. Its numbers are read when it is chosen. */
const older = shallowRef<{ account: number; test: ModelCheckAccountTest; shapes: Record<string, number[]> } | null>(null)
const testOf = (one: ModelCheckAccount) => older.value?.account === one.id ? older.value.test : one.tests[0]
const tested = computed(() => testOf(account.value))
let wanted = 0
async function choose(id: number) {
  const one = account.value
  wanted = id
  if (id === one.tests[0]?.id) { older.value = null; return }
  try { const answer = await getModelCheckAccountTest(id); if (id === wanted) older.value = { account: one.id, ...answer } } catch { if (id === wanted) app.showError(copy.value.accountsFailed) }
}
watch(() => account.value?.id, () => { wanted = 0; older.value = null })

const linesOf = (testOf: (one: ModelCheckAccount) => ModelCheckAccountTest | undefined) => list.value.flatMap((one, place) => (testOf(one)?.results ?? []).filter(result => models.value.includes(result.model)).map<Line>(result => ({
  key: lineKey(place, result.model), group: place, who: one.name,
  cell: ofAccount(result, older.value?.account === one.id ? older.value.shapes : view.value!.shapes, one.models.find(entry => entry.name === result.model)?.requests ?? 0),
})))
/** The board shows the test that was chosen; the headline and the accounts always speak of the newest ones. */
const lines = computed(() => linesOf(testOf))
const newest = computed(() => linesOf(one => one.tests[0]))
const also = computed(() => [...new Set(list.value.flatMap(one => one.tests.flatMap(test => test.results.filter(result => result.look === 'other').map(result => result.closest ?? ''))).filter(Boolean))])
const when = (place: number) => { const test = list.value[place] && testOf(list.value[place]!); return test ? moment(new Date(test.at)) : '' }
const headline = computed(() => {
  const { strange, unclear, known, share } = summary(newest.value, list.value.reduce((sum, one) => sum + one.models.reduce((part, entry) => part + entry.requests, 0), 0))
  if (!known) return copy.value.shareOpen
  if (strange) return share ? fill(copy.value.share, { share: percent(share) }) : fill(copy.value.shareQuiet, { n: strange })
  return unclear ? fill(copy.value.shareUnclear, { n: unclear }) : copy.value.shareNone
})
const LOOKS = { same: 'ok', other: 'issue', unclear: 'none' } as const
const past = computed(() => account.value.tests.map(test => ({ id: test.id, date: new Date(test.at), looks: test.results.map<Look>(result => LOOKS[result.look]) })))

/* ----- The accounts */
const rooms = computed(() => list.value.map((one, place) => {
  const mine = newest.value.filter(line => line.group === place), good = mine.filter(line => line.cell.look === 'ok').length
  return {
    id: one.id, name: one.name, figure: mine.length ? `${good}/${mine.length}` : '–', lamps: models.value.map(name => ({ model: name, look: mine.find(line => line.cell.model === name)?.cell.look ?? 'none' })),
    said: mine.length ? fill(copy.value.matched, { k: good, n: mine.length }) : words.value.untested,
    note: [one.stage ? copy.value.stages[one.stage] : one.plan, one.serving ? '' : copy.value.noCustomers].filter(Boolean).join(' · '),
  }
}))
function about(place: number) {
  const one = list.value[place]
  if (!one) return { who: '', what: '', result: '', use: '' }
  const asked = one.models.reduce((sum, entry) => sum + entry.requests, 0)
  return { who: one.name, what: [one.plan, one.serving ? '' : copy.value.noCustomers].filter(Boolean).join(' · '), result: rooms.value[place]!.said, use: fill(words.value.requests, { n: asked.toLocaleString() }) }
}
/** Under a wire its account lights up, and only the lamp of its model stays. */
const near = (place: number) => Boolean(peek.value && ('group' in peek.value ? peek.value.group === place : 'line' in peek.value && peek.value.line.startsWith(`${place}/`)))
const dim = (place: number, name: string) => Boolean(peek.value && ('row' in peek.value ? models.value[peek.value.row] !== name : 'line' in peek.value && peek.value.line !== lineKey(place, name)))

/** How often the account is tested, and when next. */
const rhythm = (one: ModelCheckAccount) => !one.hours ? copy.value.modes.never : [
  one.hours === 1 ? copy.value.everyHour : one.hours % 24 ? fill(copy.value.everyHours, { n: one.hours }) : one.hours === 24 ? copy.value.everyDay : fill(copy.value.everyDays, { n: one.hours / 24 }), one.next_at ? fill(copy.value.upcoming, { time: moment(new Date(one.next_at)) }) : '',
].filter(Boolean).join(' · ')
async function retest() {
  const one = account.value
  if (one.stage === 'testing' || starting.value) return
  starting.value = true
  wanted = 0
  older.value = null
  try { await (one.asked ? leaveModelCheckAccounts : runModelCheckAccounts)([one.id]) } catch (error) {
    app.showError((error as { status?: number }).status === 400 ? copy.value.gone : copy.value.accountsFailed)
  } finally { starting.value = false; if (!left) await load() }
}
</script>
