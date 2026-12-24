/**
 * Refresh is an icon alone (owner, 6 December 2026: "all refresh icons should be standalone and text such as 刷新 or
 * refresh should no longer sit aside them, excessive").
 *
 * RefreshButton.vue is icon-only by itself. Upstream views also render their own refresh buttons with a word ("刷新",
 * "刷新状态", "Refresh", "更新中…" while loading), some with the refresh icon and some without. This pass marks every button
 * whose whole visible label is such a word with `data-ag-refresh-only`, copies the word into aria-label and title (so
 * the button keeps its name for screen readers, tests and tooltips), and notes whether it needs the icon drawn for it
 * (`data-ag-refresh-mask`). ag-system.css §19 then hides the word and squares the button. Buttons that use the refresh
 * icon for another action (重试, 主动查询, 保存, 刷新令牌) keep their words: only exact refresh labels match.
 */
export const REFRESH_ONLY_ATTRIBUTE = 'data-ag-refresh-only'
export const REFRESH_MASK_ATTRIBUTE = 'data-ag-refresh-mask'
const NAMED_BY = 'data-ag-refresh-named'

const REFRESH_WORD = /^(?:(?:立即)?刷新(?:中|用量|状态|健康状态|设备|记录|列表|数据)?|更新中|refresh(?:ing)?(?: (?:now|usage|status|health|devices|list|data))?)(?:…|\.{3})?$/i
const SMALL = /(^|\s)(btn-sm|btn-xs|text-xs|py-0|py-0\.5|py-1|py-1\.5|h-7|h-8)(\s|$)/

/** The button's own words: its text without icons and hidden labels collapsed. */
function label(el: Element): string {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function isRefreshWord(text: string): boolean {
  return REFRESH_WORD.test(text)
}

function hasIcon(el: Element): boolean {
  return Array.from(el.children).some((child) => child.tagName.toLowerCase() === 'svg')
}

export function markRefreshButtons(root: ParentNode = document): void {
  updateRefreshButtons(root.querySelectorAll('button, a[role="button"]'))
}

export function updateRefreshButtons(buttons: Iterable<Element>): void {
  for (const el of buttons) {
    if (el.classList.contains('ag-refresh') || el.closest('[data-ag-keep-labels], .empty-state')) continue
    const words = label(el)
    const refresh = Boolean(words) && isRefreshWord(words)
    if (!refresh) {
      if (el.hasAttribute(REFRESH_ONLY_ATTRIBUTE)) {
        el.removeAttribute(REFRESH_ONLY_ATTRIBUTE)
        el.removeAttribute(REFRESH_MASK_ATTRIBUTE)
        if (el.hasAttribute(NAMED_BY)) {
          el.removeAttribute('aria-label')
          el.removeAttribute('title')
          el.removeAttribute(NAMED_BY)
        }
      }
      continue
    }
    const size = SMALL.test(el.getAttribute('class') ?? '') ? 'sm' : 'md'
    if (el.getAttribute(REFRESH_ONLY_ATTRIBUTE) !== size) el.setAttribute(REFRESH_ONLY_ATTRIBUTE, size)
    el.toggleAttribute(REFRESH_MASK_ATTRIBUTE, !hasIcon(el))
    // Name it by its word unless the markup already named it; follow the word as it changes (刷新 → 刷新中…).
    if (!el.hasAttribute('aria-label') || el.hasAttribute(NAMED_BY)) {
      if (el.getAttribute('aria-label') !== words) el.setAttribute('aria-label', words)
      if (el.getAttribute('title') !== words) el.setAttribute('title', words)
      el.setAttribute(NAMED_BY, '')
    }
  }
}
