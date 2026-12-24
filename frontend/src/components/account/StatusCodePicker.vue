<template>
  <div class="code-picker">
    <p class="code-warning" data-keep>{{ t('admin.accounts.customErrorCodesWarning') }}</p>
    <!-- Seven known codes, the ones added by hand, and the room that adds one. -->
    <div
      class="ag-choice-grid ag-rooms ag-frame"
      data-full="4"
      role="group"
      :aria-label="t('admin.accounts.customErrorCodes')"
      @keydown="focusChoice"
    >
      <ChoiceButton
        v-for="code in choices"
        :key="code"
        :selected="selected.includes(code)"
        :label="String(code)"
        :detail="presets.includes(code) ? t(`admin.accounts.httpStatus.${code}`) : undefined"
        @click="toggle(code)"
      />
      <div class="code-own">
        <input
          :id="fieldId"
          ref="input"
          v-model.number="custom"
          class="input"
          type="number"
          inputmode="numeric"
          min="100"
          max="599"
          placeholder="100–599"
          :aria-label="t('admin.accounts.enterErrorCode')"
          @keydown.enter.stop.prevent="!$event.isComposing && addCustom()"
        />
        <button type="button" :aria-label="t('admin.accounts.addErrorCode')" :title="t('admin.accounts.addErrorCode')" @click="addCustom">
          <Icon name="plus" size="md" />
        </button>
      </div>
    </div>
    <!-- The marked rooms show the choice; a screen reader hears it. -->
    <p class="sr-only" aria-live="polite">{{ selected.length ? `${t('admin.accounts.selectedErrorCodes')} ${[...selected].sort((a, b) => a - b).join(', ')}` : t('admin.accounts.noneSelectedUsesDefault') }}</p>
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
const choices = computed(() => [...presets, ...selected.value.filter(code => !presets.includes(code)).sort((a, b) => a - b)])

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
.code-picker { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); padding: 0 var(--ag-pad-room) var(--ag-space-05); }
.code-warning { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* The room that adds a code is as high as the codes. */
.code-picker > .ag-rooms { grid-auto-rows: 1fr; }
/* The number stands on the room's axis: the plus at the right wall is answered by an empty square at the left. */
.code-own { display: grid; grid-template-columns: 40px minmax(0, 1fr) 40px; align-items: stretch; }
:root body .code-own > .input:not(#ag):not(#ag) { grid-column: 2; height: 100%; min-height: 0; padding: 0; border: 0 !important; text-align: center; }
.code-own > button { display: flex; align-items: center; justify-content: center; }
.code-own > button:hover { background: var(--ag-hover); }
.code-own > button:focus-visible { outline-offset: -4px; }
</style>
