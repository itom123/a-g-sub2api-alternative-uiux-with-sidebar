import { readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import tailwind from '../../../tailwind.config.js'

// One place for numbers: src/styles/ag-tokens.css (the published Carbon and Atlassian steps). A stylesheet that writes its
// own space, type size, weight or time fails here, with its file and line.
const root = resolve(process.cwd(), 'src')
const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(css|vue)$/.test(name) && !name.includes('__tests__'))
  .map((name) => join(root, name))

/** The styles of a file with comments and font faces blanked out; line numbers stay true. */
function styles(file: string): string {
  const blank = (text: string) => text.replace(/[^\n]/g, ' ')
  let text = readFileSync(file, 'utf8')
  if (file.endsWith('.vue')) {
    let last = 0
    let out = ''
    for (const match of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
      const start = match.index + match[0].indexOf('>') + 1
      out += blank(text.slice(last, start)) + match[1]
      last = start + match[1].length
    }
    text = out
  }
  return text.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/@font-face\s*\{[^}]*\}/g, blank)
}

function faults(property: RegExp, wrong: (value: string) => boolean, skip: string[] = []): string[] {
  const found: string[] = []
  for (const file of files) {
    const name = relative(root, file).replace(/\\/g, '/')
    if (name === 'styles/ag-tokens.css' || skip.includes(name)) continue
    const css = styles(file)
    for (const match of css.matchAll(new RegExp(`(?<![\\w-])(?:${property.source})\\s*:\\s*([^;{}]+)`, 'g'))) {
      if (wrong(match[1])) found.push(`${name}:${css.slice(0, match.index).split('\n').length} ${match[0].trim()}`)
    }
  }
  return found
}

const length = /(?<![\w#.-])-?(\d*\.?\d+)(px|rem)\b/g
/** Hairlines (1px, and the two of a frame in a sum) are lines, not spaces; 160px is the width of a word that a field makes room for. */
const ownLength = (value: string) => [...value.replace(/- 2px|(?<=calc\()160px/g, '').matchAll(length)].some(([, size, unit]) => Number(size) * (unit === 'rem' ? 16 : 1) > 1)

describe('AG tokens', () => {
  it('spaces are steps of the scale', () => {
    expect(faults(/(?:margin|padding)(?:-\w+)*|(?:row-|column-)?gap/, ownLength)).toEqual([])
  })

  it('type sizes and line heights are roles', () => {
    expect(faults(/font-size|line-height/, ownLength)).toEqual([])
  })

  it('there are two weights', () => {
    expect(faults(/font-weight/, (value) => !/^(400|600|normal|bold|inherit|var\(--ag-weight(-strong)?\))(\s*!important)?$/.test(value.trim()))).toEqual([])
  })

  it('times are motion tokens', () => {
    // A loop (a pulse, a spinner, the glitch) has its own clock; a change of state has a token.
    expect(faults(/transition(?:-duration)?/, (value) => /(?<![\w.-])(?!0m?s\b)\d*\.?\d+m?s\b/.test(value.replace(/\b0s \d+ms\b/g, '')))).toEqual([])
  })

  it('every spacing class in the markup has its step', () => {
    // Tailwind says nothing about a class it does not know: `lg:ml-64` without a step 64 let the index cover the page.
    const theme = (tailwind as { theme: Record<string, Record<string, string>> }).theme
    const missing = new Set<string>()
    for (const file of files.filter((name) => name.endsWith('.vue'))) {
      for (const [, name, step] of readFileSync(file, 'utf8').matchAll(/(?<=[\s"'`:!-])(p[xytrblse]?|m[xytrblse]?|gap(?:-[xy])?|space-[xy])-(\d+(?:\.\d+)?|px)(?=[\s"'`])/g)) {
        const scale = theme[name!.startsWith('p') ? 'padding' : name!.startsWith('m') ? 'margin' : name!.startsWith('gap') ? 'gap' : 'space']!
        if (!(step! in scale)) missing.add(`${name}-${step} ${relative(root, file).replace(/\\/g, '/')}`)
      }
    }
    expect([...missing]).toEqual([])
  })
})
