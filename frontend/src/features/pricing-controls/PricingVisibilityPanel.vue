<template>
  <!-- Whose prices the plaza and the group pages show. On the pricing page it is a view of its own (`open`); elsewhere it
       waits behind its name. Each provider is a setting: name at the left wall, switch at the right. -->
  <component :is="open ? 'section' : 'details'" class="price-visibility" data-testid="provider-pricing-controls" :aria-label="open ? (zh ? '供应商报价展示' : 'Provider price visibility') : undefined">
    <summary v-if="!open">{{ zh ? '供应商报价展示' : 'Provider price visibility' }}<Icon name="chevronDown" size="xs" aria-hidden="true" /></summary>
    <div class="price-visibility-body">
      <!-- A switch here acts at once and for every customer: what it does is said before it is pressed. -->
      <p class="price-visibility-line">{{ t('admin.channels.catalog.visibilityHint') }}</p>
      <div v-if="error" role="alert" class="ag-title-card">
        <div class="ag-title-side" />
        <p>{{ zh ? '设置未能读取或保存，显示的是上次确认的状态。' : 'Settings could not be read or saved. The last confirmed state is shown.' }}</p>
        <div class="ag-title-side"><button type="button" class="btn btn-secondary" :disabled="loading" @click="load">{{ zh ? '重试' : 'Retry' }}</button></div>
      </div>
      <p v-if="loading && !providers.length" class="price-visibility-line" role="status">{{ t('common.loading') }}</p>
      <div v-if="providers.length" class="ag-rooms price-visibility-providers" :data-odd="providers.length % columns ? '' : undefined" :style="{ '--ag-rooms': columns }">
        <SettingRow
          v-for="provider in providers"
          :key="provider.id"
          class="price-visibility-provider"
          :label="platformLabel(provider.id)"
          :control-id="`${fieldId}-${provider.id}`"
        >
          <Toggle
            :id="`${fieldId}-${provider.id}`"
            compact
            :model-value="!policy.hidden_providers.includes(provider.id)"
            :aria-label="`${platformLabel(provider.id)} ${zh ? '展示报价' : 'show prices'}`"
            :disabled="loading"
            :aria-busy="saving || undefined"
            @update:model-value="toggle(provider.id)"
          />
        </SettingRow>
      </div>
      <p v-if="policy.updated_at" class="price-visibility-line" role="status">{{ zh ? '上次保存' : 'Last saved' }} {{ new Date(policy.updated_at).toLocaleString(locale) }}</p>
    </div>
  </component>
</template>
<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { platformLabel } from '@/utils/platformColors'
import { getPricingVisibility, setPricingVisibility, type PricingVisibility } from './api'
const emit = defineEmits<{ changed: [] }>()
defineProps<{ open?: boolean }>()
const { t, locale } = useI18n()
const fieldId = useId()
const zh = computed(() => locale.value.startsWith('zh'))
const policy = ref<PricingVisibility>({ hidden_providers: [] })
const providers = ref<Array<{ id: string; visible: boolean }>>([])
// Every row is full: thirds or quarters when the providers divide so, else halves with the last one across.
const columns = computed(() => providers.value.length % 4 === 0 ? 4 : providers.value.length % 3 === 0 ? 3 : 2)
const loading = ref(false)
const saving = ref(false)
const error = ref(false)
async function load() {
  loading.value = true
  try { const data = await getPricingVisibility(); if (!Array.isArray(data.providers) || !Array.isArray(data.policy?.hidden_providers)) throw new Error('Invalid visibility response'); policy.value = data.policy; providers.value = data.providers; error.value = false }
  catch { error.value = true }
  finally { loading.value = false }
}
async function toggle(provider: string) {
  // A press while the last one is being saved does nothing. The switches are not disabled for it: the pressed one would lose the focus.
  if (saving.value || loading.value) return
  saving.value = true
  try { const saved = await setPricingVisibility(provider, policy.value.hidden_providers.includes(provider)); if (!Array.isArray(saved?.hidden_providers)) throw new Error('Invalid visibility response'); policy.value = saved; error.value = false; emit('changed') }
  catch { error.value = true }
  finally { saving.value = false }
}
onMounted(load)
</script>
<style scoped>
.price-visibility { min-width: 0; background: var(--ag-paper); }
:root body .price-visibility:not(.ag-set > *):not(#ag) { border: 1px solid var(--ag-rule); }
.price-visibility-body { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-rule); }
.price-visibility[open] > .price-visibility-body { border-top: 1px solid var(--ag-rule); }
/* It opens like every other fold of these pages: its word on the axis, a chevron after it. */
:root body .price-visibility > summary:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: var(--ag-band); padding: 0 var(--ag-u); font-size: var(--ag-type-body); font-weight: 400; cursor: pointer; list-style: none; }
:root body .price-visibility > summary:not(#ag):not(#ag)::before, .price-visibility > summary::-webkit-details-marker { content: none; display: none; }
:root body .price-visibility > summary:is(:hover, :focus-visible):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
.price-visibility[open] > summary > svg { transform: rotate(180deg); }
:root body .price-visibility-provider:not(#ag) { min-height: var(--ag-band); padding: 4px calc(var(--ag-u) * 1.5); }
/* Fours, threes, else pairs: only pairs can leave one over, and it takes its row. */
.price-visibility-providers[data-odd] > :last-child { grid-column: 1 / -1; }
:root body .price-visibility-line:not(#ag), :root body .price-visibility .ag-title-card > p:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 8px var(--ag-u); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
:root body .price-visibility .ag-title-card > p:not(#ag) { font-size: var(--ag-type-body); color: var(--ag-crit-ink) !important; }
@media (max-width: 767px) { .price-visibility-providers { grid-template-columns: minmax(0, 1fr); } :root body .price-visibility-provider:not(#ag) { padding-inline: var(--ag-u); } }
</style>
