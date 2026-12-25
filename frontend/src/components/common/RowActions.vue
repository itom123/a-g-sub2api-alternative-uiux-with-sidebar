<template>
  <!-- One rail of peer row actions. A row offers the two things people do most; everything else is named in More, so
       a table of twenty rows is not a wall of a hundred icons (DESIGN.md, Composition: rule 7). Actions keep their
       order. On a table row an action is a square icon whose label is its tooltip and accessible name; on a phone card,
       where a finger cannot hover for the name, it carries its label. A decision (批准 / 拒绝) is said in words everywhere:
       `words`. A conditional action is left out rather than
       leaving a hole, and an unavailable one stays in place, disabled. -->
  <div
    v-if="items.length"
    ref="rail"
    class="ag-row-actions"
    :data-phone="mobile ? '' : undefined"
    :data-words="words && !mobile ? '' : undefined"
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
      :title="named ? (item.title && item.title !== item.label ? item.title : undefined) : item.title || item.label"
      :aria-label="named ? undefined : item.label"
      :aria-haspopup="item.haspopup ? 'menu' : undefined"
      :aria-expanded="item.haspopup ? Boolean(item.expanded) : undefined"
      :aria-busy="item.busy || undefined"
      :disabled="item.disabled || item.busy"
      @click="item.onSelect($event)"
    >
      <Icon :name="item.busy ? 'refresh' : item.icon" size="sm" :class="item.busy ? 'animate-spin' : undefined" aria-hidden="true" />
      <span v-if="named" class="ag-row-action-label">{{ item.label }}</span>
    </button>
    <div v-if="folded.length" ref="moreAnchor" class="ag-row-action-more">
      <button
        type="button"
        class="ag-row-action"
        aria-haspopup="menu"
        :aria-expanded="moreOpen"
        :title="mobile ? undefined : t('common.more')"
        :aria-label="mobile ? undefined : t('common.more')"
        data-testid="row-actions-more"
        @click="moreOpen = !moreOpen"
      >
        <Icon name="more" size="sm" aria-hidden="true" />
        <span v-if="mobile" class="ag-row-action-label">{{ t('common.more') }}</span>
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
import { computed, onBeforeUnmount, ref, watch } from 'vue'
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
  /** How many actions a row or card shows before the rest fold into More. */
  visible?: number
  label?: string
  /** Say the actions in words on a table row too. */
  words?: boolean
}>(), { mobile: false, visible: 2, label: undefined, words: false })
const named = computed(() => props.mobile || props.words)

const { t } = useI18n()
const moreOpen = ref(false)
const moreAnchor = ref<HTMLElement | null>(null)

// Words need a wider last column. The table is told so here: a stylesheet that looks into it (table:has(…)) restyles the
// whole table at every change inside it.
const rail = ref<HTMLElement | null>(null)
let wordyTable: HTMLElement | null = null
const forgetTable = () => {
  const table = wordyTable
  wordyTable = null
  if (table && ![...table.querySelectorAll('.ag-row-actions[data-words]')].some((other) => other !== rail.value)) table.removeAttribute('data-action-words')
}
watch(() => (props.words && !props.mobile ? rail.value : null), (element) => {
  if (!element) return forgetTable()
  wordyTable = element.closest('table')
  wordyTable?.setAttribute('data-action-words', '')
}, { flush: 'post' })
onBeforeUnmount(forgetTable)

const items = computed(() => props.actions.filter((item): item is RowActionItem => Boolean(item)))
const groupLabel = computed(() => props.label || t('common.actions'))
const own = computed(() => items.value.filter((item) => item.haspopup))
const plain = computed(() => items.value.filter((item) => !item.haspopup))
// Fold only when it saves room: a single leftover action is shown rather than hidden behind a menu of one.
const foldAt = computed(() => (plain.value.length > props.visible + 1 ? props.visible : plain.value.length))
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
