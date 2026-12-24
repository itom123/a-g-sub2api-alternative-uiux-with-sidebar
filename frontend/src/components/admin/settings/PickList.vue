<template>
  <!-- Find and pick: the field, what it finds hanging from it, and what is chosen as rows of the same width under it. Rows
       mirror: name at the left wall, its kind on the axis, its number or its way out at the right. -->
  <div class="pick-list" :data-disabled="disabled || undefined">
    <div class="pick-field">
      <Icon name="search" size="sm" aria-hidden="true" />
      <input
        :id="id"
        v-model="query"
        :type="type"
        autocomplete="off"
        class="input"
        :aria-label="label"
        :placeholder="placeholder"
        :disabled="disabled"
        :data-test="testPrefix && `${testPrefix}-search`"
        @input="emit('search')"
        @focus="emit('focus')"
      />
      <div v-if="open" class="pick-options" :data-test="testPrefix && `${testPrefix}-dropdown`">
        <p v-if="loading" class="pick-state">{{ t('common.loading') }}</p>
        <p v-else-if="!options.length" class="pick-state">{{ emptyLabel }}</p>
        <template v-else>
          <button
            v-for="option in options"
            :key="option.id"
            type="button"
            class="pick-row"
            :disabled="option.picked"
            :data-test="testPrefix && `${testPrefix}-option-${option.id}`"
            @click="emit('pick', option.id)"
          >
            <span :title="option.label"><BreakingText :text="option.label" /></span>
            <span>{{ option.note }}</span>
            <span>{{ option.picked ? pickedLabel : `#${option.id}` }}</span>
          </button>
        </template>
      </div>
    </div>
    <ul v-if="chosen.length" class="pick-chosen">
      <li v-for="item in chosen" :key="item.id" class="pick-row" :data-test="testPrefix && `${testPrefix}-chip-${item.id}`">
        <span :title="item.label"><BreakingText :text="item.label" /></span>
        <!-- A name that is not known is made of the number: then the number is not said again. -->
        <span>{{ [item.label.endsWith(`#${item.id}`) ? '' : `#${item.id}`, item.note].filter(Boolean).join(' · ') }}</span>
        <button type="button" :aria-label="`${removeLabel} · ${item.label}`" :title="removeLabel" :data-test="testPrefix && `${testPrefix}-remove-${item.id}`" @click="emit('remove', item.id)">
          <Icon name="x" size="sm" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BreakingText from '@/components/common/BreakingText.vue'
import Icon from '@/components/icons/Icon.vue'

export interface PickItem { id: number; label: string; note?: string; picked?: boolean }

withDefaults(defineProps<{
  id?: string
  type?: 'text' | 'search'
  label: string
  placeholder: string
  open: boolean
  loading: boolean
  options: PickItem[]
  chosen: PickItem[]
  emptyLabel: string
  removeLabel: string
  pickedLabel?: string
  disabled?: boolean
  testPrefix?: string
}>(), { id: undefined, type: 'text', pickedLabel: undefined, disabled: false, testPrefix: undefined })
const query = defineModel<string>({ required: true })
const emit = defineEmits<{ search: []; focus: []; pick: [id: number]; remove: [id: number] }>()
const { t } = useI18n()
</script>

<style scoped>
.pick-list { min-width: 0; }
.pick-field { position: relative; }
.pick-field > svg { position: absolute; z-index: 1; top: 50%; left: var(--ag-space-04); transform: translateY(-50%); pointer-events: none; }
:root body .pick-field > .input:not(#ag):not(#ag) { width: 100%; padding: 0 var(--ag-space-05) 0 var(--ag-space-08); text-overflow: ellipsis; }
/* The list hangs from the field, so its focus mark stays inside its own room. */
:root body .pick-field > .input:focus-visible:not(#ag):not(#ag) { outline-offset: -4px; }
.pick-options { position: absolute; z-index: 40; top: calc(100% - 1px); left: 0; right: 0; max-height: 220px; overflow: auto; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
.pick-chosen { max-height: 228px; margin: -1px 0 0; padding: 0; overflow: auto; border: 1px solid var(--ag-rule); list-style: none; }
:root body .pick-row:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: var(--ag-space-03); width: 100%; min-height: var(--ag-control); padding: var(--ag-space-02) 0 var(--ag-space-02) var(--ag-space-05); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; }
.pick-row > :first-child { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
/* One line shortens; the places where an address may turn wait for the phone. */
@media (min-width: 640px) { .pick-row :deep(wbr) { display: none; } }
:root body .pick-row > :nth-child(2):not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; overflow-wrap: anywhere; }
.pick-row > :last-child { justify-self: end; }
:root body .pick-row > span:last-child:not(#ag) { padding-inline-end: var(--ag-space-05); font-size: var(--ag-type-caption); }
:root body .pick-chosen > .pick-row + .pick-row:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .pick-row > button:not(#ag) { display: grid; place-items: center; width: 40px; height: 32px; }
:root body .pick-options > .pick-row:is(:hover, :focus-visible):not(:disabled):not(#ag), :root body .pick-chosen > .pick-row > button:hover:not(#ag) { background: var(--ag-hover) !important; }
/* The keyboard's ring lies inside the row, as in every menu. */
:root body .pick-options > .pick-row:focus-visible:not(#ag), :root body .pick-chosen > .pick-row > button:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: calc(var(--ag-focus) * -2); }
:root body .pick-options > .pick-row:disabled:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; }
:root body .pick-state:not(#ag) { margin: 0; padding: var(--ag-space-03) var(--ag-space-05); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; }
/* On a phone a name turns rather than cuts, and the kind stands under it, on its left edge. */
@media (max-width: 639px) {
  :root body .pick-row:not(#ag) { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; min-height: var(--ag-band); font-size: var(--ag-type-reading); }
  .pick-row > :first-child { white-space: normal; overflow-wrap: anywhere; }
  :root body .pick-row > :nth-child(2):not(#ag) { grid-row: 2; text-align: left; }
  .pick-row > :last-child { grid-area: 1 / 2 / span 2; }
  .pick-row > :nth-child(2):empty { display: none; }
  .pick-row:has(> :nth-child(2):empty) > :first-child { grid-row: 1 / span 2; }
}
</style>
