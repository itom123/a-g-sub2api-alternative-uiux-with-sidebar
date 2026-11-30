import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import arcade from '@/i18n/locales/en/arcade'
import { rankings, setAlias, type Rankings } from '@/features/arcade/api'
import ArcadeGame from './ArcadeGame.vue'

vi.mock('@/features/arcade/api', () => ({ rankings: vi.fn(), setAlias: vi.fn(), saveRun: vi.fn(), startRun: vi.fn() }))
vi.mock('@/features/arcade/board', () => ({ boardWidth: 25, boardHeight: 17, drawBoard: vi.fn() }))

function board(name: string): Rankings {
  const row = { rank: 1, name, score: 120 }
  return { entries: [row], mine: { ...row }, total: 1, my_name: name, aliases: ['Maze Moth'] }
}
function mountGame() {
  const i18n = createI18n({ legacy: false, locale: 'en', messages: { en: { arcade } } })
  return mount(ArcadeGame, { global: { plugins: [i18n], stubs: { Icon: true } } })
}

describe('public leaderboard names', () => {
  beforeEach(() => vi.resetAllMocks())

  it('updates an existing score and switches it back to Anonymous without a new run', async () => {
    vi.mocked(rankings).mockResolvedValueOnce(board('Anonymous')).mockResolvedValueOnce(board('Maze Moth')).mockResolvedValueOnce(board('Anonymous'))
    vi.mocked(setAlias).mockResolvedValueOnce('Maze Moth').mockResolvedValueOnce('Anonymous')
    const wrapper = mountGame()
    await flushPromises()
    const select = wrapper.get('select')
    expect(select.element.value).toBe('')
    await select.setValue('Maze Moth')
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('Maze Moth')
    await select.setValue('')
    await flushPromises()
    expect(setAlias).toHaveBeenNthCalledWith(2, '')
    expect(wrapper.get('tbody').text()).toContain('Anonymous')
    expect(wrapper.get('tbody').text()).toContain('120')
    wrapper.unmount()
  })

  it('hides unknown names and ignores legacy profile data and public tags', async () => {
    const data = board('private@example.test')
    Object.assign(data.entries[0], { tag: 'abcd1234', email: 'private@example.test', username: 'PrivateUser' })
    vi.mocked(rankings).mockResolvedValue(data)
    const wrapper = mountGame()
    await flushPromises()
    expect(wrapper.get('tbody').text()).toContain('Anonymous')
    expect(wrapper.html()).not.toMatch(/private@example|abcd1234|PrivateUser/)
    wrapper.unmount()
  })
})
