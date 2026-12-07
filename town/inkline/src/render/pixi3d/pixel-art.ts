/**
 * AG change (not upstream): the town drawn as pixel art. The scene is drawn at a few screen pixels a
 * texel (`View3D.resolution`); this effect, last in the view's passes, shows each texel as a crisp
 * square (nearest, never smeared) and edges every object where it stands before what is behind it: a
 * depth step, read from the scene's own depth, drawn as one darker pixel of the object's own colour
 * (a selective outline, as isometric pixel art of the late 1990s draws its buildings). Planes (the ground, a wall seen
 * slanting) have no step, so they keep their own colours.
 */
import { PostEffect, type EffectFragment } from "@pixi/3d"
import { UniformGroup } from "pixi.js"

const gl = `
vec4 effect(vec2 uv) {
  vec2 t = depthTexel();
  vec2 c = (floor(uv / t) + 0.5) * t;
  vec4 col = sampleColor(c);
  float d = sampleDepth(c);
  float dl = sampleDepth(c - vec2(t.x, 0.0));
  float dr = sampleDepth(c + vec2(t.x, 0.0));
  float du = sampleDepth(c - vec2(0.0, t.y));
  float dd = sampleDepth(c + vec2(0.0, t.y));
  float step1 = max(max(dl, dr), max(du, dd)) - d;
  float bend = max(dl + dr - 2.0 * d, du + dd - 2.0 * d);
  float edge = step(uPixelArt.x, step1) * step(uPixelArt.x, bend);
  vec3 ink = mix(col.rgb * uPixelArt.z, uPixelInk.rgb, uPixelInk.a);
  return vec4(mix(col.rgb, ink, edge * uPixelArt.y), col.a);
}
`
const gpu = `
fn effect(uv: vec2<f32>) -> vec4<f32> {
  let t = depthTexel();
  let c = (floor(uv / t) + 0.5) * t;
  let col = sampleColor(c);
  let d = sampleDepth(c);
  let dl = sampleDepth(c - vec2<f32>(t.x, 0.0));
  let dr = sampleDepth(c + vec2<f32>(t.x, 0.0));
  let du = sampleDepth(c - vec2<f32>(0.0, t.y));
  let dd = sampleDepth(c + vec2<f32>(0.0, t.y));
  let step1 = max(max(dl, dr), max(du, dd)) - d;
  let bend = max(dl + dr - 2.0 * d, du + dd - 2.0 * d);
  let edge = step(fx.uPixelArt.x, step1) * step(fx.uPixelArt.x, bend);
  let ink = mix(col.rgb * fx.uPixelArt.z, fx.uPixelInk.rgb, fx.uPixelInk.a);
  return vec4<f32>(mix(col.rgb, ink, edge * fx.uPixelArt.y), col.a);
}
`

export class PixelArtEffect extends PostEffect {
  /** x: the least depth step that is an edge (raw depth), y: outline strength, z: how dark an outline is of its colour. */
  protected override readonly uniforms = new UniformGroup({
    // Edges as the period's pixel art draws them: a darker pixel of the object's own colour, not black ink.
    uPixelArt: { value: new Float32Array([0.00012, 0.85, 0.58, 0]), type: "vec4<f32>" },
    uPixelInk: { value: new Float32Array([0.1, 0.09, 0.12, 0.15]), type: "vec4<f32>" }
  })
  protected override readonly fragment: EffectFragment = { gl, gpu }
  constructor() {
    super({ stage: "afterToneMapping" })
  }
  /** The least depth step that outlines, in raw depth units. */
  set threshold(value: number) {
    this.writeLane(this.uniforms, "uPixelArt", 0, value)
  }
  /** The outline's ink, mixed into each object's own darkened colour by `share`. */
  ink(rgb: readonly [number, number, number], share: number) {
    const lanes = this.uniforms.uniforms.uPixelInk as Float32Array
    lanes.set([rgb[0], rgb[1], rgb[2], share])
    this.uniforms.update()
  }
}
