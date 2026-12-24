<template>
  <!-- Which models a group answers for. The tools and the entry line stay outside the list, so they never scroll away. -->
  <SwitchSection :id="id" v-model="state.enabled" :title="t('admin.groups.modelAllowlist.title')" :hint="t('admin.groups.modelAllowlist.hint')" bare>
    <div class="allowlist" data-testid="model-allowlist">
      <div v-if="!loading && state.items.length" class="ag-tool-room allowlist-tools" data-testid="model-allowlist-tools">
        <button type="button" class="btn btn-secondary" @click="selectAllModelAllowlistItems(state)">{{ t('admin.groups.modelAllowlist.selectAll') }}</button>
        <p class="allowlist-line" role="status" :aria-label="t('admin.groups.modelAllowlist.selectedSummary', { selected, total: state.items.length })">{{ selected }} / {{ state.items.length }}</p>
        <button type="button" class="btn btn-secondary" @click="invertModelAllowlistSelection(state)">{{ t('admin.groups.modelAllowlist.invertSelection') }}</button>
      </div>
      <p v-if="loading" class="allowlist-line" role="status">{{ t('admin.groups.modelAllowlist.loading') }}</p>
      <p v-else-if="!state.items.length" class="allowlist-line">{{ t('admin.groups.modelAllowlist.empty') }}</p>
      <ol v-else class="allowlist-items" data-testid="model-allowlist-items">
        <li v-for="(item, index) in state.items" :key="item.id">
          <label>
            <input v-model="item.selected" type="checkbox" :aria-label="item.id" />
            <span class="allowlist-name">{{ item.id }}</span>
            <span v-if="item.id.includes('*')" class="allowlist-tag">{{ t('admin.groups.modelAllowlist.wildcardTag') }}</span>
          </label>
          <button type="button" :disabled="index === 0" :aria-label="t('common.moveItemUp', { index: index + 1 })" @click="moveModelAllowlistItem(state, index, index - 1)"><Icon name="arrowUp" size="sm" aria-hidden="true" /></button>
          <button type="button" :disabled="index === state.items.length - 1" :aria-label="t('common.moveItemDown', { index: index + 1 })" @click="moveModelAllowlistItem(state, index, index + 1)"><Icon name="arrowDown" size="sm" aria-hidden="true" /></button>
        </li>
      </ol>
      <div class="ag-tool-room allowlist-entry" data-testid="model-allowlist-entry">
        <input v-model="entry" type="text" class="input" :aria-label="t('admin.groups.modelAllowlist.title')" :placeholder="t('admin.groups.modelAllowlist.customPlaceholder')" @keydown.enter.prevent="add" />
        <button type="button" class="btn btn-secondary" @click="add"><Icon name="plus" size="sm" aria-hidden="true" />{{ t('admin.groups.modelAllowlist.addCustom') }}</button>
      </div>
      <p v-if="errorKey" class="allowlist-line" data-error role="alert">{{ t(errorKey) }}</p>
    </div>
  </SwitchSection>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import SwitchSection from './SwitchSection.vue'
import {
  addCustomModelAllowlistItem,
  invertModelAllowlistSelection,
  moveModelAllowlistItem,
  selectAllModelAllowlistItems,
  type ModelAllowlistState,
} from '@/views/admin/groupModelAllowlist'

defineProps<{ id: string; loading: boolean }>()
/** The form's own state object: its items are changed in place. */
const state = defineModel<ModelAllowlistState>({ required: true })
const { t } = useI18n()
const selected = computed(() => state.value.items.filter(item => item.selected).length)
const entry = ref('')
const errorKey = ref<string | null>(null)

function add() {
  const error = addCustomModelAllowlistItem(state.value, entry.value)
  errorKey.value = error === null ? null : `admin.groups.modelAllowlist.errors.${error}`
  if (error === null) entry.value = ''
}
</script>

<style scoped>
:root body .allowlist:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-wall); }
:root body .allowlist-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: var(--ag-space-03) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; font-variant-numeric: tabular-nums; }
:root body .allowlist-line[data-error]:not(#ag) { color: var(--ag-crit-ink) !important; }
/* The two rows of tools stand free on paper, over and under the list, on the line of its names and 16px from it. */
:root body .allowlist > .ag-tool-room:not(#ag) { padding: var(--ag-space-05) var(--ag-pad-room); background: var(--ag-paper); }
:root body .allowlist > .ag-tool-room:first-child:not(#ag) { padding-top: 0; }
:root body .allowlist-tools > .allowlist-line:not(#ag):not(#ag) { min-height: var(--ag-control); padding: 0; }
/* Six rows show; the rest scroll inside the list. */
:root body .allowlist-items:not(#ag) { display: grid; gap: 1px; max-height: calc(var(--ag-band) * 6.5 + 6px); margin: 0; padding: 0; overflow-y: auto; overscroll-behavior: contain; list-style: none; background: var(--ag-wall); }
.allowlist-items > li { display: grid; grid-template-columns: minmax(0, 1fr) var(--ag-band) var(--ag-band); gap: 1px; }
.allowlist-items > li > * { background: var(--ag-paper); }
.allowlist-items label { display: flex; align-items: center; gap: var(--ag-space-04); min-width: 0; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-pad-room); cursor: pointer; }
.allowlist-name { min-width: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
.allowlist-items label:has(input:checked) > .allowlist-name { font-weight: 600; }
.allowlist-tag { flex: none; font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.allowlist-items button { display: grid; place-items: center; }
:root body .allowlist-items button:not(:disabled):hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .allowlist-items button:focus-visible:not(#ag) { outline-offset: -4px; }
:root body .allowlist-items button:disabled:not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
/* A name of one's own and, in the last quarter, the button that takes it in: as in an account's model list. */
:root body .allowlist-entry.ag-tool-room:not(#ag) { grid-template-columns: minmax(0, 1fr) calc(25% - var(--ag-gap-set) / 2); }
</style>
