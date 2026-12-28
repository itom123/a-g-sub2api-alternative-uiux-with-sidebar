<template>
  <BaseDialog :show="show" :title="t('admin.users.createUser')" width="wide" @close="$emit('close')">
    <form id="create-user-form" @submit.prevent="submit">
      <div class="ag-sections">
        <SetSection :title="t('admin.users.sections.account')" :level="4">
          <div>
            <label :for="`${fieldId}-email`" class="input-label">{{ t('admin.users.email') }}</label>
            <input :id="`${fieldId}-email`" v-model="form.email" type="email" required class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-password`" class="input-label">{{ t('admin.users.password') }}</label>
            <div class="ag-field-mark">
              <input :id="`${fieldId}-password`" v-model="form.password" type="text" required class="input" />
              <button type="button" :aria-label="t('admin.users.generatePassword')" :title="t('admin.users.generatePassword')" @click="generateRandomPassword">
                <Icon name="refresh" size="md" />
              </button>
            </div>
          </div>
          <div>
            <label :for="`${fieldId}-username`" class="input-label">{{ t('admin.users.username') }} <span class="ag-label-mark">{{ t('common.optional') }}</span></label>
            <input :id="`${fieldId}-username`" v-model="form.username" type="text" class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-role`" class="input-label">{{ t('admin.users.form.roleLabel') }}</label>
            <Select :id="`${fieldId}-role`" v-model="form.role" :options="roleOptions" :searchable="false" />
          </div>
        </SetSection>
        <SetSection :title="t('admin.users.sections.access')" :level="4">
          <SettingRow :label="t('admin.users.form.applicationsEnabled')" :hint="t('admin.users.form.applicationsEnabledHint')" control-id="create-applications-enabled">
            <Toggle id="create-applications-enabled" compact :aria-label="t('admin.users.form.applicationsEnabled')" v-model="form.applications_enabled" />
          </SettingRow>
        </SetSection>
        <SetSection class="ag-thirds" :title="t('admin.users.sections.balanceAndLimits')" :level="4">
          <div>
            <label :for="`${fieldId}-balance`" class="input-label">{{ t('admin.users.columns.balance') }}</label>
            <MoneyField :id="`${fieldId}-balance`" v-model="form.balance" step="any" :placeholder="t('admin.users.form.balanceDefault')" />
          </div>
          <div>
            <label :for="`${fieldId}-concurrency`" class="input-label">{{ t('admin.users.columns.concurrency') }}</label>
            <input :id="`${fieldId}-concurrency`" v-model.number="form.concurrency" type="number" class="input" />
          </div>
          <div>
            <label :for="`${fieldId}-rpm-limit`" class="input-label">{{ t('admin.users.form.rpmLimit') }}</label>
            <input :id="`${fieldId}-rpm-limit`" v-model.number="form.rpm_limit" type="number" min="0" step="1" class="input" :placeholder="t('admin.users.form.rpmLimitPlaceholder')" />
            <p class="input-hint">{{ t('admin.users.form.rpmLimitHint') }}</p>
          </div>
        </SetSection>
      </div>
    </form>
    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="$emit('close')">{{ t('common.cancel') }}</button>
        <button type="submit" form="create-user-form" :disabled="loading" class="btn btn-primary">
          {{ loading ? t('admin.users.creating') : t('common.create') }}
        </button>
      </div>
    </template>
  </BaseDialog>

  <!-- 创建管理员账号时后端要求 step-up 2FA，弹出 TOTP 验证后自动重试 -->
  <TotpStepUpDialog :controller="stepUp" />
</template>

<script setup lang="ts">
import MoneyField from '@/components/admin/MoneyField.vue'

import { computed, useId, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'; import { adminAPI } from '@/api/admin'
import { useAppStore } from '@/stores/app'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'

const fieldId = useId()

const props = defineProps<{ show: boolean }>()
const emit = defineEmits(['close', 'success']); const { t } = useI18n()
const appStore = useAppStore()

const form = reactive({ email: '', password: '', username: '', notes: '', role: 'user' as 'user' | 'admin', balance: '', concurrency: 1, rpm_limit: 0, applications_enabled: false })

const roleOptions = computed(() => [
  { value: 'user', label: t('admin.users.roles.user') },
  { value: 'admin', label: t('admin.users.roles.admin') }
])
const stepUp = useStepUp()
const loading = ref(false)

const submit = async () => {
  if (loading.value) return
  loading.value = true
  try {
    const { balance: rawBalance, ...rest } = { ...form }
    const balance = String(rawBalance).trim()
    const payload: typeof rest & { balance?: number } = { ...rest }
    if (balance !== '') {
      payload.balance = Number(balance)
    }
    // 创建管理员属敏感操作：后端返回 STEP_UP_REQUIRED 时弹 TOTP 验证并重试
    payload.applications_enabled = form.applications_enabled
    await stepUp.run(() => adminAPI.users.create(payload))
    appStore.showSuccess(t('admin.users.userCreated'))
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
      appStore.showError(e?.message || t('admin.users.failedToCreate'))
    }
  } finally { loading.value = false }
}

watch(() => props.show, (v) => { if(v) Object.assign(form, { email: '', password: '', username: '', notes: '', role: 'user', balance: '', concurrency: 1, rpm_limit: 0, applications_enabled: false }) })

const generateRandomPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%^&*'
  let p = ''; for (let i = 0; i < 16; i++) p += chars.charAt(Math.floor(Math.random() * chars.length))
  form.password = p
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
@media (min-width: 768px) { .ag-thirds :deep(.ag-form) { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
