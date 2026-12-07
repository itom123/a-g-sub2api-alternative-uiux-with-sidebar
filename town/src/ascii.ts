/** AG's world treatment: a GPU glyph grid over the actual 3D scene, without CPU pixel readback. */
import { Filter, GlProgram, GpuProgram, UniformGroup } from "pixi.js"
import { asciiGpu } from "./ascii-gpu.ts"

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
uniform float uDark; uniform float uCell; uniform float uReveal; uniform float uTime;
uniform vec4 uSea;
float row(float g,float y){
 if(g<1.0)return y==5.0?4.0:0.0;
 if(g<2.0)return y==2.0||y==5.0?4.0:0.0;
 if(g<3.0)return y==3.0?31.0:0.0;
 if(g<4.0)return y==3.0?31.0:(y>0.0&&y<6.0?4.0:0.0);
 if(g<5.0)return y==3.0?31.0:(y==2.0||y==4.0?14.0:(y==1.0||y==5.0?21.0:0.0));
 if(g<6.0)return y==1.0||y==4.0?31.0:10.0;
 if(g<7.0)return y==0.0||y==6.0?14.0:(y==1.0?17.0:(y==2.0||y==4.0?23.0:(y==3.0?21.0:16.0)));
 return 31.0;
}
void main(){
 vec2 cell=vec2(uCell,uCell*1.5);vec2 p=vTextureCoord*uInputSize.xy;
 vec2 grid=floor(p/cell);vec2 uv=(grid+0.5)*cell*uInputSize.zw;
 float tear=step(0.94,fract(sin(grid.y*73.1+floor(uTime*13.0))*437.5))*uReveal;
 uv.x+=tear*cell.x*uInputSize.z*2.0;
 vec4 c=texture(uTexture,uv);
 c.rgb/=max(c.a,0.00001);
 float l=dot(c.rgb,vec3(0.2126,0.7152,0.0722));
 float density=clamp(mix(1.0-l,l,uDark)*1.35,0.0,0.999);
 // Quiet open water leaves the settlement's silhouettes and the actual weather legible.
 if(distance(c.rgb,uSea.rgb)<0.025)density=0.0;
 vec2 at=floor(fract(p/cell)*vec2(6.0,9.0));
 float bits=row(floor(density*8.0),at.y-1.0);
 float pixel=at.x<5.0&&at.y>=1.0&&at.y<8.0?mod(floor(bits/exp2(4.0-at.x)),2.0):0.0;
 pixel*=smoothstep(0.025,0.11,density);
 vec3 paper=mix(vec3(0.96,0.965,0.95),vec3(0.025,0.035,0.035),uDark);
 vec3 ink=mix(mix(vec3(0.13),c.rgb*0.6,0.65),mix(vec3(0.91),min(vec3(1.0),c.rgb*1.2+0.1),0.5),uDark);
 // Sample the surface per pixel so glyph cells never erase small roofs or silhouettes.
 vec4 surface=texture(uTexture,vTextureCoord);
 vec3 material=surface.rgb/max(surface.a,0.00001);
 vec3 ground=mix(paper,material,0.92);
 finalColor=vec4(mix(ground,ink,pixel*0.42)*surface.a,surface.a);
}`

export const asciiWorld = (dark: boolean, cell = 5, sea = 0xe2e9e6) => {
  const seaChannels = (value: number) => [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, 1]
  const uniforms = new UniformGroup({
    uDark: { value: dark ? 1 : 0, type: "f32" }, uCell: { value: cell, type: "f32" },
    uReveal: { value: 0, type: "f32" }, uTime: { value: 0, type: "f32" }, uSea: { value: seaChannels(sea), type: "vec4<f32>" }
  })
  const filter = new Filter({
    glProgram: GlProgram.from({ vertex, fragment, name: "ag-ascii-town" }),
    gpuProgram: GpuProgram.from({ vertex: { source: asciiGpu, entryPoint: "mainVertex" }, fragment: { source: asciiGpu, entryPoint: "mainFragment" } }),
    resources: { asciiUniforms: uniforms }, resolution: 1
  })
  let reveal = 0
  return {
    filter,
    sea: (value: number) => { uniforms.uniforms.uSea = seaChannels(value) },
    reveal: () => { reveal = 0.32 },
    frame(seconds: number, moving: boolean) {
      uniforms.uniforms.uTime += moving ? seconds : 0
      reveal = moving ? Math.max(0, reveal - seconds) : 0
      uniforms.uniforms.uReveal = reveal > 0 ? 1 : 0
    },
    destroy: () => filter.destroy()
  }
}
