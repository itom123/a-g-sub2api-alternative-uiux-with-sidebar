import { beforeEach, describe, expect, it, vi } from 'vitest'

const { post } = vi.hoisted(() => ({ post: vi.fn() }))
vi.mock('../client', () => ({ apiClient: { post } }))

beforeEach(() => { vi.resetModules(); post.mockReset() })

describe('Town dealing delivery guarantees', () => {
  it('reuses the same request key after a lost response, and starts a new intent after confirmation', async () => {
    const { sendGift } = await import('../town')
    post.mockRejectedValueOnce({ status: 0 }).mockResolvedValue({ data: { ready: true } })
    await expect(sendGift('neighbour', 'fish', 10)).rejects.toEqual({ status: 0 })
    await sendGift('neighbour', 'fish', 10)
    const first = post.mock.calls[0][2].headers['Idempotency-Key']
    expect(first).toMatch(/^[A-Za-z0-9_-]{16,64}$/)
    expect(post.mock.calls[1][2].headers['Idempotency-Key']).toBe(first)
    await sendGift('neighbour', 'fish', 10)
    expect(post.mock.calls[2][2].headers['Idempotency-Key']).not.toBe(first)
  })

  it.each([408, 429, 500, 503])('retains the intent after an uncertain HTTP %s response', async status => {
    const { sendAid } = await import('../town')
    post.mockRejectedValueOnce({ status }).mockResolvedValueOnce({ data: {} })
    await expect(sendAid('neighbour', 0.25)).rejects.toEqual({ status })
    await sendAid('neighbour', 0.25)
    expect(post.mock.calls[1][2]).toEqual(post.mock.calls[0][2])
  })

  it('ends a refused intent with the client’s normalized errors and keeps distinct commands separate', async () => {
    const { offerBarter, answerOffer } = await import('../town')
    post.mockRejectedValueOnce({ status: 409, reason: 'noGoods' }).mockResolvedValue({ data: {} })
    const give = { good: 'fish', amount: 10 }, want = { good: 'wool', amount: 5 }
    await expect(offerBarter('neighbour', give, want)).rejects.toMatchObject({ reason: 'noGoods' })
    await offerBarter('neighbour', give, want)
    await answerOffer('a/b', 'decline')
    expect(post.mock.calls[1][2]).not.toEqual(post.mock.calls[0][2])
    expect(post.mock.calls[2][0]).toBe('/town/dealings/offers/a%2Fb/decline')
    expect(post.mock.calls[2][2]).not.toEqual(post.mock.calls[1][2])
  })
})
