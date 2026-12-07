/** Persistent, usage-earned infrastructure. It continues to improve beyond a full town's home cap. */
export interface Development {
  readonly points: number
  readonly waterworks: number
  readonly power: number
  readonly industry: number
  readonly protection: number
  readonly commitment: number
}
export const developmentOf = (points: number, commitment = 0): Development => {
  const p = Math.max(0, Number.isFinite(points) ? points : 0)
  const c = Math.min(4, Math.max(0, Math.floor(Number.isFinite(commitment) ? commitment : 0)))
  const waterworks = (p < 150 ? 0 : 1 + Math.floor(Math.log2(p / 150))) + c
  const power = (p < 1500 ? 0 : 1 + Math.floor(Math.log2(p / 1500))) + c
  const industry = (p < 15000 ? 0 : 1 + Math.floor(Math.log2(p / 15000))) + c
  return { points: p, waterworks, power, industry, commitment: c, protection: Math.min(.7, waterworks * .07 + power * .04 + industry * .03) }
}
