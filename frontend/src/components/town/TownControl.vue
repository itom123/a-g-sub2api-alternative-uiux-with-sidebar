<template>
  <!-- 谁来管 (owner, 8 December 2026: "users should be allowed to change everything ... autopiloting as the default").
       Each part of the town is run by the official (自动) or by the player (亲自); 事件 opens with stage 5's campaign. The official never acts in a part the
       player holds, nor undoes what the player built or paused; its building and repair time waits for it meanwhile.
       The policy line (方针) is chosen once in each level and term. Orders cost the town's own coins and goods. -->
  <section class="card account-card ag-town-fact ag-town-control" data-testid="town-control">
    <p class="account-caption">{{ t('town.control.title') }}</p>
    <ul class="ag-town-control-domains">
      <li v-for="d in domains" :key="d" :data-domain="d" :data-mode="mode(d)">
        <div>
          <b>{{ t(`town.control.domains.${d}.name`) }}</b>
          <small>{{ t(`town.control.domains.${d}.hint`) }}</small>
        </div>
        <div class="tabs" role="radiogroup" :aria-label="t(`town.control.domains.${d}.name`)">
          <button v-for="m in modes" :key="m" type="button" role="radio" :class="['tab', 'text-xs', { 'tab-active': mode(d) === m }]" :aria-checked="mode(d) === m"
            :disabled="busy || pendingSwitch(d)" :data-testid="`town-control-${d}-${m}`" @click="setMode(d, m)">
            {{ t(`town.control.${m}`) }}
          </button>
        </div>
      </li>
    </ul>
    <p v-if="heldLine" class="ag-town-note" data-testid="town-control-held">{{ heldLine }}</p>

    <p class="account-caption ag-town-land-sub">{{ t('town.control.policy.title') }}</p>
    <p class="ag-town-line" data-testid="town-control-policy">
      {{ control?.policy ? t('town.control.policy.chosen', { line: lineName(control.policy) }) : officialLine ? t('town.control.policy.official', { line: lineName(officialLine) }) : t('town.control.policy.none') }}
    </p>
    <label class="ag-atlas-policy">
      <span>{{ t('town.control.policy.choose') }}</span>
      <select class="input" :value="control?.policy ?? ''" :disabled="busy" data-testid="town-control-policy-select" @change="choose(($event.target as HTMLSelectElement).value)">
        <option value="">{{ t('town.control.policy.leave') }}</option>
        <option v-for="id in lines" :key="id" :value="id">{{ lineName(id) }}</option>
      </select>
    </label>
    <p class="ag-town-note">{{ t('town.control.policy.rule') }}</p>

    <template v-if="mode('trade') === 'manual' && trade">
      <p class="account-caption ag-town-land-sub">{{ t('town.control.trade.title') }}</p>
      <div class="ag-town-control-trade" data-testid="town-control-trade">
        <label><span>{{ t('town.control.trade.reserve') }}</span><input v-model.number="reserve" class="input" type="number" min="0" max="200" step="10" data-testid="town-control-reserve" /></label>
        <label><span>{{ t('town.control.trade.settlers') }}</span><select v-model.number="settlers" class="input" data-testid="town-control-tax-settlers"><option v-for="r in taxSteps" :key="r" :value="r">{{ r }}%</option></select></label>
        <label><span>{{ t('town.control.trade.citizens') }}</span><select v-model.number="citizens" class="input" data-testid="town-control-tax-citizens"><option v-for="r in taxSteps" :key="r" :value="r">{{ r }}%</option></select></label>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" data-testid="town-control-trade-apply" @click="applyTrade">{{ t('town.control.trade.apply') }}</button>
      </div>
      <ul class="ag-town-control-goods">
        <li v-for="g in goods" :key="g">
          <span>{{ t(`town.goods.${g}`) }}</span>
          <div class="tabs" role="radiogroup" :aria-label="t(`town.goods.${g}`)">
            <button v-for="m in tradeModes" :key="m" type="button" role="radio" :class="['tab', 'text-xs', { 'tab-active': tradeMode(g) === m }]" :aria-checked="tradeMode(g) === m"
              :disabled="busy" @click="emit('order', { edit: { type: 'trade', good: g, mode: m } })">{{ t(`town.control.trade.${m}`) }}</button>
          </div>
        </li>
      </ul>
    </template>

    <template v-if="log.length">
      <p class="account-caption ag-town-land-sub">{{ t('town.control.log.title') }}</p>
      <ul class="ag-town-orders" data-testid="town-orders">
        <li v-for="o in log" :key="o.id" :data-state="o.state">
          <span>{{ describe(o) }}</span>
          <small :data-tone="o.state === 'refused' ? 'warn' : undefined">{{ outcome(o) }}</small>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TownControl, TownDomain, TownMode, TownOrder, TownOrderView } from '@/api/town'
import type { TownTradeLine } from './town'

const props = defineProps<{
  control: TownControl | null
  /** The founding official's line, when the player has chosen none (the viewer's `policy()`). */
  officialLine?: string | null
  orders: TownOrderView[]
  /** The town's trade line now (from the save), shown when the player holds trade. */
  trade?: TownTradeLine | null
  /** Goods the town holds, for the per-good trade line. */
  stores?: string[]
  busy?: boolean
}>()
const emit = defineEmits<{ order: [order: TownOrder] }>()
const { t } = useI18n()

const domains: TownDomain[] = ['build', 'production', 'trade', 'repair', 'policy', 'events']
const modes: TownMode[] = ['auto', 'manual']
const lines = ['industry', 'grain', 'waterworks', 'steel', 'commerce', 'welfare', 'civic', 'sidelines'] as const
const tradeModes = ['sell', 'buy', 'none'] as const
/** The town's tax steps (per cent of the usual) and its largest reserve, as the game keeps them. */
const taxSteps = [50, 75, 100, 125, 150, 200]

const mode = (d: TownDomain): TownMode => props.control?.switches?.[d] ?? 'auto'
/** A switch order on its way: its control waits for the answer. */
const pendingSwitch = (d: TownDomain) => props.orders.some((o) => o.state === 'queued' && 'switch' in o.command && o.command.switch.domain === d)
const setMode = (d: TownDomain, m: TownMode) => { if (mode(d) !== m) emit('order', { switch: { domain: d, mode: m } }) }
const lineName = (id: string) => (lines as readonly string[]).includes(id) ? t(`town.control.lines.${id}`) : id
const choose = (id: string) => emit('order', { policy: id || null })

const heldLine = computed(() => {
  const h = props.control?.held
  if (!h || (h.build < 0.5 && h.repair < 0.5)) return ''
  return t('town.control.held', { build: Math.round(h.build), repair: Math.round(h.repair) })
})

// The trade line, edited locally and sent as one set of orders.
const reserve = ref(0), settlers = ref(100), citizens = ref(100)
watch(() => props.trade, (line) => {
  if (!line) return
  reserve.value = line.reserve
  settlers.value = line.settlers
  citizens.value = line.citizens
}, { immediate: true })
function applyTrade() {
  const line = props.trade
  if (!line) return
  const kept = Math.max(0, Math.min(200, Math.round(Number(reserve.value) || 0)))
  if (kept !== line.reserve) emit('order', { edit: { type: 'reserve', amount: kept } })
  if (settlers.value !== line.settlers) emit('order', { edit: { type: 'tax', tier: 'settlers', rate: settlers.value } })
  if (citizens.value !== line.citizens) emit('order', { edit: { type: 'tax', tier: 'citizens', rate: citizens.value } })
}
const goods = computed(() => [...new Set([...(props.stores ?? []), ...(props.trade?.sells ?? []), ...(props.trade?.buys ?? [])])])
const tradeMode = (g: string) => (props.trade?.sells.includes(g) ? 'sell' : props.trade?.buys.includes(g) ? 'buy' : 'none')

/** The last orders, newest first. */
const log = computed(() => props.orders.slice(0, 8))
/** An order in a few words. */
function describe(o: TownOrderView): string {
  const c = o.command
  if ('switch' in c) return t('town.orders.switch', { domain: t(`town.control.domains.${c.switch.domain}.name`), mode: t(`town.control.${c.switch.mode}`) })
  if ('policy' in c) return c.policy ? t('town.orders.policy', { line: lineName(c.policy) }) : t('town.orders.policyBack')
  if ('handback' in c) return t('town.orders.handback')
  if ('repair' in c) return t('town.orders.repair')
  // 事件 (stage 5): an answer, 平反, a stance.
  if ('respond' in c) return t('town.orders.respond', { response: t(`town.campaign.responses.${c.respond.choice}`) })
  if ('rehabilitate' in c) return t('town.orders.rehabilitate')
  if ('stance' in c) return c.stance ? t('town.orders.stance', { stance: t(`town.campaign.stance.${c.stance}`) }) : t('town.orders.stanceBack')
  const e = c.edit
  switch (e.type) {
    case 'building': return t('town.orders.building', { kind: t(`town.kinds.${e.kind}`) })
    case 'homes': case 'roads': case 'pave': case 'ground': return t(`town.orders.${e.type}`, { count: e.cells.length })
    case 'prop': return t('town.orders.prop')
    case 'remove': return t('town.orders.remove')
    case 'upgrade': return t('town.orders.upgrade')
    case 'pause': return t(e.on ? 'town.orders.pause' : 'town.orders.resume')
    case 'trade': return t('town.orders.trade', { good: t(`town.goods.${e.good}`), mode: t(`town.control.trade.${e.mode}`) })
    case 'reserve': return t('town.orders.reserve', { amount: e.amount })
    case 'tax': return t('town.orders.tax', { tier: t(`town.control.trade.${e.tier}`), rate: e.rate })
  }
  return ''
}
/** How it went: waiting, done (in part), or refused with the town's reason. */
function outcome(o: TownOrderView): string {
  if (o.state === 'queued') return t('town.control.log.queued')
  if (o.state === 'applied') return o.partial ? t('town.control.log.partial') : t('town.control.log.applied')
  return t('town.control.log.refused', { reason: reasonText(o.reason) })
}
const reasonText = (reason?: string) => {
  if (!reason) return t('town.orders.reasons.invalid')
  if (reason.startsWith('short:')) {
    const good = reason.slice(6)
    return t('town.orders.reasons.short', { good: good === 'coins' ? t('town.orders.coins') : good === 'fund' ? t('town.orders.fund') : t(`town.goods.${good}`) })
  }
  return t(`town.orders.reasons.${reason}`)
}
defineExpose({ reasonText, describe })
</script>
