import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('portal language preference', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
    vi.restoreAllMocks()
  })

  it('starts in Chinese for a new visitor with an English browser', async () => {
    vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-GB')
    const { getLocale } = await import('../index')
    expect(getLocale()).toBe('zh')
  })

  it('keeps a language that the visitor explicitly selected', async () => {
    localStorage.setItem('sub2api_locale', 'en')
    const { getLocale } = await import('../index')
    expect(getLocale()).toBe('en')
  })
})
