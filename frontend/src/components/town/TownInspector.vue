<template>
  <!-- What the visitor tapped in the town (owner, 7 December: "显示各种属性食物等参数"): a building's hands, making,
       stores and upkeep; a home's people and needs; a ruin or a green. Read only: the official builds the town. Over
       the stage's corner on a wide screen, under the stage on a phone. -->
  <section class="ag-town-inspector" :aria-label="t('town.inspect.label')" data-testid="town-inspector" :data-type="inspection.type">
    <header class="ag-town-inspector-head">
      <div>
        <p class="account-caption">{{ caption }}</p>
        <h3 class="ag-town-inspector-title" data-testid="town-inspector-title">{{ title }}</h3>
      </div>
      <button type="button" class="ag-town-inspector-close" :aria-label="t('town.inspect.close')" :title="t('town.inspect.close')" data-testid="town-inspector-close" @click="emit('close')">
        <Icon name="x" size="sm" aria-hidden="true" />
      </button>
    </header>

    <p v-if="chips.length" class="ag-town-inspector-chips">
      <span v-for="chip in chips" :key="chip.key" :data-tone="chip.tone"><Icon v-if="chip.tone !== 'neutral'" name="exclamationTriangle" size="sm" aria-hidden="true" />{{ chip.text }}</span>
    </p>

    <template v-if="building">
      <dl class="ag-town-inspector-rows">
        <div v-if="quota" data-row="quota" :data-tone="quota.used > quota.cap ? 'warn' : undefined">
          <dt>{{ t('town.inspect.quota') }}</dt>
          <dd>{{ t('town.inspect.quotaValue', { used: quota.used, cap: quota.cap }) }}</dd>
        </div>
        <div v-if="building.environment" data-row="mine-water">
          <dt>{{ t('town.inspect.environment.water') }}</dt>
          <dd>
            <span>{{ t(`town.inspect.environment.reasons.${building.environment.reason}`) }} · <b>{{ pct(building.environment.water) }}%</b></span>
            <OpsMeter size="sm" :value="pct(building.environment.water)" :tone="building.environment.rate === 0 ? 'crit' : building.environment.water >= .2 ? 'warn' : undefined" :label="t('town.inspect.environment.water')" :value-text="`${pct(building.environment.water)}%`" />
            <span class="ag-town-inspector-aside">{{ t('town.inspect.environment.capacity', { pct: pct(building.environment.rate) }) }}</span>
          </dd>
        </div>
        <div v-if="building.environment" data-row="mine-drainage">
          <dt>{{ t('town.inspect.environment.drainage') }}</dt>
          <dd>
            {{ building.environment.pumpLevel ? t('town.inspect.environment.pumps', { level: building.environment.pumpLevel }) : t('town.inspect.environment.noPumps') }}
            <span class="ag-town-inspector-aside">{{ building.environment.powered ? t('town.inspect.environment.powered') : t('town.inspect.environment.noPower') }} · {{ building.environment.pumping ? t('town.inspect.environment.pumping') : t('town.inspect.environment.standby') }}</span>
            <template v-if="building.environment.fuel !== undefined">
              <span class="ag-town-inspector-aside">{{ building.environment.fuel ? t('town.inspect.environment.fuelReady') : t('town.inspect.environment.fuelMissing') }} · {{ building.environment.tools ? t('town.inspect.environment.toolsReady') : t('town.inspect.environment.toolsMissing') }}</span>
              <span class="ag-town-inspector-aside">{{ t('town.inspect.environment.consumed', { wood: number(building.environment.fuelUsed ?? 0), tools: number(building.environment.toolsUsed ?? 0) }) }}</span>
            </template>
          </dd>
        </div>
        <div v-if="building.staff && building.staff.needed > 0" data-row="staff">
          <dt>{{ t('town.inspect.staff') }}</dt>
          <dd>
            {{ t('town.inspect.staffValue', { assigned: building.staff.assigned, needed: building.staff.needed }) }}
            <OpsMeter size="sm" :value="pct(building.staff.assigned / building.staff.needed)" :label="t('town.inspect.staff')" :value-text="`${pct(building.staff.assigned / building.staff.needed)}%`" />
          </dd>
        </div>
        <div v-if="building.makes" data-row="makes">
          <dt>{{ t('town.inspect.makes') }}</dt>
          <dd>
            <span>{{ makesLine }}</span>
            <span class="ag-town-inspector-aside">{{ t('town.inspect.every', { seconds: building.makes.seconds }) }} · {{ t('town.inspect.made', { made: number(building.makes.made) }) }}</span>
            <OpsMeter size="sm" :value="pct(building.makes.progress)" :label="t('town.inspect.makes')" :value-text="t('town.inspect.progress', { pct: pct(building.makes.progress) })" />
          </dd>
        </div>
        <div v-if="building.serves" data-row="serves">
          <dt>{{ t('town.inspect.serves') }}</dt>
          <dd>{{ t(`town.inspect.services.${building.serves}`) }}</dd>
        </div>
        <div v-if="building.cap !== null || building.stock.length" data-row="stock">
          <dt>{{ t('town.inspect.stock') }}</dt>
          <dd>
            <span v-if="building.stock.length" class="ag-town-goods">
              <span v-for="g in building.stock" :key="g.good">{{ good(g.good) }} <b>{{ number(g.amount) }}</b></span>
            </span>
            <span v-else>{{ t('town.inspect.stockEmpty') }}</span>
            <span v-if="building.cap" class="ag-town-inspector-aside">{{ t('town.inspect.cap', { cap: building.cap }) }}<template v-if="building.carriers"> · {{ t('town.inspect.carriers', { count: building.carriers }) }}</template></span>
          </dd>
        </div>
        <div v-if="building.site" data-row="site">
          <dt>{{ t('town.inspect.site') }}</dt>
          <dd>
            {{ building.site.rising ? t('town.inspect.siteRising') : t('town.inspect.siteShare', { pct: pct(building.site.share) }) }}
            <span v-if="building.site.owed.length" class="ag-town-inspector-aside">{{ t('town.inspect.owed') }} <template v-for="(g, i) in building.site.owed" :key="g.good">{{ i ? '、' : '' }}{{ good(g.good) }} {{ g.amount }}</template></span>
          </dd>
        </div>
      </dl>
    </template>

    <template v-else-if="home">
      <dl class="ag-town-inspector-rows">
        <div v-for="need in home.needs" :key="need.need" :data-row="`need-${need.need}`">
          <dt>{{ t(`town.inspect.needNames.${need.need}`) }}</dt>
          <dd>
            <span>{{ need.met ? t('town.inspect.needLeft', { pct: pct(need.left) }) : t('town.inspect.needOut') }}</span>
            <OpsMeter size="sm" :value="pct(need.left)" :tone="need.met ? (need.left < 0.2 ? 'warn' : undefined) : 'crit'" :label="t(`town.inspect.needNames.${need.need}`)" decorative />
          </dd>
        </div>
        <div v-if="home.site" data-row="site">
          <dt>{{ t('town.inspect.site') }}</dt>
          <dd>{{ home.site.rising ? t('town.inspect.siteRising') : t('town.inspect.siteShare', { pct: pct(home.site.share) }) }}</dd>
        </div>
      </dl>
    </template>

    <p v-else-if="inspection.type === 'ruin'" class="ag-town-note">{{ t('town.inspect.ruinNote') }}</p>
    <p v-else-if="inspection.type === 'park'" class="ag-town-note">{{ t('town.inspect.parkNote') }}</p>

    <dl v-if="keeping" class="ag-town-inspector-keep" data-row="keeping">
      <div><dt>{{ t('town.inspect.condition') }}</dt><dd>{{ pct(keeping.condition) }}%</dd></div>
      <div :data-tone="riskTone(keeping.fire)"><dt>{{ t('town.inspect.fire') }}</dt><dd>{{ pct(keeping.fire) }}%</dd></div>
      <div :data-tone="riskTone(keeping.health)"><dt>{{ t('town.inspect.health') }}</dt><dd>{{ pct(keeping.health) }}%</dd></div>
      <div :data-tone="riskTone(keeping.order)"><dt>{{ t('town.inspect.order') }}</dt><dd>{{ pct(keeping.order) }}%</dd></div>
    </dl>
    <!-- 亲自 (stage 4): the player's orders for what is picked. The official runs the town unless the player takes a part
         of it on; an order costs the town's own coins and goods and keeps its 编制, and the page shows how it went. -->
    <div v-if="orders.length" class="ag-town-inspector-orders" role="group" :aria-label="t('town.inspect.orders.label')" data-testid="town-inspector-orders">
      <button v-for="o in orders" :key="o.key" type="button" :class="['btn', 'btn-sm', o.key === 'remove' && confirming ? 'btn-danger' : 'btn-secondary']"
        :data-order="o.key" :disabled="busy" @click="press(o)">
        {{ o.key === 'remove' && confirming ? t('town.inspect.orders.confirmRemove') : t(`town.inspect.orders.${o.key}`) }}
      </button>
    </div>
    <p v-if="keeping?.held" class="ag-town-note" data-testid="town-inspector-held">{{ t(`town.inspect.orders.held.${keeping.held}`) }}</p>
    <!-- 运动 (stage 5): a site a campaign stopped reopens with the campaign, a team or 平反, never by an order. -->
    <p v-if="campaignStop" class="ag-town-line" data-tone="warn" data-testid="town-inspector-campaign">{{ campaignStop }}</p>
    <p class="ag-town-note">{{ orders.length ? t('town.inspect.orders.note') : t('town.inspect.watchOnly') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import type { TownOrder } from '@/api/town'
import { dayText, type TownBuildingInspection, type TownHomeInspection, type TownInspection } from './town'

const props = defineProps<{
  inspection: TownInspection
  /** The town's seat by its tier (队部, 大队部, 镇委, 市委): what its hall is called. */
  seat: string
  locale: 'zh' | 'en'
  /** The picked building's kind in the town's 编制: how many stand and the cap the engine keeps. */
  quota?: { used: number; cap: number } | null
  /** Orders can be given (the player's own town, drawn and founded); an order on its way greys the buttons. */
  orderable?: boolean
  busy?: boolean
}>()
const emit = defineEmits<{ close: []; order: [order: TownOrder] }>()
const { t } = useI18n()

const building = computed(() => (props.inspection.type === 'building' ? (props.inspection as TownBuildingInspection) : null))
const home = computed(() => (props.inspection.type === 'home' ? (props.inspection as TownHomeInspection) : null))
const keeping = computed(() => building.value ?? home.value)

const pct = (share: number) => Math.round(Math.max(0, Math.min(1, Number.isFinite(share) ? share : 0)) * 100)
const number = (n: number) => new Intl.NumberFormat(props.locale === 'zh' ? 'zh-CN' : 'en-US').format(n)
const good = (id: string) => t(`town.goods.${id}`)
const riskTone = (risk: number) => (risk >= 0.6 ? 'crit' : risk >= 0.3 ? 'warn' : undefined)

const title = computed(() => {
  const i = props.inspection
  if (i.type === 'building') return i.hall ? props.seat : t(`town.kinds.${i.kind}`)
  if (i.type === 'home') return t('town.inspect.homeTitle', { tier: t(`town.inspect.homeTiers.${i.tier}`), residents: i.residents })
  if (i.type === 'ruin') return t('town.inspect.ruin')
  return t('town.inspect.park')
})
const caption = computed(() => {
  const i = props.inspection
  if (i.type === 'building') return [t(`town.inspect.sectors.${i.sector}`), i.level > 0 ? t('town.inspect.level', { level: i.level }) : ''].filter(Boolean).join(' · ')
  if (i.type === 'home') return t(`town.inspect.crew.${i.crew}`)
  if (i.type === 'ruin') return t(`town.inspect.ruinCauses.${i.cause}`)
  return t('town.inspect.label')
})
const makesLine = computed(() => {
  const m = building.value?.makes
  if (!m) return ''
  return m.input
    ? t('town.inspect.makesFrom', { inputs: m.inputs, input: good(m.input), batch: m.batch, output: good(m.output) })
    : t('town.inspect.makesPlain', { batch: m.batch, output: good(m.output) })
})
/** What the player may order for the picked place: pause or reopen, upgrade, mend, pull down, hand back to the official. */
type OrderKey = 'pause' | 'resume' | 'upgrade' | 'repair' | 'remove' | 'handback'
const orders = computed((): Array<{ key: OrderKey; order: TownOrder }> => {
  const i = props.inspection
  const cell = 'cell' in i ? i.cell : undefined
  if (!props.orderable || !cell) return []
  const out: Array<{ key: OrderKey; order: TownOrder }> = []
  const k = keeping.value
  if (i.type === 'building' && i.hall) return []
  if (k && !(i.type === 'building' && i.site) && !(i.type === 'home' && i.site)) {
    const stopped = i.type === 'building' && i.campaign
    if (!stopped) out.push(k.paused ? { key: 'resume', order: { edit: { type: 'pause', cell, on: false } } } : { key: 'pause', order: { edit: { type: 'pause', cell, on: true } } })
    if (i.type === 'building' && i.upgradable) out.push({ key: 'upgrade', order: { edit: { type: 'upgrade', cell } } })
    if (k.condition < 0.999 && !k.burning) out.push({ key: 'repair', order: { repair: cell } })
  }
  out.push({ key: 'remove', order: { edit: { type: 'remove', cell } } })
  if (k?.held) out.push({ key: 'handback', order: { handback: cell } })
  return out
})
/** Why a campaign stopped the picked site, and the day it reopens. */
const campaignStop = computed(() => {
  const i = props.inspection
  if (i.type !== 'building' || !i.campaign) return ''
  return t('town.inspect.campaign', { why: t(`town.campaign.kinds.${i.campaign.why}`), date: dayText(i.campaign.until, t) })
})
/** Pulling down asks once more before it goes. */
const confirming = ref(false)
watch(() => props.inspection.id, () => { confirming.value = false })
function press(o: { key: OrderKey; order: TownOrder }) {
  if (o.key === 'remove' && !confirming.value) { confirming.value = true; return }
  confirming.value = false
  emit('order', o.order)
}
/** The state in chips: a building's work (signal only when it is held up), a fire, an illness. */
const chips = computed(() => {
  const out: Array<{ key: string; text: string; tone: 'neutral' | 'warn' | 'crit' }> = []
  const b = building.value
  if (b && !b.site) out.push({ key: 'status', text: t(`town.inspect.status.${b.status}`), tone: ['working', 'idle', 'building'].includes(b.status) ? 'neutral' : 'warn' })
  const k = keeping.value
  if (k?.burning) out.push({ key: 'burning', text: t('town.inspect.burning'), tone: 'crit' })
  if (home.value?.sick) out.push({ key: 'sick', text: t('town.inspect.sick'), tone: 'warn' })
  return out
})
</script>
