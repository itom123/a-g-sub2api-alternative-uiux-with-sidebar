<template>
  <!-- What happens when the allowance is used up: it costs money, so both answers stay written beside the switch. -->
  <div class="overflow-setting" data-testid="balance-overflow-card">
    <SettingRow :label="t('userSubscriptions.balanceOverflow.title')" :hint="t('userSubscriptions.balanceOverflow.description')" keep>
      <Toggle
        compact
        :aria-label="t('userSubscriptions.balanceOverflow.title')"
        :model-value="adminAllowed && enabled"
        :disabled="!adminAllowed || saving"
        data-testid="balance-overflow-toggle"
        @update:model-value="handleToggle"
      />
    </SettingRow>
    <p v-if="!adminAllowed" class="overflow-setting-locked" data-testid="balance-overflow-admin-disabled">{{ t('userSubscriptions.balanceOverflow.adminDisabled') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import { userAPI } from '@/api'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const authStore = useAuthStore()
const appStore = useAppStore()
const saving = ref(false)

// 两个开关都开才生效：管理员许可（只读）+ 用户自己的偏好。缺省按开启处理（与后端默认一致）。
const adminAllowed = computed(() => authStore.user?.balance_overflow_admin_allowed ?? true)
const enabled = computed(() => authStore.user?.balance_overflow_enabled ?? true)

const handleToggle = async (value: boolean) => {
  if (!adminAllowed.value || saving.value) return
  saving.value = true
  try {
    const updated = await userAPI.updateProfile({ balance_overflow_enabled: value })
    authStore.user = updated
    appStore.showSuccess(t('userSubscriptions.balanceOverflow.saved'))
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.overflow-setting { padding: var(--ag-space-06); }
@media (max-width: 767px) { .overflow-setting { padding: var(--ag-space-05); } }
:root body .overflow-setting-locked:not(#ag) { margin: var(--ag-space-02) 0 0; font-size: var(--ag-type-caption); font-weight: 600; line-height: var(--ag-lead-caption); }
@media (max-width: 767px) { :root body .overflow-setting-locked:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
</style>
