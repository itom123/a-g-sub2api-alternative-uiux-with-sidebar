<template>
  <!-- Only administrators: the same fingerprint for every single account. One account can answer with another model while
       the others are fine, and the gateway's choice hides it from the weekly test. -->
  <div ref="root" data-testid="model-check-accounts">
    <EmptyState v-if="failed" role="alert" :title="copy.accountsFailed" retry @retry="load" />
    <CheckWaiting v-else-if="!view" accounts />
    <EmptyState v-else-if="!view.accounts.length" :title="copy.accountsEmpty" />
    <div v-else class="ins check">
      <div v-if="platforms.length > 1" class="check-segment" role="tablist" :aria-label="copy.provider" @keydown="navigateOptions">
        <button v-for="name in platforms" :key="name" type="button" role="tab" :aria-selected="name === platform" :tabindex="name === platform ? 0 : -1" @click="platform = name">{{ TITLES[name] ?? platformLabel(name) }}</button>
      </div>
      <p class="check-say check-part" data-strong data-testid="model-check-share">{{ share == null ? copy.shareOpen : share ? fill(copy.share, { share: percent(share) }) : copy.shareNone }}</p>
      <div class="check-accounts check-part" role="tablist" :aria-label="words.accounts" :style="{ '--n': columns, '--last': list.length % columns ? columns - list.length % columns + 1 : 1 }" @keydown="navigateOptions" @pointerleave="peek = null">
        <button v-for="(room, place) in rooms" :key="room.id" type="button" role="tab" :aria-selected="place === group" :tabindex="place === group ? 0 : -1" :aria-label="`${room.name}: ${room.said}`" :data-lit="near(place) || undefined" @pointerenter="$event.pointerType === 'mouse' && (peek = { group: place })" @click="group = place; peek = null">
          <b>{{ room.name }}</b><strong>{{ room.figure }}</strong>
          <span class="check-lamps" aria-hidden="true"><i v-for="lamp in room.lamps" :key="lamp.model" class="ins-lamp" :data-state="lamp.look" :data-dim="dim(place, lamp.model) || undefined" /></span>
          <small>{{ room.note }}</small>
        </button>
      </div>
      <CheckBoard v-model:group="group" v-model:model="model" v-model:peek="peek" class="check-part" :lines="lines" :models="models" :groups="list.length" :left="tested ? moment(new Date(tested.at)) : ''" :about="about" />
      <div class="check-foot check-part"><button type="button" class="btn btn-secondary" :disabled="view.busy || starting" data-testid="model-check-retest" @click="retest">{{ testing ? fill(copy.testing, { name: testing }) : fill(copy.retest, { name: account.name }) }}</button><small aria-live="polite">{{ view.busy && !testing ? copy.otherRun : copy.retestHint }}</small></div>
      <CheckWeeks :tests="past" :shown="tested?.id ?? 0" :title="`${account.name} · ${fill(copy.past, { n: 12 })}`" @choose="choose" />
      <p class="ins-foot check-about">{{ copy.accountsAbout }}</p>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { getModelCheckAccounts, getModelCheckAccountTest, runModelCheckAccount, type ModelCheckAccount, type ModelCheckAccountsView, type ModelCheckAccountTest } from '@/api/admin/modelCheck'
import EmptyState from '@/components/common/EmptyState.vue'
import { useAppStore } from '@/stores/app'
import { formatDateTimeToMinute as moment } from '@/utils/format'
import { navigateOptions } from '@/utils/optionNavigation'
import { platformLabel } from '@/utils/platformColors'
import { lineKey, ofAccount, strangeShare, type Line, type Look, type Peek } from '../board'
import CheckBoard from '../CheckBoard.vue'
import CheckWaiting from '../CheckWaiting.vue'
import CheckWeeks from '../CheckWeeks.vue'
import { fill, useCopy } from '../messages'
import { percent } from '../shape'
import { useAdminCopy } from './messages'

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
const group = ref(0)
const model = ref('')
const peek = ref<Peek>(null)

/** While a test runs the page is read again, so that the result appears by itself. */
let timer: ReturnType<typeof setTimeout> | undefined
async function load() {
  clearTimeout(timer)
  try {
    const answer = await getModelCheckAccounts()
    view.value = answer
    failed.value = false
    if (!platforms.value.includes(platform.value)) platform.value = platforms.value[0] ?? ''
    if (answer.busy) timer = setTimeout(load, 10_000)
  } catch { failed.value = !view.value; if (view.value) timer = setTimeout(load, 30_000) }
}
onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))

const ORDER = Object.keys(TITLES)
const platforms = computed(() => [...new Set((view.value?.accounts ?? []).map(account => account.platform))].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99)))
const list = computed(() => (view.value?.accounts ?? []).filter(account => account.platform === platform.value))
const account = computed(() => list.value[group.value] ?? list.value[0]!)
const models = computed(() => [...new Set(list.value.flatMap(one => one.models.map(entry => entry.name)))])
const columns = computed(() => list.value.length <= IN_A_ROW ? list.value.length : Math.ceil(list.value.length / Math.ceil(list.value.length / IN_A_ROW)))
watch(platform, () => { group.value = 0; peek.value = null })
watch([models, list], () => {
  if (!models.value.includes(model.value)) model.value = models.value[0] ?? ''
  if (group.value >= list.value.length) group.value = 0
}, { immediate: true })

/* ----- An earlier test of the chosen account. Its numbers are read when it is chosen. */
const older = shallowRef<{ account: number; test: ModelCheckAccountTest; shapes: Record<string, number[]> } | null>(null)
const testOf = (one: ModelCheckAccount) => older.value?.account === one.id ? older.value.test : one.tests[0]
const tested = computed(() => testOf(account.value))
async function choose(id: number) {
  const one = account.value
  if (id === one.tests[0]?.id) { older.value = null; return }
  try { const answer = await getModelCheckAccountTest(id); if (one.id === account.value.id) older.value = { account: one.id, ...answer } } catch { app.showError(copy.value.accountsFailed) }
}
watch(account, () => { older.value = null })

const lines = computed<Line[]>(() => list.value.flatMap((one, place) => (testOf(one)?.results ?? []).filter(result => models.value.includes(result.model)).map(result => ({
  key: lineKey(place, result.model), group: place, who: one.name,
  cell: ofAccount(result, older.value?.account === one.id ? older.value.shapes : view.value!.shapes, one.models.find(entry => entry.name === result.model)?.requests ?? 0),
}))))
const share = computed(() => strangeShare(lines.value))
const LOOKS = { same: 'ok', other: 'issue', unclear: 'none' } as const
const past = computed(() => account.value.tests.map(test => ({ id: test.id, date: new Date(test.at), looks: test.results.map<Look>(result => LOOKS[result.look]) })))

/* ----- The accounts */
const rooms = computed(() => list.value.map((one, place) => {
  const mine = lines.value.filter(line => line.group === place), known = mine.filter(line => line.cell.look !== 'none').length, good = mine.filter(line => line.cell.look === 'ok').length
  return {
    id: one.id, name: one.name, figure: mine.length ? `${good}/${mine.length}` : '–', lamps: models.value.map(name => ({ model: name, look: mine.find(line => line.cell.model === name)?.cell.look ?? 'none' })),
    said: known ? fill(copy.value.matched, { k: good, n: mine.length }) : words.value.untested,
    note: [view.value?.testing === one.id ? copy.value.testing.replace('{name}', '').trim() : one.plan, one.serving ? '' : copy.value.noCustomers].filter(Boolean).join(' · '),
  }
}))
function about(place: number) {
  const one = list.value[place]!, asked = one.models.reduce((sum, entry) => sum + entry.requests, 0)
  return { who: one.name, what: [one.plan, one.serving ? '' : copy.value.noCustomers].filter(Boolean).join(' · '), result: rooms.value[place]!.said, use: fill(words.value.requests, { n: asked.toLocaleString() }) }
}
/** Under a wire its account lights up, and only the lamp of its model stays. */
const near = (place: number) => Boolean(peek.value && ('group' in peek.value ? peek.value.group === place : 'line' in peek.value && peek.value.line.startsWith(`${place}/`)))
const dim = (place: number, name: string) => Boolean(peek.value && ('row' in peek.value ? models.value[peek.value.row] !== name : 'line' in peek.value && peek.value.line !== lineKey(place, name)))

const testing = computed(() => view.value?.accounts.find(one => one.id === view.value?.testing)?.name ?? '')
async function retest() {
  starting.value = true
  try { await runModelCheckAccount(account.value.id) } catch (error) {
    const status = (error as { status?: number }).status
    app.showError(status === 400 ? copy.value.noRoom : status === 409 ? copy.value.otherRun : copy.value.accountsFailed)
  } finally { starting.value = false; await load() }
}
</script>
