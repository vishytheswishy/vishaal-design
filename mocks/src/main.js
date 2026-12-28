import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import glyphs from "./letters.json";
import { lut, frag } from "./dither.js";
import * as P from "./papers.js";
import * as IMG from "./images.gen.js";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = s => document.querySelector(s);
const canvas = $("#c");
const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color("#ffdcb4");
const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .3;
const cam = new THREE.PerspectiveCamera(28, 1, .5, 200); // layer 0: the pixel world. layer 1: photos and type, full resolution.
const col = h => new THREE.Color(h);
const std = (h, o = {}) => new THREE.MeshPhysicalMaterial({ color: col(h), roughness: .5, ...o });
const solids = [], inks = [], photos = [], clear = { uDepth: { value: null }, uCell: { value: 8 }, uNF: { value: new THREE.Vector2(.5, 200) }, uSlack: { value: .01 } };
// Full-res things are hidden wherever the pixel world has something nearer, one big pixel at a time, so overlaps stay blocky.
const CUT = "uniform sampler2D uDepth;uniform float uCell,uSlack,uBias;uniform vec2 uNF;float ln(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}void cut(){float w=texelFetch(uDepth,ivec2(gl_FragCoord.xy/uCell),0).r;if(ln(gl_FragCoord.z)>ln(w)+uSlack+uBias)discard;}\n";
function photoMat(map, white) {
  const m = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, transparent: !!white }); m.userData.px = { value: 0 };
  m.onBeforeCompile = s => { Object.assign(s.uniforms, clear, { uBias: { value: .003 }, uPx: m.userData.px }); s.fragmentShader = CUT + "uniform float uPx;\n" + s.fragmentShader
    .replace("#include <shadowmap_pars_fragment>", "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>")
    .replace("#include <map_fragment>", "cut();vec2 pu=vMapUv;if(uPx>0.){vec2 n=vec2(uPx,uPx*1.3);pu=(floor(pu*n)+.5)/n;}vec4 tx=uPx>0.?textureLod(map,pu,3.):texture2D(map,pu);if(tx.a<.02)discard;")
    .replace("#include <opaque_fragment>", "gl_FragColor=vec4(tx.rgb*mix(vec3(.66,.64,.74),vec3(1.),getShadowMask()),tx.a);"); };
  return m;
}
function inkMat(map) { const m = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }); m.onBeforeCompile = s => { Object.assign(s.uniforms, clear, { uBias: { value: .014 } }); s.fragmentShader = CUT + s.fragmentShader.replace("#include <map_fragment>", "cut();\n#include <map_fragment>"); }; return m; }
const ghost = o => new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, ...o }); // casts the photo's shadow, draws nothing
const add = (m, parent = scene, cast = true) => { m.castShadow = cast; m.receiveShadow = true; parent.add(m); solids.push(m); return m; };
const rnd = (s => () => (s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9e3779b9 | 0, (s >>> 0) / 2 ** 32))(7);

/* ---------- fridge ---------- */
const BOT = -14.4, FLOOR = -15.3; // the fridge face is z = 0; the solid models come from room.py
const bumps = (() => { const n = 512, c = document.createElement("canvas"); c.width = c.height = n; const g = c.getContext("2d"); g.fillStyle = "#808080"; g.fillRect(0, 0, n, n);
  for (let i = 0; i < 5200; i++) { const x = rnd() * n, y = rnd() * n, r = 2 + rnd() * 4.5; for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) { if (x + dx < -9 || x + dx > n + 9 || y + dy < -9 || y + dy > n + 9) continue; const h = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r); h.addColorStop(0, "rgba(255,255,255,.5)"); h.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = h; g.fillRect(x + dx - r, y + dy - r, 2 * r, 2 * r); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; })();
const doorMat = std("#c2ebc6", { roughness: .42, bumpMap: bumps, bumpScale: .55, clearcoat: .25, clearcoatRoughness: .35 });
const grid = (n, draw) => { const c = document.createElement("canvas"); c.width = c.height = n; draw(c.getContext("2d"), n); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; };
const shade = v => "rgb(" + [v, v, v].map(x => x * 255 | 0) + ")";
const ribs = lo => grid(64, (g, n) => { for (let x = 0; x < n; x++) { g.fillStyle = shade(lo + (1 - lo) * Math.sin(x / n * Math.PI) ** .7); g.fillRect(x, 0, 1, n); } });
const cord = o => { const map = ribs(.74), bump = ribs(0); map.colorSpace = THREE.SRGBColorSpace; for (const t of [map, bump]) t.repeat.set(19, 1); return { map, bumpMap: bump, bumpScale: 2.2, roughness: .95, sheen: .5, sheenRoughness: .5, ...o }; };
const grain2 = grid(256, (g, n) => { for (let y = 0; y < n; y++) { g.fillStyle = shade(.86 + .14 * Math.sin(y * .22 + Math.sin(y * .07) * 3) ** 2); g.fillRect(0, y, n, 1); } }); grain2.colorSpace = THREE.SRGBColorSpace;
const planks = grid(512, (g, n) => { const tone = ["#fff", "#f3ece6", "#faf4ee", "#ece2da"]; for (let r = 0; r < 4; r++) { for (let k = 0; k < 2; k++) { g.fillStyle = tone[(r * 3 + k * 2 + (r > 1)) % 4]; g.fillRect((k * 256 + r * 148) % 512, r * 128, 256, 128); g.fillRect((k * 256 + r * 148) % 512 - 512, r * 128, 256, 128); g.fillStyle = "#c9a593"; g.fillRect((k * 256 + r * 148) % 512, r * 128, 3, 128); } g.fillStyle = "#c9a593"; g.fillRect(0, r * 128, n, 9); } }); planks.colorSpace = THREE.SRGBColorSpace;
const checks = grid(256, (g, n) => { g.fillStyle = "#fff1c9"; g.fillRect(0, 0, n, n); g.fillStyle = "#9fd08f"; for (const [a, b] of [[0, 0], [1, 1]]) { g.beginPath(); for (let k = 0; k <= 32; k++) g.lineTo(a * 128 + 9 * Math.sin(k / 32 * Math.PI * 2), b * 128 + k * 4); for (let k = 32; k >= 0; k--) g.lineTo(a * 128 + 128 + 9 * Math.sin(k / 32 * Math.PI * 2), b * 128 + k * 4); g.fill(); } }); checks.colorSpace = THREE.SRGBColorSpace;
// material, and the colour its corners fall towards
const ROOM = {
  door: [doorMat, "#5f9c86"], shell: [std("#b7e2b4", { roughness: .5 }), "#4f8f78"], rubber: [std("#5d8a78", { roughness: .9 }), "#2a2233"], chrome: [std("#eef1f6", { metalness: .85, roughness: .2, envMapIntensity: 2.6 }), "#8d869c"], dark: [std("#3b3247", { roughness: .45 }), "#2a2233"],
  cloth: [std("#ff9a5c", cord({ sheenColor: col("#ffd9bd") })), "#a8431f"], clothTrim: [std("#f2793a", { roughness: .8 }), "#8f3a1c"], base: [std("#e0773c", { roughness: .9 }), "#6d2f22"], sage: [std("#8ccb7a", cord({ sheenColor: col("#ecf8e4") })), "#3f7a55"], butterCloth: [std("#ffdf75", cord({ sheenColor: col("#fff5cc") })), "#b9832c"], pinkCloth: [std("#ffb0c0", cord({ sheenColor: col("#ffd6de") })), "#b3566f"],
  sageTrim: "sage", butterClothTrim: "butterCloth", pinkClothTrim: "pinkCloth", pouf: [std("#8fc1f0", { roughness: .9 }), "#3f62ad"], wood: [std("#c98a55", { roughness: .6 }), "#6d3b22"], oak: [std("#eebb83", { roughness: .6, map: grain2 }), "#94552e"], oakDark: [std("#a8683c", { roughness: .8 }), "#4a2a26"], leaf: [std("#63b06a", { roughness: .5, side: THREE.DoubleSide }), "#1f5a44"],
  orange: [std("#ff9450", { roughness: .4 }), "#a8431f"], orangeHard: [std("#ff9a3d", { roughness: .5 }), "#b0501f"], butter: [std("#ffe07a", { roughness: .35, clearcoat: .5 }), "#c08a2c"], pink: [std("#ffb0c0", { roughness: .4, clearcoat: .4 }), "#b3566f"], sageHard: [std("#8ccb7a", { roughness: .5 }), "#2f6b4f"], lilac: [std("#cdb8f0", { roughness: .5 }), "#7a62b0"], sky: [std("#8fc1f0", { roughness: .4 }), "#3a58ad"], cream: [std("#fff3dc", { roughness: .5 }), "#b59a86"], paper: [std("#fffdf6", { roughness: .9 }), "#c9b9a5"],
  plush: [std("#fff0d4", { roughness: 1, sheen: .6, sheenColor: col("#ffffff") }), "#c08f6a"], plushTrim: [std("#ff9e5e", { roughness: .9 }), "#a8431f"], rope: [std("#e9bd84", { roughness: 1 }), "#8a5530"],
  shade: [std("#ffe9b0", { roughness: 1, side: THREE.DoubleSide, emissive: col("#ffb54a"), emissiveIntensity: .55 }), "#ffcf7a"], rug: [std("#ffffff", { roughness: 1, map: checks }), "#7a6d8a"], floor: [std("#f0c196", { roughness: 1, map: planks }), "#8a4f45"], wall: [std("#ffd3a6", { roughness: 1 }), "#c4784f"], skirt: [std("#fff0da", { roughness: .7 }), "#c99a78"],
};
async function furnish(src) {
  const bin = Uint8Array.from(atob(src), c => c.charCodeAt(0)), buf = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("deflate"))).arrayBuffer();
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  for (const [name, h] of Object.entries(head)) {
    let [mat, dark] = typeof ROOM[name] === "string" ? ROOM[ROOM[name]] : ROOM[name]; const g = new THREE.BufferGeometry(), q = new Uint16Array(buf, base + h.p, h.n * 4), a = new Uint8Array(buf, base + h.ao, h.n), P3 = new Float32Array(h.n * 3), C3 = new Float32Array(h.n * 3), U = new Float32Array(h.n * 2), d = col(dark), c = mat.color;
    const deep = name === "rug" || mat.map === grain2 ? [d.r, d.g, d.b] : [d.r / c.r, d.g / c.g, d.b / c.b].map(v => Math.min(1, v));
    for (let i = 0; i < h.n; i++) { for (let k = 0; k < 3; k++) { P3[i * 3 + k] = h.lo[k] + q[i * 4 + k] / 65535 * (h.hi[k] - h.lo[k]); const s = Math.min(1, a[i] / 255 * 1.3) ** 1.1; C3[i * 3 + k] = deep[k] + (1 - deep[k]) * s; } }
    if (h.uv >= 0) { const u = new Uint16Array(buf, base + h.uv, h.n * 2); for (let i = 0; i < h.n * 2; i++) U[i] = h.ul[i % 2] + u[i] / 65535 * (h.uh[i % 2] - h.ul[i % 2]); }
    else for (let i = 0; i < h.n; i++) { const [x, y, z] = P3.subarray(i * 3); if (name === "door") U.set([x / 2.1, y / 2.1], i * 2); else if (name === "rug") U.set([x / 5.6, z / 5.6], i * 2); else if (name === "floor") U.set([x / 34, z / 7.6], i * 2); else U.set([x / 9, (y + z) / 5], i * 2); }
    g.setAttribute("position", new THREE.BufferAttribute(P3, 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(buf, base + h.nm, h.n * 4).filter((_, i) => i % 4 < 3), 3, true)); g.setAttribute("color", new THREE.BufferAttribute(C3, 3)); g.setAttribute("uv", new THREE.BufferAttribute(U, 2));
    g.setIndex(new THREE.BufferAttribute(new (h.wide ? Uint32Array : Uint16Array)(buf, base + h.ix, h.i), 1)); mat.vertexColors = true;
    const m = new THREE.Mesh(g, mat); m.castShadow = !["floor", "wall", "shade"].includes(name); m.receiveShadow = true; scene.add(m);
  }
}

// plain wall and floor past the edge of the modelled room
for (const [name, x, y, z] of [["wall", 0, 60, -8.66], ["floor", 0, FLOOR - .06, 60]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(400, name === "wall" ? 200 : 160), ROOM[name][0].clone()); if (name === "floor") { m.rotation.x = -Math.PI / 2; const u = m.geometry.attributes.uv, p = m.geometry.attributes.position; for (let i = 0; i < 4; i++) u.setXY(i, p.getX(i) / 34, (z - p.getY(i)) / 7.6); } m.position.set(x, y, z); m.receiveShadow = true; scene.add(m); }

/* ---------- light ---------- */
const sun = new THREE.DirectionalLight("#fff9f0", 1.75); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 5; sun.shadow.bias = -.0004; sun.shadow.normalBias = .01; scene.add(sun, sun.target);
scene.add(new THREE.HemisphereLight("#fff8f0", "#ffe0c8", .95));

for (const l of scene.children) if (l.isLight) l.layers.enable(1);

/* ---------- things on it ---------- */
const load = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => console.error("image failed"); i.src = src; });
const drops = []; // {o, home, shot, order, t}
function sheetGeo(w, h, curl, seed) {
  const g = new THREE.PlaneGeometry(w, h, 20, 24), p = g.attributes.position; const a = (seed % 3 - 1) * .5;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i) / w, y = p.getY(i) / h; const d = Math.max(0, .32 - y); p.setZ(i, curl * d * d * (1 + a * x * 1.6) + curl * .22 * Math.max(0, Math.abs(x) - .3) ** 2 * 4); }
  g.computeVertexNormals(); return g;
}
function place(o, x, y, z, rot, shot, order, k) { if (o.userData.frame || z > .1) z = z * 1.9 + (o.userData.frame ? 0 : .06); // frames are deep, so stacks need room
  if (k) o.scale.setScalar(k); o.position.set(x, y, z); o.rotation.z = rot * Math.PI / 180; scene.add(o); if (shot != null) drops.push({ o, z, rot: o.rotation.z, shot, order, on: false, t: 0, sharp: 0, dir: rnd() - .5 }); return o; }
const FRAMES = ["#8fc1f0", "#ffd95e", "#8ccb7a", "#ffb0c0", "#ff9e5e", "#cdb8f0"]; let framed = 0;
// A photo behind a cream mat, in a moulded frame. The photo stays sharp; the frame belongs to the pixel world.
function print(img, h, { name } = {}) {
  h *= .85; const mat = .05, w = h * img.width / img.height, W = w + mat * 2, H = h + mat * 2 + (name ? .25 : 0), k = img.height / h, c = document.createElement("canvas"); c.width = W * k; c.height = H * k;
  const g = c.getContext("2d"); g.fillStyle = "#fffdf6"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, mat * k, mat * k, w * k, h * k); if (name) P.label(g, name, c.width / 2, (h + mat + .22) * k, .22 * k);
  const grp = clearMesh(c, sheetGeo(W, H, 0, 1)), wood = std(FRAMES[framed++ % FRAMES.length], { roughness: .45, clearcoat: .3 }), b = .115, d = .12; grp.children.forEach(m => m.position.z = .035);
  const bar = (x, y, w, h) => { const m = add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, .035), wood), grp); m.position.set(x, y, d / 2); };
  for (const s of [-1, 1]) { bar(0, s * (H / 2 + b * .32), W + b * 1.64, b); bar(s * (W / 2 + b * .32), 0, b, H + b * .2); } grp.userData.frame = true; return grp;
}
function clearMesh(c, geo, cutout) {
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; const grp = new THREE.Group(), m = new THREE.Mesh(geo, photoMat(t, cutout)); m.layers.set(1); m.receiveShadow = true; grp.add(m); photos.push(m);
  const s = add(new THREE.Mesh(geo, ghost(cutout ? { map: t, alphaTest: .5 } : {})), grp); s.receiveShadow = false; grp.userData.px = m.material.userData.px; return grp;
}
function paper(d, color, { curl = .14, rough = .95 } = {}) {
  const grp = new THREE.Group(), geo = sheetGeo(d.w, d.h, curl, d.w * 100 | 0);
  add(new THREE.Mesh(geo, std(color, { roughness: rough, side: THREE.DoubleSide })), grp);
  const t = new THREE.CanvasTexture(d.canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.Mesh(geo, inkMat(t)); m.layers.set(1); m.userData.hot = d.hot; grp.add(m); inks.push(m); return grp;
}
const dome = (h, r = .115) => { const g = new THREE.Group(); const s = add(new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), std(h, { roughness: .08, clearcoat: 1, clearcoatRoughness: .04 })), g); s.rotation.x = Math.PI / 2; s.scale.y = .62; const b = add(new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.16, .05, 48), std(h, { roughness: .2 })), g); b.rotation.x = Math.PI / 2; b.position.z = .02; return g; };
function clip(h) { const g = new THREE.Group(), m = std(h, { roughness: .2, clearcoat: 1 }); const b = add(new THREE.Mesh(new RoundedBoxGeometry(1, .26, .16, 5, .07), m), g); const s = new THREE.Shape(); s.moveTo(-.36, 0); s.quadraticCurveTo(-.3, .42, 0, .42); s.quadraticCurveTo(.3, .42, .36, 0); const t = add(new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: .05, bevelSize: .03, bevelThickness: .03, bevelSegments: 4 }), m), g); t.position.set(0, .1, .03); t.rotation.x = .25; b.position.z = .06; return g; }
function sofa() { const g = new THREE.Group(), m = std("#ff9450", { roughness: .35, clearcoat: .6 }); const bx = (w, h, d, x, y, z, r = .07) => { const b = add(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 6, r), m), g); b.position.set(x, y, z); };
  bx(1.5, .26, .2, 0, -.17, .1); for (const i of [-1, 0, 1]) { bx(.4, .34, .14, i * .41, .14, .08); bx(.4, .16, .26, i * .41, -.06, .16, .06); } for (const s of [-1, 1]) bx(.2, .42, .28, s * .72, -.08, .13, .08); return g; }
// A calico koi seen from above: a swept body with painted patches, and pleated fins.
function koi() {
  const g = new THREE.Group(), C = h => col(h), cream = C("#fff6e2"), orange = C("#ff8a45"), deep = C("#ef6a2c"), ink = C("#3d3350"), pink = C("#ffc2b0");
  const mesh = (pos, colr, idx) => { const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute("color", new THREE.Float32BufferAttribute(colr, 3)); b.setIndex(idx); b.computeVertexNormals(); return add(new THREE.Mesh(b, std("#fff", { vertexColors: true, roughness: .32, clearcoat: .7, clearcoatRoughness: .2, side: THREE.DoubleSide })), g); };
  const spine = t => [-.6 + t * .98, .085 * Math.sin(t * 5.4 - .5)], dir = t => { const [a, b] = spine(t - .01), [c, d] = spine(t + .01), l = Math.hypot(c - a, d - b); return [(c - a) / l, (d - b) / l]; };
  const girth = t => .172 * Math.sqrt(Math.min(1, t / .16) * (2 - Math.min(1, t / .16))) * (1 - .8 * Math.max(0, (t - .3) / .7) ** 1.35);
  // patches: centre along the body, centre across it, half length, half width
  const PATCH = [[.1, .1, .1, .75], [.36, -.35, .12, .62], [.42, .3, .07, .5], [.66, .35, .11, .75], [.9, -.1, .07, 1]], SPOT = [[.25, .62, .035, .26], [.5, -.62, .04, .28], [.55, .12, .028, .2], [.79, -.4, .03, .3]];
  const hit = (list, t, u) => list.some(([a, b, c, d]) => ((t - a) / c) ** 2 + ((u - b) / d) ** 2 < 1 + .22 * Math.sin(t * 60 + u * 7));
  const N = 110, M = 40, P3 = [], K3 = [], I = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= M; j++) {
    const t = i / N, q = j / M * Math.PI * 2, r = girth(t), [x, y] = spine(t), [dx, dy] = dir(t), u = Math.cos(q), v = Math.sin(q); P3.push(x - dy * u * r, y + dx * u * r, .13 + v * r * .82);
    const c = (hit(SPOT, t, u) ? ink : hit(PATCH, t, u) ? orange : cream).clone(); if (t > .2 && Math.abs(Math.sin(t * 62 + u * 5) * Math.sin(t * 62 - u * 5)) < .1) c.multiplyScalar(.86); if (t > .185 && t < .2 && Math.abs(u) > .3) c.multiplyScalar(.72); K3.push(c.r, c.g, c.b);
    if (i < N && j < M) { const a = i * (M + 1) + j; I.push(a, a + 1, a + M + 1, a + 1, a + M + 2, a + M + 1); }
  }
  mesh(P3, K3, I);
  // a fan of soft rays from `t` on the body: side, length, first and last angle, colour at the root
  const fin = (t, side, len, a0, a1, rays, root, z = .09, lift = .05) => {
    const p = [], k = [], ix = [], A = rays * 6, B = 14, [x, y] = spine(t), [dx, dy] = dir(t), r = girth(t) * .72 * side, ox = x - dy * r, oy = y + dx * r, base = Math.atan2(dy, dx);
    for (let i = 0; i <= A; i++) for (let j = 0; j <= B; j++) { const s = i / A, d = j / B, w = Math.cos(s * rays * Math.PI * 2), a = base + side * (a0 + (a1 - a0) * s + .16 * d * d), l = len * (.72 + .28 * Math.sin(Math.PI * (s * .8 + .12))) * (1 + .035 * w); p.push(ox + Math.cos(a) * l * d, oy + Math.sin(a) * l * d, z + lift * Math.sin(d * 2.4) + .014 * w * d); const c = root.clone().lerp(cream, Math.min(1, d * 1.15)); if (w < -.35 && d > .2) c.lerp(pink, .8); k.push(c.r, c.g, c.b); if (i < A && j < B) { const q = i * (B + 1) + j; ix.push(q, q + 1, q + B + 1, q + 1, q + B + 2, q + B + 1); } }
    mesh(p, k, ix);
  };
  for (const s of [1, -1]) { fin(.27, s, .34, .35, 1.5, 7, orange); fin(.6, s, .2, .25, 1.1, 5, orange); }
  fin(.985, 1, .44, -.12, .62, 6, deep, .1, .06); fin(.985, -1, .36, -.12, .7, 6, deep, .12, .04);
  { const p = [], k = [], ix = []; for (let i = 0; i <= 30; i++) { const t = .34 + i / 30 * .36, [x, y] = spine(t), [dx, dy] = dir(t), h = .085 * Math.sin(Math.PI * (i / 30) ** .7), top = .13 + girth(t) * .8; for (const [e, zz, c] of [[0, -.01, orange], [h, .05, pink]]) { p.push(x - dy * e + dx * e * .5, y + dx * e + dy * e * .5, top + zz); k.push(c.r, c.g, c.b); } if (i < 30) { const q = i * 2; ix.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } } mesh(p, k, ix); }
  const ball = (h, r, x, y, z) => { const e = add(new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), std(h, { roughness: .15 })), g); e.position.set(x, y, z); };
  for (const s of [1, -1]) { const t = .1, [x, y] = spine(t), [dx, dy] = dir(t), r = girth(t) * .8 * s; ball("#fffdf6", .036, x - dy * r, y + dx * r, .2); ball("#2a2233", .026, x - dy * r - .008, y + dx * r + .008 * s, .225); }
  return g;
}
// Charlie as a pixel magnet, one block per pixel
const CAT = ["KK.......KK", "KPK.....KPK", "KPKKKKKKKPK", "KKKKKWKKKKK", "KKYKKWKKYKK", "KKYKWWWKYKK", "KKKWWPWWKKK", ".KWWWKWWWK.", "..WWWWWWW.."];
function kitty(size = .5) {
  const g = new THREE.Group(), s = size / 11, by = {}; CAT.forEach((r, y) => [...r].forEach((c, x) => { if (c === ".") return; const d = c === "K" ? .16 : c === "W" ? .19 : .21, b = new THREE.BoxGeometry(s, s, d); b.translate((x - 5) * s, (4 - y) * s, d / 2); (by[c] ??= []).push(b); }));
  for (const c in by) add(new THREE.Mesh(mergeGeometries(by[c]), std({ K: "#2a2233", W: "#fffdf6", P: "#ffb0c0", Y: "#ffd95e" }[c], { roughness: .4 })), g); return g;
}
function letter(ch, h, size) {
  const G = glyphs[ch], sp = new THREE.ShapePath(), s = size / 70; for (const c of G.cmds) { const x = v => (v - G.x - G.w / 2) * s, y = v => -(v - G.y - G.h / 2) * s; if (c.type === "M") sp.moveTo(x(c.x), y(c.y)); else if (c.type === "L") sp.lineTo(x(c.x), y(c.y)); else if (c.type === "Q") sp.quadraticCurveTo(x(c.x1), y(c.y1), x(c.x), y(c.y)); else if (c.type === "C") sp.bezierCurveTo(x(c.x1), y(c.y1), x(c.x2), y(c.y2), x(c.x), y(c.y)); }
  const shapes = sp.toShapes(true); const area = shapes.length ? shapes : sp.toShapes(false);
  const g = new THREE.ExtrudeGeometry(area, { depth: .2, bevelEnabled: true, bevelSize: .012, bevelThickness: .03, bevelSegments: 1 }); const grp = new THREE.Group(); const m = add(new THREE.Mesh(g, std(h, { roughness: .4, clearcoat: .35, clearcoatRoughness: .3 })), grp); m.position.z = .06; return grp;
}
// A cut-out photo with a stepped, pixel-shaped white border.
function sticker(img, h, cell = .034) {
  const k = img.height / h, w = img.width / k, pad = 3, nx = Math.ceil(w / cell) + pad * 2, ny = Math.ceil(h / cell) + pad * 2, s = document.createElement("canvas"); s.width = nx; s.height = ny; const q = s.getContext("2d", { willReadFrequently: true }); q.imageSmoothingQuality = "high"; q.drawImage(img, pad, pad, w / cell, h / cell);
  const a = q.getImageData(0, 0, nx, ny).data, on = (x, y) => x >= 0 && y >= 0 && x < nx && y < ny && a[(y * nx + x) * 4 + 3] > 40, c = document.createElement("canvas"), z = cell * k; c.width = nx * z; c.height = ny * z; const g = c.getContext("2d"); g.fillStyle = "#fffdf6";
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { let f = false; for (let j = -1; j < 2 && !f; j++) for (let i = -1; i < 2; i++) if (on(x + i, y + j)) { f = true; break; } if (f) g.fillRect(Math.floor(x * z), Math.floor(y * z), Math.ceil(z) + 1, Math.ceil(z) + 1); }
  g.drawImage(img, pad * z, pad * z); return clearMesh(c, sheetGeo(nx * cell, ny * cell, .1, 1), true);
}

/* ---------- shots: camera framings, in fridge units ---------- */
const CH = [["Start", "Vishaal Yalamanchali"], ["Background", "Four majors"], ["Work", "Work"], ["Projects", "Projects"], ["Reading", "Reading and writing"], ["Outside work", "Outside work"], ["Contact", "Contact"], ["Room", "The room"], ["Mixes", "Mixes"]];
const C = [[0, .1], [-2.35, -4.35], [2.05, -5.0], [-2.3, -7.75], [2.05, -8.5], [-2.35, -11.1], [1.75, -12.0], [0, -5], [69.7, -3.9]];
// each: chapter, desktop rect [dx,dy,w,h], phone rect(s), yaw, roll
const S = [
  { ch: 0, d: [0, .1, 7.3, 4.65], m: [[0, -1.25, 3.7, 6]], yaw: .1, roll: -.02 },
  { ch: 1, d: [0, 0, 4.2, 2.7], m: [[-.85, 0, 2.05, 3], [1.14, -.02, 1.72, 2.6]], yaw: -.16, roll: .035 },
  { ch: 2, d: [.06, .04, 4.3, 2.95], m: [[.86, .1, 2.15, 3.2], [-1.2, -.02, 1.6, 2.9]], yaw: .15, roll: -.03 },
  { ch: 3, d: [0, -.02, 4.2, 2.8], m: [[-.85, 0, 2.05, 3], [1.14, 0, 1.72, 2.8]], yaw: -.13, roll: -.03 },
  { ch: 4, d: [0, 0, 4.0, 2.65], m: [[.75, 0, 2.05, 3], [-1.03, 0, 1.75, 2.9]], yaw: .16, roll: .03 },
  { ch: 5, d: [0, 0, 4.1, 2.75], m: [[-.85, 0, 2.05, 3], [1.06, 0, 1.7, 2.9]], yaw: -.15, roll: .025 },
  { ch: 6, d: [.12, 0, 4.4, 2.9], m: [[.08, 0, 3.75, 4]], yaw: .08, roll: -.015 },
  // the room: pull back, then walk along it sideways
  { ch: 7, d: [0, 0, 30, 29], m: [[0, 0, 11, 29]], yaw: 0, roll: 0, wide: true, lift: .07 },
  { ch: 7, d: [70, 0, 30, 29], m: [[72, 0, 11, 29]], yaw: 0, roll: 0, wide: true, lift: .07, pan: true },
  { ch: 8, d: [0, 0, 20, 16.4], m: [[0, 0, 13.8, 20]], yaw: 0, roll: 0, wide: true, lift: .02 },
];
let shots = [], total = 1;
const heroes = []; // the first screen has its own phone arrangement
const counts = [0, 0, 0, 0, 0, 0, 0, 0, 0];
function layoutShots() {
  const phone = innerWidth / innerHeight < .85; heroes.forEach(({ o, d, m }) => { const [x, y, k = 1] = phone ? m : d; o.position.x = x; o.position.y = y; o.scale.setScalar(k); }); shots = []; let y = 0;
  S.forEach((s, i) => { const list = phone ? s.m : [s.d]; list.forEach((r, j) => {
    const n = s.wide ? 0 : j === 0 ? counts[s.ch] : 0; const travel = i + j === 0 ? 0 : s.pan ? 72 / (phone ? 13 : 20) : s.wide ? 1.1 : j ? .5 : .75, hold = s.wide ? .25 : i === 0 ? .35 : j ? .55 : .35 + n * .3 + (s.ch === 6 ? .9 : 0);
    const [cx, cy] = C[s.ch]; shots.push({ ch: s.ch, wide: s.wide, x: cx + r[0], y: cy + r[1], w: r[2], h: r[3], yaw: s.yaw * (phone ? .6 : 1), roll: s.roll, lift: s.lift ?? -.05, a: y + travel, b: y + travel + hold, n, pan: s.pan, first: j === 0 && !s.pan }); y += travel + hold; }); });
  total = y; $("#track").style.height = (total + 1) * 100 + "vh";
}

/* ---------- post ---------- */
const [la, lb] = lut(); let rt, rtInk, postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), grain = +(new URLSearchParams(location.search).get("grain") || 2), dpr = 1;
const pmat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL1, uniforms: { scene: { value: null }, ink: { value: null }, la: { value: la }, lb: { value: lb }, cell: clear.uCell }, vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: frag, depthTest: false });
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), pmat); quad.frustumCulled = false; postScene.add(quad);
let cols = 1, rows = 1;
function size() {
  dpr = Math.min(devicePixelRatio || 1, 2); R.setPixelRatio(dpr); R.setSize(innerWidth, innerHeight, false); const w = R.domElement.width, h = R.domElement.height;
  rtInk?.dispose(); rtInk = new THREE.WebGLRenderTarget(w, h, { samples: 4, type: THREE.HalfFloatType }); pmat.uniforms.ink.value = rtInk.texture; cam.aspect = w / h; cam.updateProjectionMatrix(); setGrain(grain); layoutShots(); snap = true; dirty = true;
}
function setGrain(g) {
  grain = g; const cell = clear.uCell.value = Math.max(2, Math.round([1, 2, 3, 5][g] * dpr)); cols = Math.ceil(R.domElement.width / cell); rows = Math.ceil(R.domElement.height / cell); rt?.depthTexture?.dispose(); rt?.dispose();
  rt = new THREE.WebGLRenderTarget(cols, rows, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: new THREE.DepthTexture(cols, rows, THREE.FloatType) }); pmat.uniforms.scene.value = rt.texture; clear.uDepth.value = rt.depthTexture;
  document.querySelectorAll("[data-g]").forEach(b => b.setAttribute("aria-pressed", +b.dataset.g === g)); dirty = true;
}

/* ---------- frame ---------- */
let dirty = true, snap = true, cur = null, last = 0, bootT = 0; const ease = t => t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
function target() {
  const s = scrollY / innerHeight; let i = shots.findIndex(q => s < q.b); if (i < 0) i = shots.length - 1; const q = shots[i], p = shots[i - 1]; const pose = o => ({ x: o.x, y: o.y, d: Math.max(o.h, o.w / cam.aspect) / 2 / Math.tan(cam.fov * Math.PI / 360), yaw: o.yaw, roll: o.roll, lift: o.lift });
  const to = pose(q); let out = to, k = 1; if (p && s < q.a) { k = (s - p.b) / (q.a - p.b); if (!q.pan) k = ease(k); const a = pose(p); out = {}; for (const n in to) out[n] = a[n] + (to[n] - a[n]) * k; if (!q.wide) out.d *= 1 + Math.sin(k * Math.PI) * .16; }
  else out = { ...to, d: to.d * (1 - .035 * Math.min(1, (s - q.a) / (q.b - q.a))) };
  return { ...out, s, i };
}
function chapterProgress(s) { return S.map((_, c) => { const q = shots.find(o => o.first && o.ch === c); return q ? (s - q.a + .22) / .3 : -1; }); }
let boardN = -1, boardMesh;
function tick(now) {
  requestAnimationFrame(tick); const dt = Math.min(.05, (now - last) / 1000); last = now; const t = target(); const cp = chapterProgress(t.s);
  const at = window.__all;
  for (const d of drops) { const on = at || (d.shot === 0 ? now - bootT > 250 + d.order * 90 : cp[d.shot] >= d.order); if (on !== d.on) { d.on = on; } const goal = d.on ? 1 : 0; if (d.t !== goal) { d.t = still || at ? goal : THREE.MathUtils.clamp(d.t + (goal ? dt / .2 : -dt / .13), 0, 1); dirty = true; }
    const px = d.o.userData.px; if (px) { if (d.t >= 1 && d.sharp < 1) { d.sharp = still || at ? 1 : Math.min(1, d.sharp + dt / .42); dirty = true; } if (d.t < 1) d.sharp = 0; px.value = d.sharp >= 1 ? 0 : [10, 18, 34, 64][Math.floor(d.sharp * 4)]; }
    const e = 1 - (1 - d.t) ** 3, w = Math.sin(d.t * Math.PI) * (1 - d.t); d.o.visible = d.t > .02; d.o.position.z = d.z + (1 - e) * 1.5; d.o.rotation.z = d.rot + (1 - e) * d.dir * .9; d.o.rotation.x = -(1 - e) * .7 + w * .2; }
  const n = at ? 7 : THREE.MathUtils.clamp(Math.floor((cp[6] - counts[6] + .6) * 2.6), 0, 7); if (n !== boardN) { boardN = n; const b = P.board(n); boardMesh.material.map.image = b.canvas; boardMesh.material.map.needsUpdate = true; boardMesh.userData.hot = b.hot; dirty = true; }
  if (!cur || snap || still) { cur = t; snap = false; dirty = true; } else { const k = 1 - Math.exp(-dt * 11); let mv = 0; for (const q of ["x", "y", "d", "yaw", "roll", "lift"]) { const v = (t[q] - cur[q]) * k; cur[q] += v; mv += Math.abs(v); } if (mv > 1e-5) dirty = true; }
  const ch = shots[t.i].ch; if (nav.dataset.ch !== "" + ch) { nav.dataset.ch = ch;[...nav.children].forEach((a, i) => i === ch ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")); const a = nav.children[ch]; nav.scrollTo({ left: a.offsetLeft - 40, behavior: still ? "auto" : "smooth" }); }
  if (!dirty) return; dirty = false;
  cam.position.set(cur.x + Math.sin(cur.yaw) * cur.d, cur.y + cur.d * cur.lift, Math.cos(cur.yaw) * cur.d); cam.up.set(Math.sin(cur.roll), Math.cos(cur.roll), 0); cam.lookAt(cur.x, cur.y, 0);
  const far = Math.max(3.4, cur.d * .42); sun.target.position.set(cur.x, cur.y, 0); { const k = Math.max(1, far / 12); sun.position.set(cur.x - 5 * k, cur.y + 8 * k, 12 * k); } Object.assign(sun.shadow.camera, { left: -far * 1.5, right: far * 1.5, top: far * 1.2, bottom: -far * 1.2, near: .5, far: 60 + far }); sun.shadow.camera.updateProjectionMatrix();
  const W = R.domElement.width, H = R.domElement.height, cell = clear.uCell.value; clear.uSlack.value = cur.d * 2 * Math.tan(cam.fov * Math.PI / 360) / rows * .3;
  cam.setViewOffset(W, H, 0, H - rows * cell, cols * cell, rows * cell); cam.layers.set(0); R.shadowMap.autoUpdate = true; R.setRenderTarget(rt); R.render(scene, cam);
  cam.clearViewOffset(); cam.layers.set(1); const bg = scene.background; scene.background = null; R.shadowMap.autoUpdate = false; R.setClearColor(0, 0); R.setRenderTarget(rtInk); R.clear(); R.render(scene, cam); scene.background = bg; cam.layers.set(0);
  R.setRenderTarget(null); R.render(postScene, postCam);
}

/* ---------- build ---------- */
const nav = $("#nav");
async function main() {
  await Promise.all(['700 10px "Pixelify"', '10px "Geist Pixel"'].map(f => document.fonts.load(f)));
  const im = {}; await Promise.all(Object.entries(IMG).filter(([k]) => k !== "room").map(async ([k, v]) => im[k] = await load(v)));
  const at = (c, x, y) => [C[c][0] + x, C[c][1] + y], L = (c, n) => { counts[c] = n; };
  const hero = (o, z, rot, order, d, m) => { place(o, d[0], d[1], z, rot, 0, order); heroes.push({ o, d, m }); };
  // Start
  const LC = ["#ff8a4d", "#6fc064", "#ff8fb0", "#ffd149", "#7fb8f0", "#ff8a4d", "#6fc064"], LY = [0, .05, -.03, .04, -.04, .03, 0], LR = [-4, 3, -3, 2, -3, 4, 5], sz = 1.02, word = [..."VISHAAL"];
  const row = (from, to) => { const w = word.slice(from, to).map(c => glyphs[c].w * sz / 70), full = w.reduce((a, b) => a + b + .2, -.2); let x = -full / 2; return w.map(v => (x += v + .2) - .2 - v / 2); };
  const one = row(0, 7), two = [...row(0, 4), ...row(4, 7)];
  word.forEach((c, i) => hero(letter(c, LC[i], sz), 0, LR[i], i, [one[i], .36 + LY[i]], [two[i], (i < 4 ? .62 : -.55) + LY[i]]));
  hero(sticker(im.jsit, 1.42), .12, 0, 8, [.35, 1.49], [.1, 1.66, .86]);
  hero(paper(P.hello(), "#ffe998"), .02, -2, 7, [.05, -1.12], [-.05, -1.56]); hero(dome("#ff8a4d"), .06, 0, 9, [1.0, -.76], [.88, -1.2]);
  hero(print(im.booth, 1.45), .02, 6, 9, [-2.1, -1.1], [-.8, -2.62, .8]); hero(dome("#6fc064"), .11, 0, 9, [-2.17, -.42], [-.83, -2.08]);
  hero(print(im.chair, 1.36), .03, -5, 10, [2.15, -1.14], [.85, -2.68, .82]); hero(sofa(), .11, -5, 11, [2.2, -.5, .66], [.88, -2.2, .54]);
  // The long way
  place(paper(P.path(), "#fffdf6"), ...at(1, 1.12, 0), .02, 2, 1, 0); place(dome("#ffd149"), ...at(1, 1.78, 1.02), .06, 0, 1, 0);
  place(print(im.torii, 1.8), ...at(1, -1.5, .3), .02, -9, 1, 1); place(print(im.window, 1.75), ...at(1, -.5, .22), .07, 9, 1, 2); place(print(im.basket, 1.7), ...at(1, -1.42, -.38), .13, 7, 1, 3); place(print(im.lake, 1.8), ...at(1, -.78, -.12), .2, -3, 1, 4); place(clip("#ff8a4d"), ...at(1, -.76, .78), .24, -3, 1, 1); L(1, 5);
  // Work: the receipt, a note about Pedestal, and what the job looks like now
  place(paper(P.receipt(Object.fromEntries(Object.entries(im).filter(([k]) => k.startsWith("logo_")).map(([k, v]) => [k.slice(5), v]))), "#fffdf6", { curl: .2 }), ...at(2, -1.2, -.02), .02, -1.5, 2, 0, .92); place(dome("#ff9fb3"), ...at(2, -1.72, 1.06), .06, 0, 2, 0);
  place(print(im.mirror, 1.7), ...at(2, .4, -.18), .04, 8, 2, 1); place(print(im.lean, 1.7), ...at(2, 1.42, -.2), .07, -8, 2, 2); place(print(im.dock, 1.72), ...at(2, .42, -.55), .13, -5, 2, 3); place(print(im.starlink, 1.8), ...at(2, 1.22, -.5), .2, 3, 2, 4); place(dome("#6fc064", .15), ...at(2, 1.22, .28), .25, 0, 2, 4);
  place(paper(P.pedestal(), "#ffe998", { curl: .1 }), ...at(2, .86, .84), .26, 1.5, 2, 1); place(dome("#ff8a4d"), ...at(2, 1.5, 1.17), .3, 0, 2, 1); L(2, 5);
  // Made: koi for Magikarp, dinner for Nuvo
  place(paper(P.menu(), "#fffdf6", { rough: .6 }), ...at(3, 1.12, -.02), .02, -2, 3, 0); place(dome("#7fb8f0"), ...at(3, 1.8, 1.08), .06, 0, 3, 0);
  place(print(im.tacos, 1.65), ...at(3, -1.42, .2), .02, -10, 3, 1); place(print(im.katsu, 1.7), ...at(3, -.54, .24), .07, 9, 3, 2); place(print(im.koi, 1.75), ...at(3, -.85, -.2), .13, -3, 3, 3); place(koi(), ...at(3, -.86, .68), .2, -4, 3, 1, .98); L(3, 4);
  // Read
  place(paper(P.reads(), "#ffe998"), ...at(4, -1.04, .6), .02, -2.5, 4, 0); place(paper(P.writes(), "#fffdf6"), ...at(4, -1.06, -.58), .03, 2, 4, 1); place(dome("#ff8a4d"), ...at(4, -.38, 1.07), .05, 0, 4, 0); place(dome("#6fc064"), ...at(4, -.38, -.1), .06, 0, 4, 1);
  place(print(im.stacks, 1.8), ...at(4, 1.45, .2), .02, 10, 4, 1); place(print(im.bench, 1.75), ...at(4, .58, .22), .07, -9, 4, 2); place(print(im.library, 1.75), ...at(4, .95, -.18), .13, 3, 4, 3); place(sofa(), ...at(4, .92, .76), .18, 3, 4, 2, .8); L(4, 4);
  // Off hours
  place(paper(P.tape(), "#cdb8f0", { rough: .3, curl: .03 }), ...at(5, 1.05, .76), .02, 3, 5, 0); place(paper(P.offhours(), "#ffd0d8"), ...at(5, 1.05, -.36), .03, -2, 5, 0); place(dome("#ffd149"), ...at(5, 1.66, .13), .06, 0, 5, 0);
  place(print(im.glass, 1.8), ...at(5, -1.45, .32), .02, -10, 5, 1); place(print(im.flame, 1.8), ...at(5, -.6, .3), .07, 9, 5, 2); place(print(im.cat, 1.6), ...at(5, -1.4, -.38), .13, 8, 5, 3); place(print(im.charlie, 1.45, { name: "Charlie" }), ...at(5, -.8, -.14), .2, -4, 5, 4); place(kitty(), ...at(5, -.76, .68), .23, 5, 5, 4); L(5, 5);
  // nowhere near a chapter; found on the way out
  place(print(im.art, 1.5), -3.75, -13.4, .02, -4, 5, 5); place(kitty(), -3.75, -12.75, .11, 0, 5, 5);
  // spare magnets, only noticed from across the room
  for (const [k, x, y, r] of [["S", 3.9, -13.9, 14], ["I", .3, -6.8, 24], ["A", .9, -10.17, -12], ["H", 3.5, -2.95, 9], ["V", -1.5, -13.7, 12]]) place(letter(k, LC[(x * 7 + 40 | 0) % 7], .5), x, y, 0, r);
  // Contact
  const bg = new THREE.Group(), fr = std("#fffdf6", { roughness: .3, clearcoat: .6 }), bx = (w, h, x, y) => { const m = add(new THREE.Mesh(new RoundedBoxGeometry(w, h, .14, 5, .06), fr), bg); m.position.set(x, y, .07); };
  bx(2.95, .13, 0, .9); bx(2.95, .13, 0, -.9); bx(.13, 1.9, -1.42, 0); bx(.13, 1.9, 1.42, 0); const b = paper(P.board(0), "#f7f6f2", { curl: 0, rough: .2 }); b.position.z = .03; bg.add(b); boardMesh = inks.at(-1);
  ["#4e79c7", "#7cc46a", "#ff8a4d"].forEach((h, i) => { const pen = add(new THREE.Mesh(new THREE.CapsuleGeometry(.055, .62, 6, 20), std("#fffdf6", { roughness: .3 })), bg); pen.rotation.z = Math.PI / 2 + .02 * i; pen.position.set(-.95 + i * .6, -.79, .2); const cap = add(new THREE.Mesh(new THREE.CapsuleGeometry(.062, .2, 6, 20), std(h, { roughness: .2, clearcoat: 1 })), bg); cap.rotation.z = Math.PI / 2; cap.position.set(-.7 + i * .6, -.79, .2); });
  place(bg, ...at(6, -.15, .05), .02, 1.2, 6, 0); place(paper(P.links(), "#ffe998", { curl: .16 }), ...at(6, 1.22, -.62), .22, -6, 6, 1); L(6, 2);
  // the room, for the last pull-back: one large sofa, one Vishaal
  await furnish(IMG.room);
  const sit = sticker(im.rumor, 14, .15); sit.position.set(15.6, FLOOR + 7.05, 5.1); scene.add(sit);
  const cat = sticker(im.charliecut, 3.75, .13); cat.position.set(24.6, FLOOR + 5.5, 5.5); cat.rotation.z = -.29; scene.add(cat);
  [im.city, im.starlink, im.ben].forEach((g, i) => { const w = 5.5, h = 7.7, k = Math.min(g.width / w, g.height / h), c = document.createElement("canvas"); c.width = w * 110; c.height = h * 110; c.getContext("2d").drawImage(g, (g.width - w * k) / 2, (g.height - h * k) / 2, w * k, h * k, 0, 0, c.width, c.height); const p = clearMesh(c, sheetGeo(w, h, 0, 1)); p.position.set(16.5 + i * 10, 5.2, -8.4); scene.add(p); });
  // a poster over the decks
  const mx = paper(P.mixes(), "#fff5cc", { curl: 0 }), edge = std("#8ccb7a", { roughness: .5 }), rail = (x, y, w, h) => { const m = add(new THREE.Mesh(new RoundedBoxGeometry(w, h, .07, 3, .02), edge), mx); m.position.set(x, y, .02); };
  for (const s of [-1, 1]) { rail(0, s * .68, 2.56, .05); rail(s * 1.255, 0, .05, 1.36); } mx.scale.setScalar(4.9); mx.position.set(69.7, -3.25, -8.35); scene.add(mx);

  const track = $("#track"); CH.forEach(([short, long], i) => { const a = document.createElement("a"); a.href = "#" + i; a.textContent = short; a.onclick = e => { e.preventDefault(); go(i); }; nav.append(a); });
  size(); addEventListener("resize", size); document.querySelectorAll("[data-g]").forEach(x => x.onclick = () => setGrain(+x.dataset.g));
  // links on paper
  const ray = new THREE.Raycaster(), v = new THREE.Vector2(); const hit = e => { v.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(v, cam); const front = ray.intersectObjects(solids.filter(m => { let p = m; while (p) { if (!p.visible) return false; p = p.parent; } return true; }), false)[0]; if (!front) return; const k = front.object.parent?.children.find(m => m.userData.hot); if (!k || !front.uv) return; const x = front.uv.x, y = 1 - front.uv.y; return k.userData.hot.find(h => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h)?.href; };
  canvas.addEventListener("pointermove", e => canvas.classList.toggle("hot", !!hit(e))); canvas.addEventListener("click", e => { const h = hit(e); if (h) h.startsWith("mailto") ? location.href = h : open(h, "_blank", "noopener"); });
  bootT = performance.now(); last = bootT; requestAnimationFrame(tick); window.__go = go; window.__ready = true;
}
// Sideways input moves along too: trackpad, touch and arrow keys all drive the same scroll.
addEventListener("wheel", e => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.ctrlKey && !e.target.closest?.("nav")) { e.preventDefault(); scrollBy({ top: e.deltaX, behavior: "instant" }); } }, { passive: false });
let touch = null; canvas.addEventListener("touchstart", e => touch = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, side: null } : null, { passive: true });
canvas.addEventListener("touchmove", e => { if (!touch) return; const { clientX: x, clientY: y } = e.touches[0], dx = touch.x - x, dy = touch.y - y; touch.side ??= Math.hypot(dx, dy) < 6 ? null : Math.abs(dx) > Math.abs(dy); if (touch.side) { e.preventDefault(); scrollBy({ top: dx * 2.2, behavior: "instant" }); touch.x = x; touch.y = y; } }, { passive: false });
addEventListener("keydown", e => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d && !e.metaKey && !e.altKey && !e.ctrlKey) { e.preventDefault(); scrollBy({ top: d * innerHeight * .3, behavior: still ? "auto" : "smooth" }); } });
function go(i) { const q = shots.find(o => o.ch === i && o.first); scrollTo({ top: (i ? q.b - .04 : 0) * innerHeight, behavior: still ? "auto" : "smooth" }); }
window.__end = () => scrollTo(0, 1e7);
main().catch(e => console.error(e));
