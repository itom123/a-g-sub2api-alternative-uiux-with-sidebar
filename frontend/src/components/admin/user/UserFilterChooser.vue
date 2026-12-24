<template>
  <!-- Which filters the list offers. A tool beside the others on a wide page; on a phone the last room of the opened
       filters, in words, so that one funnel there means one thing. -->
  <div ref="anchor" class="relative">
    <button
      type="button"
      class="btn btn-secondary"
      :title="t('admin.users.filterSettings')"
      data-testid="users-filter-toggle"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Icon v-if="!named" name="filter" size="sm" />
      <span :class="{ 'ag-tool-label': !named }">{{ t('admin.users.filterSettings') }}</span>
    </button>
    <FloatingMenu v-model:open="open" :anchor="anchor" role="menu" :label="t('admin.users.filterSettings')" data-testid="users-filter-menu">
      <template v-for="(group, index) in groups" :key="index">
        <hr v-if="index" class="chooser-rule" />
        <button
          v-for="filter in group"
          :key="filter.key"
          type="button"
          role="menuitemcheckbox"
          :aria-checked="visible.has(filter.key)"
          @click="emit('toggle', filter.key)"
        >
          <span>{{ filter.name }}</span>
          <Icon v-if="visible.has(filter.key)" name="check" size="sm" />
        </button>
      </template>
    </FloatingMenu>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import Icon from '@/components/icons/Icon.vue'

interface FilterChoice { key: string; name: string }

const props = defineProps<{
  builtIn: FilterChoice[]
  /** Filters that come from custom attributes. */
  own: FilterChoice[]
  visible: Set<string>
  /** Say it in words instead of a mark. */
  named?: boolean
}>()
const emit = defineEmits<{ toggle: [key: string] }>()
const { t } = useI18n()
const open = ref(false)
const anchor = ref<HTMLElement | null>(null)
const groups = computed(() => [props.builtIn, props.own].filter(group => group.length))
</script>

<style scoped>
.chooser-rule { height: 1px; margin: 0; border: 0; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
</style>
