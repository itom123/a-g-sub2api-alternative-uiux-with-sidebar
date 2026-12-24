/** A name inside a sentence stays on one line: neither its spaces nor its hyphens and slashes break (U+2060 joins, it draws nothing). */
export const oneWord = (name?: string | null) => (name ?? '').replace(/ /g, '\u00a0').replace(/[-/]/g, '$&\u2060')
