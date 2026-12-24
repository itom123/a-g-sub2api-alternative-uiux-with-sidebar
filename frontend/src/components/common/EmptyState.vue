<template>
  <div class="empty-state ag-nodata" :data-shape="shape" :data-compact="compact || undefined" role="status">
    <!-- AG empty state (ag-system.css §17; owner, 5 December: an empty box must not read as blank space). The box keeps
         its populated height and shows the shape of what belongs there, faintly: a resting plot for charts, ruled rows
         for tables and lists. The message sits on paper in the middle, at most 61.8% of the width. -->
    <div class="ag-nodata-body">
      <!-- A caller can supply a meaningful mark. The default empty table/plot
           already has its structural silhouette and words; no miniature logo. -->
      <span v-if="!compact && (icon || $slots.icon)" class="ag-nodata-mark" aria-hidden="true">
        <slot name="icon">
          <component v-if="icon" :is="icon" class="empty-state-icon" aria-hidden="true" />
        </slot>
      </span>
      <h3 class="empty-state-title ag-nodata-title">{{ displayTitle }}</h3>
      <p v-if="description" class="empty-state-description ag-nodata-note">{{ description }}</p>
      <div v-if="retry || actionText || $slots.action" class="ag-nodata-action">
        <slot name="action">
          <!-- What could not be read offers to read it again: one button, on the axis. -->
          <button v-if="retry" type="button" class="btn btn-secondary" data-testid="empty-retry" @click="$emit('retry')">{{ t('accountInsights.common.retry') }}</button>
          <component
            :is="actionTo ? 'RouterLink' : 'button'"
            v-else-if="actionText"
            :to="actionTo"
            class="btn btn-primary"
            @click="!actionTo && $emit('action')"
          >
            <Icon v-if="actionIcon" name="plus" size="sm" />
            {{ actionText }}
          </component>
        </slot>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Component } from 'vue'
import Icon from '@/components/icons/Icon.vue'

// Callers usually pass their own words; the default title needs i18n, which an isolated mount may not install.
let t: (key: string) => string = (key) => key
try { t = useI18n().t } catch { /* no i18n plugin: fall back to the key */ }

interface Props {
  icon?: Component | string
  title?: string
  description?: string
  actionText?: string
  actionTo?: string | object
  actionIcon?: boolean
  message?: string
  /** What the box holds when it has data: a chart ('plot') or rows of a table or list ('rows'). */
  shape?: 'plot' | 'rows'
  /** Small boxes (under about 10rem): the message without a supplied mark. */
  compact?: boolean
  /** The list could not be read: the title says so and one button reads again. */
  retry?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  description: '',
  actionIcon: true,
  shape: 'rows',
  compact: false,
  retry: false,
})

// `message` was accepted but never shown; a caller that passes it now sees its own words.
const displayTitle = computed(() => props.title || props.message || t('common.noData'))

defineEmits(['action', 'retry'])
</script>
