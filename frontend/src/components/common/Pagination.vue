<template>
  <!-- One quiet line. A list that fits on its page says how many rows it has and nothing else: no page buttons that
       cannot be pressed, no page size that would change nothing (DESIGN.md, Composition: rule 5). -->
  <div class="ag-pagination flex items-center justify-between gap-3" :data-single="singlePage || undefined">
    <p class="ag-pagination-count" data-testid="pagination-count">
      <template v-if="singlePage"><span>{{ total }}</span> {{ t('pagination.results', total) }}</template>
      <template v-else>
        <span class="sr-only">{{ t('pagination.showing') }}</span>
        <span>{{ fromItem }}</span><span aria-hidden="true">–</span><span class="sr-only"> {{ t('pagination.to') }} </span><span>{{ toItem }}</span>
        {{ totalIsLowerBound ? t('pagination.ofAtLeast') : t('pagination.of') }}
        <span>{{ total }}</span>
      </template>
    </p>

    <!-- The far end: the page size, and in long lists a jump to a page. -->
    <div v-if="showsSize || showsJump" class="ag-pagination-size hidden items-center gap-4 sm:flex">
      <div v-if="showsSize" class="flex items-center gap-2">
        <span aria-hidden="true">{{ t('pagination.perPage') }}</span>
        <div class="page-size-select w-20">
          <Select
            :aria-label="t('pagination.perPage')"
            :model-value="pageSize"
            :options="pageSizeSelectOptions"
            @update:model-value="handlePageSizeChange"
          />
        </div>
      </div>

      <div v-if="showsJump" class="flex items-center gap-2">
        <span>{{ t('pagination.jumpTo') }}</span>
        <input
          :aria-label="t('pagination.jumpTo')"
          v-model="jumpPage"
          type="number"
          min="1"
          :max="totalPages"
          class="input w-20 text-sm"
          :placeholder="t('pagination.jumpPlaceholder')"
          @keyup.enter="submitJump"
        />
        <button type="button" class="btn btn-ghost btn-sm" @click="submitJump">{{ t('pagination.jumpAction') }}</button>
      </div>
    </div>

    <nav v-if="!singlePage" class="ag-pagination-pages" :aria-label="t('pagination.navigation')">
      <button
        type="button"
        class="ag-pager"
        :disabled="page === 1"
        :aria-label="t('pagination.previous')"
        @click="goToPage(page - 1)"
      >
        <Icon name="chevronLeft" size="md" aria-hidden="true" />
      </button>
      <span class="ag-pager-of sm:hidden">
        {{ totalIsLowerBound
          ? t('pagination.pageOfAtLeast', { page, total: totalPages })
          : t('pagination.pageOf', { page, total: totalPages }) }}
      </span>
      <button
        v-for="(pageNum, index) in visiblePages"
        :key="`${pageNum}-${index}`"
        type="button"
        class="ag-pager hidden sm:inline-flex"
        :disabled="typeof pageNum !== 'number'"
        :aria-label="typeof pageNum === 'number' ? t('pagination.goToPage', { page: pageNum }) : undefined"
        :aria-current="pageNum === page ? 'page' : undefined"
        @click="typeof pageNum === 'number' && goToPage(pageNum)"
      >
        {{ pageNum }}
      </button>
      <button
        type="button"
        class="ag-pager"
        :disabled="page === totalPages"
        :aria-label="t('pagination.next')"
        @click="goToPage(page + 1)"
      >
        <Icon name="chevronRight" size="md" aria-hidden="true" />
      </button>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import Select from './Select.vue'
import { getConfiguredTablePageSizeOptions, normalizeTablePageSize } from '@/utils/tablePreferences'
import { setPersistedPageSize } from '@/composables/usePersistedPageSize'

const { t } = useI18n()

interface Props {
  total: number
  totalIsLowerBound?: boolean
  page: number
  pageSize: number
  pageSizeOptions?: number[]
  showPageSizeSelector?: boolean
  showJump?: boolean
}

interface Emits {
  (e: 'update:page', page: number): void
  (e: 'update:pageSize', pageSize: number): void
}

const props = withDefaults(defineProps<Props>(), {
  totalIsLowerBound: false,
  pageSizeOptions: () => getConfiguredTablePageSizeOptions(),
  showPageSizeSelector: true,
  showJump: false
})

const emit = defineEmits<Emits>()

const totalPages = computed(() => Math.ceil(props.total / props.pageSize))
/** Everything is already on screen. A lower-bound total may still hide more rows, so it keeps its controls. */
const singlePage = computed(() => !props.totalIsLowerBound && props.page === 1 && totalPages.value <= 1)
/** Even the smallest page size shows every row, so choosing one would change nothing. */
const fitsSmallestPage = computed(() => singlePage.value && props.total <= Math.min(...pageSizeSelectOptions.value.map((option) => option.value)))
const showsSize = computed(() => props.showPageSizeSelector && !fitsSmallestPage.value)
const showsJump = computed(() => props.showJump && !singlePage.value)

const fromItem = computed(() => {
  if (props.total === 0) return 0
  return (props.page - 1) * props.pageSize + 1
})

const toItem = computed(() => {
  const to = props.page * props.pageSize
  return to > props.total ? props.total : to
})

const pageSizeSelectOptions = computed(() => {
  const options = Array.from(
    new Set([
      ...getConfiguredTablePageSizeOptions(),
      normalizeTablePageSize(props.pageSize)
    ])
  ).sort((a, b) => a - b)

  return options.map((size) => ({
    value: size,
    label: String(size)
  }))
})

const jumpPage = ref('')

const visiblePages = computed(() => {
  const pages: (number | string)[] = []
  const maxVisible = 7
  const total = totalPages.value

  if (total <= maxVisible) {
    // Show all pages if total is small
    for (let i = 1; i <= total; i++) {
      pages.push(i)
    }
  } else {
    // Always show first page
    pages.push(1)

    const start = Math.max(2, props.page - 2)
    const end = Math.min(total - 1, props.page + 2)

    // Add ellipsis before if needed
    if (start > 2) {
      pages.push('...')
    }

    // Add middle pages
    for (let i = start; i <= end; i++) {
      pages.push(i)
    }

    // Add ellipsis after if needed
    if (end < total - 1) {
      pages.push('...')
    }

    // Always show last page
    pages.push(total)
  }

  return pages
})

const goToPage = (newPage: number) => {
  if (newPage >= 1 && newPage <= totalPages.value && newPage !== props.page) {
    emit('update:page', newPage)
  }
}

const handlePageSizeChange = (value: string | number | boolean | null) => {
  if (value === null || typeof value === 'boolean') return
  const newPageSize = normalizeTablePageSize(typeof value === 'string' ? parseInt(value, 10) : value)
  setPersistedPageSize(newPageSize)
  emit('update:pageSize', newPageSize)
}

const submitJump = () => {
  const value = String(jumpPage.value).trim()
  if (!value) return
  const pageNum = Number.parseInt(value, 10)
  if (Number.isNaN(pageNum)) return
  const nextPage = Math.min(Math.max(pageNum, 1), totalPages.value)
  jumpPage.value = ''
  goToPage(nextPage)
}
</script>
