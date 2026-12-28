<template>
  <BaseDialog :show="show" :title="t('admin.users.editUser')" width="wide" @close="$emit('close')">
    <form v-if="user" id="edit-user-form" @submit.prevent="handleUpdateUser">
      <div class="ag-sections">
        <SetSection :title="t('admin.users.sections.account')" :level="4">
          <div>
            <label :for="`${fieldId}-email`" class="input-label">{{ t('admin.users.email') }}</label>
            <input :id="`${fieldId}-email`" v-model="form.email" type="email" class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-password`" class="input-label">{{ t('admin.users.password') }}</label>
            <div class="ag-field-mark" :style="{ '--marks': form.password ? 2 : 1 }">
              <input :id="`${fieldId}-password`" v-model="form.password" type="text" class="input" :placeholder="t('admin.users.passwordUnchanged')" />
              <button type="button" :aria-label="t('admin.users.generatePassword')" :title="t('admin.users.generatePassword')" @click="generatePassword">
                <Icon name="refresh" size="md" />
              </button>
              <button v-if="form.password" type="button" :aria-label="t('admin.users.copyPassword')" :title="t('admin.users.copyPassword')" @click="copyPassword">
                <Icon :name="passwordCopied ? 'check' : 'clipboard'" size="md" />
              </button>
            </div>
          </div>
          <div>
            <label :for="`${fieldId}-username`" class="input-label">{{ t('admin.users.username') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-username`" v-model="form.username" type="text" class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-role`" class="input-label">{{ t('admin.users.form.roleLabel') }}</label>
            <Select :id="`${fieldId}-role`"
              v-model="form.role"
              :options="roleOptions"
              :searchable="false"
            />
          </div>
          <div class="ag-wide">
            <label :for="`${fieldId}-notes`" class="input-label">{{ t('admin.users.notes') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <textarea :id="`${fieldId}-notes`" v-model="form.notes" rows="2" class="input"></textarea>
          </div>
        </SetSection>
        <SetSection :title="t('admin.users.sections.limits')" :level="4">
          <div>
            <label :for="`${fieldId}-concurrency`" class="input-label">{{ t('admin.users.columns.concurrency') }}</label>
            <input :id="`${fieldId}-concurrency`"
              v-model.number="form.concurrency"
              type="number"
              min="0"
              step="1"
              class="input"
              :placeholder="t('admin.users.form.concurrencyPlaceholder')"
              data-test="concurrency-input"
            />
            <p class="input-hint">{{ t('admin.users.form.concurrencyHint') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-rpm-limit`" class="input-label">{{ t('admin.users.form.rpmLimit') }}</label>
            <input :id="`${fieldId}-rpm-limit`"
              v-model.number="form.rpm_limit"
              type="number"
              min="0"
              step="1"
              class="input"
              :placeholder="t('admin.users.form.rpmLimitPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.users.form.rpmLimitHint') }}</p>
          </div>
          <SettingRow
            class="ag-wide"
            :label="t('admin.users.form.balanceOverflowAdminAllowed')"
            :hint="t('admin.users.form.balanceOverflowAdminAllowedHint')"
            :control-id="`${fieldId}-switch-balance-overflow-admin-allowed`"
          >
            <Toggle :id="`${fieldId}-switch-balance-overflow-admin-allowed`"
              compact
              :aria-label="t('admin.users.form.balanceOverflowAdminAllowed')"
              v-model="form.balance_overflow_admin_allowed" data-test="balance-overflow-admin-toggle"
            />
          </SettingRow>
          <SettingRow class="ag-wide" :label="t('admin.users.form.applicationsEnabled')" :hint="t('admin.users.form.applicationsEnabledHint')" :control-id="`${fieldId}-switch-applications-enabled`">
            <Toggle :id="`${fieldId}-switch-applications-enabled`" compact :aria-label="t('admin.users.form.applicationsEnabled')" v-model="form.applications_enabled" />
          </SettingRow>
        </SetSection>
        <UserAttributeForm v-model="form.customAttributes" :user-id="user?.id" :title="t('admin.users.sections.attributes')" />
      </div>
    </form>
    <template #footer>
      <div>
        <button @click="$emit('close')" type="button" class="btn btn-secondary">{{ t('common.cancel') }}</button>
        <button type="submit" form="edit-user-form" :disabled="submitting" class="btn btn-primary">
          {{ submitting ? t('common.saving') : t('common.save') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- 角色提升为管理员时后端要求 step-up 2FA，弹出 TOTP 验证后自动重试 -->
  <TotpStepUpDialog :controller="stepUp" />
</template>

<script setup lang="ts">
import Toggle from '@/components/common/Toggle.vue'
import { useId, computed, ref, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { adminAPI } from '@/api/admin'
import type { AdminUser, UserAttributeValuesMap } from '@/types'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import UserAttributeForm from '@/components/user/UserAttributeForm.vue'
import Icon from '@/components/icons/Icon.vue'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'

const fieldId = useId()

const props = defineProps<{ show: boolean, user: AdminUser | null }>()
const emit = defineEmits(['close', 'success'])
const { t } = useI18n(); const appStore = useAppStore(); const { copyToClipboard } = useClipboard()

const submitting = ref(false); const passwordCopied = ref(false)
const roleOptions = computed(() => [
  { value: 'user', label: t('admin.users.roles.user') },
  { value: 'admin', label: t('admin.users.roles.admin') }
])
const form = reactive({
  email: '',
  password: '',
  username: '',
  notes: '',
  role: 'user' as AdminUser['role'],
  concurrency: 1,
  rpm_limit: 0,
  balance_overflow_admin_allowed: true,
  applications_enabled: false,
  customAttributes: {} as UserAttributeValuesMap
})

watch(() => props.user, (u) => {
  if (u) {
    Object.assign(form, { email: u.email, password: '', username: u.username || '', notes: u.notes || '', role: u.role || 'user', concurrency: u.concurrency, rpm_limit: u.rpm_limit ?? 0, balance_overflow_admin_allowed: u.balance_overflow_admin_allowed ?? true, applications_enabled: u.applications_enabled ?? false, customAttributes: {} })
    passwordCopied.value = false
  }
}, { immediate: true })

const generatePassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%^&*'
  let p = ''; for (let i = 0; i < 16; i++) p += chars.charAt(Math.floor(Math.random() * chars.length))
  form.password = p
}
const copyPassword = async () => {
  if (form.password && await copyToClipboard(form.password, t('admin.users.passwordCopied'))) {
    passwordCopied.value = true; setTimeout(() => passwordCopied.value = false, 2000)
  }
}
const stepUp = useStepUp()

const handleUpdateUser = async () => {
  if (!props.user) return
  if (!form.email.trim()) {
    appStore.showError(t('admin.users.emailRequired'))
    return
  }
  // 0 = 不限制，与网关 (AcquireUserSlot: maxConcurrency <= 0) 和批量改限额一致
  if (!Number.isInteger(form.concurrency) || form.concurrency < 0) {
    appStore.showError(t('admin.users.concurrencyNonNegative'))
    return
  }
  const userId = props.user.id
  submitting.value = true
  try {
    const data: any = { email: form.email, username: form.username, notes: form.notes, role: form.role, concurrency: form.concurrency, rpm_limit: form.rpm_limit, balance_overflow_admin_allowed: form.balance_overflow_admin_allowed, applications_enabled: form.applications_enabled }
    if (form.password.trim()) data.password = form.password.trim()
    // 提升为管理员属敏感操作：后端返回 STEP_UP_REQUIRED 时弹 TOTP 验证并重试
    await stepUp.run(() => adminAPI.users.update(userId, data))
    if (Object.keys(form.customAttributes).length > 0) await adminAPI.userAttributes.updateUserAttributeValues(userId, form.customAttributes)
    appStore.showSuccess(t('admin.users.userUpdated'))
    emit('success'); emit('close')
  } catch (e: any) {
    if (isStepUpCancelled(e)) {
      // 用户主动取消二次验证：静默返回，表单保持打开。
    } else if (isStepUpBlocked(e)) {
      appStore.showError(
        stepUpBlockReason(e) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN'
          ? t('stepUp.adminApiKeyForbidden')
          : t('stepUp.notEnabled')
      )
    } else {
      appStore.showError(e?.message || t('admin.users.failedToUpdate'))
    }
  } finally { submitting.value = false }
}
</script>

<style scoped>
/* A mark that acts on the field stands inside it, as the last square of its room. */
.ag-field-mark { position: relative; }
:root body .ag-field-mark > .input:not(#ag) { padding-inline-end: calc(var(--ag-control) * var(--marks, 1) + var(--ag-space-03)); }
.ag-field-mark > button { position: absolute; top: 0; right: 0; display: grid; place-items: center; width: var(--ag-control); height: var(--ag-control); }
.ag-field-mark > button + button { right: var(--ag-control); }
/* Its surface answers and its ring lies inside the field's line. */
:root body .ag-field-mark > button:not(#ag) { border: var(--ag-line) solid transparent !important; background-clip: padding-box; }
:root body .ag-field-mark > button:hover:enabled:not(#ag) { background-color: var(--ag-hover); }
:root body .ag-field-mark > button:focus-visible:not(#ag) { outline-offset: calc(var(--ag-focus) * -2); }
</style>
