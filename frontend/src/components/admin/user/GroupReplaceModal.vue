<template>
  <BaseDialog :show="show" :title="t('admin.users.replaceGroupTitle')" width="narrow" @close="$emit('close')">
    <!-- The group that goes is the heading; the one that comes is chosen under it. -->
    <div v-if="oldGroup" class="ag-sections">
      <SetSection :title="oldGroup.name" :level="4" bare>
        <div v-if="availableGroups.length > 0" class="ag-swap-choices" role="radiogroup" :aria-label="t('admin.users.selectNewGroup')">
          <label v-for="group in availableGroups" :key="group.id" :data-chosen="selectedGroupId === group.id || undefined">
            <input :name="`${fieldId}-selected-group-id`" type="radio" :value="group.id" v-model="selectedGroupId" class="sr-only" />
            <PlatformIcon :platform="group.platform" size="sm" />
            <span>{{ group.name }}</span>
          </label>
        </div>
        <EmptyState v-else :title="t('admin.users.noOtherGroups')" />
      </SetSection>
      <p v-if="availableGroups.length > 0" class="ag-swap-note">{{ t('admin.users.replaceGroupEffect') }}</p>
    </div>

    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="!selectedGroupId || submitting" @click="handleReplace">
          {{ submitting ? t('common.saving') : t('admin.users.replaceGroupConfirm') }}
        </button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useId, ref, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { adminAPI } from '@/api/admin'
import { extractApiErrorMessage } from '@/utils/apiError'
import type { AdminUser, AdminGroup } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import SetSection from '@/components/common/SetSection.vue'

interface Props {
  show: boolean
  user: AdminUser | null
  oldGroup: { id: number; name: string } | null
  allGroups: AdminGroup[]
}

const fieldId = useId()

const props = defineProps<Props>()
const emit = defineEmits(['close', 'success'])
const { t } = useI18n()
const appStore = useAppStore()

const selectedGroupId = ref<number | null>(null)
const submitting = ref(false)

// 可选的专属标准分组（排除当前 oldGroup）
const availableGroups = computed(() => {
  if (!props.oldGroup) return []
  return props.allGroups.filter(
    g => g.status === 'active' && g.is_exclusive && g.subscription_type === 'standard' && g.id !== props.oldGroup!.id
  )
})

watch(() => props.show, (v) => {
  if (v) {
    selectedGroupId.value = null
  }
})

const handleReplace = async () => {
  if (!props.user || !props.oldGroup || !selectedGroupId.value) return
  submitting.value = true

  try {
    const result = await adminAPI.users.replaceGroup(props.user.id, props.oldGroup.id, selectedGroupId.value)
    appStore.showSuccess(t('admin.users.replaceGroupSuccess', { count: result.migrated_keys }))
    emit('success')
    emit('close')
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('common.error')))
    console.error('Failed to replace group:', error)
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
/* Under the group that goes, the choices are a list: a line over the first, one between two. */
.ag-swap-choices { max-height: 288px; overflow-y: auto; border-top: 1px solid var(--ag-wall) !important; }
.ag-swap-choices > label { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); padding: var(--ag-space-03) var(--ag-space-05); text-align: center; overflow-wrap: anywhere; cursor: pointer; }
.ag-swap-choices > label + label { border-top: 1px solid var(--ag-wall) !important; }
.ag-swap-choices > label:hover { background: var(--ag-hover); }
.ag-swap-choices > label:has(:focus-visible) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -2); }
:root body .ag-swap-choices > label[data-chosen]:not(#ag) { background: var(--ag-ink) !important; font-weight: 600; }
:root body .ag-swap-choices > label[data-chosen]:not(#ag), :root body .ag-swap-choices > label[data-chosen] > *:not(#ag) { color: var(--ag-paper) !important; }
:root body .ag-swap-choices > label[data-chosen]:hover:not(#ag) { background: var(--ag-ink-hover) !important; }
.ag-swap-choices > label[data-chosen]:has(:focus-visible) { outline-color: var(--ag-paper); }
.ag-swap-note { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); text-align: center; text-wrap: balance; }
</style>
