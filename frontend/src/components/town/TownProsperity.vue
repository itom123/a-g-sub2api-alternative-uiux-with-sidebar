<template>
  <section class="town-prosperity" data-testid="town-prosperity" :data-stage="value.stage">
    <header><span class="account-caption">{{ t('town.prosperity.title') }}</span><strong>{{ t(`town.prosperity.stages.${value.stage}`) }}</strong></header>
    <dl>
      <div><dt>{{ t('town.prosperity.contribution') }}</dt><dd>{{ t('town.prosperity.points', { count: contributionText, unit: t('town.unit') }) }}</dd></div>
      <div><dt>{{ t('town.prosperity.continuity') }}</dt><dd>{{ t('town.prosperity.weeks', { count: value.qualifyingWeeks }) }}</dd></div>
      <div><dt>{{ t('town.prosperity.facilities') }}</dt><dd>{{ t('town.prosperity.level', { count: value.commitment }) }}</dd></div>
      <div><dt>{{ t('town.prosperity.production') }}</dt><dd>{{ value.workplaces === null ? t('town.prosperity.verifying') : `${value.workplaces} / ${value.requiredWorkplaces}` }}</dd></div>
    </dl>
    <p class="ag-town-note">{{ t('town.prosperity.explain') }}</p>
    <details>
      <summary>{{ t('town.prosperity.requirements') }}</summary>
      <p class="ag-town-note">{{ t('town.prosperity.rule', { amount: pointsText(value.requiredContribution, displayLocale), unit: t('town.unit'), weeks: value.requiredWeeks,
        weekly: pointsText(value.requiredWeekContribution, displayLocale), tenure: value.requiredTenure, homes: value.requiredHomes,
        residents: value.requiredResidents, workplaces: value.requiredWorkplaces }) }}</p>
      <ul><li v-for="key in criteria" :key="key" :data-met="value.checks[key]">
        <span>{{ t(`town.prosperity.checks.${key}`) }}</span><span>{{ t(value.checks[key] ? 'town.prosperity.met' : 'town.prosperity.pending') }}</span>
      </li></ul>
    </details>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import type { TownProsperity } from '@/api/town'
import { pointsText } from './town'
const props = defineProps<{ value: TownProsperity; locale: string }>()
const displayLocale = computed(() => props.locale.startsWith('zh') ? 'zh' : 'en')
const contributionText = computed(() => {
  const value = Number.isFinite(props.value.contribution30) ? Math.max(0, props.value.contribution30) : 0
  const format = new Intl.NumberFormat(displayLocale.value === 'zh' ? 'zh-CN' : 'en-US', { maximumFractionDigits: 2 })
  return value > 0 && value < .01 ? `<${format.format(.01)}` : format.format(value)
})
const { t } = useI18n()
const criteria = ['volume', 'continuity', 'construction', 'production', 'infrastructure', 'supply'] as const
</script>

<style scoped>
.town-prosperity { margin-top: 18px; padding-top: 14px; border-top: 1px solid var(--border-color, #8886); }
header,dl>div,li { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
header { flex-wrap: wrap; }
strong { font-weight: 600; }
dl { display: grid; gap: 6px; margin: 12px 0; }
dt { font-size: 12px; }
dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
summary { cursor: pointer; font-size: 12px; padding: 8px 0; }
ul { display: grid; gap: 5px; padding: 0; list-style: none; font-size: 12px; }
li[data-met="false"] { opacity: .7; }
li span:last-child { flex-shrink: 0; }
</style>
