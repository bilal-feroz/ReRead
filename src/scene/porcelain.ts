/**
 * The look of the molecule: unglazed porcelain that takes a coloured glaze only
 * where there is evidence to show, lit like a product on a light table.
 */

import {
  BackSide,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  NoBlending,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  ShadowMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  type Texture,
  type WebGLRenderer,
} from "three";

/** Linear RGB for the elements, in the order C, N, O, P, close to the usual CPK colours. */
const ELEMENT_COLOURS = `
const vec3 ELEMENTS[4] = vec3[4](
  vec3(0.105, 0.112, 0.122),
  vec3(0.058, 0.128, 0.520),
  vec3(0.560, 0.045, 0.030),
  vec3(0.760, 0.230, 0.030)
);`;

export interface PorcelainUniforms {
  /** 1 shows every atom in its element's colour. */
  uAtoms: { value: number };
  /** Moves the shadow-sampling pattern from one exposure to the next. */
  uShift: { value: number };
}

/** The stock shadow filter turns its pattern per pixel; this also turns it per exposure. */
const SHADOW_FILTER = ShaderChunk.shadowmap_pars_fragment.replaceAll(
  "interleavedGradientNoise( gl_FragCoord.xy )",
  "interleavedGradientNoise( gl_FragCoord.xy + uShift )",
);

/**
 * One material for every piece. Attributes, all per instance except `surface`:
 *   surface  x = baked occlusion, y = element
 *   aTint    glaze colour (linear) and how much of it
 *   aFade    how far the piece has dissolved into the page
 */
export function porcelain(uniforms: PorcelainUniforms): MeshPhysicalMaterial {
  const material = new MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.09,
    ior: 1.5,
    envMapIntensity: 1,
    blending: NoBlending,
  });
  material.color.setRGB(0.83, 0.822, 0.805);

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        ${ELEMENT_COLOURS}
        attribute vec2 surface;
        attribute vec4 aTint;
        attribute float aFade;
        uniform float uAtoms;
        varying vec4 vTint;
        varying float vOpen;
        varying float vFade;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        int element = int(surface.y * 255.0 + 0.5);
        vTint = mix(aTint, vec4(ELEMENTS[element], 1.0), uAtoms);
        vOpen = surface.x;
        vFade = aFade;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uShift;
        varying vec4 vTint;
        varying float vOpen;
        varying float vFade;`,
      )
      .replace("#include <shadowmap_pars_fragment>", SHADOW_FILTER)
      .replace(
        "#include <color_fragment>",
        `// Values are extrapolated a little past the edge of a triangle: keep them in range.
        float open = clamp(vOpen, 0.02, 1.0);
        float glazed = clamp(vTint.a, 0.0, 1.0);
        // Glaze pools in the hollows and thins over the edges, as it does when fired.
        vec3 glazeColour = pow(max(vTint.rgb, vec3(1e-4)), vec3(mix(1.2, 0.8, open)));
        diffuseColor.rgb = mix(diffuseColor.rgb, glazeColour, glazed);`,
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        // Bare porcelain is matte with a trace of polish; glaze is glass.
        material.clearcoat *= mix(0.2, 1.0, glazed);
        float polish = mix(0.3, material.clearcoatRoughness, glazed);
        // The key light is a softbox, not a point. Sharper than this, its highlight
        // would land as a speck per exposure instead of adding up to one soft shine.
        material.clearcoatRoughness = max(polish, 0.26);`,
      )
      .replace(
        "#include <lights_fragment_maps>",
        `material.clearcoatRoughness = polish;
        #include <lights_fragment_maps>`,
      )
      .replace(
        "#include <aomap_fragment>",
        `float facing = saturate(dot(geometryNormal, geometryViewDir));
        // Light bounces around inside white china, so its hollows go warm, not grey.
        vec3 bounce = max(computeMultiBounceOcclusion(open, material.diffuseContribution), vec3(1e-3));
        bounce = mix(bounce, pow(bounce, vec3(0.84, 1.0, 1.14)), 1.0 - glazed);
        reflectedLight.indirectDiffuse *= bounce;
        reflectedLight.directDiffuse *= mix(1.0, open, 0.4);
        reflectedLight.indirectSpecular *= computeSpecularOcclusion(facing, open, material.roughness);
        clearcoatSpecularIndirect *= computeSpecularOcclusion(facing, open, material.clearcoatRoughness);`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float visible = 1.0 - clamp(vFade, 0.0, 1.0);
        vec3 light = clamp(outgoingLight, vec3(0.0), vec3(24.0));
        gl_FragColor = vec4(light * visible, visible);`,
      )
      .replace("#include <premultiplied_alpha_fragment>", "");
  };
  return material;
}

export interface TableUniforms {
  uShift: { value: number };
  /** Where the molecule starts and ends along its axis, in Å from the focus. */
  uEnds: { value: Vector2 };
}

/** The table shows nothing but the shadow that falls on it, blurred by the size of the softbox. */
export function tabletop(uniforms: TableUniforms): ShadowMaterial {
  const material = new ShadowMaterial({ color: 0x000000, opacity: 0.13, blending: NoBlending });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying float vAlong;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAlong = position.x;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform float uShift;\nuniform vec2 uEnds;\nvarying float vAlong;",
      )
      .replace("#include <shadowmap_pars_fragment>", SHADOW_FILTER)
      .replace(
        "#include <shadowmask_pars_fragment>",
        ShaderChunk.shadowmask_pars_fragment.replace(
          "directionalLight.shadowRadius",
          "directionalLight.shadowRadius * 5.0",
        ),
      )
      .replace(
        "#include <fog_fragment>",
        "gl_FragColor.a *= smoothstep(uEnds.x, uEnds.x + 34.0, vAlong) * (1.0 - smoothstep(uEnds.y - 34.0, uEnds.y, vAlong));",
      );
  };
  return material;
}

/** A studio in miniature, reflected by the glaze: one big overhead softbox, two strips, a dim room. */
export function studio(renderer: WebGLRenderer): Texture {
  const scene = new Scene();
  const room = new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ side: BackSide }));
  room.material.color.setRGB(0.34, 0.345, 0.355);
  scene.add(room);

  const panel = (
    width: number,
    height: number,
    position: [number, number, number],
    level: [number, number, number],
  ) => {
    const mesh = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ side: DoubleSide }));
    mesh.material.color.setRGB(...level);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(13, 7, [-2.5, 10, 4], [5.4, 5.35, 5.2]);
  panel(2.2, 12, [-11, 1.5, 4], [4.6, 4.7, 4.9]);
  panel(1.4, 9, [11, 2, 5], [2.6, 2.6, 2.7]);
  // Dark cards at the sides and below give white china an edge to be seen by.
  panel(16, 6, [0, -10, 1], [0.12, 0.12, 0.125]);
  panel(5, 11, [6, 0, -11], [0.16, 0.16, 0.17]);

  const generator = new PMREMGenerator(renderer);
  const texture = generator.fromScene(scene, 0.03, 0.1, 60).texture;
  generator.dispose();
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      (object.material as MeshBasicMaterial).dispose();
    }
  });
  return texture;
}

export const KEY_DIRECTION = new Vector3(-0.42, 0.72, 0.66).normalize();

const FULLSCREEN_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** Adds one more sample to the running average. */
export function averagePass(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uPrevious: { value: null }, uCurrent: { value: null }, uWeight: { value: 1 } },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: `
      uniform sampler2D uPrevious;
      uniform sampler2D uCurrent;
      uniform float uWeight;
      varying vec2 vUv;
      void main() {
        gl_FragColor = mix(texture2D(uPrevious, vUv), texture2D(uCurrent, vUv), uWeight);
      }`,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
  });
}

/**
 * Develops the picture: Khronos PBR Neutral tone mapping, which keeps the glaze
 * colours true, then display encoding with a little noise against banding. The
 * canvas stays transparent, so the page itself is the backdrop.
 */
export function developPass(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { uImage: { value: null }, uExposure: { value: 1 } },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: `
      uniform sampler2D uImage;
      uniform float uExposure;
      varying vec2 vUv;

      vec3 neutral(vec3 color) {
        const float start = 0.8 - 0.04;
        const float desaturation = 0.15;
        float x = min(color.r, min(color.g, color.b));
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        color -= offset;
        float peak = max(color.r, max(color.g, color.b));
        if (peak < start) return color;
        float d = 1.0 - start;
        float newPeak = 1.0 - d * d / (peak + d - start);
        color *= newPeak / peak;
        float g = 1.0 - 1.0 / (desaturation * (peak - newPeak) + 1.0);
        return mix(color, vec3(newPeak), g);
      }

      vec3 encode(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }

      float noise(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5;
      }

      void main() {
        vec4 image = texture2D(uImage, vUv);
        float alpha = clamp(image.a, 0.0, 1.0);
        vec3 color = encode(neutral(image.rgb / max(alpha, 1e-4) * uExposure));
        vec4 result = vec4(clamp(color, 0.0, 1.0) * alpha, alpha);
        gl_FragColor = result + noise(gl_FragCoord.xy) / 255.0 * step(0.002, alpha);
      }`,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    toneMapped: false,
  });
}
