<template>
  <div ref="anchor" class="relative usage-columns">
    <button
      type="button"
      class="btn btn-secondary"
      :title="t('admin.users.columnSettings')"
      data-testid="usage-column-settings"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Icon name="columns" size="sm" aria-hidden="true" />
      <span class="ag-tool-label">{{ t('admin.users.columnSettings') }}</span>
    </button>
    <!-- The menu owns its place on screen, the outside click, Escape and the focus. Half a row at its end shows that more
         columns follow. -->
    <FloatingMenu v-model:open="open" :anchor="anchor" :max-height="500" role="menu" :label="t('admin.users.columnSettings')" data-testid="usage-column-menu">
      <button
        v-for="column in columns"
        :key="column.key"
        type="button"
        role="menuitemcheckbox"
        :aria-checked="!hidden.has(column.key)"
        :data-testid="`usage-column-toggle-${column.key}`"
        @click="emit('toggle', column.key)"
      >
        <span>{{ column.label }}</span>
        <Icon v-if="!hidden.has(column.key)" name="check" size="sm" aria-hidden="true" />
      </button>
    </FloatingMenu>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import Icon from '@/components/icons/Icon.vue'

defineProps<{ columns: Array<{ key: string; label: string }>; hidden: Set<string> }>()
const emit = defineEmits<{ toggle: [key: string] }>()
const { t } = useI18n()
const open = ref(false)
const anchor = ref<HTMLElement | null>(null)
</script>

<style scoped>
/* On a phone the button has the width for its word; the mark alone would not say what it opens. */
@media (max-width: 639px) { .usage-columns .ag-tool-label { display: inline; } }
</style>
