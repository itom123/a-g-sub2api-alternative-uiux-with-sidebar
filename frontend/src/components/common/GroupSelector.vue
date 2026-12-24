<template>
  <div>
    <label v-if="!hideLabel" class="input-label">
      {{ t('admin.users.groups') }}
      <span class="font-normal text-gray-400">{{ t('common.selectedCount', { count: modelValue.length }) }}</span>
    </label>
    <div class="ag-group-picker">
      <label v-if="isSearchable" class="ag-group-search">
        <Icon name="search" size="sm" aria-hidden="true" />
        <input v-model="searchText" type="text" :placeholder="t('common.searchPlaceholder')" :aria-label="t('keys.searchGroup')" @keydown.enter.prevent />
      </label>
      <div class="ag-group-list">
        <label
          v-for="group in filteredGroups"
          :key="group.id"
          :title="group.rate_multiplier == null ? group.name : t('admin.groups.rateAndAccounts', { rate: group.rate_multiplier, count: group.account_count || 0 })"
        >
          <input
            type="checkbox"
            :value="group.id"
            :checked="modelValue.includes(group.id)"
            @change="handleChange(group.id, ($event.target as HTMLInputElement).checked)"
          />
          <GroupBadge
            :name="group.name"
            :platform="group.platform"
            :subscription-type="group.subscription_type || undefined"
            :rate-multiplier="group.rate_multiplier == null ? undefined : group.rate_multiplier"
          />
        </label>
        <p v-if="filteredGroups.length === 0">{{ t('common.noGroupsAvailable') }}</p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GroupBadge from './GroupBadge.vue'
import Icon from '@/components/icons/Icon.vue'
import type { Group, GroupPlatform } from '@/types'
import { useAuthStore } from '@/stores'

const { t } = useI18n()
const authStore = useAuthStore()

interface Props {
  modelValue: number[]
  groups: (Group & { account_count?: number })[]
  platform?: GroupPlatform // Optional platform filter
  mixedScheduling?: boolean // For antigravity accounts: allow anthropic/gemini groups
  searchable?: boolean | 'auto'
  /** The field's name already stands beside it. */
  hideLabel?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  searchable: 'auto'
})
const emit = defineEmits<{
  'update:modelValue': [value: number[]]
}>()

const searchText = ref('')

const isSearchable = computed(() => {
  if (props.searchable === 'auto') return props.groups.length > 5
  return props.searchable
})

// Filter groups by platform if specified
const filteredGroups = computed(() => {
  let result = authStore.isSimpleMode
    ? props.groups.filter((g) => g.platform !== 'composite')
    : props.groups
  if (props.platform) {
    // antigravity 账户启用混合调度后，可选择 anthropic/gemini 分组
    if (props.platform === 'antigravity' && props.mixedScheduling) {
      result = result.filter(
        (g) => g.platform === 'antigravity' || g.platform === 'anthropic' || g.platform === 'gemini' || g.platform === 'composite'
      )
    } else {
      // 默认：只能选择同 platform 的分组；composite 分组可接收任意具体平台账号
      result = result.filter((g) => g.platform === props.platform || g.platform === 'composite')
    }
  }
  if (isSearchable.value && searchText.value) {
    const q = searchText.value.toLowerCase()
    result = result.filter(
      (g) => g.name.toLowerCase().includes(q) || g.description?.toLowerCase().includes(q)
    )
  }
  return result
})

watch(
  () => [authStore.isSimpleMode, props.groups, props.modelValue] as const,
  () => {
    if (!authStore.isSimpleMode || props.groups.length === 0) return
    const visibleIDs = new Set(props.groups.filter((group) => group.platform !== 'composite').map((group) => group.id))
    const cleaned = props.modelValue.filter((id) => visibleIDs.has(id))
    if (cleaned.length !== props.modelValue.length) emit('update:modelValue', cleaned)
  },
  { immediate: true, deep: true }
)

const handleChange = (groupId: number, checked: boolean) => {
  const newValue = checked
    ? [...props.modelValue, groupId]
    : props.modelValue.filter((id) => id !== groupId)
  emit('update:modelValue', newValue)
}
</script>

<style scoped>
/* One field: the search on its first line, the groups in equal columns under it, all inside one wall. */
.ag-group-picker { border: 1px solid var(--ag-rule); background: var(--ag-paper); }
.ag-group-search { display: flex; align-items: center; gap: var(--ag-gap-icon); height: var(--ag-control); padding: 0 var(--ag-space-05); border-bottom: 1px solid var(--ag-wall) !important; }
:root body .ag-group-search > input:not(#ag) { flex: 1; min-width: 0; height: 100%; padding: 0; border: 0; outline: 0; background: transparent; font-size: var(--ag-type-body); }
.ag-group-search:focus-within { outline: 2px solid var(--ag-ink); outline-offset: -2px; }
/* Five rows and a half: the half says there are more (Carbon, Dropdown). */
.ag-group-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); max-height: 220px; overflow-y: auto; }
.ag-group-list > label { display: flex; align-items: center; gap: var(--ag-gap-icon); min-width: 0; min-height: var(--ag-control); padding: 0 var(--ag-space-05); cursor: pointer; }
.ag-group-list > label > input { flex: none; }
.ag-group-list > label:is(:hover, :focus-within) { background: var(--ag-hover); }
.ag-group-list > p { grid-column: 1 / -1; margin: 0; padding: var(--ag-space-05); text-align: center; }
/* One line a group: a long name ends in an ellipsis, its title says it whole; the rates share the right edge. */
.ag-group-list :deep(.ag-group-badge) { display: flex; flex: 1; flex-wrap: nowrap; justify-content: space-between; min-width: 0; overflow: hidden; }
.ag-group-list :deep(.ag-group-name) { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ag-group-list :deep(.ag-group-identity) { min-width: 0; }
</style>
