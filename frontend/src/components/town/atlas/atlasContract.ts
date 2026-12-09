/**
 * Shared atlas drawing contract. WorldAtlasLive accepts only the persisted server's live profile and routes.
 * The review prototype that stood in while the map was finished is gone (point 7: no prototype data anywhere); a
 * payload that says it is one is still refused.
 * Optional future policy/extraction fields below are not claims of implemented simulation.
 */

/** Where a layer's facts come from: the live server, authored world content, or the prototype generator. */
export type Provenance = 'live' | 'authored' | 'prototype'

/** Terrain classes, one per cell. `legacy` marks the original county's ground, kept buildable around every old town. */
export type Terrain = 'sea' | 'lake' | 'plain' | 'farmland' | 'forest' | 'hills' | 'mountain' | 'rock' | 'desert' | 'marsh'
export const TERRAINS: Terrain[] = ['sea', 'lake', 'plain', 'farmland', 'forest', 'hills', 'mountain', 'rock', 'desert', 'marsh']

export type ResourceKind = 'grain' | 'timber' | 'stone' | 'clay' | 'iron' | 'coal' | 'salt' | 'fish'
export const RESOURCES: ResourceKind[] = ['grain', 'timber', 'stone', 'clay', 'iron', 'coal', 'salt', 'fish']

/** A deposit's size as a town may know it: a band, never the server's exact quantity. */
export type QuantityBand = 'trace' | 'small' | 'medium' | 'large' | 'rich'
export const BANDS: QuantityBand[] = ['trace', 'small', 'medium', 'large', 'rich']

/**
 * What a town knows of a deposit:
 *   surveyed  its own exploration found it: kind, cell and band (and how fast it is being worked);
 *   traded    a completed trade revealed this kind near a counterpart: an approximate area and overlapping coarse bands;
 *   rumoured  a neighbour's dealings hint at it: kind and area only;
 *   unknown   not sent at all (the page draws nothing; hidden deposits are never in a customer's payload).
 */
export type Knowledge = 'surveyed' | 'traded' | 'rumoured'

export interface AtlasDeposit {
  id: string
  kind: ResourceKind
  knowledge: Knowledge
  /** The cell, for surveyed deposits only. */
  at?: [number, number]
  /** For traded and rumoured knowledge: the centre and radius (cells) of the area it lies in. */
  area?: { at: [number, number]; radius: number }
  /** Surveyed: the band; traded: an overlapping coarse group [low, high], never a reversible symmetric interval. */
  band?: QuantityBand | [QuantityBand, QuantityBand]
  /** Surveyed and worked: the share already taken (0–1) and whether it recovers (timber, fish) or runs out (ore). */
  worked?: number
  renews?: boolean
}

export interface AtlasTown {
  id: string
  name: string
  tier: number
  /** The town's cell in world coordinates. An original county town keeps its county cell plus the county's origin. */
  at: [number, number]
  county: string
  mine?: boolean
  condition?: string
  /** Its place in the campaign (热度 0–100, 派性 −100 … 100, in steps of five) and today's events, gravest first. */
  leaning?: { fervour: number; alignment: number }
  events?: string[]
}

/** A pair of linked towns the campaign set against each other: broken off (断交), or hostile (武斗). */
export interface AtlasConflict {
  a: string
  b: string
  relation: { score: number; level: string }
  severed?: boolean
  hostile?: boolean
}

export interface AtlasCounty {
  id: string
  name: string
  origin: [number, number]
  size: number
  /** The original county (legacy core): its towns, ids and cells never move, and its ground stays buildable. */
  legacy: boolean
}

/** A modelled journey: the cells it crosses and its time under the given weather, as the server would compute it. */
export interface AtlasRoute {
  from: string
  to: string
  cells: Array<[number, number]>
  /** Hours of travel under `weather`; null when no way is open. */
  hours: number | null
  weather: AtlasWeather
  /** The rules that produced the time (so a cached ETA can be told from a stale one). */
  model: string
  distance?: number
  /** ag-network-1 (水陆空): the way a shipment would take, its craft, its freight for `amount` units and the loads. */
  mode?: AtlasWayMode
  vessel?: AtlasCraft
  freight?: number
  load?: number
  trips?: number
  amount?: number
  /** Every way open now, quickest first. */
  ways?: AtlasWay[]
}

export type AtlasWayMode = 'cart' | 'barge' | 'ship' | 'air'
export type AtlasCraft = 'sampan' | 'barge' | 'coaster' | 'freighter' | 'biplane' | 'twin'
/** One way a shipment could go now: its craft, time, freight and loads. */
export interface AtlasWay {
  mode: AtlasWayMode
  vessel?: AtlasCraft
  hours: number
  freight: number
  load: number
  trips: number
}

/** One of the customer's own shipments on the map (水陆空): its way, out or in, its times, and the cells it crosses. */
export interface AtlasJourney {
  id: string
  mode: 'cart' | 'barge' | 'ship' | 'air'
  out: boolean
  departsAt: string
  arrivesAt: string
  cells: Array<[number, number]>
  /** Its stretches in order (the hand to the quay or apron, the way itself, the hand from it): the craft moves along the cells only in the one that `moves`. */
  legs?: Array<{ mode: string; hours: number; moves: boolean }>
  vessel?: AtlasCraft
}

export type AtlasWeather = 'clear' | 'rain' | 'downpour' | 'snow' | 'frost' | 'gale' | 'typhoon'

export interface WorldAtlas {
  provenance: Provenance
  /** Generator and rules versions; the seed itself never leaves the server. */
  generator: { id: string; version: number }
  size: number
  /** Cells are the map's own unit: they are never presented as kilometres. */
  unit: 'cell'
  /** Terrain, row by row (size × size). */
  terrain: Terrain[]
  /** Elevation 0–1 per cell (hachures and hill shading). */
  elevation: number[]
  rivers: Array<Array<[number, number]>> | null
  roads?: Array<Array<[number, number]>> | null
  counties: AtlasCounty[]
  towns: AtlasTown[]
  deposits: AtlasDeposit[]
  /** The customer's shipments under way, by way (absent in an admin's view). */
  journeys?: AtlasJourney[]
  /** The pairs the campaign set against each other (engine ag-town-21 on). */
  conflicts?: AtlasConflict[]
}

/** The optional policy (方针) a customer may set; the official decides whatever is left to it. */
export interface AtlasPolicy {
  explore: 'auto' | 'none' | 'near' | 'far'
  trade: 'auto' | 'self' | 'neighbours' | 'outward'
  reserve: 'auto' | 'lean' | 'normal' | 'deep'
}
