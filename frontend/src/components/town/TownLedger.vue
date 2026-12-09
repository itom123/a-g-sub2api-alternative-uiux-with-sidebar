<template>
  <!-- 全镇台账: figures from the latest server save (people, labour, the three sectors, supplies,
       food, stores, spirit), with the policy line (大方针) that plans its open land. Words are the period's own. -->
  <section class="card account-card ag-town-ledger" data-testid="town-ledger">
    <header class="account-section-head">
      <h3 class="account-section-title">{{ t('town.ledger.title') }}</h3>
      <p v-if="policy" class="account-section-meta" data-testid="town-policy">{{ t('town.ledger.policy') }} · <strong>{{ locale === 'zh' ? policy.zh : policy.en }}</strong></p>
    </header>
    <p v-if="ledger" class="ag-town-note" data-testid="town-ledger-settled">
      <template v-if="settlementTime">{{ t('town.ledger.settled') }} <time :datetime="settledAt">{{ settlementTime }}</time></template>
      <template v-else>{{ t('town.ledger.settlementPending') }}</template>
      {{ t('town.ledger.reservedNote') }}
    </p>
    <p v-if="!ledger" class="ag-town-note">{{ t('town.ledger.unavailable') }}</p>
    <template v-else>
      <dl class="ag-town-ledger-grid">
        <div data-row="people">
          <dt>{{ t('town.ledger.people') }}</dt>
          <dd><b>{{ t('town.ledger.peopleValue', { total: number(ledger.people.total) }) }}</b> · {{ t('town.ledger.homes', { homes: number(ledger.homes) }) }}</dd>
          <dd class="ag-town-inspector-aside">{{ t('town.ledger.peopleSplit', { settlers: number(ledger.people.settlers), citizens: number(ledger.people.citizens) }) }}</dd>
        </div>
        <div data-row="labour">
          <dt>{{ t('town.ledger.labour') }}</dt>
          <dd>{{ t('town.ledger.labourValue', { employed: number(ledger.labour.employed), jobs: number(ledger.labour.jobs) }) }}</dd>
          <dd><OpsMeter size="sm" :value="share(ledger.labour.employed, ledger.labour.jobs)" :tone="ledger.labour.employed < ledger.labour.jobs ? 'warn' : undefined" :label="t('town.ledger.labour')" :value-text="`${share(ledger.labour.employed, ledger.labour.jobs)}%`" /></dd>
        </div>
        <div data-row="spirit">
          <dt>{{ t('town.ledger.spirit') }}</dt>
          <dd><b>{{ t(`town.ledger.spirits.${spirit}`) }}</b> ({{ ledger.spirit > 0 ? '+' : '' }}{{ ledger.spirit }})</dd>
        </div>
        <div data-row="larder">
          <dt>{{ t('town.ledger.larder') }}</dt>
          <dd>{{ t('town.ledger.larderValue', { stored: number(ledger.larder.stored) }) }}</dd>
          <dd class="ag-town-inspector-aside">{{ t('town.ledger.larderRate', { eaten: number(ledger.larder.eaten) }) }}</dd>
          <dd v-if="ledger.larder.rotted > 0" class="ag-town-inspector-aside">{{ t('town.ledger.larderRot', { rotted: number(ledger.larder.rotted) }) }}</dd>
        </div>
      </dl>

      <div class="ag-town-ledger-block" data-row="sectors">
        <p class="account-caption">{{ t('town.ledger.sectors') }}</p>
        <div class="ag-town-sector-bar" role="img" :aria-label="sectorLabel">
          <span v-for="s in sectors" :key="s.sector" :data-sector="s.sector" :style="{ flexGrow: s.count }" />
        </div>
        <p class="ag-town-goods">
          <span v-for="s in sectors" :key="s.sector" :data-sector="s.sector"><i aria-hidden="true" />{{ t(`town.inspect.sectors.${s.sector}`) }} <b>{{ s.count }}</b></span>
        </p>
      </div>

      <div class="ag-town-ledger-block" data-row="works">
        <p class="account-caption">{{ t('town.ledger.works') }}</p>
        <p class="ag-town-goods">
          <span v-for="w in works" :key="w.status" :data-tone="w.tone">{{ t(`town.inspect.status.${w.status}`) }} <b>{{ w.count }}</b></span>
          <span v-if="ledger.sites > 0">{{ t('town.ledger.sites', { count: ledger.sites }) }}</span>
        </p>
      </div>

      <div v-if="ledger.needs.length" class="ag-town-ledger-block" data-row="needs">
        <p class="account-caption">{{ t('town.ledger.needs') }}</p>
        <dl class="ag-town-ledger-needs">
          <div v-for="n in ledger.needs" :key="n.need">
            <dt>{{ t(`town.inspect.needNames.${n.need}`) }}</dt>
            <dd><OpsMeter size="sm" :value="share(n.met, n.of)" :tone="share(n.met, n.of) < 50 ? 'warn' : undefined" :label="t(`town.inspect.needNames.${n.need}`)" :value-text="t('town.ledger.needValue', { met: n.met, of: n.of })" /></dd>
          </div>
        </dl>
      </div>

      <div class="ag-town-ledger-block" data-row="stores">
        <p class="account-caption">{{ t('town.ledger.stores') }}</p>
        <p v-if="ledger.stores.length" class="ag-town-goods">
          <span v-for="g in ledger.stores" :key="g.good">{{ t(`town.goods.${g.good}`) }} <b>{{ number(g.amount) }}</b></span>
        </p>
        <p v-else class="ag-town-note">{{ t('town.ledger.storesEmpty') }}</p>
      </div>

      <div v-if="policy && policy.works.length" class="ag-town-ledger-block" data-row="planned">
        <p class="account-caption">{{ t('town.ledger.works_planned') }}</p>
        <p class="ag-town-goods">
          <span v-for="w in policy.works" :key="w.kind" :data-sector="w.sector"><i aria-hidden="true" />{{ locale === 'zh' ? w.zh : w.en }}</span>
        </p>
      </div>
      <!-- The line's works still to come keep to the town's 编制: each says the rating and level it waits for. -->
      <div v-if="policy && policy.waiting && policy.waiting.length" class="ag-town-ledger-block" data-row="waiting">
        <p class="account-caption">{{ t('town.ledger.works_waiting') }}</p>
        <p class="ag-town-goods">
          <span v-for="w in policy.waiting" :key="w.kind" :data-sector="w.sector" data-waiting="true"><i aria-hidden="true" />{{ locale === 'zh' ? w.zh : w.en }} <small>{{ needsText(w.needs) }}</small></span>
        </p>
      </div>
      <p class="ag-town-note">
        {{ t('town.ledger.land', { fields: ledger.fields, parks: ledger.parks, ruins: ledger.ruins }) }}<template v-if="ledger.sick || ledger.burning"> · {{ t('town.ledger.trouble', { sick: ledger.sick, burning: ledger.burning }) }}</template>
      </p>
      <p class="ag-town-note">{{ t('town.ledger.note') }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import { spiritWord, type TownLedger, type TownPolicyLine, type TownSector } from './town'

const props = defineProps<{
  ledger: TownLedger | null
  policy?: TownPolicyLine | null
  locale: 'zh' | 'en'
  settledAt?: string
}>()

/** What a waiting work needs: a rating's level (工业, 电力, 水利), more use (farms and services), or a free place. */
const needsText = (needs?: { slot: string; level: number }) => {
  if (!needs) return t('town.ledger.waitNeeds.count')
  if (needs.slot === 'farming' || needs.slot === 'services') return t('town.ledger.waitNeeds.use')
  return t(`town.ledger.waitNeeds.${needs.slot}`, { level: needs.level })
}
const { t } = useI18n()
const settlementTime = computed(() => {
  if (!props.settledAt || !Number.isFinite(Date.parse(props.settledAt))) return null
  return new Intl.DateTimeFormat(props.locale === 'zh' ? 'zh-CN' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(props.settledAt))
})

const number = (n: number) => new Intl.NumberFormat(props.locale === 'zh' ? 'zh-CN' : 'en-US').format(n)
const share = (part: number, whole: number) => (whole > 0 ? Math.round(Math.max(0, Math.min(1, part / whole)) * 100) : 0)
const spirit = computed(() => spiritWord(props.ledger?.spirit ?? 0))
const sectors = computed(() => ([1, 2, 3] as TownSector[]).map((sector) => ({ sector, count: props.ledger?.sectors[sector] ?? 0 })))
const sectorLabel = computed(() => sectors.value.map((s) => `${t(`town.inspect.sectors.${s.sector}`)} ${s.count}`).join(', '))
/** What the workplaces are doing: every state with any, the held-up ones marked. */
const works = computed(() =>
  Object.entries(props.ledger?.works ?? {})
    .filter(([, count]) => count > 0)
    .map(([status, count]) => ({ status, count, tone: ['working', 'idle', 'building'].includes(status) ? undefined : 'warn' })),
)
</script>
