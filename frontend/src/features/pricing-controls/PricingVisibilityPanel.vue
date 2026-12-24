<template>
  <!-- Whose prices the plaza and the group pages show. On the pricing page it is a view of its own (`open`); elsewhere it
       waits behind a free button on the axis. Each provider is a setting: name at the left wall, switch at the right. -->
  <component :is="open ? 'section' : 'details'" class="price-visibility" :class="!open && (unfolded ? 'ag-frameless' : 'ag-controls')" data-testid="provider-pricing-controls" :aria-label="open ? (zh ? '供应商报价展示' : 'Provider price visibility') : undefined" @toggle="unfolded = ($event.target as HTMLDetailsElement).open">
    <!-- Closed it is one of the page's controls; open it ends in a frame, and the next one keeps a section's distance. -->
    <summary v-if="!open">{{ zh ? '供应商报价展示' : 'Provider price visibility' }}<Icon name="chevronDown" size="xs" aria-hidden="true" /></summary>
    <!-- Nothing was ever read: there is no last state to show, only the way to try again. -->
    <EmptyState v-if="error && !providers.length && !loading" class="price-visibility-body" role="alert" :title="zh ? '报价展示设置加载失败' : 'Could not load the price visibility settings'" retry @retry="load" />
    <div v-else class="ag-rooms price-visibility-body" style="--ag-rooms: 1">
      <!-- A switch here acts at once and for every customer: what it does is said before it is pressed. -->
      <p class="price-visibility-line">{{ t('admin.channels.catalog.visibilityHint') }}</p>
      <div v-if="error && providers.length" role="alert" class="price-visibility-line"><StatusMark state="warn" /><span>{{ zh ? '设置未能读取或保存，显示的是上次确认的状态。' : 'Settings could not be read or saved. The last confirmed state is shown.' }}</span><button type="button" :disabled="loading" @click="load">{{ zh ? '重试' : 'Retry' }}</button></div>
      <!-- On their way: the settings' own rows in pale lines. -->
      <div v-if="loading && !providers.length" class="ag-rooms price-visibility-providers" style="--ag-rooms: 2" role="status">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-for="room in 4" :key="room" class="price-visibility-waiting" aria-hidden="true"><span class="ag-waiting" /></div>
      </div>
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
import EmptyState from '@/components/common/EmptyState.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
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
const unfolded = ref(false)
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
.price-visibility { min-width: 0; }
/* Its word is a free button, at least as wide as those at the foot of the page, on the axis (contract: no bar from wall to wall on a
   page); what it opens is a frame of its own under it. */
:root body .price-visibility > summary:not(#ag):not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); box-sizing: border-box; width: fit-content; min-width: calc((100% - 2 * var(--ag-pad-room) - 3 * var(--ag-gap-group)) / 4); min-height: var(--ag-control); margin-inline: auto; padding: 0 var(--ag-space-05); border: var(--ag-line) solid var(--ag-rule) !important; font-size: var(--ag-type-body); font-weight: 400; line-height: var(--ag-lead-body); cursor: pointer; list-style: none; }
:root body .price-visibility > summary:not(#ag):not(#ag)::before, .price-visibility > summary::-webkit-details-marker { content: none; display: none; }
:root body .price-visibility > summary:hover:not(#ag) { background: var(--ag-hover); }
.price-visibility[open] > summary > svg { transform: rotate(180deg); }
:root body details.price-visibility > .price-visibility-body:not(#ag) { margin-top: var(--ag-gap-group); border: var(--ag-line) solid var(--ag-rule) !important; }
.price-visibility-waiting { display: flex; align-items: center; min-height: var(--ag-band); }
:root body .price-visibility-provider:not(#ag) { min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-06); }
/* Fours, threes, else pairs: only pairs can leave one over, and it takes its row. */
.price-visibility-providers[data-odd] > :last-child { grid-column: 1 / -1; }
:root body .price-visibility-line:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* What went wrong, then the way to try again at its end, like every notice of these pages. */
:root body .price-visibility-line[role='alert']:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
:root body .price-visibility-line > button:not(#ag) { min-height: var(--ag-size-xs); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
@media (max-width: 767px) {
  :root body .price-visibility-line[role='alert']:not(#ag) { display: block; }
  .price-visibility-line > .status-mark { margin-inline-end: var(--ag-gap-icon); }
  :root body .price-visibility-line > button:not(#ag) { min-height: var(--ag-control); margin-inline-start: var(--ag-gap-icon); }
}
@media (max-width: 767px) { :root body .price-visibility > summary:not(#ag):not(#ag) { width: 100%; } .price-visibility-providers { grid-template-columns: minmax(0, 1fr); } :root body .price-visibility-provider:not(#ag) { padding-inline: var(--ag-space-05); } }
</style>
