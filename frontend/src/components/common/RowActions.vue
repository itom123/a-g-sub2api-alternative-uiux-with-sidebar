<template>
  <!-- One rail of peer row actions, to the admin Groups standard (owner, 7 December 2026: "redesigned to the standard of
       page in admin, groups … check all! admin or user"). On a table row every action is an equal square icon with no
       caption: the label is the tooltip and the accessible name, so a long caption never widens the column. On a phone
       card a finger cannot hover for the name, so the first actions carry their label beside the icon and the rest fold
       into a More menu that names each one. Actions keep their order; a conditional action is left out rather than
       leaving a hole, and an unavailable one stays in place, disabled. -->
  <div
    v-if="items.length && !mobile"
    class="ag-row-actions"
    role="group"
    :aria-label="groupLabel"
    data-testid="row-actions"
  >
    <button
      v-for="item in items"
      :key="item.key"
      type="button"
      class="ag-row-action"
      :class="item.className"
      :data-tone="item.tone"
      :data-testid="item.testid"
      :title="item.title || item.label"
      :aria-label="item.label"
      :aria-haspopup="item.haspopup ? 'menu' : undefined"
      :aria-expanded="item.haspopup ? Boolean(item.expanded) : undefined"
      :aria-busy="item.busy || undefined"
      :disabled="item.disabled || item.busy"
      @click="item.onSelect($event)"
    >
      <Icon :name="item.busy ? 'refresh' : item.icon" size="sm" :class="item.busy ? 'animate-spin' : undefined" aria-hidden="true" />
    </button>
  </div>
  <div
    v-else-if="items.length"
    class="ag-row-actions"
    data-phone
    role="group"
    :aria-label="groupLabel"
    data-testid="row-actions"
  >
    <button
      v-for="item in shown"
      :key="item.key"
      type="button"
      class="ag-row-action"
      :class="item.className"
      :data-tone="item.tone"
      :data-testid="item.testid"
      :title="item.title && item.title !== item.label ? item.title : undefined"
      :aria-haspopup="item.haspopup ? 'menu' : undefined"
      :aria-expanded="item.haspopup ? Boolean(item.expanded) : undefined"
      :aria-busy="item.busy || undefined"
      :disabled="item.disabled || item.busy"
      @click="item.onSelect($event)"
    >
      <Icon :name="item.busy ? 'refresh' : item.icon" size="sm" :class="item.busy ? 'animate-spin' : undefined" aria-hidden="true" />
      <span class="ag-row-action-label">{{ item.label }}</span>
    </button>
    <div v-if="folded.length" ref="moreAnchor" class="ag-row-action-more">
      <button
        type="button"
        class="ag-row-action"
        aria-haspopup="menu"
        :aria-expanded="moreOpen"
        data-testid="row-actions-more"
        @click="moreOpen = !moreOpen"
      >
        <Icon name="more" size="sm" aria-hidden="true" />
        <span class="ag-row-action-label">{{ t('common.more') }}</span>
      </button>
      <FloatingMenu
        v-model:open="moreOpen"
        :anchor="moreAnchor"
        role="menu"
        :label="groupLabel"
        class="ag-row-menu border border-gray-200 bg-white py-1 shadow-lg dark:border-dark-600 dark:bg-dark-800"
      >
        <button
          v-for="item in folded"
          :key="item.key"
          type="button"
          role="menuitem"
          class="ag-row-menu-item"
          :data-tone="item.tone"
          :data-testid="item.testid"
          :aria-busy="item.busy || undefined"
          :disabled="item.disabled || item.busy"
          @click="pick(item, $event)"
        >
          <Icon :name="item.busy ? 'refresh' : item.icon" size="sm" :class="item.busy ? 'animate-spin' : undefined" aria-hidden="true" />
          <span>{{ item.label }}</span>
          <small v-if="item.title && item.title !== item.label" class="ag-row-menu-note">{{ item.title }}</small>
        </button>
      </FloatingMenu>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import type { IconName } from '@/components/icons/iconPaths'

export interface RowActionItem {
  key: string
  icon: IconName
  /** The action's name: tooltip and accessible name on a table row, visible text on a phone card. */
  label: string
  /** A longer tooltip, such as why the action is unavailable. */
  title?: string
  tone?: 'danger' | 'go'
  disabled?: boolean
  busy?: boolean
  /** The action opens its own menu (an existing More menu): it is never folded into this rail's menu. */
  haspopup?: boolean
  expanded?: boolean
  testid?: string
  /** Extra classes for the button, e.g. a page's own menu trigger hook. */
  className?: string
  onSelect: (event: MouseEvent) => void
}

const props = withDefaults(defineProps<{
  actions: Array<RowActionItem | false | null | undefined>
  /** Phone card layout (DataTable passes `mobile` to its cell slots). */
  mobile?: boolean
  /** How many actions a phone card shows with their names before the rest fold into More. */
  phoneVisible?: number
  label?: string
}>(), { mobile: false, phoneVisible: 2, label: undefined })

const { t } = useI18n()
const moreOpen = ref(false)
const moreAnchor = ref<HTMLElement | null>(null)

const items = computed(() => props.actions.filter((item): item is RowActionItem => Boolean(item)))
const groupLabel = computed(() => props.label || t('common.actions'))
const own = computed(() => items.value.filter((item) => item.haspopup))
const plain = computed(() => items.value.filter((item) => !item.haspopup))
// Fold only when it saves room: a single leftover action is shown rather than hidden behind a menu of one.
const foldAt = computed(() => (plain.value.length > props.phoneVisible + 1 ? props.phoneVisible : plain.value.length))
const shown = computed(() => [...plain.value.slice(0, foldAt.value), ...own.value])
const folded = computed(() => plain.value.slice(foldAt.value))

function pick(item: RowActionItem, event: MouseEvent) {
  // The item disappears with the menu: focus returns to More first, so a dialog opened from here gives focus back to
  // something still on the card.
  moreAnchor.value?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true })
  moreOpen.value = false
  item.onSelect(event)
}
</script>
