import { describe, expect, it } from 'vitest'
import { breakAfter } from '../breakText'

const sources = import.meta.glob(['/src/**/*.{ts,vue}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>

describe('breakAfter', () => {
  it('breaks after a run of marks and loses nothing', () => {
    expect(breakAfter('research-lab@university.example')).toEqual(['research-', 'lab@', 'university.', 'example'])
    expect(breakAfter('https://api.example/v1', '/?&=_.-')).toEqual(['https://', 'api.', 'example/', 'v1'])
    expect(breakAfter('plain')).toEqual(['plain'])
    expect(breakAfter('')).toEqual([''])
    expect(breakAfter('a--b@', '-@').join('')).toBe('a--b@')
  })

  it('keeps lookbehind out of the product: older Safari cannot load a script that holds one', () => {
    const offenders = Object.entries(sources).filter(([, code]) => /\(\?<[=!]/.test(code)).map(([file]) => file)
    expect(offenders).toEqual([])
  })
})
