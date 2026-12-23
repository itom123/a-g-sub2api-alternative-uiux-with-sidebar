<template>
  <button
    type="button"
    class="ag-reveal"
    :aria-label="action"
    :title="action"
    @mousedown.prevent
    @click="visible = !visible"
  >
    <Icon :name="visible ? 'eyeOff' : 'eye'" aria-hidden="true" />
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()
const visible = defineModel<boolean>({ default: false })
const props = defineProps<{ field?: string }>()
const action = computed(() => props.field
  ? t(visible.value ? 'common.hideField' : 'common.showField', { field: props.field })
  : t(visible.value ? 'common.hidePassword' : 'common.showPassword'))
</script>

<style scoped>
:root body .ag-reveal:not(#ag) {
  position: absolute;
  inset-block: 0;
  inset-inline-end: 1px;
  display: grid;
  place-items: center;
  width: 39px;
  height: 100%;
  padding: 0;
  color: color-mix(in srgb, var(--ag-ink) 72%, var(--ag-paper)) !important;
}
:root body .ag-reveal:enabled:is(:hover, :focus-visible):not(#ag) {
  color: var(--ag-ink) !important;
  outline-offset: -4px;
}
</style>
