<template>
  <!-- What went wrong, in its own words; then where it happened; then what came back. The parts are bands of the frame they
       stand in. Where the answer is folded, its floor opens it. -->
  <p v-if="detail.message" class="user-error-cause">{{ detail.message }}</p>
  <dl class="ag-rooms user-error-facts" data-pair style="--ag-rooms: 3">
    <div v-for="fact in facts" :key="fact.label">
      <dt>{{ fact.label }}</dt>
      <dd><span v-if="fact.badge" class="badge" :class="fact.badge">{{ fact.value }}</span><template v-else>{{ fact.value }}</template><small v-if="fact.note">{{ fact.note }}</small></dd>
    </div>
  </dl>
  <template v-if="detail.error_body && fold">
    <div class="ag-floor"><button type="button" class="btn btn-secondary" data-testid="account-error-body-toggle" :aria-expanded="open" @click="open = !open">{{ open ? t('accountInsights.errors.hideBody') : t('accountInsights.errors.showBody') }}</button></div>
    <pre v-if="open" class="user-error-body" data-testid="account-error-body">{{ detail.error_body }}</pre>
  </template>
  <SetSection v-else-if="detail.error_body" bare :title="t('usage.errors.detail.responseBody')">
    <pre class="user-error-body" data-testid="account-error-body">{{ detail.error_body }}</pre>
  </SetSection>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import SetSection from '@/components/common/SetSection.vue'
import { formatDateTime } from '@/utils/format'
import { statusMark } from './errorStatus'
import type { UserErrorRequestDetail } from '@/types'

const props = defineProps<{ detail: UserErrorRequestDetail; fold?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()

/** Six facts in two rows of three; one that is not known keeps its room. */
const facts = computed(() => {
  const d = props.detail
  return [
    { label: t('usage.errors.time'), value: d.created_at ? formatDateTime(d.created_at) : '—' },
    { label: t('usage.errors.model'), value: d.model || '—' },
    { label: t('usage.errors.endpoint'), value: d.inbound_endpoint || '—' },
    { label: t('usage.errors.status'), value: d.status_code || '—', badge: d.status_code ? statusMark(d.status_code) : undefined,
      note: d.upstream_status_code != null ? `${t('usage.errors.detail.upstreamStatus')} ${d.upstream_status_code}` : undefined },
    { label: t('usage.errors.category'), value: d.category ? t('usage.errors.categories.' + d.category) : '—' },
    { label: t('usage.errors.platform'), value: d.platform || '—' },
  ]
})
</script>

<style scoped>
:root body .user-error-cause:not(#ag) { margin: 0; padding: calc(var(--ag-u) * 1.5); background: var(--ag-paper); font-size: var(--ag-type-title); font-weight: 700; line-height: 24px; text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
.user-error-facts { margin: 0; }
/* The rooms of a row share two lines, so a name stands beside a name and a figure beside a figure, also where one room has a
   note under its figure. */
:root body .user-error-facts > div:not(#ag) { display: grid; grid-row: span 2; grid-template-rows: subgrid; justify-items: center; row-gap: 4px; min-width: 0; padding: 12px var(--ag-u); text-align: center; }
:root body .user-error-facts:has(small) dd:not(#ag) { min-height: 40px; }
:root body .user-error-facts dt:not(#ag) { align-self: end; font-size: var(--ag-type-caption); line-height: 16px; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .user-error-facts dd:not(#ag) { align-self: start; max-width: 100%; margin: 0; font-size: var(--ag-type-caption); font-weight: 600; line-height: 20px; overflow-wrap: anywhere; }
:root body .user-error-facts small:not(#ag) { display: block; font-size: var(--ag-type-caption); font-weight: 400; }
:root body .user-error-body:not(#ag) { max-height: 40vh; margin: 0; padding: var(--ag-u) calc(var(--ag-u) * 1.5); overflow: auto; border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-caption); line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
