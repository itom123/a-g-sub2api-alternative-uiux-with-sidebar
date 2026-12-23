import { ref } from 'vue'
import { expect, it } from 'vitest'
import { useTableSelection } from '../useTableSelection'

it('shows partial selection only for rows on this page', () => {
  const rows = ref([{ id: 8 }, { id: 9 }])
  const selection = useTableSelection({ rows, getId: row => row.id })
  const flags = () => [selection.allVisibleSelected.value, selection.someVisibleSelected.value]
  selection.setSelectedIds([1, 2])
  expect(flags()).toEqual([false, false])
  selection.select(9)
  expect(flags()).toEqual([false, true])
  selection.toggleVisible(true)
  expect(flags()).toEqual([true, false])
  selection.deselect(9)
  expect(flags()).toEqual([false, true])
  selection.toggleVisible(false)
  expect(selection.selectedIds.value).toEqual([1, 2])
  rows.value = [{ id: 2 }]
  expect(flags()).toEqual([true, false])
  rows.value = []
  expect(flags()).toEqual([false, false])
})
