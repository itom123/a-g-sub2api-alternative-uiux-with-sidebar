/** Persistent, usage-earned infrastructure. It continues to improve beyond a full town's home cap. */
export interface Development {
  readonly points: number
  readonly waterworks: number
  readonly power: number
  readonly industry: number
  readonly protection: number
}
export const developmentOf = (points: number): Development => {
  const p = Math.max(0, Number.isFinite(points) ? points : 0)
  const waterworks = p < 150 ? 0 : 1 + Math.floor(Math.log2(p / 150))
  const power = p < 1500 ? 0 : 1 + Math.floor(Math.log2(p / 1500))
  const industry = p < 15000 ? 0 : 1 + Math.floor(Math.log2(p / 15000))
  return { points: p, waterworks, power, industry, protection: Math.min(.7, waterworks * .07 + power * .04 + industry * .03) }
}
