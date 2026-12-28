// The world is drawn at one sample per big pixel, then ordered-dithered to fixed pastel ramps.
// Photos and text arrive from a second, full-resolution pass and are never dithered.
import * as THREE from "three";
import { fetchPacked } from "./packed";

export const COLORS = 32; // samples per channel in the lookup tables

/**
 * For every colour: the two palette colours to dither between, and how much of the second one to use. The palette is in
 * scripts/dither.ts, which writes the file.
 */
export async function fetchTables(signal: AbortSignal) {
  const data = await fetchPacked(new URL("./dither.bin", import.meta.url), signal);
  const size = COLORS ** 3 * 4;
  return [0, 1].map((i) => {
    const table = new THREE.DataTexture(new Uint8Array(data, i * size, size), COLORS, COLORS * COLORS);
    table.needsUpdate = true;
    return table;
  });
}
export const frag = `
uniform sampler2D scene, ink, la, lb; uniform float cell; varying vec2 vUv;
float b2(vec2 a){a=floor(a);return fract(a.x/2.+a.y*a.y*.75);}
float b4(vec2 a){return b2(a*.5)*.25+b2(a);}
vec3 toS(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy/cell);
  vec3 c=clamp(toS(texelFetch(scene,px,0).rgb),0.,1.);
  vec3 i=floor(c*31.+.5); vec2 q=vec2((i.r+.5)/32.,(i.b*32.+i.g+.5)/1024.);
  vec4 A=texture2D(la,q); vec3 B=texture2D(lb,q).rgb;
  vec3 o=A.a>b4(vec2(px))+.5/16.?B:A.rgb;
  vec4 k=texture2D(ink,vUv); o=mix(o,toS(k.rgb/max(k.a,.001)),k.a);
  gl_FragColor=vec4(o,1.);
}`;
