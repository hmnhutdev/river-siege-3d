// [LỚP 3A: RENDER] - GLSL Shader Mặt nước chuyển động + Bảng màu Biome cho 5 ải.
import * as THREE from 'three'
import type { BiomeId } from '../data/types'

export interface BiomePalette {
  background: string
  fogColor: string
  fogDensity: number
  hemiSky: string
  hemiGround: string
  sunColor: string
  sunIntensity: number
  grass: string
  grassAlt: string
  cliff: string
  riverbed: string
  treeFoliage: string
  rock: string
  waterDeep: string
  waterShallow: string
  foam: string
}

export const BIOME_PALETTES: Record<BiomeId, BiomePalette> = {
  plains: {
    background: '#1e2f3d',
    fogColor: '#253949',
    fogDensity: 0.0052,
    hemiSky: '#ffe8c2',
    hemiGround: '#334e58',
    sunColor: '#fff1d6',
    sunIntensity: 2.35,
    grass: '#587b4c',
    grassAlt: '#4a6b40',
    cliff: '#7c6d58',
    riverbed: '#1c3547',
    treeFoliage: '#2f5d3a',
    rock: '#6b7280',
    waterDeep: '#0d4f7c',
    waterShallow: '#2da5b8',
    foam: '#e6f7fb',
  },
  canyon: {
    background: '#2a221f',
    fogColor: '#3a2d26',
    fogDensity: 0.0056,
    hemiSky: '#ffddb0',
    hemiGround: '#4a352c',
    sunColor: '#ffd9a8',
    sunIntensity: 2.5,
    grass: '#8f6b47',
    grassAlt: '#7a593a',
    cliff: '#6b4735',
    riverbed: '#23343d',
    treeFoliage: '#4b6337',
    rock: '#785646',
    waterDeep: '#0f4c6e',
    waterShallow: '#2f96a6',
    foam: '#f1f5f9',
  },
  island: {
    background: '#162c38',
    fogColor: '#1d3948',
    fogDensity: 0.0054,
    hemiSky: '#dcf3ff',
    hemiGround: '#24454f',
    sunColor: '#fff6e0',
    sunIntensity: 2.4,
    grass: '#4c7c59',
    grassAlt: '#3f6a4b',
    cliff: '#5c6b73',
    riverbed: '#123142',
    treeFoliage: '#255947',
    rock: '#64748b',
    waterDeep: '#0a4a73',
    waterShallow: '#22b3bd',
    foam: '#ecfeff',
  },
  industrial: {
    background: '#1c2026',
    fogColor: '#292e36',
    fogDensity: 0.0068,
    hemiSky: '#d9ccb8',
    hemiGround: '#2c3138',
    sunColor: '#f5d7b0',
    sunIntensity: 2.1,
    grass: '#595d52',
    grassAlt: '#4a4e45',
    cliff: '#474c54',
    riverbed: '#1a252c',
    treeFoliage: '#3d4c3e',
    rock: '#525866',
    waterDeep: '#163b4d',
    waterShallow: '#387482',
    foam: '#cbd5e1',
  },
  citadel: {
    background: '#1b1822',
    fogColor: '#2d2228',
    fogDensity: 0.0065,
    hemiSky: '#ffc49b',
    hemiGround: '#2b2433',
    sunColor: '#ffb87a',
    sunIntensity: 2.35,
    grass: '#4d4c46',
    grassAlt: '#3f3d38',
    cliff: '#383842',
    riverbed: '#16202b',
    treeFoliage: '#2f3d35',
    rock: '#4b505c',
    waterDeep: '#10314a',
    waterShallow: '#2c778f',
    foam: '#e2e8f0',
  },
}

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vWave;
  varying float vFogDepth;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Gợn sóng nhẹ dọc theo dòng chảy (uv.y chạy từ Thành A -> Thành B)
    float w1 = sin(uv.y * 1.45 - uTime * 2.5 + uv.x * 5.0);
    float w2 = cos(uv.y * 2.6 - uTime * 3.4 - uv.x * 8.0);
    float wave = (w1 * 0.65 + w2 * 0.35) * 0.055;
    // Giảm biên độ sóng sát mép bờ
    float edgeMask = smoothstep(0.0, 0.16, uv.x) * smoothstep(1.0, 0.84, uv.x);
    pos.y += wave * edgeMask;
    vWave = wave;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    vFogDepth = -mvPos.z;
    gl_Position = projectionMatrix * mvPos;
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uFoamColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying float vWave;
  varying float vFogDepth;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    // Khoảng cách từ bờ gần nhất (0 = sát bờ, 0.5 = chính giữa lòng sông)
    float shoreDist = min(vUv.x, 1.0 - vUv.x) * 2.0;

    // Nhiễu dòng chảy trôi về hạ lưu
    vec2 flowUv1 = vec2(vUv.x * 4.5, vUv.y * 0.42 - uTime * 0.62);
    vec2 flowUv2 = vec2(vUv.x * 7.5 + 1.3, vUv.y * 0.78 - uTime * 0.95);
    float n1 = valueNoise(flowUv1);
    float n2 = valueNoise(flowUv2);
    float ripple = n1 * 0.65 + n2 * 0.35;

    // Chuyển sắc từ xanh ngọc sát bờ sang xanh đậm giữa lòng sông
    float depthFactor = smoothstep(0.06, 0.68, shoreDist + (ripple - 0.5) * 0.14);
    vec3 col = mix(uShallowColor, uDeepColor, depthFactor);

    // Vân caustics lấp lánh nhẹ ở vùng nước nông sát bờ và quanh cù lao
    float caust1 = valueNoise(vec2(vUv.x * 11.0 + sin(uTime * 0.8) * 0.4, vUv.y * 1.15 - uTime * 1.1));
    float caust2 = valueNoise(vec2(vUv.x * 14.0 - uTime * 0.3, vUv.y * 1.65 - uTime * 0.85));
    float caustics = smoothstep(0.56, 0.92, caust1 * 0.55 + caust2 * 0.45) * (1.0 - depthFactor * 0.72);
    col += uFoamColor * caustics * 0.22;

    // Vệt sáng mặt nước & phản chiếu ánh nắng lấp lánh (specular sun glint) trên đỉnh sóng
    float crest = smoothstep(0.62, 0.92, ripple + vWave * 3.5);
    col += vec3(0.14, 0.24, 0.28) * crest * (0.4 + 0.6 * depthFactor);
    float glint = pow(smoothstep(0.74, 0.98, n1 * n2 + vWave * 4.2), 2.0);
    col += vec3(0.55, 0.72, 0.78) * glint * 0.48;

    // Viền bọt trắng sát bờ chuyển động tự nhiên
    float foamEdge = 1.0 - smoothstep(0.03, 0.21 + (n2 - 0.5) * 0.08, shoreDist);
    float foamSpark = smoothstep(0.32, 0.78, n1 + foamEdge * 0.55) * foamEdge;
    col = mix(col, uFoamColor, clamp(foamSpark * 0.9, 0.0, 0.92));

    // Hòa sương mù FogExp2 đồng bộ với scene
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.96);
  }
`

export function createWaterMaterial(palette: BiomePalette): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(palette.waterDeep) },
      uShallowColor: { value: new THREE.Color(palette.waterShallow) },
      uFoamColor: { value: new THREE.Color(palette.foam) },
      uFogColor: { value: new THREE.Color(palette.fogColor) },
      uFogDensity: { value: palette.fogDensity },
    },
  })
}
