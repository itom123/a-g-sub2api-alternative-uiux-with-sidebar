<template>
  <!-- A native select in the skin of Select.vue: the set-up flows keep the browser's own list (long model names, phones),
       their closed field must not look different for it. Attributes go to the select itself; its chevron is the shared one. -->
  <span class="native-select" :data-fill="fill || undefined">
    <select v-bind="$attrs" v-model="model" class="input"><slot /></select>
  </span>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })
defineProps<{ /** The field is the room it stands in: no box, its word on the room's axis. */ fill?: boolean }>()
const model = defineModel<string>({ required: true })
</script>

<style scoped>
.native-select { display: block; min-width: 0; background: var(--ag-paper); }
:root body .native-select > select:not(#ag) { width: 100%; padding-inline-start: var(--ag-space-05); text-overflow: ellipsis; }
:root body .native-select[data-fill] > select:not(#ag):not(#ag) { height: 100%; min-height: var(--ag-band); padding-inline: var(--ag-space-08); border: 0 !important; text-align: center; text-align-last: center; }
:root body .native-select[data-fill] > select:hover:not(#ag) { background-color: var(--ag-hover) !important; }
:root body .native-select[data-fill] > select:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: -5px; }
</style>
