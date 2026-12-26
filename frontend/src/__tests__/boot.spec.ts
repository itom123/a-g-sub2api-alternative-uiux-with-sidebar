import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8')
const root = document.documentElement
const boot = () => new Function(read('src/boot.js'))()
const system = (dark: boolean) => vi.stubGlobal('matchMedia', () => ({ matches: dark }))

beforeEach(() => { root.className = ''; localStorage.clear(); system(false); history.replaceState(null, '', '/home') })
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); root.className = ''; localStorage.clear(); history.replaceState(null, '', '/') })

describe('before the first paint', () => {
  it('is no script inside the page: the live security rule refuses those', () => {
    expect(read('index.html').match(/<script(?![^>]*\ssrc=)[^>]*>/g)).toBeNull()
  })

  it('applies the saved theme, else that of the system', () => {
    for (const [saved, dark, expected] of [['dark', false, true], ['light', true, false], [null, true, true], [null, false, false]] as const) {
      root.className = ''
      if (saved) localStorage.setItem('theme', saved)
      else localStorage.removeItem('theme')
      system(dark)
      boot()
      expect(root.classList.contains('dark'), `${saved} ${dark}`).toBe(expected)
    }
  })

  it('draws the frame only for who is signed in, and only on pages that have it', () => {
    history.replaceState(null, '', '/dashboard')
    boot()
    expect(root.classList.contains('ag-boot-shell')).toBe(false)
    localStorage.setItem('auth_token', 'x')
    boot()
    expect(root.classList.contains('ag-boot-shell')).toBe(true)
    root.className = ''
    history.replaceState(null, '', '/home')
    boot()
    expect(root.classList.contains('ag-boot-shell')).toBe(false)
  })

  it('lets the page start when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(boot).not.toThrow()
  })
})
