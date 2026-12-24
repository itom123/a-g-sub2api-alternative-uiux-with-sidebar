<template>
  <!-- Whom it watches, what it looks for, how much it may carry. -->
  <SetSection bare :level="2" :title="t('admin.promptAudit.policy.scope')">
    <div class="ag-sections">
      <!-- What opens the groups below: two rooms, the chosen one under the zone's bar. -->
      <div class="ag-rooms ag-radio-options" role="radiogroup" :aria-label="t('admin.promptAudit.policy.scope')">
        <label>
          <input type="radio" name="prompt-audit-scope" :checked="draft.all_groups" @change="patch({ all_groups: true, group_ids: [] })" />
          <span>{{ t('admin.promptAudit.policy.allGroups') }}</span>
        </label>
        <label :title="draft.all_groups ? undefined : t('admin.promptAudit.policy.selectedCount', { count: draft.group_ids.length })">
          <input type="radio" name="prompt-audit-scope" :checked="!draft.all_groups" @change="patch({ all_groups: false })" />
          <span>{{ t('admin.promptAudit.policy.selectedGroups') }}<span v-if="!draft.all_groups" class="policy-count">{{ draft.group_ids.length }}</span></span>
        </label>
      </div>
      <template v-if="!draft.all_groups">
        <p v-if="missingGroupIds.length" class="policy-warning" role="status">▲ {{ t('admin.promptAudit.policy.missingGroups') }}: {{ missingGroupIds.join(', ') }}</p>
        <!-- Six groups are read at once; more are looked for. -->
        <div v-if="groups.length > 6" class="ag-tool-room"><SearchInput v-model="groupSearch" :placeholder="t('admin.promptAudit.policy.searchGroups')" /></div>
        <div v-if="filteredGroups.length" class="policy-choices policy-groups" style="--policy-columns: 2">
          <label v-for="group in filteredGroups" :key="group.id">
            <span>{{ group.name }}<small>{{ platformLabel(group.platform) }}<template v-if="group.status !== 'active'"> · {{ group.status === 'inactive' ? t('common.inactive') : group.status }}</template></small></span>
            <input type="checkbox" :checked="draft.group_ids.includes(group.id)" @change="toggleGroup(group.id)" />
          </label>
        </div>
        <p v-else class="ag-room-state">{{ t('admin.promptAudit.policy.noGroups') }}</p>
      </template>
    </div>
  </SetSection>

  <SetSection bare :level="2" :title="t('admin.promptAudit.policy.scanners')">
    <div class="policy-choices" style="--policy-columns: 3">
      <label v-for="scanner in SCANNER_CATALOG" :key="scanner.id">
        <span>{{ scannerLabel(scanner.id) }}</span>
        <input type="checkbox" :checked="draft.scanners.includes(scanner.id)" :aria-label="scannerLabel(scanner.id)" @change="toggleScanner(scanner.id)" />
      </label>
    </div>
  </SetSection>

  <SetSection :level="2" :title="t('admin.promptAudit.policy.capacity')">
    <div>
      <label class="input-label" :for="`${fieldId}-workers`">{{ t('admin.promptAudit.policy.workerCount') }}</label>
      <input :id="`${fieldId}-workers`" :value="draft.worker_count" type="number" min="1" max="32" class="input" :aria-label="t('admin.promptAudit.policy.workerCount')" @input="patch({ worker_count: Number(($event.target as HTMLInputElement).value) })" />
    </div>
    <div>
      <label class="input-label" :for="`${fieldId}-queue`">{{ t('admin.promptAudit.policy.queueCapacity') }}</label>
      <input :id="`${fieldId}-queue`" :value="draft.queue_capacity" type="number" min="1" max="100000" class="input" :aria-label="t('admin.promptAudit.policy.queueCapacity')" @input="patch({ queue_capacity: Number(($event.target as HTMLInputElement).value) })" />
    </div>
  </SetSection>
</template>

<script setup lang="ts">
import SetSection from '@/components/common/SetSection.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { computed, ref, useId } from 'vue'
import { platformLabel } from '@/utils/platformColors'
import { useI18n } from 'vue-i18n'
import type { PromptAuditDraft, PromptAuditGroup } from '../types'
import { cloneData, SCANNER_CATALOG } from '../viewModel'

const props = defineProps<{ draft: PromptAuditDraft; groups: PromptAuditGroup[] }>()
const emit = defineEmits<{ (event: 'update:draft', value: PromptAuditDraft): void }>()
const { t } = useI18n()
const fieldId = useId()
const groupSearch = ref('')

const filteredGroups = computed(() => {
  const query = groupSearch.value.trim().toLowerCase()
  if (!query) return props.groups
  return props.groups.filter((group) => `${group.name} ${group.id} ${group.platform}`.toLowerCase().includes(query))
})
const knownGroupIds = computed(() => new Set(props.groups.map((group) => group.id)))
const missingGroupIds = computed(() => props.draft.group_ids.filter((id) => !knownGroupIds.value.has(id)))

function patch(value: Partial<PromptAuditDraft>) {
  emit('update:draft', { ...cloneData(props.draft), ...value })
}
function toggleGroup(id: number) {
  const selected = new Set(props.draft.group_ids)
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  patch({ group_ids: [...selected].sort((a, b) => a - b) })
}
function toggleScanner(id: string) {
  const selected = new Set(props.draft.scanners)
  if (selected.has(id)) selected.delete(id)
  else selected.add(id)
  patch({ scanners: SCANNER_CATALOG.map((item) => item.id).filter((item) => selected.has(item)) })
}
function scannerLabel(id: string): string {
  return t(`admin.promptAudit.scanners.${id}`)
}
</script>

<style scoped>
.policy-count { margin-inline-start: var(--ag-space-03); font-variant-numeric: tabular-nums; opacity: 0.72; }
/* A choice is a line: its name at the left wall, its box at the right, every row full. */
.policy-choices { display: grid; grid-template-columns: repeat(var(--policy-columns), minmax(0, 1fr)); grid-auto-rows: max-content; column-gap: var(--ag-gap-column); padding: var(--ag-space-03) var(--ag-pad-room); }
/* Eight rows and half of the next, then the list scrolls. */
.policy-groups { max-height: 356px; overflow-y: auto; }
:root body .policy-choices > label:not(#ag) { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); min-height: var(--ag-control); padding-block: var(--ag-space-03); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); cursor: pointer; }
:root body .policy-choices > label:hover:not(#ag) { background: var(--ag-hover); }
:root body .policy-choices[style*='2'] > label:nth-child(n + 3):not(#ag), :root body .policy-choices[style*='3'] > label:nth-child(n + 4):not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
.policy-choices > label > span { min-width: 0; overflow-wrap: anywhere; }
:root body .policy-choices small:not(#ag) { margin-inline-start: var(--ag-space-04); font-size: var(--ag-type-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
.policy-choices input { flex: none; }
:root body .policy-warning:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; color: var(--ag-warn-ink) !important; }
@media (max-width: 767px) {
  .policy-choices { grid-template-columns: minmax(0, 1fr); }
  :root body .policy-choices > label + label:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
}
</style>
