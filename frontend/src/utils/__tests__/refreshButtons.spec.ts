import { describe, expect, it } from 'vitest'
import { isRefreshWord, markRefreshButtons } from '../refreshButtons'

describe('refresh buttons are the icon alone', () => {
  it('recognises refresh words only, never another action that borrows the icon', () => {
    for (const word of ['刷新', '刷新中…', '刷新状态', '立即刷新', '刷新健康状态', '更新中…', 'Refresh', 'Refreshing…', 'Refresh status', 'refresh now']) {
      expect(isRefreshWord(word), word).toBe(true)
    }
    for (const word of ['重试', '刷新令牌', '主动查询', '保存', 'Refresh token', 'Retry', '刷新: 2026/12/06']) {
      expect(isRefreshWord(word), word).toBe(false)
    }
  })

  it('names the button by its word, draws the icon when it has none, and follows the word as it changes', () => {
    document.body.innerHTML = `
      <button id="text" class="btn btn-secondary">刷新</button>
      <button id="icon" class="btn btn-sm"><svg></svg> 刷新</button>
      <button id="named" aria-label="重新载入记录">刷新</button>
      <button id="other"><svg></svg> 刷新令牌</button>`
    markRefreshButtons()
    const text = document.getElementById('text')!
    expect(text.getAttribute('data-ag-refresh-only')).toBe('md')
    expect(text.hasAttribute('data-ag-refresh-mask')).toBe(true)
    expect(text.getAttribute('aria-label')).toBe('刷新')
    expect(text.getAttribute('title')).toBe('刷新')
    const icon = document.getElementById('icon')!
    expect(icon.getAttribute('data-ag-refresh-only')).toBe('sm')
    expect(icon.hasAttribute('data-ag-refresh-mask')).toBe(false)
    expect(document.getElementById('named')!.getAttribute('aria-label')).toBe('重新载入记录')
    expect(document.getElementById('other')!.hasAttribute('data-ag-refresh-only')).toBe(false)

    text.textContent = '更新中…'
    markRefreshButtons()
    expect(text.getAttribute('aria-label')).toBe('更新中…')
    text.textContent = '已更新 3 项'
    markRefreshButtons()
    expect(text.hasAttribute('data-ag-refresh-only')).toBe(false)
    expect(text.hasAttribute('aria-label')).toBe(false)
  })
})
