import { describe, expect, it } from 'vitest'
import replays from '../../../../backend/internal/arcade/testdata/replays.json'
import { finished, newGame, step, type Direction } from './game'

describe('arcade replay agreement', () => {
  it.each(replays)('matches the server for a completed $points-point game', example => {
    const game = newGame()
    for (const turn of example.trace) {
      expect(finished(game)).toBe(false)
      step(game, turn as Direction)
    }
    expect(finished(game)).toBe(true)
    expect(game).toMatchObject({ lives: example.lives, points: example.points, remaining: example.remaining })
  })
})
