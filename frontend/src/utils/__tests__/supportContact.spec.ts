import { describe, expect, it } from 'vitest'
import { supportContact } from '@/utils/supportContact'

describe('supportContact', () => {
  it('names a Telegram link by the service, not by its address', () => {
    expect(supportContact(' https://t.me/+abc123 ')).toEqual({ href: 'https://t.me/+abc123', label: 'Telegram' })
  })

  it('names another link by its host', () => {
    expect(supportContact('https://www.example.com/help')).toEqual({ href: 'https://www.example.com/help', label: 'example.com' })
  })

  it('keeps plain words as they are, and never links an unsafe address', () => {
    expect(supportContact('QQ: 123456789')).toEqual({ href: '', label: 'QQ: 123456789' })
    expect(supportContact('Telegram https://t.me/x')).toEqual({ href: '', label: 'Telegram https://t.me/x' })
    expect(supportContact('javascript:alert(1)')).toEqual({ href: '', label: 'javascript:alert(1)' })
    expect(supportContact('')).toEqual({ href: '', label: '' })
  })
})
