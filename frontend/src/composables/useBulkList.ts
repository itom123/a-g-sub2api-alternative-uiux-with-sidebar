import { computed, ref, shallowRef, watch, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useActionDialog } from '@/composables/useActionDialog'
import { extractApiErrorMessage } from '@/utils/apiError'
import { runBulk, type BulkRunResult } from '@/utils/bulkRun'

type Id = string | number

export interface BulkListOptions<T, K extends Id> {
  rows: Readonly<Ref<T[]>>
  getId: (row: T) => K
  /** How a person knows the row: an address, a name, a code. */
  getName: (row: T) => string
  reload: () => unknown
  /** The filters and the search. A selection never outlives them: what is no longer listed is not changed unseen. */
  scope?: () => unknown
  /** One page of the same filtered list, for "Select all". Without it only the visible rows can be chosen. */
  fetchPage?: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>
  total?: () => number
  /** The list's page number: when the last page is emptied, the first one is shown. */
  pagination?: { page: number }
  /** Paging clears the selection here, so a row that is missing after a refresh is gone. */
  dropMissing?: boolean
  /** Reads the message of a failed request. */
  describeError?: (error: unknown) => string
}

export interface BulkConfirm<T> {
  title: string
  message: string
  rows: T[]
  /** The word on the button; how many rows it reaches is added. */
  verb: string
  danger?: boolean
}

const PAGE_SIZE = 100
export const MAX_BULK_ROWS = 2000

/** The chosen rows of one list, and what is done with them. Shown by BulkBand and BulkEditDialog. */
export function useBulkList<T, K extends Id = number>(options: BulkListOptions<T, K>) {
  const { t } = useI18n()
  const { pendingAction, confirmAction } = useActionDialog()

  // A chosen row stays known when its page is left, so its name and state can still be read.
  const chosen = shallowRef(new Map<K, T>())
  const running = ref(false)
  const settled = ref(0)
  const runningTotal = ref(0)
  const selectingAll = ref(false)
  let allRequest = 0
  // After a change of the filters the old rows can still be ticked until the new ones arrive.
  const awaitingRows = ref(false)

  const rows = computed(() => [...chosen.value.values()])
  const ids = computed(() => [...chosen.value.keys()])

  function setIds(keys: Id[]) {
    const known = new Map(options.rows.value.map((row) => [options.getId(row), row]))
    const next = new Map<K, T>()
    for (const key of keys as K[]) {
      const row = known.get(key) ?? chosen.value.get(key)
      if (row) next.set(key, row)
    }
    chosen.value = next
  }

  function clear() {
    allRequest++
    selectingAll.value = false
    if (chosen.value.size) chosen.value = new Map()
  }

  function remove(gone: K[]) {
    const next = new Map(chosen.value)
    gone.forEach((id) => next.delete(id))
    chosen.value = next
  }

  // A reload brings the newer state of the rows that are still chosen.
  watch(options.rows, (now, before) => {
    const stale = awaitingRows.value
    awaitingRows.value = false
    if (!chosen.value.size) return
    const listed = new Set(now.map(options.getId))
    const old = options.dropMissing ? new Set(before.map(options.getId)) : new Set<K>()
    setIds(ids.value.filter((id) => listed.has(id) || (!stale && !old.has(id))))
  })
  if (options.scope) {
    watch(() => JSON.stringify(options.scope?.()), () => {
      clear()
      awaitingRows.value = true
    })
  }

  async function selectAll() {
    if (!options.fetchPage || selectingAll.value) return
    const request = ++allRequest
    selectingAll.value = true
    try {
      const next = new Map<K, T>()
      for (let page = 1; ; page++) {
        const { items, total } = await options.fetchPage(page, PAGE_SIZE)
        if (request !== allRequest) return
        // A part of the list would be the same part next time, and be changed twice.
        if (total > MAX_BULK_ROWS) {
          useAppStore().showError(t('bulk.tooMany', { count: MAX_BULK_ROWS }))
          return
        }
        for (const row of items) next.set(options.getId(row), row)
        if (!items.length || page * PAGE_SIZE >= total) break
      }
      chosen.value = next
    } catch (error) {
      if (request === allRequest) useAppStore().showError(errorText(error))
    } finally {
      if (request === allRequest) selectingAll.value = false
    }
  }

  function errorText(error: unknown): string {
    return options.describeError?.(error) ?? extractApiErrorMessage(error, t('common.error'))
  }

  /** Changes each row, takes those that changed out of the selection and reads the list again. */
  async function run(targets: T[], task: (row: T) => Promise<unknown>, atOnce?: number): Promise<BulkRunResult<K>> {
    if (running.value || !targets.length) return { succeededIds: [], failures: [] }
    running.value = true
    settled.value = 0
    runningTotal.value = targets.length
    try {
      const result = await runBulk(targets, options.getId, task, (count) => { settled.value = count }, atOnce)
      if (result.succeededIds.length) {
        remove(result.succeededIds)
        await options.reload()
        if (options.pagination && options.pagination.page > 1 && !options.rows.value.length) {
          options.pagination.page = 1
          await options.reload()
        }
      }
      return result
    } finally {
      running.value = false
    }
  }

  /** Says how a run ended. The rows that failed stay chosen, so the same act can be tried again. */
  function report(result: BulkRunResult<K>) {
    const { succeededIds, failures } = result
    if (!failures.length) {
      if (succeededIds.length) useAppStore().showSuccess(t('bulk.done', { count: succeededIds.length }))
      return
    }
    useAppStore().showError(t('bulk.partial', {
      success: succeededIds.length,
      failed: failures.length,
      reason: errorText(failures[0].error)
    }))
  }

  /** Asks once for all rows, then acts. */
  async function act(confirm: BulkConfirm<T>, task: (row: T) => Promise<unknown>, atOnce?: number) {
    if (running.value || !confirm.rows.length) return
    const targets = [...confirm.rows]
    const names = targets.slice(0, 3).map(options.getName).join(' · ')
    const agreed = await confirmAction({
      title: confirm.title,
      subject: targets.length > 3 ? t('bulk.andMore', { names, count: targets.length - 3 }) : names,
      message: confirm.message,
      confirmText: t('bulk.actOn', { act: confirm.verb, count: targets.length }),
      danger: confirm.danger
    })
    if (agreed) report(await run(targets, task, atOnce))
  }

  return {
    get ids() { return ids.value },
    get rows() { return rows.value },
    get count() { return chosen.value.size },
    get running() { return running.value },
    get settled() { return settled.value },
    get runningTotal() { return runningTotal.value },
    get selectingAll() { return selectingAll.value },
    get pendingAction() { return pendingAction.value },
    /** How many more rows the filters list than are chosen; 0 when they cannot be chosen at once. */
    get selectable() {
      const total = options.total?.() ?? 0
      return options.fetchPage && !awaitingRows.value && total > options.rows.value.length && total > chosen.value.size ? total : 0
    },
    getId: options.getId,
    getName: options.getName,
    has: (id: K) => chosen.value.has(id),
    setIds,
    remove,
    clear,
    selectAll,
    errorText,
    run,
    report,
    act
  }
}

export type BulkList<T, K extends Id = number> = ReturnType<typeof useBulkList<T, K>>
