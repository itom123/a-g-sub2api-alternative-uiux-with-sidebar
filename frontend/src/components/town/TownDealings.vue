<template>
  <!-- 邻里互助 (owner, 7 December: "允许各个用户玩家互动"): the customer's own hand in the region. Grain from the public fund
       for a hungry neighbour, a gift of goods, or a trade the neighbour's customer must accept. Anonymous (town names
       only), in-game only (never points, balance or anything paid), once a day per neighbour; officials still deal on
       their own beside it. -->
  <section class="card account-card ag-town-dealings" data-testid="town-dealings">
    <header class="account-section-head">
      <h3 class="account-section-title">{{ t('town.dealings.title') }}</h3>
      <p v-if="dealings?.ready" class="account-section-meta" data-testid="town-dealings-fund">{{ t('town.dealings.fund', { amount: pointsAmount(dealings.fund), unit }) }}</p>
    </header>
    <p class="ag-town-note">{{ t('town.dealings.explain', { unit }) }}</p>
    <p v-if="notice" class="ag-town-line" role="status" :data-tone="notice.tone" data-testid="town-dealings-notice">
      <Icon v-if="notice.tone === 'warn'" name="exclamationTriangle" size="sm" aria-hidden="true" />{{ notice.text }}
    </p>

    <p v-if="!dealings && !failed" class="ag-town-note" role="status">{{ t('town.dealings.loading') }}</p>
    <p v-else-if="failed && !dealings" class="ag-town-note" role="alert">{{ t('town.dealings.failed') }}</p>
    <template v-else-if="dealings">
      <div v-if="dealings.inTransit?.length" class="ag-town-ledger-block" data-testid="town-shipments">
        <p class="account-caption">{{ t('town.dealings.shipments') }}</p>
        <p class="ag-town-goods">
          <span v-for="shipment in dealings.inTransit" :key="`${shipment.good}-${shipment.state}-${shipment.arrivesAt ?? ''}`">{{ t('town.dealings.shipment', { good: good(shipment.good), amount: shipment.amount, state: t(`town.dealings.shipmentStates.${shipment.state}`) }) }}<template v-if="shipment.arrivesAt"> · {{ t('town.dealings.shipmentArrival', { time: when(shipment.arrivesAt) }) }}</template></span>
        </p>
        <p class="ag-town-note">{{ t('town.dealings.shipmentNote') }}</p>
      </div>
      <p v-if="!dealings.ready || !dealings.neighbours.length" class="ag-town-note">{{ t('town.dealings.none') }}</p>

      <!-- Open trade offers first: an answer is waited for. -->
      <section v-if="dealings.offers.length" class="ag-town-offers" data-testid="town-offers">
        <p class="account-caption">{{ t('town.dealings.offers') }}</p>
        <ul>
          <li v-for="offer in dealings.offers" :key="offer.id" :data-incoming="offer.incoming ? 'true' : undefined" data-testid="town-offer">
            <span>
              {{ t(offer.incoming ? 'town.dealings.incoming' : 'town.dealings.outgoing', { with: offer.with, give: good(offer.give.good), giveAmount: offer.give.amount, want: good(offer.want.good), wantAmount: offer.want.amount }) }}
              <small class="ag-town-inspector-aside">{{ t('town.dealings.until', { when: when(offer.until) }) }}</small>
            </span>
            <span class="ag-town-deal-actions">
              <template v-if="offer.incoming">
                <button type="button" class="btn btn-primary btn-sm" :disabled="busy" data-testid="town-offer-accept" @click="act('accept', () => answerOffer(offer.id, 'accept'))">{{ t('town.dealings.accept') }}</button>
                <button type="button" class="btn btn-secondary btn-sm" :disabled="busy" data-testid="town-offer-decline" @click="act('decline', () => answerOffer(offer.id, 'decline'))">{{ t('town.dealings.decline') }}</button>
              </template>
              <button v-else type="button" class="btn btn-secondary btn-sm" :disabled="busy" data-testid="town-offer-withdraw" @click="act('withdraw', () => answerOffer(offer.id, 'withdraw'))">{{ t('town.dealings.withdraw') }}</button>
            </span>
          </li>
        </ul>
      </section>

      <ul v-if="dealings.ready && dealings.neighbours.length" class="ag-town-deal-list">
        <li v-for="n in dealings.neighbours" :key="n.id" :data-level="n.relation.level" data-testid="town-deal-neighbour">
          <div class="ag-town-deal-head">
            <TownSeal :name="n.name" :tier="n.tier" :condition="n.condition" :size="28" decorative />
            <strong>{{ n.name }}</strong>
            <em>{{ t(`town.relation.levels.${n.relation.level}`) }}</em>
            <!-- 运动 (stage 5): broken off over the campaign (断交: no dealings), or hostile (they may clash). -->
            <em v-if="n.severed" data-tone="warn" data-testid="town-deal-severed">{{ t('town.relation.severed') }}</em>
            <em v-if="n.hostile" data-tone="warn" data-testid="town-deal-hostile">{{ t('town.relation.hostile') }}</em>
            <span class="ag-town-state" :data-tone="conditionTone(n.condition)"><Icon v-if="conditionIcon(n.condition)" :name="conditionIcon(n.condition)!" size="sm" aria-hidden="true" />{{ t(`town.status.${n.condition}`) }}</span>
          </div>
          <p class="ag-town-note">{{ t('town.dealings.goodsLine', { short: goodsList(n.short), spare: goodsList(n.spare) }) }}</p>
          <div class="ag-town-deal-actions">
            <!-- Grain only for a neighbour going hungry; the reason shows otherwise. -->
            <template v-if="n.aid.can">
              <button type="button" class="btn btn-primary btn-sm" :disabled="busy" data-testid="town-aid-quarter" @click="act('aid', () => sendAid(n.id, dealings!.aidDays[0]))">{{ t('town.dealings.aidQuarter', { days: daysText(n.aid.days, 2) }) }}</button>
              <button v-if="n.aid.mostDays > n.aid.days" type="button" class="btn btn-secondary btn-sm" :disabled="busy" data-testid="town-aid-half" @click="act('aid', () => sendAid(n.id, dealings!.aidDays[1]))">{{ t('town.dealings.aidHalf', { days: daysText(n.aid.mostDays, 2) }) }}</button>
            </template>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="busy || !n.gift.can" :aria-expanded="form?.to === n.id && form.kind === 'gift'" data-testid="town-gift-open" @click="open('gift', n.id)">{{ t('town.dealings.gift') }}</button>
            <button type="button" class="btn btn-secondary btn-sm" :disabled="busy || !n.offer.can" :aria-expanded="form?.to === n.id && form.kind === 'offer'" data-testid="town-offer-open" @click="open('offer', n.id)">{{ t('town.dealings.offer') }}</button>
          </div>
          <p v-if="why(n)" class="ag-town-note" data-testid="town-deal-why">{{ why(n) }}</p>

          <form v-if="form && form.to === n.id" class="ag-town-deal-form" data-testid="town-deal-form" @submit.prevent="submit(n.id)">
            <label>
              <span>{{ form.kind === 'offer' ? t('town.dealings.give') : t('town.dealings.good') }}</span>
              <select v-model="form.good" required data-testid="town-deal-good">
                <option v-for="g in myGoods" :key="g" :value="g">{{ good(g) }} ({{ dealings.stock[g] }})</option>
              </select>
            </label>
            <label>
              <span>{{ t('town.dealings.amount') }}</span>
              <input v-model.number="form.amount" type="number" min="1" :max="giveMost" required data-testid="town-deal-amount" />
            </label>
            <template v-if="form.kind === 'offer'">
              <label>
                <span>{{ t('town.dealings.want') }}</span>
                <select v-model="form.want" required data-testid="town-deal-want">
                  <option v-for="g in wantable(n)" :key="g" :value="g">{{ good(g) }}</option>
                </select>
              </label>
              <label>
                <span>{{ t('town.dealings.amount') }}</span>
                <input v-model.number="form.wantAmount" type="number" min="1" :max="dealings.barterMost" required data-testid="town-deal-want-amount" />
              </label>
            </template>
            <span class="ag-town-deal-actions">
              <button type="submit" class="btn btn-primary btn-sm" :disabled="busy" data-testid="town-deal-submit">{{ form.kind === 'offer' ? t('town.dealings.offerSend') : t('town.dealings.giftSend') }}</button>
              <button type="button" class="btn btn-secondary btn-sm" @click="form = null">{{ t('town.dealings.cancel') }}</button>
            </span>
          </form>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import TownSeal from './TownSeal.vue'
import { answerOffer, getDealings, offerBarter, sendAid, sendGift, type TownDealingNeighbour, type TownDealings } from '@/api/town'
import { conditionIcon, conditionTone, daysText, dealingWhy, pointsAmount } from './town'
import { formatDateTimeToMinute } from '@/utils/format'

const emit = defineEmits<{ changed: [] }>()
const { t, locale } = useI18n()
const unit = computed(() => t('town.unit'))

const dealings = ref<TownDealings | null>(null)
const failed = ref(false)
const busy = ref(false)
const notice = ref<{ text: string; tone: 'good' | 'warn' } | null>(null)
const form = ref<{ kind: 'gift' | 'offer'; to: string; good: string; amount: number; want: string; wantAmount: number } | null>(null)

const goods = ['wood', 'planks', 'stone', 'ore', 'tools', 'fish', 'smoked', 'wheat', 'flour', 'bread', 'wool', 'cloth', 'furniture']
const good = (id: string) => t(`town.goods.${id}`)
const when = (at: string) => formatDateTimeToMinute(at)
const goodsList = (ids: string[]) => (ids.length ? ids.map(good).join(String(locale.value).startsWith('zh') ? '、' : ', ') : t('town.dealings.nothing'))
const myGoods = computed(() => goods.filter((g) => (dealings.value?.stock[g] ?? 0) > 0))
const giveMost = computed(() => {
  if (!form.value || !dealings.value) return 1
  const most = form.value.kind === 'offer' ? dealings.value.barterMost : dealings.value.giftMost
  return Math.max(1, Math.min(most, dealings.value.stock[form.value.good] ?? 0))
})
/** What to ask a neighbour for: what it has plenty of first, then the rest. */
const wantable = (n: TownDealingNeighbour) => [...n.spare, ...goods.filter((g) => !n.spare.includes(g))].filter((g) => g !== form.value?.good)

/** The first reason something cannot be done with a neighbour now (grain's own when it is needed but held back). */
function why(n: TownDealingNeighbour): string {
  const held = [n.aid.why !== 'notNeeded' ? n.aid : null, n.gift, n.offer].find((a) => a && !a.can && a.why)
  if (!held?.why) return ''
  if (held.why === 'waiting' && held.next) return `${t('town.dealings.why.waiting')} ${t('town.dealings.why.waitingUntil', { when: when(held.next) })}`
  return t(`town.dealings.why.${held.why}`)
}

function open(kind: 'gift' | 'offer', to: string) {
  if (form.value?.to === to && form.value.kind === kind) {
    form.value = null
    return
  }
  const n = dealings.value?.neighbours.find((x) => x.id === to)
  // Offer what they are short of, where there is some to spare.
  const first = n?.short.find((g) => myGoods.value.includes(g)) ?? myGoods.value[0] ?? 'planks'
  form.value = { kind, to, good: first, amount: 1, want: n?.spare.find((g) => g !== first) ?? goods.find((g) => g !== first) ?? 'fish', wantAmount: 1 }
}

/** A panel as the page can always draw it, whatever an older or partial answer left out. */
function normalised(value: TownDealings | null | undefined): TownDealings {
  const v = (value ?? {}) as Partial<TownDealings>
  return {
    enabled: Boolean(v.enabled), ready: Boolean(v.ready), fund: Number(v.fund) || 0, stock: v.stock && typeof v.stock === 'object' ? v.stock : {},
    giftMost: v.giftMost || 10, barterMost: v.barterMost || 20, aidDays: Array.isArray(v.aidDays) ? v.aidDays : [0.25, 0.5],
    neighbours: Array.isArray(v.neighbours) ? v.neighbours : [], offers: Array.isArray(v.offers) ? v.offers : [],
    inTransit: Array.isArray(v.inTransit) ? v.inTransit : [],
  }
}

async function act(kind: 'aid' | 'gift' | 'offer' | 'accept' | 'decline' | 'withdraw', run: () => Promise<TownDealings>) {
  if (busy.value) return
  busy.value = true
  notice.value = null
  try {
    dealings.value = normalised(await run())
    notice.value = { text: t(`town.dealings.done.${kind}`), tone: 'good' }
    form.value = null
    emit('changed')
  } catch (error) {
    notice.value = { text: dealingWhy(error, t, when), tone: 'warn' }
  } finally {
    busy.value = false
  }
}

function submit(to: string) {
  const f = form.value
  if (!f) return
  if (f.kind === 'gift') void act('gift', () => sendGift(to, f.good, f.amount))
  else void act('offer', () => offerBarter(to, { good: f.good, amount: f.amount }, { good: f.want, amount: f.wantAmount }))
}

async function load() {
  try {
    dealings.value = normalised(await getDealings())
    failed.value = false
  } catch {
    failed.value = true
  }
}

onMounted(() => void load())
defineExpose({ refresh: load })
</script>
