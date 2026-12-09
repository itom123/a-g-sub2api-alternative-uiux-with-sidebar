<template>
  <!-- 运动 (stage 5; owner, 8–9 December 2026: "事件 ... directly reference from what happened in the Cultural
       Revolution ... ideology influence ... conflicts with other towns ... real influence on cities and users").
       The wave over the county today, the town's 热度 and 派性, who answers for it, what waits for an answer (each
       answer with its stated cost), the 牛棚 and 平反, the town's losses, and today's events in neutral words.
       Nothing here touches 工分, the balance or the ledger; the losses are the town's own and permanent. -->
  <section class="card account-card ag-town-fact ag-town-campaign" data-testid="town-campaign" :data-tone="heatTone === 'crit' ? 'crit' : undefined">
    <p class="account-caption">{{ t('town.campaign.title') }}</p>
    <p class="ag-town-figure" data-testid="town-campaign-wave">{{ waveLine }}</p>
    <OpsMeter size="sm" :value="fervour" :tone="heatTone" :ticks="[40, 70]" :scale="heatScale" :label="t('town.campaign.fervour')" :value-text="t('town.campaign.fervourValue', { value: fervour })" />
    <div class="ag-town-leaning" role="img" data-testid="town-campaign-leaning" :aria-label="t('town.campaign.alignmentValue', { side: sideText })">
      <span class="ag-town-leaning-track"><i :style="{ left: `${leaningAt}%` }" /></span>
      <span class="ag-town-leaning-ends" aria-hidden="true"><small>{{ t('town.campaign.conservative') }}</small><small>{{ t('town.campaign.alignment') }} · {{ sideText }}</small><small>{{ t('town.campaign.radical') }}</small></span>
    </div>
    <p class="ag-town-line" data-testid="town-campaign-leader">{{ manual ? t('town.campaign.leaderPlayer', { stance: t(`town.campaign.stance.${ideology.stance ?? 'none'}`) }) : t('town.campaign.leaderOfficial', { official }) }}</p>
    <p v-if="ideology.seized" class="ag-town-line" data-tone="warn" data-testid="town-campaign-seized">{{ t('town.campaign.seized', { phrase: seizedPhrase }) }}</p>
    <p v-if="ideology.team !== undefined" class="ag-town-line" data-testid="town-campaign-team">{{ t('town.campaign.team', { date: dayText(ideology.team, t) }) }}</p>

    <template v-if="ideology.pending.length">
      <p class="account-caption ag-town-land-sub">{{ t('town.campaign.waiting') }}</p>
      <article v-for="p in ideology.pending" :key="p.id" class="ag-town-answer" :data-kind="p.kind" data-testid="town-campaign-pending">
        <p class="ag-town-answer-head">
          <b>{{ t(`town.campaign.kinds.${p.kind}`) }}<template v-if="p.raid"> · {{ t('town.campaign.raid') }}</template></b>
          <small>{{ p.roles.length ? t('town.campaign.named', { roles: rolesText(p.roles, t) }) : '' }}{{ p.roles.length ? ' · ' : '' }}{{ t('town.campaign.until', { date: dayText(p.until, t) }) }}</small>
        </p>
        <p v-if="answering(p.id)" class="ag-town-line" data-testid="town-campaign-answered">{{ t('town.campaign.answered') }}</p>
        <div v-else class="ag-town-answers" role="group" :aria-label="t(`town.campaign.kinds.${p.kind}`)">
          <button v-for="r in RESPONSES" :key="r" type="button" class="btn btn-secondary btn-sm" :data-choice="r" :disabled="busy || !manual || cost(r) > fund"
            :title="cost(r) > fund ? t('town.campaign.shortFund') : undefined" @click="emit('order', { respond: { event: p.id, choice: r } })">
            <span>{{ t(`town.campaign.responses.${r}`) }}</span>
            <small>{{ consequence(p.kind, r) }}</small>
          </button>
        </div>
        <p v-if="!manual" class="ag-town-note">{{ t('town.campaign.officialWillAnswer') }}</p>
      </article>
    </template>

    <template v-if="ideology.detained > 0">
      <p class="account-caption ag-town-land-sub">{{ t('town.campaign.cowshed') }}</p>
      <p class="ag-town-line" data-tone="warn" data-testid="town-campaign-held">{{ t('town.campaign.held', { count: ideology.detained, roles: heldRoles }) }}</p>
      <p class="ag-town-line">{{ t('town.campaign.heldUntil', { date: dayText(heldUntil, t) }) }}</p>
      <div class="ag-town-answers">
        <button type="button" class="btn btn-secondary btn-sm" data-testid="town-campaign-rehabilitate" :disabled="busy || rehabilitating || rehabilitateCost > fund"
          :title="rehabilitateCost > fund ? t('town.campaign.shortFund') : undefined" @click="emit('order', { rehabilitate: true })">
          <span>{{ rehabilitating ? t('town.campaign.rehabilitating') : t('town.campaign.rehabilitate') }}</span>
          <small>{{ t('town.campaign.rehabilitateCost', { points: rehabilitateCost }) }}</small>
        </button>
      </div>
    </template>

    <p class="account-caption ag-town-land-sub">{{ t('town.campaign.losses') }}</p>
    <!-- Each figure kept whole on its line (a Chinese label would otherwise break between any two characters). -->
    <p class="ag-town-line ag-town-losses" data-testid="town-campaign-losses" :data-tone="ideology.losses.deaths > 0 ? 'warn' : undefined">
      <template v-for="(k, i) in LOSSES" :key="k"><template v-if="i"> · </template><span>{{ t(`town.campaign.lossesParts.${k}`, { count: ideology.losses[k] }) }}</span></template>
    </p>

    <template v-if="today.length">
      <p class="account-caption ag-town-land-sub">{{ t('town.campaign.today') }}</p>
      <ul class="ag-town-orders" data-testid="town-campaign-today">
        <li v-for="e in today" :key="e.id" :data-kind="e.kind"><span>{{ campaignLine(e, t) }}</span></li>
      </ul>
    </template>

    <template v-if="manual">
      <p class="account-caption ag-town-land-sub">{{ t('town.campaign.stance.title') }}</p>
      <div class="tabs" role="radiogroup" :aria-label="t('town.campaign.stance.title')" data-testid="town-campaign-stance">
        <button v-for="s in STANCES" :key="s" type="button" role="radio" :class="['tab', 'text-xs', { 'tab-active': ideology.stance === s }]" :aria-checked="ideology.stance === s"
          :disabled="busy || stancePending" :data-stance="s" @click="ideology.stance !== s && emit('order', { stance: s })">{{ t(`town.campaign.stance.${s}`) }}</button>
      </div>
      <p class="ag-town-note">{{ t('town.campaign.stance.note') }}</p>
    </template>
    <p class="ag-town-note">{{ manual ? t('town.campaign.noteManual') : t('town.campaign.noteAuto') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import OpsMeter from '@/views/admin/ops/components/OpsMeter.vue'
import type { TownEventKind, TownIdeology, TownOrder, TownOrderView, TownResponse, TownStance } from '@/api/town'
import { campaignLine, dayText, rolesText, temperWords } from './town'

const props = defineProps<{
  ideology: TownIdeology
  /** The player holds 事件 (亲自): what waits is theirs to answer, and their stance leads. */
  manual: boolean
  /** The official who answers otherwise, in words ("the hands-on town head"). */
  official: string
  /** The public fund now (points): answers and 平反 are paid from it. */
  fund: number
  orders: TownOrderView[]
  busy?: boolean
}>()
const emit = defineEmits<{ order: [order: TownOrder] }>()
const { t } = useI18n()

const RESPONSES: TownResponse[] = ['join', 'production', 'protect', 'mediate', 'team']
const STANCES: TownStance[] = ['zealous', 'moderate', 'protective']
const LOSSES = ['deaths', 'detained', 'injured', 'left'] as const
/** Points an answer costs, as the engine charges them (town/src/events.ts). */
const COST: Record<TownResponse, number> = { join: 0, production: 0, protect: 0, mediate: 15, team: 30 }
const REHABILITATE_COST = 12
const cost = (r: TownResponse) => COST[r]

const fervour = computed(() => Math.max(0, Math.min(100, Math.round(props.ideology.fervour))))
const heatTone = computed(() => (fervour.value >= 70 ? 'crit' : fervour.value >= 40 ? 'warn' : 'neutral'))
const heatScale = computed(() => [{ at: 40, label: t('town.campaign.heated') }, { at: 70, label: t('town.campaign.fevered') }])
const leaningAt = computed(() => Math.max(2, Math.min(98, (props.ideology.alignment + 100) / 2)))
const sideText = computed(() => {
  const a = props.ideology.alignment
  return Math.abs(a) < 15 ? t('town.campaign.sides.middle') : t(a < 0 ? 'town.campaign.sides.conservative' : 'town.campaign.sides.radical', { value: Math.abs(Math.round(a)) })
})
const waveLine = computed(() => {
  const c = props.ideology.campaign
  if (!c.theme) return t('town.campaign.between')
  const phase = c.intensity >= 0.65 ? 'peak' : c.intensity >= 0.3 ? 'spreading' : 'low'
  return t('town.campaign.wave', { theme: t(`town.campaign.themes.${c.theme}`), phase: t(`town.campaign.phases.${phase}`) })
})
const seizedPhrase = computed(() => (props.ideology.seized ? temperWords(props.ideology.seized.temperament, t).phrase : ''))
const heldRoles = computed(() => rolesText(props.ideology.held.flatMap((h) => Array.from({ length: h.count }, () => h.role)), t))
const heldUntil = computed(() => props.ideology.held.reduce((most, h) => Math.max(most, h.until), 0))
const rehabilitateCost = computed(() => REHABILITATE_COST * props.ideology.detained)
const today = computed(() => props.ideology.today.filter((e) => !e.pending))

/** An order of this kind on its way (the card waits for the town's answer). */
const queued = (match: (o: TownOrderView) => boolean) => props.orders.some((o) => o.state === 'queued' && match(o))
const answering = (event: string) => queued((o) => 'respond' in o.command && o.command.respond.event === event)
const rehabilitating = computed(() => queued((o) => 'rehabilitate' in o.command))
const stancePending = computed(() => queued((o) => 'stance' in o.command))

/** What an answer does, in a few words; a seizure's answers are about holding the hall. */
function consequence(kind: TownEventKind, r: TownResponse): string {
  if (kind === 'seizure' && (r === 'protect' || r === 'mediate' || r === 'team' || r === 'join')) return t(`town.campaign.consequences.seizure.${r}`)
  if (kind === 'fighting' && r === 'protect') return t('town.campaign.consequences.fightingProtect')
  return t(`town.campaign.consequences.${r}`)
}
</script>
