/**
 * Splits an address, a path or a code after each run of the given marks, so a page can offer line breaks there (`<wbr>`)
 * and nowhere else. No lookbehind: Safari before 16.4 cannot parse one, and the whole script would fail to load.
 */
export function breakAfter(text: string, marks = '@./_-'): string[] {
  const parts: string[] = []
  let start = 0
  for (let index = 1; index < text.length; index++) {
    if (marks.includes(text[index - 1]!) && !marks.includes(text[index]!)) {
      parts.push(text.slice(start, index))
      start = index
    }
  }
  parts.push(text.slice(start))
  return parts
}
