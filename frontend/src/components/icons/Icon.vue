<template>
  <svg
    class="ag-icon"
    :class="sizeClass"
    :data-ag-icon="name"
    :aria-hidden="$attrs['aria-label'] || $attrs['aria-labelledby'] || $attrs.role || $attrs.title ? undefined : true"
    focusable="false"
    fill="none"
    viewBox="2 2 20 20"
    stroke="currentColor"
    stroke-width="1.5"
  >
    <path stroke-linecap="square" stroke-linejoin="miter" :d="iconPath" />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { iconPaths, type IconName } from './iconPaths'

const props = withDefaults(defineProps<{
  name: IconName
  size?: '2xs' | 'xs' | 'compact' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl'
}>(), {
  size: 'md'
})

const iconPath = computed(() => iconPaths[props.name])

const sizeClass = computed(() => ({
  '2xs': 'ag-icon-micro',
  xs: 'ag-icon-small',
  compact: 'ag-icon-small',
  sm: 'ag-icon-small',
  md: 'ag-icon-standard',
  lg: 'ag-icon-large',
  xl: 'ag-icon-display',
  '2xl': 'ag-icon-figure',
  '3xl': 'ag-icon-hero'
}[props.size]))
</script>

<style>
/* Optical frame: paths keep their cap/join safety margin, but no longer lose a
   third of an already small box to viewBox padding. Only this icon family uses it. */
.ag-icon { display: inline-block; flex-shrink: 0; vertical-align: middle; }
/* Zero-specificity size defaults let an explicit caller size or a semantic
   AG role win, including navigation carets. No arbitrary SVG is selected. */
:where(.ag-icon-micro) { width: var(--ag-type-caption, 12px); height: var(--ag-type-caption, 12px); }
:where(.ag-icon-small) { width: var(--ag-icon-control-sm, 15px); height: var(--ag-icon-control-sm, 15px); }
:where(.ag-icon-standard) { width: var(--ag-icon-control, 19px); height: var(--ag-icon-control, 19px); }
:where(.ag-icon-large) { width: var(--ag-icon-control-lg, 24px); height: var(--ag-icon-control-lg, 24px); }
:where(.ag-icon-display) { width: var(--ag-g-31, 31px); height: var(--ag-g-31, 31px); }
:where(.ag-icon-figure) { width: var(--ag-g-39, 39px); height: var(--ag-g-39, 39px); }
:where(.ag-icon-hero) { width: var(--ag-g-50, 50px); height: var(--ag-g-50, 50px); }
</style>
