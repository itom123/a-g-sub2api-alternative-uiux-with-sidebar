<template>
  <div class="otp-digits">
    <input
      ref="autofill"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      maxlength="6"
      class="pointer-events-none absolute left-0 top-0 h-px w-px opacity-0"
      aria-hidden="true"
      tabindex="-1"
      :disabled="disabled"
      @input="fill(($event.target as HTMLInputElement).value)"
    />
    <input
      v-for="(_, index) in 6"
      :key="index"
      :ref="el => { cells[index] = el as HTMLInputElement | null }"
      :value="values[index]"
      type="text"
      maxlength="1"
      inputmode="numeric"
      pattern="[0-9]"
      autocomplete="off"
      :aria-label="t('profile.totp.loginDigit', { position: index + 1 })"
      class="otp-cell"
      :autofocus="autofocus && !index"
      :disabled="disabled"
      @input="onDigit($event, index)"
      @focus="($event.target as HTMLInputElement).select()"
      @keydown="move($event, index)"
      @paste.prevent="fill($event.clipboardData?.getData('text') ?? '')"
    />
  </div>
</template>

<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ disabled: boolean; autofocus?: boolean }>()
// Setup retains all six positions if the user returns to the QR code.
const values = defineModel<string[]>({ default: () => ['', '', '', '', '', ''] })
const emit = defineEmits<{ change: [code: string] }>()
const { t } = useI18n()
const cells: Array<HTMLInputElement | null> = []
const autofill = ref<HTMLInputElement | null>(null)

function focus(index = 0) {
  cells[index]?.focus()
}

function fill(value: string) {
  if (props.disabled) return
  const digits = value.replace(/[^0-9]/g, '').slice(0, 6)
  if (autofill.value) autofill.value.value = ''
  values.value = Array.from({ length: 6 }, (_, index) => digits[index] ?? '')
  emit('change', digits)
  nextTick(() => focus(Math.min(digits.length, 5)))
}

function onDigit(event: Event, index: number) {
  if (props.disabled) return
  const input = event.target as HTMLInputElement
  const digits = input.value.replace(/[^0-9]/g, '')
  if (digits.length > 1) return fill(digits)
  input.value = digits
  const next = values.value.map((cell, i) => i === index ? digits : cell)
  values.value = next
  emit('change', next.join(''))
  if (digits && index < 5) nextTick(() => focus(index + 1))
}

function move(event: KeyboardEvent, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const back = event.key === 'ArrowLeft' || (event.key === 'Backspace' && !cells[index]?.value)
  if (back && index > 0) focus(index - 1)
  else if (event.key === 'ArrowRight' && index < 5) focus(index + 1)
  else return
  event.preventDefault()
}

defineExpose({ focus, reset: () => fill('') })
</script>

<style scoped>
/* Six equal cells that share their walls: each lies one line over the cell before it. Together they are as wide as a field. */
.otp-digits { position: relative; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); width: 100%; max-width: 320px; margin-inline: auto; padding-inline-start: 1px; }
:root body .otp-cell:not(#ag) { min-width: 0; width: calc(100% + 1px); height: var(--ag-size-xl); margin-inline-start: -1px; padding: 0 !important; border: 1px solid var(--ag-rule); background: var(--ag-paper); font-size: var(--ag-type-heading); font-weight: 600; line-height: var(--ag-lead-heading); text-align: center; }
:root body .otp-cell:focus:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
</style>
