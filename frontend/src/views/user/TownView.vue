<template>
  <AppLayout>
    <!-- Usage Town (用量小镇; owner, 5 December; design: ag-system.css §21). The customer's own town, grown
         by the town engine from what they spend, and the region it shares with every other AG customer.
         Identity: the customer sees their town as theirs (the solid seal, 你); every other town is a
         generated name and an outlined seal, with no account data, amounts or times finer than a day.
         Watch only: the town's official runs it; the page refreshes itself every minute. -->
    <div class="ag-town-page" data-testid="town-page">
      <section v-if="!town && error" class="card account-card ag-town-message" role="alert" data-testid="town-load-failed">
        <p>{{ t('town.page.loadFailed') }}</p>
        <button type="button" class="btn btn-secondary" @click="refresh()">{{ t('town.page.retry') }}</button>
      </section>
      <section v-else-if="!town" class="card account-card ag-town-message" role="status" data-testid="town-loading">
        <p>{{ t('town.page.drawing') }}</p>
      </section>
      <section v-else-if="!town.enabled" class="card account-card" data-testid="town-disabled">
        <EmptyState shape="plot" :title="t('town.page.disabled')" />
      </section>
      <template v-else>
        <header class="card account-card ag-town-head" data-testid="town-head">
          <TownSeal :name="town.name || '·'" :tier="tierIndex" mine :condition="condition" :size="50" decorative />
          <div class="ag-town-identity">
            <p class="account-caption">{{ t('town.page.yours') }}</p>
            <h2 class="ag-town-name" data-testid="town-name">{{ town.name || t('town.card.founding') }}</h2>
            <p v-if="town.tier" class="ag-town-rank">{{ rankLine }}</p>
          </div>
          <span class="ag-town-state" :data-tone="stateTone" data-testid="town-state">
            <Icon v-if="stateIcon" :name="stateIcon" size="sm" aria-hidden="true" />{{ t(`town.status.${condition}`) }}
          </span>
          <div class="ag-town-actions">
            <RefreshButton :loading="loading" :countdown="countdown" :interval="interval" :paused="hidden" data-testid="town-refresh" @refresh="refresh()" />
            <!-- 施工 (stage 4): the player's own building, from a palette under the stage. -->
            <button v-if="town.ready" type="button" class="btn btn-secondary" :aria-pressed="building" :disabled="!viewerReady" data-testid="town-build-toggle" @click="toggleBuild">
              <Icon name="plus" size="sm" aria-hidden="true" />{{ building ? t('town.build.close') : t('town.build.open') }}
            </button>
            <button type="button" class="btn btn-secondary" :disabled="!viewerReady || exporting" data-testid="town-export" @click="exportPicture">
              <Icon name="download" size="sm" aria-hidden="true" />{{ exporting ? t('town.page.exporting') : t('town.page.export') }}
            </button>
          </div>
        </header>

        <div class="ag-town-row">
          <section class="card ag-town-stage-card" data-testid="town-stage">
            <TownViewer v-if="save" ref="viewer" :save="save" :locale="locale" :weather="town.weather?.today ?? null" :journeys="town.journeys ?? null" :label="t('town.page.viewerLabel', { name: town.name })" @ready="onViewerReady" @error="viewerReady = false" @inspect="inspection = $event" @edit="(edit) => send({ edit })" />
            <TownBuild v-if="building && viewerReady" ref="buildPanel" :palette="palette" :quota="town.growth?.quota ?? null" :status="orderStatus" @tool="(tool) => viewer?.setTool(tool)" @close="building = false" />
            <!-- What the visitor tapped: a building or home read for people (owner, 7 December). Read only. -->
            <TownInspector v-if="inspection" :inspection="inspection" :seat="t(`town.seats.${Math.max(0, Math.min(3, tierIndex))}`)" :locale="locale" :quota="inspectedQuota" :orderable="viewerReady && town.ready" :busy="ordering" @order="send" @close="closeInspector" />
            <!-- Only while there is no town to draw yet: a `v-else` here bound to the inspector and kept this placeholder
                 beside the live viewer whenever nothing was picked. -->
            <div v-if="!save" class="ag-town-stage" data-state="founding">
              <EmptyState shape="plot" :title="town.ready ? t('town.page.drawing') : t('town.page.founding')" />
            </div>
            <footer class="ag-town-stage-foot">
              <p class="ag-town-note">{{ t('town.renewal.era') }} · {{ t('town.renewal.title') }}<template v-if="viewerReady"> · {{ t('town.inspect.hint') }}</template></p>
              <dl v-if="town.summary" class="ag-town-stats" data-testid="town-stats">
                <div v-for="stat in stats" :key="stat.key" :data-stat="stat.key"><dt>{{ stat.label }}</dt><dd>{{ stat.value }}</dd></div>
              </dl>
              <!-- The region's weather, as a village blackboard would chalk it; a drought, flooding or a typhoon gets a
                   warning chip with its icon and word. -->
              <p v-if="weatherLine" class="ag-town-weather" data-testid="town-weather">
                <span>{{ weatherLine }}</span>
                <span v-for="spell in spells" :key="spell" class="ag-town-spell" data-tone="warn"><Icon name="exclamationTriangle" size="sm" aria-hidden="true" />{{ t(`town.weather.spells.${spell}`) }}</span>
              </p>
              <p class="ag-town-note" data-testid="town-weather-impact">{{ t('town.renewal.weather') }} {{ weatherEffect }} <template v-if="town.growth">{{ t('town.renewal.protection', { percent: Math.round(town.growth.protection * 100) }) }}</template></p>
              <p class="ag-town-note">
                {{ t('town.page.watchOnly', { official: officialLabel }) }}<template v-if="town.updatedAt"> · {{ t('town.page.updatedAt', { time: when(town.updatedAt) }) }}</template>
              </p>
              <p v-if="town.catchingUp && town.ready" class="ag-town-note" role="status">{{ t('town.page.catchingUp') }}</p>
            </footer>
          </section>

          <div class="ag-town-legend">
            <!-- Growth (owner, 5 December): the one idea a customer needs is that using AG grows the town. It comes
                 first; every number is in the town's own unit (never yuan) and sits under it. -->
            <section class="card account-card ag-town-fact ag-town-growth" data-testid="town-ladder">
              <p class="account-caption">{{ t('town.growth.title') }}</p>
              <p class="ag-town-message" data-testid="town-message">{{ t('town.growth.message') }}</p>
              <p class="ag-town-line" data-testid="town-points">
                {{ t('town.growth.points', { amount: pointsText(town.points, locale), unit }) }} · {{ town.pointsToday > 0 ? t('town.growth.today', { amount: pointsText(town.pointsToday, locale) }) : t('town.growth.todayNone') }}
              </p>
              <OpsMeter size="sm" :value="progressPercent" :scale="ladderScale" :label="t('town.ladder.progress')" :value-text="`${progressPercent}%`" />
              <p class="ag-town-line">{{ town.next ? t('town.ladder.next', { amount: pointsText(toNext, locale), unit, tier: wordsIn(town.next.settlement, locale) }) : t('town.ladder.top') }}</p>
              <p class="ag-town-note">{{ t('town.growth.explain', { unit }) }}</p>
              <div v-if="town.growth" class="ag-town-build-ledger" data-testid="town-build-ledger">
                <!-- Households, core and districts (ag-town-18): past the city the districts hold what the island cannot. -->
                <template v-if="town.growth.metro && town.growth.metro.districts > 0">
                  <p data-testid="town-households">{{ t('town.renewal.households', { total: town.growth.metro.households, core: town.growth.metro.core, districts: town.growth.metro.districts }) }}</p>
                  <!-- The core still going up: its homes standing against those earned (not counted as households yet). -->
                  <p v-if="(town.growth.metro.earnedCore ?? 0) > town.growth.metro.core" data-testid="town-core-building">{{ t('town.renewal.coreBuilding', { built: town.growth.metro.core, earned: town.growth.metro.earnedCore }) }}</p>
                  <p>{{ t('town.renewal.districtsLine', { count: town.growth.metro.list.length, storeys: Math.max(...town.growth.metro.list.map((d) => d.storeys)) }) }}</p>
                  <p class="ag-town-note">{{ t('town.renewal.householdsEarned', { earned: town.growth.earnedHouseholds ?? town.growth.metro.households }) }}</p>
                </template>
                <p v-else>{{ t('town.renewal.homes', { built: town.growth.builtHomes, earned: town.growth.earnedHomes }) }}</p>
                <p v-if="town.growth.pendingHomes > 0">{{ t('town.renewal.pending', { count: town.growth.pendingHomes }) }}</p>
                <template v-if="town.growth.quota">
                  <!-- 编制 (owner, 8 December): every limit shown is one the engine keeps. -->
                  <p data-testid="town-quota-industry">{{ t('town.renewal.quotaIndustry', { level: town.growth.quota.ratings.industry.level, heavy: town.growth.quota.ratings.industry.heavy, cap: town.growth.quota.ratings.industry.heavyCap }) }}</p>
                  <p>{{ t('town.renewal.quotaRatings', { power: town.growth.quota.ratings.power.level, water: town.growth.quota.ratings.waterworks.level, farms: town.growth.quota.ratings.waterworks.farms }) }}</p>
                  <p data-testid="town-quota-sectors">{{ t('town.renewal.quotaSectors', quotaSectors) }}</p>
                  <p class="ag-town-note">{{ t('town.renewal.quotaNote') }}</p>
                </template>
                <p v-else>{{ t('town.renewal.infrastructure', { water: town.growth.waterworks, power: town.growth.power, industry: town.growth.industry }) }}</p>
                <p v-if="town.growth.upgradesPending">{{ t('town.prosperity.upgrading') }}</p>
              </div>
              <TownProsperity v-if="town.prosperity" :value="town.prosperity" :locale="locale" />
            </section>
            <TownLand v-if="town.land" :land="town.land" :journeys="town.journeys ?? null" @replay="(id, part) => viewer?.replay(id, part)" />
            <!-- 谁来管 (stage 4): who runs each part of the town, the policy line, the trade line, and the orders sent. -->
            <TownControl v-if="town.ready" :control="control" :official-line="policyLine?.id ?? null" :orders="orders" :trade="tradeLine" :stores="storeGoods" :busy="ordering" @order="send" />
            <!-- 运动 (stage 5): the campaign over the town, what waits for an answer, the 牛棚 and the town's losses. -->
            <TownCampaign v-if="town.ready && ideology" :ideology="ideology" :manual="control?.switches?.events === 'manual'" :official="officialLabel"
              :fund="town.provisions.treasury ?? 0" :orders="orders" :busy="ordering" @order="send" />
            <section class="card account-card ag-town-fact" data-testid="town-provisions" :data-tone="granaryTone">
              <p class="account-caption">{{ t('town.provisions.title') }}</p>
              <template v-if="used">
                <p class="ag-town-figure">{{ granaryFigure }}</p>
                <OpsMeter size="sm" :value="granaryPercent" :tone="granaryTone" :ticks="[granaryWeek]" :scale="granaryScale" :label="t('town.provisions.title')" :value-text="granaryFigure" />
                <p v-if="storeLine" class="ag-town-line" data-testid="town-store">{{ storeLine }}</p>
              </template>
              <p v-else class="ag-town-line">{{ t('town.provisions.never') }}</p>
              <p class="ag-town-note">{{ t('town.provisions.explain') }}</p>
            </section>
            <section v-if="used && vitalityPercent !== null" class="card account-card ag-town-fact" data-testid="town-vitality" :data-tone="vitalityToneNow">
              <p class="account-caption">{{ t('town.vitality.title') }}</p>
              <p class="ag-town-figure">{{ vitalityPercent }}%</p>
              <OpsMeter size="sm" :value="vitalityPercent" :tone="vitalityToneNow" :ticks="[40, 85]" :scale="vitalityScale" :label="t('town.vitality.title')" :value-text="`${vitalityPercent}%`" />
              <p v-if="sustainLine" class="ag-town-line" :data-tone="sustainToneNow" data-testid="town-sustain">
                <Icon v-if="sustainToneNow === 'warn'" name="exclamationTriangle" size="sm" aria-hidden="true" />{{ sustainLine }}
              </p>
              <p class="ag-town-note">{{ t('town.vitality.explain') }}</p>
            </section>
            <!-- No 金库: the owner dropped it (5 December); balance and top-ups live on 用量与余额, and the town shows no money.
                 In its place, 公积金: the public fund the official spends at its huddles (碰头会), in 工分. -->
            <section v-if="used && town.provisions.treasury !== undefined" class="card account-card ag-town-fact" data-testid="town-fund">
              <p class="account-caption">{{ t('town.fund.title') }}</p>
              <p class="ag-town-figure">{{ t('town.fund.amount', { amount: pointsAmount(town.provisions.treasury), unit }) }}</p>
              <p class="ag-town-line">{{ t('town.fund.spent', { amount: pointsAmount(town.provisions.spent30 ?? 0), unit }) }}</p>
              <p class="ag-town-line" data-testid="town-last-huddle">{{ lastHuddle ? t('town.fund.lastHuddle', { when: when(lastHuddle.at), count: lastHuddle.done }) : t('town.fund.noHuddle') }}</p>
              <p class="ag-town-note">{{ t('town.fund.explain', { unit, official: officialName }) }}</p>
            </section>
          </div>
        </div>

        <!-- The whole town's figures and the customer's own hand with the neighbours (owner, 7 December: interaction and
             the town's figures, in the period's terms). -->
        <div class="ag-town-row">
          <TownLedger :ledger="ledger" :policy="policyLine" :locale="locale" :settled-at="town.settledAt" />
          <TownDealings ref="dealingsPanel" @changed="refresh()" />
        </div>

        <div class="ag-town-row">
          <section class="card account-card ag-town-lists">
            <section data-testid="town-news">
              <h3 class="account-section-title">{{ t('town.region.news') }}</h3>
              <p v-if="neighbourList.length" class="ag-town-neighbours" data-testid="town-neighbours">
                <span class="account-caption">{{ t('town.relation.neighbours') }}</span>
                <span v-for="n in neighbourList" :key="n.id" :data-level="n.level">{{ n.name }} <em>{{ n.word }}</em></span>
              </p>
              <ol v-if="news.length" class="ag-town-log">
                <li v-for="(item, index) in news" :key="`news-${index}`" :data-mine="item.mine ? 'true' : undefined">
                  <time :datetime="item.at">{{ item.when }}</time>
                  <span><template v-for="(part, p) in item.parts" :key="p"><strong v-if="part.mine" class="ag-town-mine">{{ part.text }}</strong><template v-else>{{ part.text }}</template></template></span>
                </li>
              </ol>
              <p v-else class="ag-town-note">{{ t('town.region.noNews') }}</p>
            </section>
            <section data-testid="town-journal">
              <h3 class="account-section-title">{{ t('town.journal.title') }}</h3>
              <ol v-if="journal.length" class="ag-town-log">
                <li v-for="(line, index) in journal" :key="`journal-${index}`"><time :datetime="line.at">{{ line.when }}</time><span>{{ line.text }}</span></li>
              </ol>
              <p v-else class="ag-town-note">{{ t('town.journal.empty') }}</p>
            </section>
          </section>

          <section class="card account-card ag-town-region" data-testid="town-region">
            <header class="account-section-head">
              <h3 class="account-section-title">{{ t('town.region.title') }}</h3>
              <p v-if="region" class="account-section-meta">{{ t('town.region.towns', { count: region.towns.length }) }}</p>
              <button id="town-world-open" type="button" class="btn btn-secondary btn-sm" :aria-expanded="worldOpen" aria-controls="town-world-atlas" @click="toggleWorld">{{ t(worldOpen ? 'town.atlas.liveClose' : 'town.atlas.liveOpen') }}</button>
            </header>
            <TownRegionMap v-if="region" :region="region" :weather="town?.weather?.today" />
            <p v-else-if="regionFailed" class="ag-town-note" role="status">{{ t('town.region.failed') }}</p>
            <p class="ag-town-note">{{ t('town.region.explain') }}</p>
          </section>
        </div>

        <WorldAtlasLive v-if="worldOpen" id="town-world-atlas" @close="toggleWorld" />
        <p class="ag-town-credit">{{ t('town.credit') }}</p>
      </template>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import Icon from '@/components/icons/Icon.vue'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import TownSeal from '@/components/town/TownSeal.vue'
import TownProsperity from '@/components/town/TownProsperity.vue'
import TownLand from '@/components/town/TownLand.vue'
import TownViewer from '@/components/town/TownViewer.vue'
import TownRegionMap from '@/components/town/TownRegionMap.vue'
import WorldAtlasLive from '@/components/town/atlas/WorldAtlasLive.vue'
import TownInspector from '@/components/town/TownInspector.vue'
import TownLedger from '@/components/town/TownLedger.vue'
import TownDealings from '@/components/town/TownDealings.vue'
import TownControl from '@/components/town/TownControl.vue'
import TownCampaign from '@/components/town/TownCampaign.vue'
import TownBuild from '@/components/town/TownBuild.vue'
import { getRegion, getTown, getTownSave, putTownPicture, sendTownOrder, type Region, type Town, type TownControl as Control, type TownOrder, type TownOrderEdit, type TownOrderView } from '@/api/town'
import { conditionIcon, conditionTone, daysText, journalLine, newsParts, pointsAmount, pointsText, pointsToNext, provisionsTone, sustainTone, temperWords, townEnabled, vitalityTone, wordsIn, type TownInspection, type TownLedger as TownLedgerFigures, type TownPaletteKind, type TownPolicyLine, type TownTradeLine } from '@/components/town/town'
import { formatDateTimeToMinute } from '@/utils/format'

const { t, locale: i18nLocale } = useI18n()
const locale = computed<'zh' | 'en'>(() => (String(i18nLocale.value).startsWith('zh') ? 'zh' : 'en'))

const town = ref<Town | null>(null)
const save = ref<string | null>(null)
const region = ref<Region | null>(null)
const regionFailed = ref(false)
const worldOpen = ref(false)
async function toggleWorld() {
  worldOpen.value = !worldOpen.value
  await nextTick()
  if (worldOpen.value) {
    const atlas = document.getElementById('town-world-atlas')
    atlas?.scrollIntoView({ block: 'start' })
    atlas?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
  } else document.getElementById('town-world-open')?.focus()
}
const loading = ref(false)
const error = ref(false)
const viewer = ref<InstanceType<typeof TownViewer> | null>(null)
const viewerReady = ref(false)
const exporting = ref(false)
const inspection = ref<TownInspection | null>(null)
const ledger = ref<TownLedgerFigures | null>(null)
/** The 编制's three sectors as "used/cap", for the growth card. */
const quotaSectors = computed(() => {
  const s = town.value?.growth?.quota?.sectors ?? []
  const of = (n: 1 | 2 | 3) => { const x = s.find((v) => v.sector === n); return x ? `${x.used}/${x.cap}` : '–' }
  return { s1: of(1), s2: of(2), s3: of(3) }
})
/** The picked building's kind in the 编制 (not the hall, which stands outside it). */
const inspectedQuota = computed(() => {
  const i = inspection.value as { type?: string; kind?: string; hall?: boolean } | null
  if (!i || i.type !== 'building' || i.hall || !i.kind) return null
  const k = town.value?.growth?.quota?.kinds.find((v) => v.kind === i.kind)
  return k ? { used: k.used, cap: k.cap } : null
})
const policyLine = ref<TownPolicyLine | null>(null)
const dealingsPanel = ref<InstanceType<typeof TownDealings> | null>(null)

// The player's hand (stage 4): orders sent to the town, answered at its next engine call.
const building = ref(false)
const buildPanel = ref<InstanceType<typeof TownBuild> | null>(null)
const ordering = ref(false)
const orders = ref<TownOrderView[]>([])
const palette = ref<TownPaletteKind[]>([])
const tradeLine = ref<TownTradeLine | null>(null)
const orderStatus = ref('')
const control = computed(() => (town.value?.summary as { control?: Control } | undefined)?.control ?? null)
/** The campaign over the town (engine ag-town-21 on). */
const ideology = computed(() => town.value?.summary?.ideology ?? null)
const storeGoods = computed(() => (ledger.value?.stores ?? []).map((g) => g.good))
watch(() => town.value?.commands, (list) => {
  if (!list) return
  const latest = list[0], before = orders.value.find((o) => o.id === latest?.id)
  orders.value = list
  // The newest order answered since the page sent it: say how it went.
  if (latest && before?.state === 'queued' && latest.state !== 'queued') orderStatus.value = latest.state === 'applied' ? t('town.build.applied') : t('town.build.refused', { reason: reasonOf(latest.reason) })
}, { immediate: true })
// Orders on their way stand as ghosts on the stage until the town's next save.
watch(orders, (list) => {
  viewer.value?.setPending(list.filter((o) => o.state === 'queued' && 'edit' in o.command).map((o) => (o.command as { edit: TownOrderEdit }).edit))
}, { deep: true })
const reasonOf = (reason?: string) => {
  if (!reason) return t('town.orders.reasons.invalid')
  if (reason.startsWith('short:')) {
    const good = reason.slice(6)
    return t('town.orders.reasons.short', { good: good === 'coins' ? t('town.orders.coins') : t(`town.goods.${good}`) })
  }
  return t(`town.orders.reasons.${reason}`)
}
function toggleBuild() {
  building.value = !building.value
  if (building.value) palette.value = [...(viewer.value?.palette() ?? [])]
  else viewer.value?.setTool(null)
}
/** Sends an order; the page then follows the town until it is answered. */
async function send(order: TownOrder) {
  ordering.value = true
  try {
    const view = await sendTownOrder(order)
    orders.value = [view, ...orders.value.filter((o) => o.id !== view.id)]
    orderStatus.value = t('town.build.sent')
    followOrders()
  } catch (failure) {
    const reason = (failure as { reason?: string; response?: { data?: { reason?: string } } })?.reason ?? (failure as { response?: { data?: { reason?: string } } })?.response?.data?.reason
    orderStatus.value = reason === 'tooManyCommands' ? t('town.build.tooMany') : t('town.build.failed')
  } finally {
    ordering.value = false
  }
}
// Every few seconds while an order waits (two minutes at most), the town is fetched again.
let following: ReturnType<typeof setTimeout> | null = null
let followTries = 0
function followOrders() {
  followTries = 0
  if (following) return
  const step = async () => {
    following = null
    await refresh()
    if (orders.value.some((o) => o.state === 'queued') && ++followTries < 40) following = setTimeout(step, 3000)
  }
  following = setTimeout(step, 2500)
}
/** The viewer reads the last server save; refreshing a figure never treats local animation as stock. */
const LEDGER_EVERY = 5
let ledgerAge = 0
const hidden = ref(typeof document !== 'undefined' ? document.hidden : false)
/** Real time: every minute, every ten seconds while the engine still owes the town growth. */
const interval = computed(() => (town.value?.catchingUp || !town.value?.ready ? 10 : 60))
const countdown = ref(60)
let shownVersion = -1
let pictureKept = false
let ticker: ReturnType<typeof setInterval> | null = null

const condition = computed(() => town.value?.condition || 'founding')
const stateTone = computed(() => conditionTone(condition.value))
const stateIcon = computed(() => conditionIcon(condition.value))
const tierIndex = computed(() => town.value?.tier?.index ?? 0)
const officialName = computed(() => (town.value?.tier ? wordsIn(town.value.tier.official, locale.value) : '—'))
/** The official with this term's temperament: 村书记（精明）. */
const officialLabel = computed(() => {
  const official = town.value?.official
  if (!official) return officialName.value
  const temper = temperWords(official.temperament, t, locale.value === 'zh' ? official.zh : official.en).label
  return temper ? t('town.page.officialTemper', { official: officialName.value, temper }) : officialName.value
})
/** 今日 雪 · 明日 晴, and the spells or a typhoon on either day. */
const weatherLine = computed(() => {
  const w = town.value?.weather
  if (!w) return ''
  const sky = (value: string) => t(`town.weather.skies.${value}`)
  return t('town.weather.line', { today: sky(w.today.sky), tomorrow: sky(w.tomorrow.sky) })
})
const weatherEffect = computed(() => {
  const day = town.value?.weather?.today
  if (!day) return ''
  const effect = day.spell || (['clear', 'cloudy', 'rain', 'downpour', 'gale', 'snow', 'frost', 'heat'].includes(day.sky) ? day.sky : 'clear')
  return t(`town.renewal.effects.${effect}`)
})
const spells = computed(() => {
  const w = town.value?.weather
  if (!w) return []
  const found = new Set<string>()
  for (const d of [w.today, w.tomorrow]) {
    if (d.spell) found.add(d.spell)
    if (d.typhoon) found.add('typhoon')
  }
  return [...found]
})
/** The customer's neighbours and how the two officials get on. */
const neighbourList = computed(() => (town.value?.neighbours ?? []).map((n) => ({ id: n.id, name: n.name, level: n.relation.level, word: t(`town.relation.levels.${n.relation.level}`) })))
const rankLine = computed(() => {
  const tier = town.value?.tier
  if (!tier) return ''
  return t('town.ladder.rank', { tier: wordsIn(tier.settlement, locale.value), official: wordsIn(tier.official, locale.value), seat: t(`town.seats.${Math.max(0, Math.min(3, tier.index))}`) })
})
const progressPercent = computed(() => Math.round(Math.max(0, Math.min(1, town.value?.progress ?? 0)) * 100))
const toNext = computed(() => pointsToNext(town.value?.points ?? 0, town.value?.next?.from))
/** The town's own unit, named by the owner in one place (the town locale's `unit`). */
const unit = computed(() => t('town.unit'))
const ladderScale = computed(() => {
  const here = town.value?.tier ? wordsIn(town.value.tier.settlement, locale.value) : ''
  const next = town.value?.next ? wordsIn(town.value.next.settlement, locale.value) : ''
  return [{ at: 0, label: here }, { at: 100, label: next }].filter((mark) => mark.label)
})

/** The customer has used AG since the town was made: the granary and the upkeep have begun. */
const used = computed(() => Boolean(town.value?.provisions.until) || (town.value?.provisions.famineDays ?? 0) > 0)

/** The granary bar is how full it is: the grain in store against its cap (120 days of upkeep for the whole town its
 * points have earned). A tick marks a week of today's upkeep: under it the town is about to run out. The grain is in
 * points, hundredths for a hamlet, so the card reads in days. Without a cap the bar is days out of 120. */
const GRANARY_DAYS = 120
const granaryTone = computed(() => (town.value ? provisionsTone(town.value) : 'unknown'))
const granaryPercent = computed(() => {
  const p = town.value?.provisions
  if (!p) return 0
  const full = p.granaryCap && p.granaryCap > 0 && p.granary !== undefined ? p.granary / p.granaryCap : p.daysLeft / GRANARY_DAYS
  return Math.max(0, Math.min(100, full * 100))
})
const granaryWeek = computed(() => {
  const p = town.value?.provisions
  const share = p?.granaryCap && p.granaryCap > 0 && p.upkeepPerDay ? (7 * p.upkeepPerDay) / p.granaryCap : 7 / GRANARY_DAYS
  return Math.max(0, Math.min(100, share * 100))
})
// No "0" at the start: the week's tick sits a few pixels in, and the two would run together on a phone.
const granaryScale = computed(() => [
  { at: granaryWeek.value, label: t('town.provisions.dayMark', { days: 7 }) },
  { at: 100, label: town.value?.provisions.granaryCap ? t('town.provisions.full') : t('town.provisions.dayMark', { days: GRANARY_DAYS }) },
])
const storeLine = computed(() => {
  const p = town.value?.provisions
  if (!p) return ''
  const parts: string[] = []
  if (p.until && p.famineDays <= 0) parts.push(t('town.provisions.until', { date: day(p.until) }))
  // Neighbours' grain, as days of today's food (the points are tiny).
  if ((p.aid ?? 0) > 0 && (p.upkeepPerDay ?? 0) > 0) parts.push(t('town.provisions.aid', { days: daysText((p.aid ?? 0) / (p.upkeepPerDay ?? 1), 1) }))
  return parts.join(' · ')
})

/** 保有: the share of the town its points have earned that is still kept up, with ticks where the starving conditions
 * change (85%: hungry to famine, 40%: famine to ruin). */
const vitalityPercent = computed(() => {
  const v = town.value?.provisions.vitality
  return v === undefined || !Number.isFinite(v) ? null : Math.round(Math.max(0, Math.min(1, v)) * 100)
})
const vitalityToneNow = computed(() => (town.value ? vitalityTone(town.value) : 'unknown'))
const vitalityScale = [{ at: 40, label: '40%' }, { at: 85, label: '85%' }]
const sustainToneNow = computed(() => sustainTone(town.value?.provisions.sustainableShare))
const sustainLine = computed(() => {
  const share = town.value?.provisions.sustainableShare
  if (share === undefined || !Number.isFinite(share)) return ''
  if (share >= 1) return t('town.vitality.sustainAll')
  // No spending lately: the town lives on its stores while they last, then shrinks.
  if (share <= 0) return (town.value?.provisions.daysLeft ?? 0) > 0 ? t('town.vitality.sustainNone') : t('town.vitality.sustainNoneEmpty')
  return t('town.vitality.sustainPart', { pct: Math.floor(share * 100) })
})
const granaryFigure = computed(() => {
  const p = town.value?.provisions
  if (!p) return '—'
  if (p.famineDays > 0) return t('town.provisions.famine', { days: Math.ceil(p.famineDays) })
  if (p.daysLeft <= 0) return t('town.provisions.never')
  return t('town.provisions.daysLeft', { days: Math.floor(p.daysLeft) })
})

const stats = computed(() => {
  const s = town.value?.summary
  if (!s) return []
  const rows = [
    { key: 'homes', label: t('town.stats.homes'), value: s.homes },
    { key: 'residents', label: t('town.stats.residents'), value: s.residents },
    { key: 'buildings', label: t('town.stats.buildings'), value: s.buildings },
  ]
  if (s.ruins > 0) rows.push({ key: 'ruins', label: t('town.stats.ruins'), value: s.ruins })
  return rows.map((row) => ({ ...row, value: new Intl.NumberFormat(locale.value === 'zh' ? 'zh-CN' : 'en-US').format(row.value) }))
})

const journal = computed(() =>
  (town.value?.journal ?? [])
    .map((event) => ({ at: event.at, when: when(event.at), text: journalLine(event, t) }))
    .filter((line): line is { at: string; when: string; text: string } => line.text !== null)
    .slice(0, 8),
)

/** The newest huddle (碰头会) in the journal, and how many things the official did at it (waits are not counted). */
const lastHuddle = computed(() => {
  const event = town.value?.journal.find((entry) => entry.kind === 'tended')
  if (!event) return null
  const items = Array.isArray(event.data?.items) ? (event.data.items as Array<{ action?: string }>) : []
  return { at: event.at, done: items.filter((item) => item.action !== 'wait').length }
})

const mineName = computed(() => region.value?.towns.find((entry) => entry.mine)?.name)
/** Dealings between neighbours. News between other towns is dated by day only; news that involves the customer's town keeps its time. */
const news = computed(() =>
  (region.value?.news ?? []).slice(0, 6).map((item) => {
    const parts = newsParts(item, t, mineName.value)
    const mine = parts.some((part) => part.mine)
    return { at: item.at, mine, parts, when: mine ? when(item.at) : day(item.at) }
  }),
)

function when(at: string): string {
  return formatDateTimeToMinute(at)
}
/** News between other towns is dated to the day in the region's time zone (Asia/Shanghai): show that day, wherever the viewer is. */
function day(at: string): string {
  const date = new Date(at)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(locale.value === 'zh' ? 'zh-CN' : 'en-GB', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

async function loadRegion() {
  try {
    region.value = await getRegion()
    regionFailed.value = false
  } catch {
    regionFailed.value = true
  }
}

/** Fetches the town; a newer version brings a newer save into the viewer, which keeps its camera. */
async function refresh() {
  if (loading.value) return
  loading.value = true
  try {
    const next = await getTown()
    town.value = next
    townEnabled.value = next.enabled
    error.value = false
    if (next.enabled && next.ready && next.version !== shownVersion) {
      save.value = await getTownSave()
      shownVersion = next.version
    }
    if (next.enabled) {
      void loadRegion()
      void dealingsPanel.value?.refresh()
    }
  } catch {
    error.value = true
  } finally {
    loading.value = false
    countdown.value = interval.value
  }
}

/** Once a visit, the drawn town becomes the dashboard card's picture, kept privately for this customer:
 * always the whole town, wherever the customer has moved the camera. */
function readLedger() {
  ledger.value = viewer.value?.ledger() ?? null
  policyLine.value = viewer.value?.policy() ?? null
  tradeLine.value = viewer.value?.trade() ?? null
  if (building.value) palette.value = [...(viewer.value?.palette() ?? [])]
  ledgerAge = 0
}

function closeInspector() {
  viewer.value?.select(null)
  inspection.value = null
}

async function onViewerReady() {
  viewerReady.value = true
  readLedger()
  if (pictureKept || !viewer.value) return
  pictureKept = true
  try {
    await putTownPicture(await viewer.value.picture(1200, 630, 'image/jpeg', 0.8, 'overview'))
  } catch {
    // The card keeps its placeholder.
  }
}

/** A picture of the town as the camera sees it, saved on this device only. */
async function exportPicture() {
  if (!viewer.value) return
  exporting.value = true
  try {
    const picture = await viewer.value.picture(1920, 1080, 'image/png', undefined, 'camera')
    const url = URL.createObjectURL(picture)
    const link = document.createElement('a')
    link.href = url
    link.download = `${town.value?.name || 'town'}-${new Date().toISOString().slice(0, 10)}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  } catch {
    // Nothing was saved; the button is ready again.
  } finally {
    exporting.value = false
  }
}

function onVisibility() {
  hidden.value = document.hidden
}

onMounted(() => {
  void refresh()
  document.addEventListener('visibilitychange', onVisibility)
  ticker = setInterval(() => {
    if (hidden.value || loading.value || !town.value?.enabled) return
    countdown.value -= 1
    if (countdown.value <= 0) void refresh()
    if (viewerReady.value && ++ledgerAge >= LEDGER_EVERY) readLedger()
  }, 1000)
})
onBeforeUnmount(() => {
  if (ticker) clearInterval(ticker)
  if (following) clearTimeout(following)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>
