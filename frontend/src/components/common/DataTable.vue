<template>
  <div v-if="!isDesktopViewport" class="data-card-list" :aria-busy="loading || undefined">
    <!-- Records on their way keep their frames: the name, the pairs and the floor each card will have. -->
    <template v-if="waiting">
      <div v-for="i in waitingCount" :key="i" class="data-card data-card-waiting rounded-lg border border-gray-200 bg-white p-4 dark:border-dark-700 dark:bg-dark-900" aria-hidden="true">
        <div class="ag-waiting" :style="{ '--ag-wait': `${[56, 72, 48][i % 3]}%` }"></div>
        <div v-if="waitingPairs" class="data-card-waiting-pairs">
          <div v-for="n in waitingPairs" :key="n" class="ag-waiting" :style="{ '--ag-wait': `${[72, 48, 56, 64][(i + n) % 4]}%` }"></div>
        </div>
        <div v-if="hasActionsColumn" class="data-card-waiting-floor"></div>
      </div>
    </template>

    <template v-else-if="failed">
      <div class="rounded-lg border border-gray-200 bg-white dark:border-dark-700 dark:bg-dark-900">
        <EmptyState role="alert" :title="error" retry @retry="emit('retry')" />
      </div>
    </template>

    <template v-else-if="!data || data.length === 0">
      <div class="rounded-lg border border-gray-200 bg-white dark:border-dark-700 dark:bg-dark-900">
        <slot name="empty">
          <EmptyState :title="t('empty.noData')" />
        </slot>
      </div>
    </template>

    <template v-else>
      <div v-if="selectable || cardSortOptions.length" class="ag-card-tools">
        <CardSort
          v-if="cardSortOptions.length"
          :columns="cardSortOptions"
          :sort-key="sortKey"
          :sort-order="sortOrder"
          @sort="handleSort"
        />
        <label v-if="selectable" class="flex items-center gap-2 text-sm font-medium text-gray-600 dark:text-gray-300">
          <input
            type="checkbox"
            class="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-800"
            :checked="allVisibleSelected"
            :indeterminate="someVisibleSelected"
            data-test="select-all-mobile"
            @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
          />
          <span>{{ t('common.selectAll') }}</span>
        </label>
      </div>
      <div
        v-for="(row, index) in sortedData"
        :key="resolveRowKey(row, index)"
        class="data-card rounded-lg border border-gray-200 bg-white p-4 dark:border-dark-700 dark:bg-dark-900"
        :class="{ 'cursor-pointer': clickableRows }"
        :data-selected="selectable && isRowSelected(row, index) || undefined"
        :tabindex="clickableRows ? 0 : undefined"
        @keydown.enter.self.prevent="clickableRows && emit('rowClick', row)"
        @keydown.space.self.prevent="clickableRows && emit('rowClick', row)"
        @click="activateRow($event, row)"
      >
        <div :class="hasMobileRoles ? 'data-card-roles' : 'space-y-4'">
          <div v-if="selectable" class="flex justify-end" data-mobile-role="select">
            <input
              type="checkbox"
              class="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-800"
              :checked="isRowSelected(row, index)"
              :aria-label="getRowSelectionLabel(row, index)"
              data-test="select-row"
              @click.stop
              @change="toggleRowSelection(row, index, ($event.target as HTMLInputElement).checked)"
            />
          </div>
          <div
            v-for="column in mobileFields(row).filter((field) => field.mobileRole !== 'more' || openCards.has(String(resolveRowKey(row, index))))"
            :key="column.key"
            :data-field="column.key"
            :data-mobile-role="column.mobileRole"
            class="data-card-field flex min-w-0 items-start justify-between gap-4"
            :class="{ 'data-card-field-stacked': column.mobileLayout === 'stacked' }"
          >
            <span
              class="data-card-label text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-dark-400"
              :class="{ 'sr-only': column.mobileRole === 'select' || column.mobileRole === 'title' || column.mobileRole === 'corner' || column.mobileRole === 'lead' }"
            >
              {{ column.fullLabel || column.label }}
            </span>
            <div class="data-card-value min-w-0 max-w-full [overflow-wrap:anywhere] text-right text-sm text-gray-900 dark:text-gray-100">
              <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]" :expanded="actionsExpanded" :mobile="true">
                {{ column.formatter ? column.formatter(row[column.key], row) : row[column.key] }}
              </slot>
            </div>
          </div>
          <div v-if="hasMoreFields" class="data-card-more">
            <button type="button" :aria-expanded="openCards.has(String(resolveRowKey(row, index)))" data-testid="card-more" @click.stop="toggleCard(String(resolveRowKey(row, index)))">
              {{ t(openCards.has(String(resolveRowKey(row, index))) ? 'common.collapse' : 'common.moreInfo') }}
            </button>
          </div>
          <div v-if="hasActionsColumn" class="data-card-actions border-t border-gray-200 pt-3 dark:border-dark-700">
            <slot name="cell-actions" :row="row" :value="row['actions']" :expanded="actionsExpanded" :mobile="true"></slot>
          </div>
        </div>
      </div>
    </template>
  </div>

  <div
    v-else
    ref="tableWrapperRef"
    class="table-wrapper"
    :data-lines="lines"
    :aria-busy="loading || undefined"
    :tabindex="isScrollable ? 0 : undefined"
    :role="isScrollable ? 'region' : undefined"
    :aria-label="isScrollable ? t('common.scrollTable') : undefined"
    :class="{
      'actions-expanded': actionsExpanded,
      'is-scrollable': isScrollable
    }"
  >
    <table class="w-full min-w-max" :style="tableSizing" :class="{ 'ag-auto-table': !hasColumnWidths }" :data-cols="columnSteps">
      <colgroup v-if="hasColumnWidths">
        <col v-if="selectable" style="width: 48px" />
        <col v-for="column in columns" :key="column.key" :style="column.width ? { width: `${column.width}px` } : undefined" />
      </colgroup>
      <thead class="table-header bg-gray-50 dark:bg-dark-800">
        <tr>
          <th
            v-if="selectable"
            scope="col"
            class="sticky-header-cell w-11 min-w-11 px-3 py-3 text-center"
          >
            <input
              type="checkbox"
              class="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-800"
              :checked="allVisibleSelected"
              :indeterminate="someVisibleSelected"
              :disabled="loading || !visibleRowKeys.length"
              :aria-label="t('common.selectAll')"
              data-test="select-all"
              @change="toggleAllVisible(($event.target as HTMLInputElement).checked)"
            />
          </th>
          <th
            v-for="(column, index) in columns"
            :key="column.key"
            scope="col"
            :data-column="column.key"
            :title="column.fullLabel || column.label"
            :aria-label="column.fullLabel || column.label || undefined"
            :aria-sort="column.sortable ? getColumnAriaSort(column.key) : undefined"
            :data-numeric="column.numeric || undefined"
            :class="[
              'sticky-header-cell text-left',
              getAdaptivePaddingClass(),
              { 'cursor-pointer': column.sortable },
              getStickyColumnClass(column, index),
              column.class
            ]"
            :tabindex="column.sortable ? 0 : undefined"
            @keydown.enter.self.prevent="column.sortable && handleSort(column.key)"
            @keydown.space.self.prevent="column.sortable && handleSort(column.key)"
            @click="column.sortable && handleSort(column.key)"
          >
            <div :class="['ag-th flex items-center gap-1', getHeaderContentAlignmentClass(column)]">
              <slot
                :name="`header-${column.key}`"
                :column="column"
                :sort-key="sortKey"
                :sort-order="sortOrder"
              >
                <span>{{ column.label }}</span>
              </slot>
              <Icon
                v-if="column.sortable"
                :name="sortKey !== column.key ? 'sort' : sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'"
                size="sm"
                class="ag-table-sort"
                aria-hidden="true"
              />
            </div>
          </th>
        </tr>
      </thead>
      <tbody class="table-body bg-white dark:bg-dark-900">
        <!-- Rows on their way: pale lines in rows of the final height, as many as are on screen -->
        <template v-if="waiting">
          <tr v-for="i in waitingCount" :key="i" aria-hidden="true">
            <td v-if="selectable" class="w-11 min-w-11 px-3 py-4"></td>
            <td v-for="column in columns" :key="column.key" :data-column="column.key" :class="['whitespace-nowrap py-4', getAdaptivePaddingClass()]">
              <div v-if="column.key !== 'select' && column.key !== 'actions'" class="ag-waiting" :style="{ '--ag-wait': `${40 + ((i * 7 + column.key.length * 11) % 5) * 8}%` }"></div>
            </td>
          </tr>
        </template>

        <!-- A list that could not be read says so and offers to read again -->
        <tr v-else-if="failed">
          <td :colspan="tableColumnCount" class="p-0">
            <EmptyState role="alert" :title="error" retry @retry="emit('retry')" />
          </td>
        </tr>

        <!-- Empty state -->
        <tr v-else-if="!data || data.length === 0">
          <td
            :colspan="tableColumnCount"
            class="p-0"
          >
            <slot name="empty">
              <EmptyState :title="t('empty.noData')" />
            </slot>
          </td>
        </tr>

        <!-- Data rows: windowed when large, fully rendered when small (shared row/cell template) -->
        <template v-else>
          <tr v-if="virtualPaddingTop > 0" aria-hidden="true">
            <td :colspan="tableColumnCount"
                :style="{ height: virtualPaddingTop + 'px', padding: 0, border: 'none' }">
            </td>
          </tr>
          <tr
            v-for="item in renderRows"
            :key="resolveRowKey(item.row, item.index)"
            :data-row-id="resolveRowKey(item.row, item.index)"
            :data-index="item.index"
            :ref="item.measure ? measureElement : undefined"
            :class="{ 'cursor-pointer': clickableRows }"
            :aria-selected="selectable ? isRowSelected(item.row, item.index) : undefined"
            :tabindex="clickableRows ? 0 : undefined"
            @keydown.enter.self.prevent="clickableRows && emit('rowClick', item.row)"
            @keydown.space.self.prevent="clickableRows && emit('rowClick', item.row)"
            @click="activateRow($event, item.row)"
          >
            <td v-if="selectable" class="w-11 min-w-11 px-3 py-4 text-center">
              <input
                type="checkbox"
                class="h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500 dark:border-dark-600 dark:bg-dark-800"
                :checked="isRowSelected(item.row, item.index)"
                :aria-label="getRowSelectionLabel(item.row, item.index)"
                data-test="select-row"
                @click.stop
                @change="toggleRowSelection(item.row, item.index, ($event.target as HTMLInputElement).checked)"
              />
            </td>
            <td
              v-for="(column, colIndex) in columns"
              :key="column.key"
              :data-column="column.key"
              :data-numeric="column.numeric || undefined"
              :class="[
                'whitespace-nowrap py-4 text-sm text-gray-900 dark:text-gray-100',
                getAdaptivePaddingClass(),
                getStickyColumnClass(column, colIndex),
                column.class
              ]"
            >
              <!-- A figure: on the axis of its column, in the width of the column's longest one (alignFigures) -->
              <div v-if="column.numeric" class="ag-figure" :data-figure="colIndex" :style="{ width: `var(--ag-figure-${colIndex}, max-content)` }">
                <div class="ag-figure-content">
                  <slot :name="`cell-${column.key}`"
                        :row="item.row"
                        :value="item.row[column.key]"
                        :expanded="actionsExpanded" :mobile="false">
                    {{ column.formatter
                       ? column.formatter(item.row[column.key], item.row)
                       : item.row[column.key] }}
                  </slot>
                </div>
              </div>
              <slot v-else :name="`cell-${column.key}`"
                    :row="item.row"
                    :value="item.row[column.key]"
                    :expanded="actionsExpanded" :mobile="false">
                {{ column.formatter
                   ? column.formatter(item.row[column.key], item.row)
                   : item.row[column.key] }}
              </slot>
            </td>
          </tr>
          <tr v-if="virtualPaddingBottom > 0" aria-hidden="true">
            <td :colspan="tableColumnCount"
                :style="{ height: virtualPaddingBottom + 'px', padding: 0, border: 'none' }">
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import CardSort from './CardSort.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, ref, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useVirtualizer, observeElementRect as observeElementRectDefault } from '@tanstack/vue-virtual'
import { useI18n } from 'vue-i18n'
import type { Column } from './types'

const { t } = useI18n()

const desktopViewportQuery = '(min-width: 1024px)'
const wideViewport = ref(
  typeof window === 'undefined' ? true : window.matchMedia(desktopViewportQuery).matches
)

const isDesktopViewport = computed(() => wideViewport.value && !props.cards)

const emit = defineEmits<{
  sort: [key: string, order: 'asc' | 'desc']
  rowClick: [row: any]
  'update:selectedKeys': [keys: Array<string | number>]
  selectionChange: [keys: Array<string | number>]
  /** The one button of a list that could not be read (prop `error`). */
  retry: []
}>()

// 表格容器引用
const tableWrapperRef = ref<HTMLElement | null>(null)
const isScrollable = ref(false)
const actionsColumnNeedsExpanding = ref(false)

// --- 虚拟滚动「整表空白」根治 ---
// 根因:本组件根 .table-wrapper 为 flex:1 / min-h-0,高度由父级 flex 链决定。@tanstack 虚拟化器
// 仅在 observeElementRect 回调里写 scrollRect;一旦该回调读到 0 高度(加载瞬间 flex 未结算,或
// 滚动中动态行高校正触发的 reflow),scrollRect 被钉死为 0 → calculateRange 返回 null → 整表空白。
// 对策(见下方 virtualizer 选项):
//   1) 覆写 observeElementRect,直接丢弃 height<=0 的读数,scrollRect 永不被钉成 0;
//   2) initialRect 给一屏兜底高度,首个有效读数到来前也有行可渲染,绝不空白。
// 兜底高度:表格区域大致 = 视口高度 - 顶栏/外边距/筛选/分页 ≈ 320px
const estimatedViewportHeight = () => {
  if (typeof window === 'undefined') return 600
  return Math.max(window.innerHeight - 320, 400)
}

// 覆写默认 observeElementRect:过滤掉 0 高度读数(根治整表空白的关键)
const observeElementRectNonZero = (
  instance: any,
  cb: (rect: { width: number; height: number }) => void
) => observeElementRectDefault(instance, (rect) => {
  if (rect.height > 0) cb(rect)
})

// Keep focused controls clear of the pinned columns and heading.
const checkScrollable = () => {
  const frame = tableWrapperRef.value
  if (!frame) return
  isScrollable.value = frame.scrollWidth > frame.clientWidth + 1
  const head = frame.querySelector('thead')
  if (!head) return
  // The second pinned column starts where the box column ends, whatever width that column was given.
  const box = head.querySelector<HTMLElement>('.sticky-col-left-first')
  if (box) frame.style.setProperty('--select-col-width', `${box.offsetWidth}px`, 'important')
  const left = head.querySelectorAll<HTMLElement>('.sticky-col-left, .sticky-col-left-first, .sticky-col-left-second')
  const right = head.querySelector<HTMLElement>('.sticky-col-right')
  const start = Array.from(left).reduce((sum, cell) => sum + cell.offsetWidth, 0)
  const end = right?.offsetWidth ?? 0
  // An exceptionally long name must not pin over the whole data area.
  const pinLeft = start + end + 180 < frame.clientWidth
  const pinRight = end + 180 < frame.clientWidth
  frame.classList.toggle('ag-free-left', !pinLeft)
  frame.classList.toggle('ag-free-right', !pinRight)
  frame.style.scrollPadding = `${head.offsetHeight}px ${pinRight ? end : 0}px 0px ${pinLeft ? start : 0}px`
}

function activateRow(event: MouseEvent, row: unknown) {
  if (!props.clickableRows || event.defaultPrevented) return
  if (event.target instanceof Element &&
      event.target.closest('a, button, input, select, textarea, summary, label, [role="button"], [role="switch"], [contenteditable="true"]')) return
  emit('rowClick', row)
}

// 检查操作列是否需要展开
const checkActionsColumnWidth = () => {
  if (!props.expandableActions) {
    actionsColumnNeedsExpanding.value = false
    actionsExpanded.value = false
    return
  }
  if (!tableWrapperRef.value) return

  // 查找第一行的操作列单元格
  const firstActionCell = tableWrapperRef.value.querySelector('tbody tr:first-child td:last-child')
  if (!firstActionCell) return

  // 查找操作列内容的容器div
  const actionsContainer = firstActionCell.querySelector('div')
  if (!actionsContainer) return

  // 临时展开以测量完整宽度
  const wasExpanded = actionsExpanded.value
  actionsExpanded.value = true

  // 等待DOM更新
  nextTick(() => {
    // 测量所有按钮的总宽度
    const actionItems = actionsContainer.querySelectorAll('button, a, [role="button"]')
    if (actionItems.length <= 2) {
      actionsColumnNeedsExpanding.value = false
      actionsExpanded.value = wasExpanded
      return
    }

    // 计算所有按钮的总宽度（包括gap）
    let totalWidth = 0
    actionItems.forEach((item, index) => {
      totalWidth += (item as HTMLElement).offsetWidth
      if (index < actionItems.length - 1) {
        totalWidth += 4 // gap-1 = 4px
      }
    })

    // 获取单元格可用宽度（减去padding）
    const cellWidth = (firstActionCell as HTMLElement).clientWidth - 32 // 减去左右padding

    // 如果总宽度超过可用宽度，需要展开功能
    actionsColumnNeedsExpanding.value = totalWidth > cellWidth

    // 恢复原来的展开状态
    actionsExpanded.value = wasExpanded
  })
}

// 监听尺寸变化
let resizeObserver: ResizeObserver | null = null
let resizeHandler: (() => void) | null = null
let desktopViewportMediaQuery: MediaQueryList | null = null
let desktopViewportListener: ((event: MediaQueryListEvent) => void) | null = null

// A numeric column's values take the width of the longest one and end flush right inside it, so their digits stand under
// each other on the axis of the head (contract: tables). Measured, because a value is whatever a slot draws.
let figureObserver: MutationObserver | null = null
const figureWidths = new Map<number, number>()

function alignFigures() {
  const frame = tableWrapperRef.value
  if (!frame) return
  const indexes = props.columns.flatMap((column, index) => (column.numeric ? [index] : []))
  if (!indexes.length) return
  // Every value shows its own width again before it is read.
  for (const index of indexes) frame.style.removeProperty(`--ag-figure-${index}`)
  const widths = indexes.map((index) => Math.max(0, ...Array.from(
    frame.querySelectorAll<HTMLElement>(`[data-figure="${index}"] > .ag-figure-content`),
    (value) => value.getBoundingClientRect().width
  )))
  indexes.forEach((index, i) => {
    // A windowed list draws some of its rows: a width once needed stays, so scrolling never shifts the column.
    const width = shouldVirtualize.value ? Math.max(widths[i], figureWidths.get(index) ?? 0) : widths[i]
    figureWidths.set(index, width)
    if (width) frame.style.setProperty(`--ag-figure-${index}`, `${Math.ceil(width)}px`)
  })
}

const detachDesktopTableTracking = () => {
  resizeObserver?.disconnect()
  resizeObserver = null
  figureObserver?.disconnect()
  figureObserver = null
  if (typeof document !== 'undefined') document.fonts?.removeEventListener?.('loadingdone', alignFigures)
  if (resizeHandler) {
    window.removeEventListener('resize', resizeHandler)
    resizeHandler = null
  }
}

const attachDesktopTableTracking = () => {
  checkScrollable()
  checkActionsColumnWidth()
  alignFigures()
  // New rows, new words (sorting, paging, another language, a cell that reads its own data): measured before the paint.
  const body = tableWrapperRef.value?.querySelector('tbody')
  if (body && typeof MutationObserver !== 'undefined') {
    figureObserver = new MutationObserver(alignFigures)
    figureObserver.observe(body, { childList: true, characterData: true, subtree: true })
  }
  document.fonts?.addEventListener?.('loadingdone', alignFigures)
  if (tableWrapperRef.value && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      checkScrollable()
      checkActionsColumnWidth()
    })
    resizeObserver.observe(tableWrapperRef.value)
    // The column widths can change while the scroll frame stays the same size.
    const table = tableWrapperRef.value.querySelector('table')
    if (table) resizeObserver.observe(table)
  } else {
    // 降级方案：不支持 ResizeObserver 时使用 window resize
    resizeHandler = () => {
      checkScrollable()
      checkActionsColumnWidth()
    }
    window.addEventListener('resize', resizeHandler)
  }
}

onMounted(() => {
  if (typeof window !== 'undefined') {
    desktopViewportMediaQuery = window.matchMedia(desktopViewportQuery)
    wideViewport.value = desktopViewportMediaQuery.matches
    desktopViewportListener = (event: MediaQueryListEvent) => {
      wideViewport.value = event.matches
    }
    if (typeof desktopViewportMediaQuery.addEventListener === 'function') {
      desktopViewportMediaQuery.addEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.addListener(desktopViewportListener)
    }
  }
})

onUnmounted(() => {
  detachDesktopTableTracking()
  if (desktopViewportMediaQuery && desktopViewportListener) {
    if (typeof desktopViewportMediaQuery.removeEventListener === 'function') {
      desktopViewportMediaQuery.removeEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.removeListener(desktopViewportListener)
    }
    desktopViewportListener = null
  }
  desktopViewportMediaQuery = null
})

interface Props {
  /** Use cards when the page has too little room for a desktop table. */
  cards?: boolean
  columns: Column[]
  /** Omit optional metadata with no reading on this card. Preserve saved column choices. */
  showMobileField?: (key: string, row: any) => boolean
  data: any[]
  loading?: boolean
  /** Records of one line stand on rows of 48px, of two lines on 64 (Carbon, Data table: 48 and 64). */
  lines?: 1 | 2
  /** Why the list could not be read. The rows give way to it and to one button that reads again (`retry`). */
  error?: string
  stickyFirstColumn?: boolean
  stickyActionsColumn?: boolean
  expandableActions?: boolean
  actionsCount?: number // 操作按钮总数，用于判断是否需要展开功能
  rowKey?: string | ((row: any) => string | number)
  /**
   * Default sort configuration (only applied when there is no persisted sort state)
   */
  defaultSortKey?: string
  defaultSortOrder?: 'asc' | 'desc'
  /**
   * Persist sort state (key + order) to localStorage using this key.
   * If provided, DataTable will load the stored sort state on mount.
   */
  sortStorageKey?: string
  /**
   * Enable server-side sorting mode. When true, clicking sort headers
   * will emit 'sort' events instead of performing client-side sorting.
   */
  serverSideSort?: boolean
  /** Emit 'rowClick' on row/card click and show pointer cursor (interactive cells should @click.stop) */
  clickableRows?: boolean
  /** Estimated row height in px for the virtualizer (default: the row's own 64, or 48 for one line) */
  estimateRowHeight?: number
  /** Number of rows to render beyond the visible area (default 5) */
  overscan?: number
  /**
   * Only virtualize when the row count exceeds this threshold (default 100).
   * Smaller lists render in full, avoiding the scroll-compensation jank caused by
   * estimated-vs-actual row heights when rows have variable height.
   */
  virtualizeThreshold?: number
  /** Enable controlled row selection. Stable row keys are strongly recommended. */
  selectable?: boolean
  /** Selected row keys. Keys outside the current data page are preserved. */
  selectedKeys?: Array<string | number>
  /** Accessible label for a row selection checkbox. */
  selectionLabel?: string | ((row: any) => string)
}

const props = withDefaults(defineProps<Props>(), {
  loading: false,
  lines: 2,
  error: undefined,
  stickyFirstColumn: true,
  stickyActionsColumn: true,
  expandableActions: true,
  defaultSortOrder: 'asc',
  serverSideSort: false,
  selectable: false,
  selectedKeys: () => []
})

// Widths are opt-in: fixed utility columns, with an unassigned column absorbing spare space.
// The stylesheets ask how many columns there are ([data-cols~='10']: ten or more). table:has(th:nth-child(10)) asks the
// same, but then every change inside a long table restyles all of it.
const columnSteps = computed(() => {
  const count = props.columns.length + (props.selectable ? 1 : 0)
  return [8, 9, 10].filter(step => count >= step).join(' ') || undefined
})
const hasColumnWidths = computed(() => props.columns.some(column => column.width != null))
const tableSizing = computed(() => hasColumnWidths.value ? {
  tableLayout: 'fixed' as const,
  minWidth: `${props.columns.reduce((sum, column) => sum + (column.width ?? column.minWidth ?? 0), props.selectable ? 48 : 0)}px`
} : undefined)

const sortKey = ref<string>('')
const sortOrder = ref<'asc' | 'desc'>('asc')
const actionsExpanded = ref(false)

type PersistedSortState = {
  key: string
  order: 'asc' | 'desc'
}

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base'
})

const getSortableKeys = () => {
  const keys = new Set<string>()
  for (const col of props.columns) {
    if (col.sortable) keys.add(col.key)
  }
  return keys
}

const normalizeSortKey = (candidate: string) => {
  if (!candidate) return ''
  const sortableKeys = getSortableKeys()
  return sortableKeys.has(candidate) ? candidate : ''
}

const normalizeSortOrder = (candidate: any): 'asc' | 'desc' => {
  return candidate === 'desc' ? 'desc' : 'asc'
}

const readPersistedSortState = (): PersistedSortState | null => {
  if (!props.sortStorageKey) return null
  try {
    const raw = localStorage.getItem(props.sortStorageKey)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<PersistedSortState>
    const key = normalizeSortKey(typeof parsed.key === 'string' ? parsed.key : '')
    if (!key) return null
    return { key, order: normalizeSortOrder(parsed.order) }
  } catch (e) {
    console.error('[DataTable] Failed to read persisted sort state:', e)
    return null
  }
}

const writePersistedSortState = (state: PersistedSortState) => {
  if (!props.sortStorageKey) return
  try {
    localStorage.setItem(props.sortStorageKey, JSON.stringify(state))
  } catch (e) {
    console.error('[DataTable] Failed to persist sort state:', e)
  }
}

const resolveInitialSortState = (): PersistedSortState | null => {
  const persisted = readPersistedSortState()
  if (persisted) return persisted

  const key = normalizeSortKey(props.defaultSortKey || '')
  if (!key) return null
  return { key, order: normalizeSortOrder(props.defaultSortOrder) }
}

const applySortState = (state: PersistedSortState | null) => {
  if (!state) return
  sortKey.value = state.key
  sortOrder.value = state.order
}

const getColumnAriaSort = (key: string) => {
  if (sortKey.value !== key) return 'none'
  return sortOrder.value === 'asc' ? 'ascending' : 'descending'
}

// The sort mark hangs beside the word (ag-composition.css §8), so a label lines up with its column's values however it
// is aligned.
const getHeaderContentAlignmentClass = (column: Column) => {
  const className = column.class || ''
  if (className.includes('text-center')) return 'justify-center'
  if (className.includes('text-right')) return 'justify-end'
  return 'justify-start'
}

const isNullishOrEmpty = (value: any) => value === null || value === undefined || value === ''

const toFiniteNumberOrNull = (value: any): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'boolean') return value ? 1 : 0
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const n = Number(trimmed)
    return Number.isFinite(n) ? n : null
  }
  return null
}

const toSortableString = (value: any): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString()
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

const compareSortValues = (a: any, b: any): number => {
  const aEmpty = isNullishOrEmpty(a)
  const bEmpty = isNullishOrEmpty(b)
  if (aEmpty && bEmpty) return 0
  if (aEmpty) return 1
  if (bEmpty) return -1

  const aNum = toFiniteNumberOrNull(a)
  const bNum = toFiniteNumberOrNull(b)
  if (aNum !== null && bNum !== null) {
    if (aNum === bNum) return 0
    return aNum < bNum ? -1 : 1
  }

  const aStr = toSortableString(a)
  const bStr = toSortableString(b)
  const res = collator.compare(aStr, bStr)
  if (res === 0) return 0
  return res < 0 ? -1 : 1
}
const resolveStableRowKey = (row: any): string | number | undefined => {
  if (typeof props.rowKey === 'function') {
    const key = props.rowKey(row)
    return key ?? undefined
  }
  if (typeof props.rowKey === 'string' && props.rowKey) {
    const key = row?.[props.rowKey]
    return key ?? undefined
  }
  const key = row?.id
  return key ?? undefined
}

const resolveRowKey = (row: any, index: number) => resolveStableRowKey(row) ?? index

const dataColumns = computed(() => props.columns.filter((column) => column.key !== 'actions'))
function mobileFields(row: any) {
  const visible = props.showMobileField
  return visible ? dataColumns.value.filter(column => visible(column.key, row)) : dataColumns.value
}
// A page that gives its columns phone-card roles gets the composed card; every other table keeps label/value rows.
const cardSortOptions = computed(() => dataColumns.value.filter(column => column.sortable && column.label))
const hasMoreFields = computed(() => dataColumns.value.some((column) => column.mobileRole === 'more'))
const openCards = ref(new Set<string>())
function toggleCard(key: string) {
  const next = new Set(openCards.value)
  if (!next.delete(key)) next.add(key)
  openCards.value = next
}
const hasMobileRoles = computed(() => dataColumns.value.some((column) => column.mobileRole))
const columnsSignature = computed(() =>
  props.columns.map((column) => `${column.key}:${column.sortable ? '1' : '0'}`).join('|')
)

watch(
  isDesktopViewport,
  async (isDesktop) => {
    detachDesktopTableTracking()
    if (!isDesktop) return
    await nextTick()
    attachDesktopTableTracking()
  },
  { immediate: true, flush: 'post' }
)

// 数据/列变化时重新检查滚动状态
// 注意：不能监听 actionsExpanded，因为 checkActionsColumnWidth 会临时修改它，会导致无限循环
watch(
  [() => props.data.length, columnsSignature],
  async () => {
    await nextTick()
    checkScrollable()
    checkActionsColumnWidth()
  },
  { flush: 'post' }
)

// 单独监听展开状态变化，只更新滚动状态
watch(actionsExpanded, async () => {
  await nextTick()
  checkScrollable()
})

const handleSort = (key: string) => {
  let newOrder: 'asc' | 'desc' = 'asc'
  if (sortKey.value === key) {
    newOrder = sortOrder.value === 'asc' ? 'desc' : 'asc'
  }

  if (props.serverSideSort) {
    // Server-side sort mode: emit event and update internal state for UI feedback
    sortKey.value = key
    sortOrder.value = newOrder
    emit('sort', key, newOrder)
  } else {
    // Client-side sort mode: just update internal state
    sortKey.value = key
    sortOrder.value = newOrder
  }
}

const sortedData = computed(() => {
  // Server-side sort mode: return data as-is (server handles sorting)
  // A page may hand on an answer that is no list (an older server, a proxy's error page): that is no rows, not a crash.
  if (!Array.isArray(props.data)) return []
  if (props.serverSideSort || !sortKey.value) return props.data

  const key = sortKey.value
  const order = sortOrder.value

  // Stable sort (tie-break with original index) to avoid jitter when values are equal.
  return props.data
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const cmp = compareSortValues(a.row?.[key], b.row?.[key])
      if (cmp !== 0) return order === 'asc' ? cmp : -cmp
      return a.index - b.index
    })
    .map(item => item.row)
})

const tableColumnCount = computed(() => props.columns.length + (props.selectable ? 1 : 0))
const failed = computed(() => !props.loading && !!props.error)
// A list that is read again keeps its records until the new ones are here: pale lines in their place made every refresh
// flicker and the columns jump to other widths (owner, 25 December 2026). Only an empty list shows five pale records.
const waiting = computed(() => Boolean(props.loading) && !props.data?.length)
const waitingCount = 5
const waitingPairs = computed(() => Math.min(6, Math.max(0, dataColumns.value.filter((column) => column.key !== 'select').length - 1)))
const selectedKeySet = computed(() => new Set(props.selectedKeys))
const visibleRowKeys = computed(() =>
  (sortedData.value ?? []).map((row, index) => resolveRowKey(row, index))
)
const allVisibleSelected = computed(() =>
  visibleRowKeys.value.length > 0
  && visibleRowKeys.value.every((key) => selectedKeySet.value.has(key))
)
const someVisibleSelected = computed(() => {
  if (allVisibleSelected.value) return false
  return visibleRowKeys.value.some((key) => selectedKeySet.value.has(key))
})

const emitSelection = (next: Set<string | number>) => {
  const keys = Array.from(next)
  emit('update:selectedKeys', keys)
  emit('selectionChange', keys)
}

const isRowSelected = (row: any, index: number) =>
  selectedKeySet.value.has(resolveRowKey(row, index))

const getRowSelectionLabel = (row: any, index: number) => {
  if (typeof props.selectionLabel === 'function') return props.selectionLabel(row)
  if (props.selectionLabel) return props.selectionLabel
  return t('common.selectRow', { name: '#' + resolveRowKey(row, index) })
}

const toggleRowSelection = (row: any, index: number, checked: boolean) => {
  const next = new Set(props.selectedKeys)
  const key = resolveRowKey(row, index)
  if (checked) next.add(key)
  else next.delete(key)
  emitSelection(next)
}

const toggleAllVisible = (checked: boolean) => {
  const next = new Set(props.selectedKeys)
  for (const key of visibleRowKeys.value) {
    if (checked) next.add(key)
    else next.delete(key)
  }
  emitSelection(next)
}

// --- Virtual scrolling ---
// 是否启用虚拟化:仅桌面端且行数超过阈值时开启。小列表全量渲染,彻底绕开虚拟器的
// 估算/测量/滚动补偿链路,消除可变行高导致的滚动抖动。
const shouldVirtualize = computed(() =>
  isDesktopViewport.value && (sortedData.value?.length ?? 0) > (props.virtualizeThreshold ?? 100)
)

const rowVirtualizer = useVirtualizer(computed(() => ({
  count: shouldVirtualize.value ? (sortedData.value?.length ?? 0) : 0,
  getScrollElement: () => tableWrapperRef.value,
  // 用行主键(与模板 :key 一致)而非默认的 index 作为 itemSizeCache 键,
  // 这样排序/筛选/跨阈值来回都能复用正确的已测行高,而不是残留的按 index 缓存 → 消除高度校正抖动。
  getItemKey: (index: number) => {
    const row = sortedData.value?.[index]
    return row != null ? resolveRowKey(row, index) : index
  },
  estimateSize: () => props.estimateRowHeight ?? (props.lines === 1 ? 48 : 64),
  overscan: props.overscan ?? 5,
  // 兜底高度:首个有效高度读数到来前,先按一屏渲染,避免空白帧
  initialRect: { width: 0, height: estimatedViewportHeight() },
  // 关键:过滤 0 高度读数,杜绝 scrollRect 被钉成 0 → calculateRange 返回 null → 整表空白
  observeElementRect: observeElementRectNonZero,
  // 把测量类 ResizeObserver 回调批到 rAF,避免滚动中同步 reflow 风暴导致的校正抖动/空白
  useAnimationFrameWithResizeObserver: true,
})))

const virtualItems = computed(() => rowVirtualizer.value.getVirtualItems())

const virtualPaddingTop = computed(() => {
  const items = virtualItems.value
  return items.length > 0 ? items[0].start : 0
})

const virtualPaddingBottom = computed(() => {
  const items = virtualItems.value
  if (items.length === 0) return 0
  return rowVirtualizer.value.getTotalSize() - items[items.length - 1].end
})

const measureElement = (el: any) => {
  if (el) {
    rowVirtualizer.value.measureElement(el as Element)
  }
}

type RowIdentityToken = string | number | object | symbol

const rowIdentityKeys = computed<RowIdentityToken[]>(() =>
  (sortedData.value ?? []).map((row) => {
    const stableKey = resolveStableRowKey(row)
    if (stableKey !== undefined) return stableKey

    // Object references survive pure reordering but change across page/filter results.
    // Primitive rows have no stable identity, so force conservative invalidation.
    return row !== null && typeof row === 'object' ? row : Symbol('unstable-row')
  })
)

const hasSameRowIdentitySet = (
  current: RowIdentityToken[],
  previous: RowIdentityToken[]
) => {
  if (current.length !== previous.length) return false
  const currentKeys = new Set(current)
  const previousKeys = new Set(previous)
  // Duplicate keys make row-to-cache ownership ambiguous, even when the unique
  // key set looks unchanged (for example [1, 1, 2] -> [1, 2, 2]).
  if (currentKeys.size !== current.length || previousKeys.size !== previous.length) return false
  return [...currentKeys].every(key => previousKeys.has(key))
}

watch(
  rowIdentityKeys,
  (current, previous) => {
    if (hasSameRowIdentitySet(current, previous)) return

    // The virtualizer owns caches across option updates. A new page/filter result
    // must release detached rows and sizes, while pure reordering keeps them.
    figureWidths.clear()
    rowVirtualizer.value.measureElement(null)
    rowVirtualizer.value.measure()
  },
  { flush: 'post' }
)

// 统一的渲染行列表:虚拟化开启时只取窗口内的行(需 measure 交给虚拟器测量),
// 关闭时取全部行(无需测量)。模板据此渲染,两种模式共用同一套单元格结构。
const renderRows = computed<Array<{ index: number; row: any; measure: boolean }>>(() => {
  const data = sortedData.value ?? []
  if (shouldVirtualize.value) {
    return virtualItems.value.map(vr => ({ index: vr.index, row: data[vr.index], measure: true }))
  }
  return data.map((row, index) => ({ index, row, measure: false }))
})

const hasActionsColumn = computed(() => {
  return props.columns.some(column => column.key === 'actions')
})

const hasSelectColumn = computed(() => {
  return props.columns.length > 0 && props.columns[0].key === 'select'
})

// 生成固定列的 CSS 类
const getStickyColumnClass = (column: Column, index: number) => {
  const classes: string[] = []

  if (props.stickyFirstColumn) {
    // 如果第一列是勾选列，固定前两列（勾选+名称）
    if (hasSelectColumn.value) {
      if (index === 0) {
        classes.push('sticky-col sticky-col-left-first')
      } else if (index === 1) {
        classes.push('sticky-col sticky-col-left-second')
      }
    } else {
      // 否则只固定第一列
      if (index === 0) {
        classes.push('sticky-col sticky-col-left')
      }
    }
  }

  // 操作列固定（最后一列）
  if (props.stickyActionsColumn && column.key === 'actions') {
    classes.push('sticky-col sticky-col-right')
  }

  return classes.join(' ')
}

// 根据列数自适应调整内边距
const getAdaptivePaddingClass = () => {
  const columnCount = props.columns.length

  // 列数越多，内边距越小
  if (columnCount >= 10) {
    return 'px-2' // 8px
  } else if (columnCount >= 7) {
    return 'px-3' // 12px
  } else if (columnCount >= 5) {
    return 'px-4' // 16px
  } else {
    return 'px-6' // 24px (原始值)
  }
}

// Init + keep persisted sort state consistent with current columns
const didInitSort = ref(false)

onMounted(() => {
  const initial = resolveInitialSortState()
  applySortState(initial)
  didInitSort.value = true
})

watch(
  columnsSignature,
  () => {
    // If current sort key is no longer sortable/visible, fall back to default/persisted.
    const normalized = normalizeSortKey(sortKey.value)
    if (!sortKey.value) {
      const initial = resolveInitialSortState()
      applySortState(initial)
      return
    }

    if (!normalized) {
      const fallback = resolveInitialSortState()
      if (fallback) {
        applySortState(fallback)
      } else {
        sortKey.value = ''
        sortOrder.value = 'asc'
      }
    }
  },
  { flush: 'post' }
)

watch(
  [sortKey, sortOrder],
  ([nextKey, nextOrder]) => {
    if (!didInitSort.value) return
    if (!props.sortStorageKey) return
    const key = normalizeSortKey(nextKey)
    if (!key) return
    writePersistedSortState({ key, order: normalizeSortOrder(nextOrder) })
  },
  { flush: 'post' }
)

defineExpose({
  virtualizer: rowVirtualizer,
  shouldVirtualize,
  sortedData,
  resolveRowKey,
  tableWrapperEl: tableWrapperRef,
})
</script>

<style scoped>
.ag-card-tools { display: flex; align-items: center; flex-wrap: wrap; gap: var(--ag-gap-set); }
.ag-card-tools > label { margin-inline-start: auto; min-height: var(--ag-control); }
/* Records stand 16px apart (contract: records on a phone). */
.data-card-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-group); }
/* A record on its way: its name, its pairs and its floor, so the card that arrives takes the same room. */
.data-card-waiting { display: grid; gap: var(--ag-space-05); }
.data-card-waiting > .ag-waiting { margin-inline: 0 auto; margin-block: var(--ag-space-03); }
.data-card-waiting-pairs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-space-05); }
.data-card-waiting-pairs > .ag-waiting { margin-inline: 0 auto; margin-block: var(--ag-space-05); }
.data-card-waiting-floor { height: var(--ag-band); margin: 0 calc(var(--ag-space-05) * -1) calc(var(--ag-space-05) * -1); border-top: 1px solid var(--ag-wall) !important; }
.data-card-label {
  flex-shrink: 0;
  max-width: 40%;
  overflow-wrap: anywhere;
}

.data-card-value {
  flex: 1;
  overflow-wrap: anywhere;
}

/* A value sits at the card's right edge whatever markup its cell renders. Text and badges already follow
   text-align: right; block content (flex rows, stacks of lines) shrinks to its own width and moves right,
   and the lines of a stack line up on their right edge too. */
.data-card-field:not(.data-card-field-stacked):not([data-mobile-role]) > .data-card-value > :deep(:is(div, p, ul, dl)) {
  width: fit-content;
  max-width: 100%;
  margin-left: auto;
}
.data-card-field:not(.data-card-field-stacked):not([data-mobile-role]) > .data-card-value :deep(:is(.space-y-0\.5, .space-y-1, .space-y-1\.5, .space-y-2)) {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.data-card-field-stacked {
  flex-direction: column;
  gap: var(--ag-space-02);
}

.data-card-field-stacked > .data-card-label,
.data-card-field[data-mobile-role] > .data-card-label {
  max-width: 100%;
}

.data-card-field-stacked > .data-card-value {
  width: 100%;
  text-align: left;
  line-height: 1.6;
}

/* 表格横向滚动 */
.table-wrapper {
  --select-col-width: var(--ag-size-lg); /* the box column (ag-composition.css §8): the second pinned column starts after it */
  position: relative;
  overflow-x: auto;
  overflow-y: auto;
  flex: 1;
  min-height: 0;
  isolation: isolate;
}

/* Cell borders travel with sticky headers; collapsed table borders do not. */
.table-wrapper > table {
  border-collapse: separate;
  border-spacing: 0;
}

.sticky-header-cell,
.table-body tr:not([aria-hidden="true"]) > td {
  border-bottom-width: 1px;
}

.table-body tr:last-child > td {
  border-bottom-width: 0;
}

/* 表头容器，确保在滚动时覆盖表体内容 */
.table-wrapper .table-header {
  position: sticky;
  top: 0;
  z-index: 200;
  background-color: var(--ag-paper-2);
}

/* 表体保持在表头下方 */
.table-body {
  position: relative;
  z-index: 0;
}

/* 所有表头单元格固定在顶部 */
.sticky-header-cell {
  position: sticky;
  top: 0;
  z-index: 210; /* 必须高于所有表体内容 */
  background-color: var(--ag-paper-2);
}

/* Sticky 列基础样式 */
.sticky-col {
  position: sticky;
  z-index: 20; /* 表体固定列 */
}

/* 单列固定（无勾选列时） */
.sticky-col-left {
  left: 0;
}

/* 双列固定（有勾选列时）：第一列（勾选） */
.sticky-col-left-first {
  left: 0;
}

/* 双列固定（有勾选列时）：第二列（名称） */
.sticky-col-left-second {
  left: var(--select-col-width);
}

/* 操作列固定 */
.sticky-col-right {
  right: 0;
}

/* Release only the horizontal pin. A header must stay at the top. */
.ag-free-left :is(.sticky-col-left, .sticky-col-left-first, .sticky-col-left-second) { left: auto; }
.ag-free-right .sticky-col-right { right: auto; }

/* 表头 sticky 列 - 需要比普通表头单元格更高的 z-index */
.sticky-header-cell.sticky-col {
  z-index: 220; /* 高于普通表头单元格和表体固定列 */
}

/* A pinned cell is opaque; its surface under the pointer and when chosen is the row's (ag-composition.css §8). */
tbody .sticky-col {
  background-color: var(--ag-paper);
}

/* Each frozen column owns one crisp separator, without a second shadow edge. */
.is-scrollable .sticky-col-left,
.is-scrollable .sticky-col-left-second {
  border-right-width: 1px;
}

.is-scrollable .sticky-col-right {
  border-left-width: 1px;
}
</style>

<style>
/* ==========================================================================
   终极悬浮滚动条防丢器 (Sledgehammer Override)
   绕过 style.css 中 `* { scrollbar-color: transparent }` 的全局悬停隐身诅咒！
   ========================================================================== */

/* 1. 废除全局针对所有元素的 scrollbar-width 设定，拿回 Chrome/Safari 下 Webkit 滚动条规则的控制权！ */
.table-wrapper {
  scrollbar-width: auto !important; /* 阻止 Chrome 121 退化到原生 Mac 闪隐滚动条 */
}

/* 2. 重写 Webkit 滚动层，全部加上 !important 强制覆盖透明悬停陷阱 */
.table-wrapper::-webkit-scrollbar {
  height: 12px !important;
  width: 12px !important;
  display: block !important;
  background-color: transparent !important;
}

.table-wrapper::-webkit-scrollbar-track {
  background-color: transparent !important;
  border-radius: 0 !important;
  margin: 0 var(--ag-space-02) !important;
}

/* 常驻、不透明的滑块，无视鼠标是否 hover 都在那！ Square, in the ink ladder. */
.table-wrapper::-webkit-scrollbar-thumb {
  background-color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important;
  border-radius: 0 !important;
  border: 2px solid transparent !important;
  background-clip: padding-box !important;
  -webkit-appearance: none !important;
}
.table-wrapper::-webkit-scrollbar-thumb:hover {
  background-color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important;
}

/* 3. 仅给真正的 Firefox 留的后路 */
@supports (-moz-appearance:none) {
  .table-wrapper {
    scrollbar-width: thin !important;
    scrollbar-color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) transparent !important;
  }
}
</style>
