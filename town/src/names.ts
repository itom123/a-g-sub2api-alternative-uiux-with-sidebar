/**
 * A town's name: a two-character stem of landscape and a tier suffix (青溪屯 → 青溪村 → 青溪镇 →
 * 青溪市). Names say nothing about the customer. There are `STEM_COUNT` stems; AG gives each town
 * its own (the first free one from its seed's, see the Go service) and keeps it for life, so no two
 * towns in the region share a name. Only the suffix changes as a town rises.
 */
import { tiers, type TierIndex } from "./tiers.ts"

const first = [
  "青", "柳", "石", "云", "桃", "梅", "松", "竹", "枫", "杏", "兰", "荷", "槐", "桑", "芦", "霞",
  "星", "月", "秋", "春", "白", "金", "银", "丹", "碧", "翠", "清", "明", "安", "平", "宁", "和",
  "福", "长", "东", "西", "南", "北", "雁", "鹤"
] as const

const second = [
  "溪", "河", "湖", "塘", "湾", "桥", "山", "岭", "坡", "坪", "岗", "坞", "林", "田", "泉", "洲",
  "渡", "川", "源", "峰", "谷", "滩", "原", "台"
] as const

export const STEM_COUNT = first.length * second.length

/** The stem at an index (each of the `STEM_COUNT` indexes is a different stem). */
export const stemAt = (index: number): string => {
  const i = ((Math.trunc(index) % STEM_COUNT) + STEM_COUNT) % STEM_COUNT
  return first[i % first.length]! + second[Math.floor(i / first.length)]!
}

/** Every stem, in index order (published to the Go service by `describe`). */
export const stems = (): ReadonlyArray<string> => Array.from({ length: STEM_COUNT }, (_, i) => stemAt(i))

/** The stem a seed starts from: its town's own unless another town already has it. */
export const stemOf = (seed: number): string => stemAt(Math.abs(Math.trunc(seed)))

/** A stem as the engine accepts it from AG: Chinese characters only, at most four. */
export const validStem = (stem: unknown): stem is string => typeof stem === "string" && /^[一-鿿]{1,4}$/u.test(stem)

export const nameOf = (seed: number, tier: TierIndex, stem?: string): string => (validStem(stem) ? stem : stemOf(seed)) + tiers[tier]!.suffix
