// The world is drawn at one sample per big pixel, then ordered-dithered to fixed pastel ramps.
// Photos and text arrive from a second, full-resolution pass and are never dithered.
import * as THREE from "three";

const PALETTE = [
  "#2a2233",
  "#2f6b4f",
  "#63b06a",
  "#8ccb7a",
  "#b3dda6",
  "#d2eec7",
  "#ecf8e4",
  "#c4512a",
  "#f07b3f",
  "#ff9e5e",
  "#ffbd8a",
  "#ffdcbc",
  "#e9b23c",
  "#ffd95e",
  "#ffe998",
  "#fff5cc",
  "#e8809a",
  "#ffb0c0",
  "#ffd6de",
  "#4e79c7",
  "#8fc1f0",
  "#c3e0fa",
  "#a58bd8",
  "#cdb8f0",
  "#e8ddfb",
  "#fffdf6",
  "#e4dccb",
  "#8d869c",
];
const N = 32; // samples per channel in the lookup table

/** For every colour: the two palette colours to dither between, and how much of the second one to use. */
export function lut(): [THREE.DataTexture, THREE.DataTexture] {
  const P = PALETTE.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)),
    W = [0.9, 1.5, 0.7];
  const pairs: [a: number, b: number, d: number[], len: number][] = [];
  for (let a = 0; a < P.length; a++)
    for (let b = a; b < P.length; b++) {
      const d = P[b].map((v, i) => v - P[a][i]);
      pairs.push([a, b, d, d.reduce((s, v, i) => s + W[i] * v * v, 0)]);
    }
  const A = new Uint8Array(N * N * N * 4),
    B = new Uint8Array(N * N * N * 4);
  for (let bl = 0; bl < N; bl++)
    for (let gr = 0; gr < N; gr++)
      for (let r = 0; r < N; r++) {
        const c = [r / (N - 1), gr / (N - 1), bl / (N - 1)];
        let best = 1e9,
          ba = 0,
          bb = 0,
          bt = 0;
        for (const [a, b, d, len] of pairs) {
          const p = P[a];
          let t = len
            ? (W[0] * (c[0] - p[0]) * d[0] + W[1] * (c[1] - p[1]) * d[1] + W[2] * (c[2] - p[2]) * d[2]) / len
            : 0;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          let e = t * (1 - t) * len * 0.5;
          for (let i = 0; i < 3; i++) {
            const q = c[i] - p[i] - t * d[i];
            e += W[i] * q * q;
          }
          if (e < best) {
            best = e;
            ba = a;
            bb = b;
            bt = t;
          }
        }
        const lum = (i: number) => P[i][0] * 0.3 + P[i][1] * 0.59 + P[i][2] * 0.11;
        if (lum(ba) > lum(bb)) {
          [ba, bb] = [bb, ba];
          bt = 1 - bt;
        }
        const o = (bl * N * N + gr * N + r) * 4;
        for (let i = 0; i < 3; i++) {
          A[o + i] = P[ba][i] * 255;
          B[o + i] = P[bb][i] * 255;
        }
        A[o + 3] = bt * 255;
        B[o + 3] = 255;
      }
  const mk = (d: Uint8Array<ArrayBuffer>) => {
    const t = new THREE.DataTexture(d, N, N * N);
    t.needsUpdate = true;
    return t;
  };
  return [mk(A), mk(B)];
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
