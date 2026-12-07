/**
 * AG's glitch on a saved change: for a third of a second after a newer save arrives, a few rows of the
 * picture tear sideways, in AG's shared glitch manner, then the town holds still. The filter is on the
 * stage only while it tears, so an ordinary frame costs nothing extra. The town's ASCII look itself is
 * the type its models are set in (`assets/glyph-art.ts` in the renderer), not a filter.
 */
import { Filter, GlProgram, GpuProgram, UniformGroup } from "pixi.js"

const vertex = `#version 300 es
precision highp float;
in vec2 aPosition; out vec2 vTextureCoord;
uniform vec4 uInputSize; uniform vec4 uOutputFrame; uniform vec4 uOutputTexture;
void main(){
 vec2 p=aPosition*uOutputFrame.zw+uOutputFrame.xy;
 p.x=p.x*(2.0/uOutputTexture.x)-1.0;
 p.y=p.y*(2.0*uOutputTexture.z/uOutputTexture.y)-uOutputTexture.z;
 gl_Position=vec4(p,0.0,1.0);vTextureCoord=aPosition*(uOutputFrame.zw*uInputSize.zw);
}`
const fragment = `#version 300 es
precision highp float;
in vec2 vTextureCoord; out vec4 finalColor;
uniform sampler2D uTexture; uniform vec4 uInputSize;
uniform float uRow; uniform float uTime;
void main(){
 vec2 p=vTextureCoord*uInputSize.xy;
 float row=floor(p.y/uRow);
 float tear=step(0.92,fract(sin(row*73.1+floor(uTime*13.0))*437.5));
 vec2 uv=vTextureCoord+vec2(tear*uRow*1.2*uInputSize.z,0.0);
 finalColor=texture(uTexture,uv);
}`
const wgsl = `
struct GlobalFilterUniforms {
 uInputSize:vec4<f32>, uInputPixel:vec4<f32>, uInputClamp:vec4<f32>,
 uOutputFrame:vec4<f32>, uGlobalFrame:vec4<f32>, uOutputTexture:vec4<f32>
};
struct RevealUniforms {uRow:f32,uTime:f32};
@group(0) @binding(0) var<uniform> gfu:GlobalFilterUniforms;
@group(0) @binding(1) var uTexture:texture_2d<f32>;
@group(0) @binding(2) var uSampler:sampler;
@group(1) @binding(0) var<uniform> revealUniforms:RevealUniforms;
struct VSOutput {@builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>};
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>)->VSOutput {
 var p=aPosition*gfu.uOutputFrame.zw+gfu.uOutputFrame.xy;
 p.x=p.x*(2.0/gfu.uOutputTexture.x)-1.0;
 p.y=p.y*(2.0*gfu.uOutputTexture.z/gfu.uOutputTexture.y)-gfu.uOutputTexture.z;
 return VSOutput(vec4<f32>(p,0.0,1.0),aPosition*(gfu.uOutputFrame.zw*gfu.uInputSize.zw));
}
@fragment fn mainFragment(@location(0) uv:vec2<f32>)->@location(0) vec4<f32> {
 let r=revealUniforms;
 let p=uv*gfu.uInputSize.xy;
 let row=floor(p.y/r.uRow);
 let tear=step(0.92,fract(sin(row*73.1+floor(r.uTime*13.0))*437.5));
 return textureSample(uTexture,uSampler,uv+vec2<f32>(tear*r.uRow*1.2*gfu.uInputSize.z,0.0));
}`

/** How long a saved change tears the picture, in seconds. */
const TEAR = 0.32

export const revealGlitch = (row = 9) => {
  const uniforms = new UniformGroup({ uRow: { value: row, type: "f32" }, uTime: { value: 0, type: "f32" } })
  const filter = new Filter({
    glProgram: GlProgram.from({ vertex, fragment, name: "ag-town-reveal" }),
    gpuProgram: GpuProgram.from({ vertex: { source: wgsl, entryPoint: "mainVertex" }, fragment: { source: wgsl, entryPoint: "mainFragment" } }),
    resources: { revealUniforms: uniforms },
    resolution: 1
  })
  let left = 0
  return {
    filter,
    /** A newer save arrived: tear (unless the visitor asked for less motion, or the town is paused). */
    reveal: () => {
      left = TEAR
    },
    /** Moves the tear on; says whether the filter belongs on the stage this frame. */
    frame(seconds: number, moving: boolean): boolean {
      if (!moving) left = 0
      if (left <= 0) return false
      uniforms.uniforms.uTime += seconds
      left = Math.max(0, left - seconds)
      return left > 0
    },
    destroy: () => filter.destroy()
  }
}
