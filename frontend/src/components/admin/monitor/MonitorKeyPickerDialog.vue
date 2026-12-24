<template>
  <BaseDialog
    :show="show"
    :title="t('admin.channelMonitor.form.selectKeyTitle')"
    width="wide"
    @close="$emit('close')"
  >
    <!-- One key is one row and the whole row is its button. -->
    <div class="ag-sections">
      <div class="ag-form"><SearchInput v-model="search" class="ag-wide" :placeholder="t('keys.searchPlaceholder')" /></div>
      <div v-if="loading" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('common.loading') }}</span></div>
      <div v-else-if="filteredKeys.length === 0" class="ag-room-state monitor-key-none">
        <p>{{ t('admin.channelMonitor.form.noActiveKey') }}</p>
        <small>{{ t('admin.channelMonitor.form.selectKeyHint') }}</small>
      </div>
      <ul v-else class="monitor-keys">
        <li v-for="k in filteredKeys" :key="k.id">
          <button type="button" @click="$emit('pick', k)">
            <strong :title="k.name">{{ k.name }}</strong>
            <span>{{ maskApiKey(k.key) }}</span>
            <span>
              <GroupBadge
                v-if="k.group"
                :name="k.group.name"
                :platform="k.group.platform"
                :subscription-type="k.group.subscription_type"
                :rate-multiplier="k.group.rate_multiplier"
                :user-rate-multiplier="userGroupRates[k.group.id]"
              />
              <template v-else>—</template>
            </span>
          </button>
        </li>
      </ul>
    </div>
    <template #footer>
      <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ApiKey } from '@/types'
import type { Provider } from '@/api/admin/channelMonitor'
import BaseDialog from '@/components/common/BaseDialog.vue'
import GroupBadge from '@/components/common/GroupBadge.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { maskApiKey } from '@/utils/maskApiKey'

const props = withDefaults(defineProps<{
  show: boolean
  loading: boolean
  keys: ApiKey[]
  provider: Provider
  userGroupRates?: Record<number, number>
}>(), {
  userGroupRates: () => ({}),
})

defineEmits<{
  (e: 'close'): void
  (e: 'pick', key: ApiKey): void
}>()

const { t } = useI18n()

const search = ref('')

watch(() => props.show, (shown) => {
  if (!shown) search.value = ''
})

const filteredKeys = computed<ApiKey[]>(() => {
  const q = search.value.trim().toLowerCase()
  return props.keys.filter((k) => {
    if (k.group?.platform !== props.provider) return false
    if (!q) return true
    return (
      k.name.toLowerCase().includes(q) ||
      k.key.toLowerCase().includes(q) ||
      (k.group?.name || '').toLowerCase().includes(q)
    )
  })
})
</script>

<style scoped>
.monitor-keys { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }
/* The soft line lies in the gap, so every row keeps its height. */
.monitor-keys > li + li::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
.monitor-keys > li { position: relative; }
:root body .monitor-keys button:not(#ag) { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 4fr) minmax(0, 5fr); align-items: center; gap: var(--ag-space-05); width: 100%; min-height: var(--ag-row-list); padding: var(--ag-space-03) var(--ag-space-06); text-align: center; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .monitor-keys button:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .monitor-keys button:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
.monitor-keys strong { overflow: hidden; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: start; text-overflow: ellipsis; white-space: nowrap; }
.monitor-keys button > span:last-child { justify-self: end; min-width: 0; max-width: 100%; }
.monitor-key-none { flex-direction: column; gap: var(--ag-space-02); }
.monitor-key-none > p { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.monitor-key-none > small { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
@media (max-width: 767px) {
  /* Name and key share the first line, the group takes the second. */
  :root body .monitor-keys button:not(#ag) { grid-template-columns: minmax(0, 1fr) auto; gap: var(--ag-space-02) var(--ag-space-05); min-height: var(--ag-row-list-tall); padding-inline: var(--ag-space-05); }
  .monitor-keys button > span:last-child { grid-column: 1 / -1; justify-self: start; }
}
</style>
