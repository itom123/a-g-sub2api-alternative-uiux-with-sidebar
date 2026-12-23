<template>
  <div class="status-codes space-y-3">
    <p class="bg-amber-50 p-3 text-sm text-amber-700 dark:bg-amber-900/20 dark:text-amber-400">
      <Icon name="exclamationTriangle" size="sm" class="mr-1 inline" />
      {{ t('admin.accounts.customErrorCodesWarning') }}
    </p>
    <div
      class="code-options grid grid-cols-2 gap-2"
      role="group"
      :aria-label="t('admin.accounts.customErrorCodes')"
      @keydown="focusChoice"
    >
      <ChoiceButton
        v-for="code in presets"
        :key="code"
        :selected="selected.includes(code)"
        :label="String(code)"
        :detail="t(`admin.accounts.httpStatus.${code}`)"
        @click="toggle(code)"
      />
      <div class="flex min-w-0 flex-col justify-end gap-1">
        <label :for="fieldId" class="text-xs">{{ t('admin.accounts.codeRange') }}</label>
        <div class="flex items-center gap-1">
          <input
            :id="fieldId"
            ref="input"
            v-model.number="custom"
            class="input min-w-0 flex-1"
            type="number"
            inputmode="numeric"
            min="100"
            max="599"
            :title="t('admin.accounts.enterErrorCode')"
            @keydown.enter.stop.prevent="!$event.isComposing && addCustom()"
          />
          <button
            type="button"
            class="btn btn-secondary shrink-0"
            :aria-label="t('admin.accounts.addErrorCode')"
            :title="t('admin.accounts.addErrorCode')"
            @click="addCustom"
          >
            <Icon name="plus" size="sm" />
          </button>
        </div>
      </div>
    </div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite">
      <span class="text-xs text-gray-500 dark:text-gray-400">
        {{ selected.length ? t('admin.accounts.selectedErrorCodes') : t('admin.accounts.noneSelectedUsesDefault') }}
      </span>
      <button
        v-for="code in sorted"
        :key="code"
        type="button"
        class="inline-flex min-h-8 items-center gap-1 tabular-nums"
        :aria-label="t('common.removeValue', { value: code })"
        :title="t('common.removeValue', { value: code })"
        @click="remove(code)"
      >
        {{ code }}
        <Icon name="x" size="sm" />
      </button>
    </div>
    <ConfirmDialog
      v-if="warning"
      :show="true"
      :title="t('admin.accounts.addStatusCode', { code: warning.code })"
      :message="warning.code === 429 ? t('admin.accounts.customErrorCodes429Warning') : t('admin.accounts.customErrorCodes529Warning')"
      :confirm-text="t('common.add')"
      danger
      @confirm="add(warning.code, warning.manual)"
      @cancel="warning = null"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import { focusChoice } from '@/utils/optionNavigation'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Icon from '@/components/icons/Icon.vue'

const props = defineProps<{ inputId?: string }>()
const selected = defineModel<number[]>({ required: true })
const { t } = useI18n()
const app = useAppStore()
const presets = [401, 403, 429, 500, 502, 503, 529]
const id = useId()
const fieldId = computed(() => props.inputId ?? id)
const input = ref<HTMLInputElement | null>(null)
const custom = ref<number | ''>('')
const warning = ref<{ code: number; manual: boolean } | null>(null)
const sorted = computed(() => [...selected.value].sort((a, b) => a - b))

function add(code: number, manual: boolean) {
  warning.value = null
  if (!selected.value.includes(code)) selected.value = [...selected.value, code].sort((a, b) => a - b)
  if (manual) {
    custom.value = ''
    nextTick(() => input.value?.focus({ preventScroll: true }))
  }
}

function propose(code: number, manual: boolean) {
  if (code === 429 || code === 529) warning.value = { code, manual }
  else add(code, manual)
}

function toggle(code: number) {
  if (selected.value.includes(code)) remove(code)
  else propose(code, false)
}

function addCustom() {
  const code = custom.value
  if (typeof code !== 'number' || !Number.isInteger(code) || code < 100 || code > 599) {
    app.showError(t('admin.accounts.invalidErrorCode'))
    return
  }
  if (selected.value.includes(code)) {
    app.showInfo(t('admin.accounts.errorCodeExists'))
    return
  }
  propose(code, true)
}

function remove(code: number) {
  selected.value = selected.value.filter(item => item !== code)
}
</script>

<style scoped>
.status-codes { container: status-codes / inline-size; }
@container status-codes (min-width: 528px) {
  .code-options { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
:root body .code-options .ag-choice {
  display: grid;
  place-items: center;
  padding: 7px 4px;
  text-align: center;
}
:root body .code-options input.input:not(#ag) { padding-inline: 7px !important; }
</style>
