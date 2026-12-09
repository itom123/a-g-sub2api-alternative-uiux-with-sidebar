/**
 * AG change (not upstream): the surfaces of the town's pixel art. A face can be drawn with a pattern of
 * its material, worked out in world space at the scene's own texels: courses and channels of grey tile,
 * the bond of a brick wall, the speckle and grimy plinth of whitewash, the layers of rammed earth, tufts
 * in grass, glints on water, pebbles in a lane, planks, furrows, thatch. A pattern finer than a few
 * texels fades out, so a town seen whole keeps clean masses and a street seen close gets its texture.
 */
import type { ShaderBit } from "@pixi/3d"

/** The surfaces, as `Face.pattern` names them. */
export const PATTERN = {
  none: 0, grass: 1, tile: 2, brick: 3, plaster: 4, earth: 5, water: 6, lane: 7, timber: 8, furrow: 9, thatch: 10, concrete: 11, leaves: 12, paving: 13,
  // AG change: a storey-by-storey grid of windows (3 m storeys, 2.4 m bays), so a tower's wall is one face whatever its height.
  windows: 14
} as const
export type Pattern = keyof typeof PATTERN

const gl = `
float pxHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float pxStripe(float x, float period, float width){ return step(fract(x / period), width / period); }
float pxSurface(float k, vec3 P, vec3 N, float texel){
  float t = 0.0;
  vec2 ground = P.xz;
  vec2 wall = abs(N.x) > abs(N.z) ? P.zy : P.xy;
  float level = step(0.7, abs(N.y));
  // A pattern fades out where its detail would be finer than about three texels.
  float fine = smoothstep(1.2, 2.6, 3.0 / max(texel, 0.0001));
  if (k < 1.5) {
    float n = pxHash(floor(ground / 4.0));
    t = n < 0.2 ? -0.03 : n > 0.86 ? 0.025 : 0.0;
    float tuft = pxHash(floor(ground / 2.0) + 3.1);
    t += (tuft > 0.97 ? 0.08 : tuft < 0.025 ? -0.07 : 0.0) * fine;
  } else if (k < 2.5) {
    vec2 h = normalize(N.xz + vec2(0.0001));
    float along = dot(P.xz, vec2(-h.y, h.x));
    t = -0.09 * pxStripe(along, 3.4, 1.15) * fine - 0.05 * pxStripe(P.y, 3.0, 0.9) * fine;
  } else if (k < 3.5) {
    float course = floor(wall.y / 2.6);
    float joint = pxStripe(wall.x + mod(course, 2.0) * 2.9, 5.8, 0.9);
    float bed = pxStripe(wall.y, 2.6, 0.75);
    t = (max(joint, bed) * 0.07 + (pxHash(vec2(floor((wall.x + mod(course, 2.0) * 2.9) / 5.8), course)) - 0.5) * 0.07) * fine * (1.0 - level);
  } else if (k < 4.5) {
    t = (pxHash(floor(wall / 2.0)) > 0.9 ? -0.04 : 0.0) * fine * (1.0 - level) - 0.07 * (1.0 - smoothstep(2.5, 4.0, P.y)) * (1.0 - level);
  } else if (k < 5.5) {
    t = (-0.08 * pxStripe(wall.y, 4.5, 0.9) + (pxHash(floor(wall / 3.0)) - 0.5) * 0.06) * fine * (1.0 - level);
  } else if (k < 6.5) {
    float g = pxHash(floor(vec2(ground.x / 7.0, ground.y / 2.5)));
    t = (g > 0.93 ? 0.16 : g < 0.05 ? -0.05 : 0.0) * fine;
  } else if (k < 7.5) {
    float g = pxHash(floor(ground / 2.0));
    t = (g > 0.9 ? -0.08 : g < 0.06 ? 0.06 : 0.0) * fine;
  } else if (k < 8.5) {
    t = -0.1 * pxStripe(level > 0.5 ? ground.x : wall.x, 2.6, 0.7) * fine;
  } else if (k < 9.5) {
    t = -0.1 * pxStripe(ground.x + ground.y, 4.2, 1.3) * fine;
  } else if (k < 10.5) {
    vec2 h = normalize(N.xz + vec2(0.0001));
    float along = dot(P.xz, vec2(-h.y, h.x));
    t = -0.09 * pxStripe(along + P.y * 0.7, 2.2, 0.8) * fine;
  } else if (k < 11.5) {
    t = -0.05 * max(pxStripe(wall.x, 9.0, 0.6), pxStripe(wall.y, 9.0, 0.6)) * fine * (1.0 - level);
  } else if (k < 12.5) {
    float g = pxHash(floor(P.xy / 2.4) + floor(P.z / 2.4) * 7.0);
    t = (g > 0.78 ? 0.09 : g < 0.2 ? -0.08 : 0.0) * fine;
  } else if (k < 13.5) {
    float row = floor(ground.y / 3.0);
    t = -0.05 * max(pxStripe(ground.y, 3.0, 0.6), pxStripe(ground.x + mod(row, 2.0) * 1.5, 3.0, 0.6)) * fine;
  } else {
    // AG change: windows. 13.86 world units a storey (3 m), 11.1 a bay (2.4 m); a few panes lit or dark.
    float sy = mod(wall.y, 13.86);
    float sx = mod(wall.x, 11.1);
    float pane = step(4.2, sy) * step(sy, 11.6) * step(2.8, sx) * step(sx, 8.3);
    float h = pxHash(vec2(floor(wall.x / 11.1), floor(wall.y / 13.86)));
    float big = smoothstep(1.2, 2.6, 12.0 / max(texel, 0.0001));
    t = (pane * (h > 0.86 ? 0.1 : -0.2) - 0.05 * pxStripe(wall.y, 13.86, 0.8)) * big * (1.0 - level);
  }
  return t;
}
`
const gpu = `
fn pxHash(p: vec2<f32>) -> f32 { return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453); }
fn pxStripe(x: f32, period: f32, width: f32) -> f32 { return step(fract(x / period), width / period); }
fn pxSurface(k: f32, P: vec3<f32>, N: vec3<f32>, texel: f32) -> f32 {
  var t = 0.0;
  let ground = P.xz;
  let wall = select(P.xy, P.zy, abs(N.x) > abs(N.z));
  let level = step(0.7, abs(N.y));
  let fine = smoothstep(1.2, 2.6, 3.0 / max(texel, 0.0001));
  if (k < 1.5) {
    let n = pxHash(floor(ground / 4.0));
    t = select(select(0.0, 0.025, n > 0.86), -0.03, n < 0.2);
    let tuft = pxHash(floor(ground / 2.0) + 3.1);
    t = t + select(select(0.0, -0.07, tuft < 0.025), 0.08, tuft > 0.97) * fine;
  } else if (k < 2.5) {
    let h = normalize(N.xz + vec2<f32>(0.0001));
    let along = dot(P.xz, vec2<f32>(-h.y, h.x));
    t = -0.09 * pxStripe(along, 3.4, 1.15) * fine - 0.05 * pxStripe(P.y, 3.0, 0.9) * fine;
  } else if (k < 3.5) {
    let course = floor(wall.y / 2.6);
    let shift = (course - 2.0 * floor(course * 0.5)) * 2.9;
    let joint = pxStripe(wall.x + shift, 5.8, 0.9);
    let bed = pxStripe(wall.y, 2.6, 0.75);
    t = (max(joint, bed) * 0.07 + (pxHash(vec2<f32>(floor((wall.x + shift) / 5.8), course)) - 0.5) * 0.07) * fine * (1.0 - level);
  } else if (k < 4.5) {
    t = select(0.0, -0.04, pxHash(floor(wall / 2.0)) > 0.9) * fine * (1.0 - level) - 0.07 * (1.0 - smoothstep(2.5, 4.0, P.y)) * (1.0 - level);
  } else if (k < 5.5) {
    t = (-0.08 * pxStripe(wall.y, 4.5, 0.9) + (pxHash(floor(wall / 3.0)) - 0.5) * 0.06) * fine * (1.0 - level);
  } else if (k < 6.5) {
    let g = pxHash(floor(vec2<f32>(ground.x / 7.0, ground.y / 2.5)));
    t = select(select(0.0, -0.05, g < 0.05), 0.16, g > 0.93) * fine;
  } else if (k < 7.5) {
    let g = pxHash(floor(ground / 2.0));
    t = select(select(0.0, 0.06, g < 0.06), -0.08, g > 0.9) * fine;
  } else if (k < 8.5) {
    t = -0.1 * pxStripe(select(wall.x, ground.x, level > 0.5), 2.6, 0.7) * fine;
  } else if (k < 9.5) {
    t = -0.1 * pxStripe(ground.x + ground.y, 4.2, 1.3) * fine;
  } else if (k < 10.5) {
    let h = normalize(N.xz + vec2<f32>(0.0001));
    let along = dot(P.xz, vec2<f32>(-h.y, h.x));
    t = -0.09 * pxStripe(along + P.y * 0.7, 2.2, 0.8) * fine;
  } else if (k < 11.5) {
    t = -0.05 * max(pxStripe(wall.x, 9.0, 0.6), pxStripe(wall.y, 9.0, 0.6)) * fine * (1.0 - level);
  } else if (k < 12.5) {
    let g = pxHash(floor(P.xy / 2.4) + floor(P.z / 2.4) * 7.0);
    t = select(select(0.0, -0.08, g < 0.2), 0.09, g > 0.78) * fine;
  } else if (k < 13.5) {
    let row = floor(ground.y / 3.0);
    t = -0.05 * max(pxStripe(ground.y, 3.0, 0.6), pxStripe(ground.x + (row - 2.0 * floor(row * 0.5)) * 1.5, 3.0, 0.6)) * fine;
  } else {
    // AG change: windows (see the WebGL version).
    let sy = wall.y - 13.86 * floor(wall.y / 13.86);
    let sx = wall.x - 11.1 * floor(wall.x / 11.1);
    let pane = step(4.2, sy) * step(sy, 11.6) * step(2.8, sx) * step(sx, 8.3);
    let h = pxHash(vec2<f32>(floor(wall.x / 11.1), floor(wall.y / 13.86)));
    let big = smoothstep(1.2, 2.6, 12.0 / max(texel, 0.0001));
    t = (pane * select(-0.2, 0.1, h > 0.86) - 0.05 * pxStripe(wall.y, 13.86, 0.8)) * big * (1.0 - level);
  }
  return t;
}
`

/**
 * A face's pixel-art surface (`pixelPattern.x`, a `PATTERN`), as a brightening or darkening of its own
 * colour. Its texel size comes from the picture's size (`facePixels`, which every face material has).
 */
export const pixelSurfaceBit: ShaderBit = {
  name: "ag-town-pixel-surface",
  interStage: { vPixelWorld: "vec3<f32>", vPixelNormal: "vec3<f32>", vPixelTexel: "f32" },
  bindings: { material: { pixelPattern: "vec4<f32>" } },
  gpu: {
    header: gpu,
    vertex: {
      afterTransform: `{
        output.vPixelWorld = worldPosition.xyz;
        output.vPixelNormal = worldNormal;
        output.vPixelTexel = 2.0 / max(abs(camera.uProjectionMatrix[1][1]) * material.facePixels.y, 0.0001);
      }`
    },
    fragment: { material: `{ albedo = albedo * (1.0 + pxSurface(material.pixelPattern.x, input.vPixelWorld, normalize(input.vPixelNormal), input.vPixelTexel)); }` }
  },
  gl: {
    header: gl,
    vertex: {
      afterTransform: `{
        vPixelWorld = worldPosition.xyz;
        vPixelNormal = worldNormal;
        vPixelTexel = 2.0 / max(abs(uProjectionMatrix[1][1]) * material.facePixels.y, 0.0001);
      }`
    },
    fragment: { material: `{ albedo = albedo * (1.0 + pxSurface(material.pixelPattern.x, vPixelWorld, normalize(vPixelNormal), vPixelTexel)); }` }
  }
}
