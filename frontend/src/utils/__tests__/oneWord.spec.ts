import { expect, it } from 'vitest'
import { oneWord } from '../oneWord'

it('keeps a name inside a sentence on one line', () => {
  expect(oneWord('Studio seat 1')).toBe('Studio\u00a0seat\u00a01')
  expect(oneWord('openrouter/gpt-5')).toBe('openrouter/\u2060gpt-\u20605')
  expect(oneWord(undefined)).toBe('')
})
