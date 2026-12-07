/** The same glyph treatment on Pixi's WebGPU renderer. Bindings follow Pixi 8's filter contract. */
export const asciiGpu = `
struct GlobalFilterUniforms {
 uInputSize:vec4<f32>, uInputPixel:vec4<f32>, uInputClamp:vec4<f32>,
 uOutputFrame:vec4<f32>, uGlobalFrame:vec4<f32>, uOutputTexture:vec4<f32>
};
struct AsciiUniforms {uDark:f32,uCell:f32,uReveal:f32,uTime:f32,uSea:vec4<f32>};
@group(0) @binding(0) var<uniform> gfu:GlobalFilterUniforms;
@group(0) @binding(1) var uTexture:texture_2d<f32>;
@group(0) @binding(2) var uSampler:sampler;
@group(1) @binding(0) var<uniform> asciiUniforms:AsciiUniforms;
struct VSOutput {@builtin(position) position:vec4<f32>,@location(0) uv:vec2<f32>};
@vertex fn mainVertex(@location(0) aPosition:vec2<f32>)->VSOutput {
 var p=aPosition*gfu.uOutputFrame.zw+gfu.uOutputFrame.xy;
 p.x=p.x*(2.0/gfu.uOutputTexture.x)-1.0;
 p.y=p.y*(2.0*gfu.uOutputTexture.z/gfu.uOutputTexture.y)-gfu.uOutputTexture.z;
 return VSOutput(vec4<f32>(p,0.0,1.0),aPosition*(gfu.uOutputFrame.zw*gfu.uInputSize.zw));
}
fn glyphRow(g:u32,y:i32)->u32 {
 if(g==0u){return select(0u,4u,y==5);}
 if(g==1u){return select(0u,4u,y==2||y==5);}
 if(g==2u){return select(0u,31u,y==3);}
 if(g==3u){if(y==3){return 31u;}return select(0u,4u,y>0&&y<6);}
 if(g==4u){if(y==3){return 31u;}if(y==2||y==4){return 14u;}return select(0u,21u,y==1||y==5);}
 if(g==5u){return select(10u,31u,y==1||y==4);}
 if(g==6u){if(y==0||y==6){return 14u;}if(y==1){return 17u;}if(y==2||y==4){return 23u;}return select(16u,21u,y==3);}
 return 31u;
}
@fragment fn mainFragment(@location(0) textureCoord:vec2<f32>)->@location(0) vec4<f32> {
 let a=asciiUniforms;
 let cell=vec2<f32>(a.uCell,a.uCell*1.5);
 let p=textureCoord*gfu.uInputSize.xy;
 let grid=floor(p/cell);
 var uv=(grid+0.5)*cell*gfu.uInputSize.zw;
 let tear=step(0.94,fract(sin(grid.y*73.1+floor(a.uTime*13.0))*437.5))*a.uReveal;
 uv.x+=tear*cell.x*gfu.uInputSize.z*2.0;
 let sampled=textureSample(uTexture,uSampler,uv);
 let c=vec4<f32>(sampled.rgb/max(sampled.a,0.00001),sampled.a);
 let l=dot(c.rgb,vec3<f32>(0.2126,0.7152,0.0722));
 var density=clamp(mix(1.0-l,l,a.uDark)*1.35,0.0,0.999);
 if(distance(c.rgb,a.uSea.rgb)<0.025){density=0.0;}
 let at=vec2<i32>(floor(fract(p/cell)*vec2<f32>(6.0,9.0)));
 var pixel=0.0;
 if(at.x<5&&at.y>=1&&at.y<8){pixel=f32((glyphRow(u32(floor(density*8.0)),at.y-1) >> u32(4-at.x)) & 1u);}
 pixel*=smoothstep(0.025,0.11,density);
 let paper=mix(vec3<f32>(0.96,0.965,0.95),vec3<f32>(0.025,0.035,0.035),a.uDark);
 let ink=mix(mix(vec3<f32>(0.13),c.rgb*0.6,0.65),mix(vec3<f32>(0.91),min(vec3<f32>(1.0),c.rgb*1.2+0.1),0.5),a.uDark);
 let surface=textureSample(uTexture,uSampler,textureCoord);
 let material=surface.rgb/max(surface.a,0.00001);
 return vec4<f32>(mix(mix(paper,material,0.92),ink,pixel*0.42)*surface.a,surface.a);
}`
