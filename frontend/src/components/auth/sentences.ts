/** One sentence to a line. A full stop inside a number, an address or a name does not end one. */
export function sentences(message: string): string[] {
  return message
    .replace(/([。！？])(?=[^\s」』）])/g, '$1\n')
    .replace(/([.!?]) (?=\S)/g, '$1\n')
    .split('\n')
    .filter((line) => line.trim())
}

/** The templates put spaces around a provider's name for Latin names; between two Chinese characters none belongs. */
export function joinHan(message: string): string {
  return message.replace(/([\u4e00-\u9fff]) (?=[\u4e00-\u9fff])/g, '$1')
}
