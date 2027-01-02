import type { ModelCheckAccountResult } from '@/api/admin/modelCheck'
import type { ModelCheckResult, ModelCheckWeek, ModelCheckWeekModel } from '@/api/modelCheck'

/** One mark, one meaning: the model that was asked for, another one, or nothing sure. */
export type Look = 'ok' | 'issue' | 'none'

/** From this confidence a name counts. The server uses the same number (`fingerprint.Sure`). */
const SURE = 0.75

/** What one test says about one model. */
export interface Cell {
  model: string
  look: Look
  /** The library's name of the model. */
  entry?: string
  /** The other name that the numbers surely resemble. */
  near?: string
  /** How sure the library is of what the cell says. */
  sure?: number
  result?: ModelCheckResult
  numbers: number
  requests?: number
  now?: number[]
  expected?: number[]
  other?: { name: string; counts: number[] }
}
/** A wire of the patch bay. `group` is the account; a customer has only one. */
export interface Line { key: string; group: number; who?: string; cell: Cell }
/** What the mouse or the keyboard is on. */
export type Peek = { group: number } | { row: number } | { end: number } | { line: string } | null
export interface End { name: string; entry?: string }

export const lineKey = (group: number, model: string) => `${group}/${model}`

export function ofWeek(model: ModelCheckWeekModel): Cell {
  const { entry, closest, closest_by: by = 0, drawing } = model
  const look: Look = model.result === 'match' ? 'ok' : closest && closest !== entry && by >= SURE ? 'issue' : 'none'
  return {
    model: model.name, look, entry, near: look === 'issue' ? closest : undefined, sure: look === 'ok' ? model.confidence : look === 'issue' ? by : undefined, result: model.result,
    numbers: model.numbers, now: drawing?.now, expected: drawing?.expected, other: drawing?.other && drawing.other_counts ? { name: drawing.other, counts: drawing.other_counts } : undefined,
  }
}

export function ofAccount(result: ModelCheckAccountResult, shapes: Record<string, number[]>, requests: number): Cell {
  const look: Look = result.look === 'same' ? 'ok' : result.look === 'other' ? 'issue' : 'none', other = result.closest && result.closest !== result.entry ? result.closest : undefined
  return {
    model: result.model, look, entry: result.entry, near: look === 'issue' ? result.closest : undefined, sure: look === 'ok' ? result.confidence : look === 'issue' ? result.closest_by : undefined,
    numbers: result.numbers, requests, now: result.now, expected: shapes[result.entry], other: other && shapes[other] ? { name: other, counts: shapes[other] } : undefined,
  }
}

/** How the library writes a name of ours. A result says it better; this is for a model without one. */
const spelled = (name: string) => name.startsWith('claude-') ? name.replace(/(\d)-(?=\d)/g, '$1.') : name

/** The right side: the models in their own rows, then every other name that was seen. Names of other tests come first,
 *  so that a row keeps its place whatever test is shown. */
export function endsOf(models: string[], lines: Line[], also: string[] = []): End[] {
  const ends: End[] = models.map(name => ({ name, entry: lines.find(line => line.cell.model === name && line.cell.entry)?.cell.entry ?? spelled(name) }))
  for (const near of [...also, ...lines.map(line => line.cell.near)]) if (near && !ends.some(end => end.entry === near)) ends.push({ name: near, entry: near })
  return ends
}
/** The row at which a wire ends, or -1 when nothing is sure. */
export const endOf = (ends: End[], cell: Cell) => cell.look === 'ok' ? ends.findIndex(end => end.name === cell.model) : cell.look === 'issue' ? ends.findIndex(end => end.entry === cell.near) : -1

/** Names that the results of earlier weeks resembled. They keep their rows, so that nothing moves from week to week. */
export const seen = (weeks: ModelCheckWeek[]) => [...new Set(weeks.flatMap(week => week.models.map(model => ofWeek(model).near ?? '')).filter(Boolean))]

/**
 * What the newest tests say about all accounts together. `share` is the part of all requests, also of those to accounts
 * without a result, that went to an account whose test shows another model.
 */
export function summary(lines: Line[], requests: number): { strange: number; unclear: number; known: boolean; share: number } {
  const of = (look: Look) => lines.filter(line => line.cell.look === look), strange = of('issue')
  return {
    strange: new Set(strange.map(line => line.group)).size, unclear: new Set(of('none').map(line => line.group)).size, known: lines.some(line => line.cell.look !== 'none'),
    share: requests ? strange.reduce((sum, line) => sum + (line.cell.requests ?? 0), 0) / requests : 0,
  }
}
