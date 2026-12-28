// Two kinds of material: solids belong to the pixel world (layer 0), photos and ink are drawn at full resolution
// over it (layer 1).
import * as THREE from "three";

/** Layer for full-resolution photos and type. */
export const CLEAR = 1;

export const solid = (color: THREE.ColorRepresentation, options: THREE.MeshPhysicalMaterialParameters = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, ...options });

/** Shared with every full-resolution material, and updated by the renderer each frame. */
export const world = {
  uDepth: { value: null as THREE.Texture | null },
  uCell: { value: 8 },
  uNF: { value: new THREE.Vector2(0.5, 200) },
  uSlack: { value: 0.01 },
};

// Hides full-resolution pixels wherever the pixel world has something nearer, one big pixel at a time, so overlaps
// stay blocky.
const CUT = `
uniform sampler2D uDepth; uniform float uCell, uSlack, uBias; uniform vec2 uNF;
float metres(float d){ return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
void cut(){ float w=texelFetch(uDepth,ivec2(gl_FragCoord.xy/uCell),0).r; if(metres(gl_FragCoord.z)>metres(w)+uSlack+uBias) discard; }
`;

/** A photo in its true colours, dimmed only by shadows. */
export function photoMaterial(map: THREE.Texture, cutout: boolean) {
  const material = new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide, transparent: cutout });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, world, { uBias: { value: 0.003 } });
    shader.fragmentShader =
      CUT +
      shader.fragmentShader
        .replace(
          "#include <shadowmap_pars_fragment>",
          "#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>",
        )
        .replace("#include <map_fragment>", "cut(); vec4 photo=texture2D(map,vMapUv); if(photo.a<.02) discard;")
        .replace(
          "#include <opaque_fragment>",
          "gl_FragColor=vec4(photo.rgb*mix(vec3(.66,.64,.74),vec3(1.),getShadowMask()),photo.a);",
        );
  };
  return material;
}

export function inkMaterial(map: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -8,
  });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, world, { uBias: { value: 0.014 } });
    shader.fragmentShader =
      CUT + shader.fragmentShader.replace("#include <map_fragment>", "cut();\n#include <map_fragment>");
  };
  return material;
}

/** Casts a photo's shadow in the pixel world and draws nothing. */
export const ghostMaterial = (options: THREE.MeshBasicMaterialParameters = {}) =>
  new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, ...options });

export function canvasTexture(canvas: HTMLCanvasElement, anisotropy: number) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  // Once it's on the GPU the canvas is only a second copy, and phones run out of memory for those.
  texture.onUpdate = () => {
    (texture.image as HTMLCanvasElement).width = 0;
  };
  return texture;
}

/** A repeatable random sequence, so every visit looks the same. */
let seed = 7;
export function random() {
  seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
  return (seed >>> 0) / 2 ** 32;
}
