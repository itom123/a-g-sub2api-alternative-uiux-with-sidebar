/** Merge opaque model colours into vertex paint, keeping each surface's shading and picking geometry. */
import type { InkPart } from "./assets/ink-mesh.ts"
import { merge, unindexed, withConstant, type MeshData } from "./mesh/geometry.ts"
import { GLASS } from "./bits.ts"

export function paintBatches(parts: ReadonlyArray<InkPart>): Array<InkPart> {
  const result: Array<InkPart> = []
  const batches = new Map<string, { part: InkPart; meshes: Array<MeshData> }>()
  for (const part of parts) {
    // Transparent surfaces retain their original parts and draw ordering.
    if (part.opacity !== 1 || (part.role !== "fill" && part.role !== "ink")) {
      result.push(part)
      continue
    }
    const glass = part.role === "fill" && GLASS.includes(part.color)
    const key = `${part.role}/${part.pattern ?? 0}/${Number(glass)}`
    let batch = batches.get(key)
    if (!batch) {
      batch = { part: { ...part, color: 0xffffff, vertexPaint: true, glass }, meshes: [] }
      batches.set(key, batch)
    }
    batch.meshes.push(withConstant(unindexed(part.mesh), "aColor", [((part.color >> 16) & 255) / 255, ((part.color >> 8) & 255) / 255, (part.color & 255) / 255, 1]))
  }
  for (const { part, meshes } of batches.values()) result.push({ ...part, mesh: merge(meshes) })
  return result
}
