import { computed, inject, onScopeDispose, provide, ref, shallowRef, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import { currencyRate } from '@/utils/currency'
import { useClipboard } from '@/composables/useClipboard'
import { allItems, priceDigits, type Instrument, type InstrumentSection, type Undrawn } from './instruments'
import type { ModelStatus } from './status'

/** What all parts of one page share: the models, the one that is pointed at, the one that is open. */
export interface Board {
  sections: Ref<InstrumentSection[]>
  items: ComputedRef<Instrument[]>
  undrawn: Ref<Undrawn[]>
  /** The model under the pointer or the focus: every part of the page answers to it. */
  active: Ref<string | null>
  point: (key: string | null) => void
  opened: Ref<Instrument | null>
  open: (key: string) => void
  close: () => void
  status: (item: Pick<Instrument, 'name' | 'platform' | 'served'>) => ModelStatus | undefined
  /** USD of a million tokens in the money of the page; NaN never: without a rate the page speaks dollars. */
  money: (usd: number | null | undefined) => number | null
  sign: ComputedRef<string>
  price: (usd: number | null | undefined) => string
  copied: Ref<string | null>
  copy: (name: string) => Promise<void>
}
const BOARD: InjectionKey<Board> = Symbol('model-instruments')

export function provideBoard(sections: Ref<InstrumentSection[]>, statuses: Ref<Map<string, ModelStatus>> = ref(new Map()), undrawn: Ref<Undrawn[]> = ref([])): Board {
  const clipboard = useClipboard()
  const items = computed(() => allItems(sections.value))
  const active = ref<string | null>(null)
  const opened = shallowRef<Instrument | null>(null)
  const copied = ref<string | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  onScopeDispose(() => clearTimeout(timer))
  const sign = computed(() => currencyRate.value ? '¥' : '$')
  const money = (usd: number | null | undefined) => usd == null ? null : usd * (currencyRate.value?.cnyPerUsd ?? 1)
  const board: Board = {
    sections, items, undrawn, active, opened, copied, sign, money,
    point: key => { active.value = key },
    open: key => { opened.value = items.value.find(item => item.key === key) ?? null },
    close: () => { opened.value = null },
    status: item => statuses.value.get(`${item.platform}:${item.served ?? item.name}`) ?? statuses.value.get(`${item.platform}:${item.name}`),
    price: usd => { const value = money(usd); return value == null ? '—' : `${sign.value}${priceDigits(value)}` },
    async copy(name) {
      if (!await clipboard.copyToClipboard(name)) return
      copied.value = name
      clearTimeout(timer)
      timer = setTimeout(() => { copied.value = null }, 2000)
    },
  }
  provide(BOARD, board)
  return board
}
export function useBoard(): Board {
  const board = inject(BOARD)
  if (!board) throw new Error('A model instrument stands on a board')
  return board
}

/** Arrow keys go to the nearest model in that direction, on lists, grids and dials alike. Enter opens it. */
export function moveBetween(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const root = event.currentTarget as HTMLElement
  const current = (event.target as HTMLElement).closest<HTMLElement>('[data-ins]')
  if (!current || !root.contains(current)) return
  const all = [...root.querySelectorAll<HTMLElement>('[data-ins]')].filter(element => element.getClientRects().length)
  const index = all.indexOf(current)
  let next: HTMLElement | undefined
  if (event.key === 'Home') next = all[0]
  else if (event.key === 'End') next = all.at(-1)
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const step = event.key === 'ArrowLeft' ? -1 : 1
    const here = current.getBoundingClientRect(), beside = all[index + step]
    // On a list, where nothing stands beside a model, left and right belong to the page.
    if (beside && (root.dataset.flow === 'grid' || Math.abs(beside.getBoundingClientRect().top - here.top) < 2)) next = beside
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    const sign = event.key === 'ArrowUp' ? -1 : 1
    const here = current.getBoundingClientRect(), axis = (box: DOMRect) => box.left + box.width / 2
    next = all.map(element => ({ element, box: element.getBoundingClientRect() }))
      .filter(({ box }) => sign * (box.top - here.top) > 1)
      .sort((a, b) => sign * (a.box.top - b.box.top) || Math.abs(axis(a.box) - axis(here)) - Math.abs(axis(b.box) - axis(here)))[0]?.element
  } else return
  if (!next || next === current) return
  event.preventDefault()
  next.focus({ preventScroll: true })
  next.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
