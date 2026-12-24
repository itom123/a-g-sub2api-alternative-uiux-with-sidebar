<template>
  <BulkBand :list="list" :acts="acts" />
  <BulkEditDialog :show="editing" :title="t('bulk.edit')" :list="list" :fields="fields" :update="update" @close="editing = false" />
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { BulkList } from '@/composables/useBulkList'
import { useAuthStore } from '@/stores/auth'
import type { AdminGroup } from '@/types'
import { sharedValue } from '@/utils/bulkRun'
import { isManagedOpenClawGroup } from '@/utils/openclaw'
import { supportsImagePricingPlatform } from '@/views/admin/groupsImagePricing'
import { supportsGroupOpenAIFast } from '@/views/admin/groupsOpenAIFast'
import { reasoningEffortOptionsForPlatform, supportsReasoningEffortPolicyPlatform } from '@/views/admin/groupsReasoningEffort'
import BulkBand, { type BulkActItem } from './BulkBand.vue'
import BulkEditDialog from './BulkEditDialog.vue'
import type { BulkField, BulkValues } from './bulkFields'

const props = defineProps<{ list: BulkList<AdminGroup> }>()
const { t } = useI18n()
const authStore = useAuthStore()
const editing = ref(false)
const deletable = computed(() => props.list.rows.filter((group) => !isManagedOpenClawGroup(group.name)))

// A field is offered only when it means something in every chosen group, as in the form of one group.
const fields = computed<BulkField[]>(() => {
  const rows = props.list.rows
  const every = (test: (group: AdminGroup) => boolean) => rows.length > 0 && rows.every(test)
  const toggle = (key: keyof AdminGroup & string, label: string): BulkField => ({ key, kind: 'switch', label, initial: sharedValue(rows, (group) => group[key]) })
  const platform = sharedValue(rows, (group) => group.platform)
  const full = !authStore.isSimpleMode
  const found: Array<BulkField | false> = [
    { key: 'status', kind: 'select', label: t('admin.groups.form.status'), initial: sharedValue(rows, (group) => group.status), options: [{ value: 'active', label: t('common.active') }, { value: 'inactive', label: t('common.inactive') }] },
    full && { key: 'rate_multiplier', kind: 'number', above: 0, label: t('admin.groups.form.rateMultiplier'), initial: sharedValue(rows, (group) => group.rate_multiplier) },
    { key: 'rpm_limit', kind: 'number', integer: true, min: 0, label: t('admin.groups.form.rpmLimit'), hint: t('admin.groups.form.rpmLimitPlaceholder'), initial: sharedValue(rows, (group) => group.rpm_limit ?? 0) },
    full && every((group) => group.subscription_type === 'standard') && toggle('is_exclusive', t('admin.groups.form.exclusive')),
    full && every((group) => group.subscription_type === 'subscription') && { key: 'weekly_limit_usd', kind: 'money', above: 0, whole: true, none: t('admin.groups.subscription.noLimit'), label: t('admin.groups.subscription.weeklyLimit'), initial: sharedValue(rows, (group) => group.weekly_limit_usd) ?? '' },
    toggle('long_context_pricing_enabled', t('admin.groups.modelPricing.longContext')),
    every((group) => supportsImagePricingPlatform(group.platform)) && toggle('allow_image_generation', t('admin.groups.imagePricing.allowImageGeneration')),
    platform !== undefined && supportsReasoningEffortPolicyPlatform(platform) && { key: 'max_reasoning_effort', kind: 'select', label: t('admin.groups.form.maxReasoningEffort'), initial: sharedValue(rows, (group) => group.max_reasoning_effort ?? ''), options: [{ value: '', label: t('admin.groups.form.maxReasoningEffortUnlimited') }, ...reasoningEffortOptionsForPlatform(platform)] },
    every((group) => ['openai', 'antigravity', 'anthropic', 'gemini'].includes(group.platform)) && toggle('require_oauth_only', t('admin.groups.accountFilters.oauthOnly')),
    every((group) => ['openai', 'antigravity', 'anthropic', 'gemini'].includes(group.platform)) && toggle('require_privacy_set', t('admin.groups.accountFilters.privacySetOnly')),
    every((group) => group.platform === 'anthropic') && toggle('claude_code_only', t('admin.groups.claudeCode.title')),
    every((group) => supportsGroupOpenAIFast(group.platform)) && toggle('force_openai_fast', t('admin.groups.openaiFast.force')),
    every((group) => supportsGroupOpenAIFast(group.platform)) && toggle('free_openai_fast', t('admin.groups.openaiFast.free'))
  ]
  return found.filter((field): field is BulkField => Boolean(field))
})

const update = (group: AdminGroup, values: BulkValues) => adminAPI.groups.update(group.id, values)

function removeAll() {
  // Deleting a group with packages also deletes the packages people bought: the stronger warning wins.
  const packages = deletable.value.some((group) => group.subscription_type === 'subscription')
  void props.list.act(
    { verb: t('common.delete'), title: t('admin.groups.deleteGroup'), message: t(packages ? 'bulk.groups.deleteWithPackages' : 'bulk.groups.delete'), rows: deletable.value, danger: true },
    (group) => adminAPI.groups.delete(group.id)
  )
}

const acts = computed<Array<BulkActItem | false>>(() => [
  // Simple mode stores only a group's name and description, so there is nothing to change on many at once.
  !authStore.isSimpleMode && { key: 'edit', label: t('bulk.edit'), onSelect: () => { editing.value = true } },
  { key: 'delete', label: t('common.delete'), danger: true, count: deletable.value.length, onSelect: removeAll }
])
</script>
