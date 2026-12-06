import * as THREE from 'three';
import { WeatherData } from '../types/aviation';

const DEG2RAD = Math.PI / 180;
const SKY_RADIUS = 46000;
const STAR_RADIUS = 44800;
const SUN_RADIUS = 42000;
const MOON_RADIUS = 41200;

const SUN_TILT_RAD = 22 * DEG2RAD;
const MOON_TILT_RAD = -15 * DEG2RAD;

export interface CelestialSkyHandle {
  sunDir: THREE.Vector3;
  moonDir: THREE.Vector3;
  horizonColor: THREE.Color;
  zenithColor: THREE.Color;
  sunElev: number;
  moonElev: number;
  dayFactor: number;
  goldenFactor: number;
  nightFactor: number;
  update: (
    weather: WeatherData,
    aircraftX: number,
    aircraftY: number,
    aircraftZ: number,
    elapsed: number,
  ) => void;
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Generates a high-detail procedural lunar albedo texture (maria, craters, rays).
 */
function createMoonSurfaceTexture(size = 512): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const rDisc = half * 0.96;

  // Base regolith shading with subtle limb darkening
  const baseGrad = ctx.createRadialGradient(half * 0.94, half * 0.92, rDisc * 0.08, half, half, rDisc);
  baseGrad.addColorStop(0, '#eef1f6');
  baseGrad.addColorStop(0.55, '#d6dce6');
  baseGrad.addColorStop(0.88, '#b8c1cf');
  baseGrad.addColorStop(1, '#98a3b3');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Clip interior detail to lunar disc
  ctx.save();
  ctx.beginPath();
  ctx.arc(half, half, rDisc, 0, Math.PI * 2);
  ctx.clip();

  // Deterministic pseudo-random helper
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Large lunar maria (dark basaltic basins)
  const mariaSpecs: Array<[number, number, number, number, number]> = [
    [-0.28, -0.18, 0.34, 0.28, 0.36], // Oceanus Procellarum
    [-0.14, -0.34, 0.22, 0.18, 0.34], // Mare Imbrium
    [0.14, -0.26, 0.16, 0.15, 0.31],  // Mare Serenitatis
    [0.28, -0.05, 0.18, 0.15, 0.33],  // Mare Tranquillitatis
    [0.24, 0.12, 0.13, 0.11, 0.28],   // Mare Fecunditatis
    [0.46, -0.18, 0.09, 0.10, 0.32],  // Mare Crisium
    [-0.36, 0.16, 0.15, 0.13, 0.24],  // Mare Humorum
    [-0.08, 0.08, 0.12, 0.10, 0.22],  // Mare Nubium
  ];

  for (const [nx, ny, rx, ry, alpha] of mariaSpecs) {
    const cx = half + nx * rDisc;
    const cy = half + ny * rDisc;
    const rad = Math.max(rx, ry) * rDisc;
    const mg = ctx.createRadialGradient(cx, cy, rad * 0.12, cx, cy, rad);
    mg.addColorStop(0, `rgba(92, 102, 118, ${alpha})`);
    mg.addColorStop(0.6, `rgba(108, 118, 134, ${alpha * 0.7})`);
    mg.addColorStop(1, 'rgba(120, 130, 146, 0)');
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft surface regolith mottling
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * rDisc * 0.92;
    const x = half + Math.cos(a) * d;
    const y = half + Math.sin(a) * d;
    const rad = (0.02 + rand() * 0.06) * rDisc;
    const light = rand() > 0.45;
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, light ? 'rgba(244, 247, 252, 0.12)' : 'rgba(84, 94, 110, 0.12)');
    g.addColorStop(1, 'rgba(128, 136, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Multi-scale impact craters with subtle shadow & bright rim
  for (let i = 0; i < 85; i++) {
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * rDisc * 0.88;
    const cx = half + Math.cos(a) * d;
    const cy = half + Math.sin(a) * d;
    const cr = (0.012 + Math.pow(rand(), 2.2) * 0.068) * rDisc;

    // Crater floor
    ctx.fillStyle = 'rgba(104, 114, 128, 0.22)';
    ctx.beginPath();
    ctx.arc(cx, cy, cr, 0, Math.PI * 2);
    ctx.fill();

    // Inner shadow arc
    ctx.strokeStyle = 'rgba(72, 82, 98, 0.34)';
    ctx.lineWidth = Math.max(1, cr * 0.18);
    ctx.beginPath();
    ctx.arc(cx - cr * 0.08, cy - cr * 0.08, cr * 0.88, Math.PI * 0.85, Math.PI * 1.85);
    ctx.stroke();

    // Highlighted rim
    ctx.strokeStyle = 'rgba(248, 250, 255, 0.34)';
    ctx.lineWidth = Math.max(0.8, cr * 0.14);
    ctx.beginPath();
    ctx.arc(cx + cr * 0.08, cy + cr * 0.08, cr * 0.92, -Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }

  // Tycho-style bright southern ray crater
  const tx = half - 0.12 * rDisc;
  const ty = half + 0.54 * rDisc;
  for (let r = 0; r < 14; r++) {
    const ang = (r / 14) * Math.PI * 2 + (rand() - 0.5) * 0.22;
    const len = rDisc * (0.18 + rand() * 0.36);
    const rg = ctx.createLinearGradient(tx, ty, tx + Math.cos(ang) * len, ty + Math.sin(ang) * len);
    rg.addColorStop(0, 'rgba(255, 255, 255, 0.28)');
    rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.strokeStyle = rg;
    ctx.lineWidth = 1.5 + rand() * 2.5;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx + Math.cos(ang) * len, ty + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(248, 250, 255, 0.55)';
  ctx.beginPath();
  ctx.arc(tx, ty, rDisc * 0.032, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a soft radial glow texture for lunar & solar atmospheric halos.
 */
function createRadialGlowTexture(size = 256): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  g.addColorStop(0.16, 'rgba(255, 255, 255, 0.72)');
  g.addColorStop(0.38, 'rgba(255, 255, 255, 0.26)');
  g.addColorStop(0.7, 'rgba(255, 255, 255, 0.05)');
  g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createCelestialSky(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
): CelestialSkyHandle {
  const root = new THREE.Group();
  root.name = 'CelestialSkyRoot';
  scene.add(root);

  const sunDir = new THREE.Vector3(0.5, 0.7, 0.3).normalize();
  const moonDir = new THREE.Vector3(-0.5, 0.6, -0.3).normalize();
  const horizonColor = new THREE.Color(0x9bc4e2);
  const zenithColor = new THREE.Color(0x1f62aa);
  const nadirColor = new THREE.Color(0x6e8da8);
  const sunGlowColor = new THREE.Color(0xffe7b8);
  const moonGlowColor = new THREE.Color(0x8bb8ff);

  // 1. Atmospheric Gradient Sky Dome (Rayleigh + Mie Solar/Lunar Scatter)
  const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, isSoftwareGl ? 24 : 36, isSoftwareGl ? 14 : 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uZenithColor: { value: zenithColor.clone() },
      uHorizonColor: { value: horizonColor.clone() },
      uNadirColor: { value: nadirColor.clone() },
      uSunDir: { value: sunDir.clone() },
      uMoonDir: { value: moonDir.clone() },
      uSunGlowColor: { value: sunGlowColor.clone() },
      uMoonGlowColor: { value: moonGlowColor.clone() },
      uSunScatter: { value: 1.0 },
      uMoonScatter: { value: 0.2 },
      uLightning: { value: 0.0 },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uNadirColor;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform vec3 uSunGlowColor;
      uniform vec3 uMoonGlowColor;
      uniform float uSunScatter;
      uniform float uMoonScatter;
      uniform float uLightning;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float y = dir.y;

        // Upper sky curve from horizon to zenith
        float upMix = pow(clamp(y, 0.0, 1.0), 0.56);
        vec3 col = mix(uHorizonColor, uZenithColor, upMix);

        // Smooth blend below horizon to match distant fog/earth
        float downMix = smoothstep(0.0, -0.18, y);
        col = mix(col, uNadirColor, downMix);

        // Forward Mie scattering halo around Sun
        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunMieWide = pow(sunCos, 6.0) * 0.35;
        float sunMieTight = pow(sunCos, 42.0) * 0.55;
        float horizonBoost = 1.0 - smoothstep(0.0, 0.45, max(y, 0.0));
        col += uSunGlowColor * (sunMieWide * (0.65 + 0.55 * horizonBoost) + sunMieTight) * uSunScatter * (1.0 - downMix);

        // Soft cool lunar scatter around Moon at night
        float moonCos = max(dot(dir, normalize(uMoonDir)), 0.0);
        float moonMie = pow(moonCos, 16.0) * 0.22 + pow(moonCos, 96.0) * 0.25;
        col += uMoonGlowColor * moonMie * uMoonScatter * (1.0 - downMix);

        // Subtle thunderstorm sheet illumination
        col += vec3(0.45, 0.52, 0.72) * uLightning * 0.45;

        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -100;
  skyDome.frustumCulled = false;
  root.add(skyDome);

  // 2. Procedural Night Starfield
  const starCount = isSoftwareGl ? 380 : 720;
  const starPos = new Float32Array(starCount * 3);
  const starColors = new Float32Array(starCount * 3);
  const starSizes = new Float32Array(starCount);
  const starPhases = new Float32Array(starCount);

  let sSeed = 9137;
  const sRand = () => {
    sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
    return sSeed / 4294967296;
  };
  const starTint = new THREE.Color();
  const paletteHex = [0xdbeafe, 0xf8fafc, 0xfef3c7, 0xfde68a, 0xe0f2fe];

  for (let i = 0; i < starCount; i++) {
    // Distribute mostly above horizon (-0.04 to +1.0)
    const u = -0.04 + sRand() * 1.04;
    const phi = sRand() * Math.PI * 2;
    const rHoriz = Math.sqrt(Math.max(0, 1 - u * u));
    starPos[i * 3] = Math.cos(phi) * rHoriz * STAR_RADIUS;
    starPos[i * 3 + 1] = u * STAR_RADIUS;
    starPos[i * 3 + 2] = Math.sin(phi) * rHoriz * STAR_RADIUS;

    starTint.setHex(paletteHex[Math.floor(sRand() * paletteHex.length)]);
    starColors[i * 3] = starTint.r;
    starColors[i * 3 + 1] = starTint.g;
    starColors[i * 3 + 2] = starTint.b;

    starSizes[i] = 1.6 + Math.pow(sRand(), 2.4) * 3.4;
    starPhases[i] = sRand() * Math.PI * 2;
  }

  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  starGeo.setAttribute('aColor', new THREE.BufferAttribute(starColors, 3));
  starGeo.setAttribute('aSize', new THREE.BufferAttribute(starSizes, 1));
  starGeo.setAttribute('aPhase', new THREE.BufferAttribute(starPhases, 1));

  const starMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uVisibility: { value: 0 },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vPhase;
      varying float vHorizonFade;
      void main() {
        vColor = aColor;
        vPhase = aPhase;
        vHorizonFade = smoothstep(-0.02, 0.18, normalize(position).y);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * (1.0 + 0.15 * sin(aPhase));
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uVisibility;
      varying vec3 vColor;
      varying float vPhase;
      varying float vHorizonFade;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 4.5);
        float twinkle = 0.72 + 0.28 * sin(uTime * 1.9 + vPhase);
        float alpha = core * twinkle * uVisibility * vHorizonFade;
        gl_FragColor = vec4(vColor * (1.1 + core * 0.6), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const starsPoints = new THREE.Points(starGeo, starMat);
  starsPoints.renderOrder = -90;
  starsPoints.frustumCulled = false;
  root.add(starsPoints);

  // 3. The Sun (Photosphere Disc + Atmospheric Corona)
  const sunGroup = new THREE.Group();
  sunGroup.renderOrder = -80;
  root.add(sunGroup);

  const glowTex = createRadialGlowTexture(256);

  const sunDiscGeo = new THREE.PlaneGeometry(7600, 7600);
  const sunDiscMat = new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(0xfffbe8) },
      uCoronaColor: { value: new THREE.Color(0xffb86b) },
      uVisibility: { value: 1.0 },
      uCloudDim: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uCoronaColor;
      uniform float uVisibility;
      uniform float uCloudDim;
      uniform float uTime;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // Crisp solar photosphere (radius 0.21) with realistic limb darkening
        float discEdge = 0.21;
        float discMask = 1.0 - smoothstep(discEdge - 0.015, discEdge + 0.015, r);
        float limb = clamp(1.0 - (r / discEdge), 0.0, 1.0);
        float limbDarkening = pow(limb, 0.35);

        // Soft solar corona + subtle 6-point optical diffraction rays
        float innerCorona = exp(-r * 7.0) * 1.15;
        float outerCorona = exp(-r * 2.9) * 0.34 * (1.0 - smoothstep(0.55, 1.0, r));
        float angle = atan(p.y, p.x);
        float rays = pow(abs(cos(angle * 3.0 + uTime * 0.03)), 18.0) * exp(-r * 3.6) * 0.16;

        vec3 discCol = mix(uCoronaColor * 1.8, uCoreColor * 3.4, limbDarkening);
        vec3 coronaCol = uCoronaColor * (innerCorona + outerCorona + rays);

        vec3 finalCol = (discCol * discMask + coronaCol) * uCloudDim * uVisibility;
        float alpha = clamp((discMask + innerCorona + outerCorona + rays) * uVisibility * uCloudDim, 0.0, 1.0);

        gl_FragColor = vec4(finalCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sunDiscMesh = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDiscMesh.renderOrder = -80;
  sunDiscMesh.frustumCulled = false;
  sunGroup.add(sunDiscMesh);

  // Wide subtle outer solar bloom halo
  const sunHaloGeo = new THREE.PlaneGeometry(18000, 18000);
  const sunHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffd28a,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sunHaloMesh = new THREE.Mesh(sunHaloGeo, sunHaloMat);
  sunHaloMesh.position.z = -50;
  sunHaloMesh.renderOrder = -81;
  sunHaloMesh.frustumCulled = false;
  sunGroup.add(sunHaloMesh);

  // 4. The Moon (Procedural Maria/Craters + True Sunlit Phase Shading + Halo)
  const moonGroup = new THREE.Group();
  moonGroup.renderOrder = -75;
  root.add(moonGroup);

  const moonTex = createMoonSurfaceTexture(512);
  const moonDiscGeo = new THREE.PlaneGeometry(2450, 2450);
  const moonDiscMat = new THREE.ShaderMaterial({
    uniforms: {
      uMoonMap: { value: moonTex },
      uSunLocal: { value: new THREE.Vector3(0, 0, 1) },
      uVisibility: { value: 1.0 },
      uDayBlend: { value: 0.0 },
      uTint: { value: new THREE.Color(0xf1f5f9) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D uMoonMap;
      uniform vec3 uSunLocal;
      uniform float uVisibility;
      uniform float uDayBlend;
      uniform vec3 uTint;
      varying vec2 vUv;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        if (r2 > 1.0) discard;

        float r = sqrt(r2);
        float edgeAlpha = 1.0 - smoothstep(0.955, 1.0, r);

        // Spherical surface normal in billboard local frame (+Z faces observer)
        vec3 N = vec3(p.x, p.y, sqrt(max(0.0, 1.0 - r2)));
        float ndotl = dot(N, normalize(uSunLocal));

        // Lunar Lommel-Seeliger-like phase curve (lit side stays evenly bright, crisp terminator)
        float lit = smoothstep(-0.08, 0.28, ndotl);
        float microRelief = 0.88 + 0.12 * smoothstep(-0.3, 0.8, ndotl);

        vec3 albedo = texture2D(uMoonMap, vUv).rgb * uTint;

        // Subtle cool blue Earthshine on unlit portion at night; disappears during daytime
        vec3 earthshine = albedo * vec3(0.055, 0.075, 0.115) * (1.0 - uDayBlend);
        vec3 litSurface = albedo * (1.18 - 0.25 * uDayBlend) * microRelief;
        vec3 finalCol = mix(earthshine, litSurface, lit);

        // Daytime sky-through translucency: unlit Moon vanishes into daytime sky
        float phaseAlpha = mix(1.0 - uDayBlend * 0.94, 1.0, lit);
        float alpha = edgeAlpha * uVisibility * phaseAlpha;

        gl_FragColor = vec4(finalCol, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const moonDiscMesh = new THREE.Mesh(moonDiscGeo, moonDiscMat);
  moonDiscMesh.renderOrder = -75;
  moonDiscMesh.frustumCulled = false;
  moonGroup.add(moonDiscMesh);

  const moonHaloGeo = new THREE.PlaneGeometry(9200, 9200);
  const moonHaloMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xbfdbfe,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const moonHaloMesh = new THREE.Mesh(moonHaloGeo, moonHaloMat);
  moonHaloMesh.position.z = -40;
  moonHaloMesh.renderOrder = -76;
  moonHaloMesh.frustumCulled = false;
  moonGroup.add(moonHaloMesh);

  // Pre-allocated scratch colors & vectors for zero-GC update()
  const _dayZenith = new THREE.Color(0x1f62aa);
  const _dayHorizon = new THREE.Color(0x9bc7e6);
  const _goldenZenith = new THREE.Color(0x2d3f6b);
  const _goldenHorizon = new THREE.Color(0xe98b55);
  const _twilightZenith = new THREE.Color(0x0c1b3a);
  const _twilightHorizon = new THREE.Color(0x3a3254);
  const _nightZenith = new THREE.Color(0x010308);
  const _nightHorizon = new THREE.Color(0x040914);
  const _overcastZenith = new THREE.Color(0x475569);
  const _overcastHorizon = new THREE.Color(0x64748b);
  const _overcastNightHorizon = new THREE.Color(0x090e18);
  const _scratchOvercastHorizon = new THREE.Color();

  const _sunCoreNoon = new THREE.Color(0xfffdf2);
  const _sunCoreLow = new THREE.Color(0xffd2a0);
  const _sunCoronaNoon = new THREE.Color(0xffcf7a);
  const _sunCoronaLow = new THREE.Color(0xff6b2b);
  const _moonTintNight = new THREE.Color(0xf1f5f9);
  const _moonTintLow = new THREE.Color(0xfde6c4);

  const _invQuat = new THREE.Quaternion();
  const _localSun = new THREE.Vector3();

  const handle: CelestialSkyHandle = {
    sunDir,
    moonDir,
    horizonColor,
    zenithColor,
    sunElev: 0.7,
    moonElev: -0.5,
    dayFactor: 1,
    goldenFactor: 0,
    nightFactor: 0,
    update: (weather, aircraftX, aircraftY, aircraftZ, elapsed) => {
      const hr = ((weather.timeOfDayHours % 24) + 24) % 24;

      // 1. Astronomical Sun & Moon vectors
      const sunH = ((hr - 12) / 12) * Math.PI;
      const cosSunH = Math.cos(sunH);
      sunDir
        .set(
          -Math.sin(sunH),
          cosSunH * Math.cos(SUN_TILT_RAD),
          cosSunH * Math.sin(SUN_TILT_RAD),
        )
        .normalize();

      // Moon peaks around 23:36 (rises ~17:36 East, high at 22:00 Night, sets ~05:36 West)
      const moonH = ((hr + 0.4) / 12) * Math.PI;
      const cosMoonH = Math.cos(moonH);
      moonDir
        .set(
          -Math.sin(moonH),
          cosMoonH * Math.cos(MOON_TILT_RAD),
          cosMoonH * Math.sin(MOON_TILT_RAD),
        )
        .normalize();

      const sunElev = sunDir.y;
      const moonElev = moonDir.y;
      handle.sunElev = sunElev;
      handle.moonElev = moonElev;

      // 2. Smooth atmospheric day / golden-hour / twilight / night factors
      const dayFactor = smoothstep(-0.08, 0.26, sunElev);
      const goldenFactor = Math.exp(-Math.pow((sunElev - 0.03) / 0.145, 2));
      const twilightFactor = smoothstep(-0.24, -0.02, sunElev) * (1 - smoothstep(0.0, 0.16, sunElev));
      const nightFactor = 1 - smoothstep(-0.20, 0.04, sunElev);

      handle.dayFactor = dayFactor;
      handle.goldenFactor = goldenFactor;
      handle.nightFactor = nightFactor;

      const overcastMix = THREE.MathUtils.clamp((weather.cloudCoverPct - 35) / 65, 0, 0.85);
      const visClearFactor = smoothstep(1.2, 12, weather.visibilityKm);

      let lightningFlash = 0;
      if (weather.weatherCode >= 95 && Math.sin(elapsed * 3.7) * Math.cos(elapsed * 7.1) > 0.94) {
        lightningFlash = 1.6;
      }

      // 3. Sky Dome Colors
      zenithColor.copy(_nightZenith).lerp(_twilightZenith, twilightFactor);
      zenithColor.lerp(_dayZenith, dayFactor);
      zenithColor.lerp(_goldenZenith, goldenFactor * 0.55);
      zenithColor.lerp(_overcastZenith, overcastMix * (0.35 + 0.65 * dayFactor));

      horizonColor.copy(_nightHorizon).lerp(_twilightHorizon, twilightFactor);
      horizonColor.lerp(_dayHorizon, dayFactor);
      horizonColor.lerp(_goldenHorizon, goldenFactor * 0.82);
      _scratchOvercastHorizon
        .copy(_overcastNightHorizon)
        .lerp(_overcastHorizon, THREE.MathUtils.clamp(dayFactor + goldenFactor * 0.4, 0, 1));
      horizonColor.lerp(_scratchOvercastHorizon, overcastMix);

      if (lightningFlash > 0) {
        horizonColor.offsetHSL(0, 0, 0.25);
        zenithColor.offsetHSL(0, 0, 0.18);
      }

      nadirColor.copy(horizonColor).multiplyScalar(0.84);

      skyDome.position.set(aircraftX, aircraftY, aircraftZ);
      skyMat.uniforms.uZenithColor.value.copy(zenithColor);
      skyMat.uniforms.uHorizonColor.value.copy(horizonColor);
      skyMat.uniforms.uNadirColor.value.copy(nadirColor);
      skyMat.uniforms.uSunDir.value.copy(sunDir);
      skyMat.uniforms.uMoonDir.value.copy(moonDir);

      sunGlowColor.copy(_sunCoronaNoon).lerp(_sunCoronaLow, goldenFactor * 0.9);
      skyMat.uniforms.uSunGlowColor.value.copy(sunGlowColor);
      skyMat.uniforms.uSunScatter.value =
        smoothstep(-0.18, 0.2, sunElev) * (1 - overcastMix * 0.85) * (0.35 + 0.65 * visClearFactor);
      skyMat.uniforms.uMoonScatter.value =
        nightFactor * smoothstep(-0.08, 0.22, moonElev) * (1 - overcastMix * 0.88) * visClearFactor;
      skyMat.uniforms.uLightning.value = lightningFlash;

      // 4. Starfield
      const starVis = nightFactor * (1 - overcastMix * 0.95) * visClearFactor;
      starsPoints.visible = starVis > 0.01;
      if (starsPoints.visible) {
        starsPoints.position.set(aircraftX, aircraftY, aircraftZ);
        starMat.uniforms.uTime.value = elapsed;
        starMat.uniforms.uVisibility.value = starVis;
      }

      // 5. Sun Assembly
      const sunHorizonVis = smoothstep(-0.055, 0.035, sunElev);
      const sunCloudDim = (1 - overcastMix * 0.88) * (0.25 + 0.75 * visClearFactor);
      sunGroup.visible = sunHorizonVis > 0.005;
      if (sunGroup.visible) {
        sunGroup.position.set(
          aircraftX + sunDir.x * SUN_RADIUS,
          aircraftY + sunDir.y * SUN_RADIUS,
          aircraftZ + sunDir.z * SUN_RADIUS,
        );
        sunGroup.lookAt(aircraftX, aircraftY, aircraftZ);

        const lowFactor = 1 - smoothstep(0.0, 0.28, sunElev);
        sunDiscMat.uniforms.uCoreColor.value.copy(_sunCoreNoon).lerp(_sunCoreLow, lowFactor * 0.75);
        sunDiscMat.uniforms.uCoronaColor.value.copy(_sunCoronaNoon).lerp(_sunCoronaLow, lowFactor * 0.95);
        sunDiscMat.uniforms.uVisibility.value = sunHorizonVis;
        sunDiscMat.uniforms.uCloudDim.value = sunCloudDim;
        sunDiscMat.uniforms.uTime.value = elapsed;

        sunHaloMat.color.copy(sunDiscMat.uniforms.uCoronaColor.value);
        sunHaloMat.opacity = (0.26 + 0.22 * lowFactor) * sunHorizonVis * sunCloudDim;
      }

      // 6. Moon Assembly
      const moonHorizonVis = smoothstep(-0.05, 0.04, moonElev);
      const moonCloudDim = (1 - overcastMix * 0.86) * (0.2 + 0.8 * visClearFactor);
      moonGroup.visible = moonHorizonVis > 0.005 && moonCloudDim > 0.02;
      if (moonGroup.visible) {
        moonGroup.position.set(
          aircraftX + moonDir.x * MOON_RADIUS,
          aircraftY + moonDir.y * MOON_RADIUS,
          aircraftZ + moonDir.z * MOON_RADIUS,
        );
        moonGroup.lookAt(aircraftX, aircraftY, aircraftZ);

        // Transform world sunDir into moonGroup's local space for true lunar phase lighting
        _invQuat.copy(moonGroup.quaternion).invert();
        _localSun.copy(sunDir).applyQuaternion(_invQuat).normalize();
        moonDiscMat.uniforms.uSunLocal.value.copy(_localSun);
        moonDiscMat.uniforms.uVisibility.value = moonHorizonVis * moonCloudDim;
        moonDiscMat.uniforms.uDayBlend.value = dayFactor;

        const moonLow = 1 - smoothstep(0.0, 0.22, moonElev);
        moonDiscMat.uniforms.uTint.value.copy(_moonTintNight).lerp(_moonTintLow, moonLow * 0.7);

        moonHaloMat.opacity =
          (0.04 + 0.28 * (1 - dayFactor)) * moonHorizonVis * moonCloudDim;
      }
    },
    dispose: () => {
      skyGeo.dispose();
      skyMat.dispose();
      starGeo.dispose();
      starMat.dispose();
      sunDiscGeo.dispose();
      sunDiscMat.dispose();
      sunHaloGeo.dispose();
      sunHaloMat.dispose();
      moonDiscGeo.dispose();
      moonDiscMat.dispose();
      moonHaloGeo.dispose();
      moonHaloMat.dispose();
      moonTex.dispose();
      glowTex.dispose();
      scene.remove(root);
    },
  };

  return handle;
}
