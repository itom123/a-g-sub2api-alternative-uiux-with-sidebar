import type { Terrain, WorldAtlas } from './atlasContract'

/** Original cartographic pixel marks, sharing AG's existing atlas inks. No world rules run here. */
export interface AtlasInks { paper: string; quiet: string; sea: string; water: string; forest: string; sand: string; sandMark: string; mountain: string; rock: string; ink: string; hatch: string }

export function paintAtlasTerrain(g: CanvasRenderingContext2D, atlas: Pick<WorldAtlas, 'size' | 'terrain'>, cell: number, p: AtlasInks): void {
  const bases: Record<Terrain, string> = { sea: p.sea, lake: p.sea, plain: p.paper, farmland: p.paper, forest: p.paper, hills: p.quiet, mountain: p.mountain, rock: p.rock, desert: p.sand, marsh: p.sea }
  for (let y = 0; y < atlas.size; y++) for (let x = 0; x < atlas.size; x++) {
    const kind = atlas.terrain[y * atlas.size + x]!
    const ox = x * cell, oy = y * cell, odd = (x + y) % 2 === 0
    g.fillStyle = bases[kind]; g.fillRect(ox, oy, cell, cell)
    const pixel = (dx: number, dy: number, ink: string) => { g.fillStyle = ink; g.fillRect(ox + dx, oy + dy, 1, 1) }
    switch (kind) {
      case 'sea': if ((x * 5 + y * 3) % 9 === 0) { pixel(1, 3, p.water); pixel(2, 2, p.water); pixel(3, 3, p.water) } break
      case 'lake': if (odd) { pixel(2, 2, p.water); pixel(3, 2, p.water) } break
      case 'forest': if (odd) { pixel(2, 1, p.forest); g.fillStyle = p.forest; g.fillRect(ox + 1, oy + 2, 3, 1); g.fillRect(ox + 2, oy + 3, 1, 2) } break
      case 'farmland': g.fillStyle = p.hatch; g.fillRect(ox, oy + 2, cell, 1); g.fillRect(ox, oy + 5, cell, 1); break
      case 'hills': if (odd) { pixel(1, 3, p.ink); pixel(2, 2, p.ink); pixel(3, 3, p.ink) } break
      case 'mountain': g.fillStyle = p.ink; g.fillRect(ox + 2, oy + 1, 1, 1); g.fillRect(ox + 1, oy + 2, 3, 1); g.fillRect(ox, oy + 3, 5, 1); break
      case 'rock': if (odd) { pixel(1, 1, p.ink); pixel(3, 3, p.ink); pixel(1, 3, p.ink); pixel(3, 1, p.ink) } break
      case 'desert': if ((x + y * 2) % 3 === 0) { pixel(1, 1, p.sandMark); pixel(4, 3, p.sandMark) } break
      case 'marsh': g.fillStyle = p.water; g.fillRect(ox + 1, oy + 4, 2, 1); g.fillRect(ox + 3, oy + 2, 2, 1); break
    }
  }
}
