<template>
  <AdminSearchField
    :key="platform + '-' + (groupId ?? '')"
    :id="fieldId"
    :label="limit ? `${label} · ${accounts.length} / ${limit}` : label"
    :disabled="atLimit"
    :placeholder="placeholder"
    :empty-label="emptyLabel"
    :clear-label="t('common.clear')"
    :picked-ids="accounts.map(account => account.id)"
    :search="search"
    :test-prefix="testPrefix"
    class="rule-account-search"
    list-on-focus
    @change="choose"
  >
    <template #selected>
      <ul
        v-if="accounts.length"
        class="selected-accounts"
        :data-testid="testPrefix && testPrefix + '-selected-tags'"
      >
        <li v-for="account in accounts" :key="account.id">
          <span v-if="account.name" :class="platformTextClass(platform)" :title="account.name">{{ account.name }}</span>
          <small>#{{ account.id }}</small>
          <button
            type="button"
            :aria-label="t('admin.groups.codexModelsManifest.removeAccount', { id: account.id })"
            @click="remove(account.id)"
          >
            <Icon name="x" size="sm" />
          </button>
        </li>
      </ul>
    </template>
  </AdminSearchField>
</template>

<script setup lang="ts">
import { computed, nextTick, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import { platformTextClass } from '@/utils/platformColors'
import Icon from '@/components/icons/Icon.vue'
import AdminSearchField from './AdminSearchField.vue'

const props = defineProps<{
  label: string
  placeholder: string
  emptyLabel?: string
  platform: string
  groupId?: number
  limit?: number
  accounts: { id: number; name?: string }[]
  testPrefix?: string
}>()
const emit = defineEmits<{
  select: [account: { id: number; name: string }]
  remove: [id: number]
}>()
const { t } = useI18n()
const fieldId = useId() + '-rule-accounts'
const atLimit = computed(() => props.limit != null && props.accounts.length >= props.limit)

async function search(term: string, signal: AbortSignal) {
  const scope = props.groupId == null ? {} : { group: String(props.groupId) }
  const result = await adminAPI.accounts.list(1, 20, {
    search: term, platform: props.platform, ...scope
  }, { signal })
  return result.items.map(account => ({ id: account.id, label: account.name }))
}

function choose(id?: number, label?: string) {
  if (atLimit.value || id == null || props.accounts.some(account => id === account.id)) return
  emit('select', { id, name: label ?? '' })
}

async function remove(id: number) {
  emit('remove', id)
  await nextTick()
  document.getElementById(fieldId)?.focus({ preventScroll: true })
}
</script>

<style scoped>
.rule-account-search { min-width: 0; }
/* A row for each: its name at the left, its number and the way out at the right, all as wide as the field they came from. */
.selected-accounts { display: grid; margin: 0; padding: 0; list-style: none; }
.selected-accounts li { display: flex; align-items: center; gap: var(--ag-space-04); min-width: 0; height: var(--ag-control); padding-left: var(--ag-space-05); border: 1px solid color-mix(in srgb, currentColor var(--ag-rule-soft-share), transparent); border-bottom: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
.selected-accounts span { overflow: hidden; min-width: 0; text-overflow: ellipsis; white-space: nowrap; }
.selected-accounts small { flex: none; margin-left: auto; font-size: var(--ag-type-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.selected-accounts button { flex: none; display: grid; place-items: center; width: var(--ag-control); height: calc(100% + 1px); margin-top: -1px; }
.selected-accounts button:hover { background: var(--ag-hover); }
:root body .selected-accounts button:focus-visible:not(#ag) { outline-offset: calc(var(--ag-focus) * -2); }
</style>
