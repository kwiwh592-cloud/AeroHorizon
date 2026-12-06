import * as THREE from 'three';

export interface RunwayLightingOptions {
  includeRunwayBody?: boolean;
  includeApproachAndPapi?: boolean;
  includeTaxiwayAndBeacon?: boolean;
  taxiSide?: 1 | -1;
  intensityScale?: number;
}

export interface RunwayLightingHandle {
  group: THREE.Group;
  update: (
    nightFactor: number,
    weatherBoost: number,
    elapsedSec: number,
    cameraWorldPos?: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

interface LightRecord {
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
  size: number;
  /** 0 = steady, >0 = sequenced approach strobe (1..18), -1 = REIL strobe, -2 = green beacon, -3 = white beacon */
  mode: number;
  hasGroundPool: boolean;
  poolScale: number;
  fixtureType: 'elevated' | 'inset' | 'approach_mast' | 'none';
}

const _dummy = new THREE.Object3D();
const _tmpCol = new THREE.Color();
const _localCam = new THREE.Vector3();
const _papiRed = new THREE.Color(0xff2a2a);
const _papiWhite = new THREE.Color(0xfff7e0);

function createGroundGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.92)');
  grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.48)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function buildRunwayLighting(
  rwyLen: number,
  rwyWidth: number,
  options: RunwayLightingOptions = {},
): RunwayLightingHandle {
  const includeRunwayBody = options.includeRunwayBody ?? true;
  const includeApproachAndPapi = options.includeApproachAndPapi ?? true;
  const includeTaxiwayAndBeacon = options.includeTaxiwayAndBeacon ?? true;
  const taxiSide = options.taxiSide ?? 1;
  const intensityScale = options.intensityScale ?? 1.0;

  const group = new THREE.Group();
  const halfLen = rwyLen * 0.5;
  const halfW = rwyWidth * 0.5;
  const records: LightRecord[] = [];

  const pushLight = (
    x: number,
    y: number,
    z: number,
    hex: number,
    size: number,
    options?: {
      mode?: number;
      hasGroundPool?: boolean;
      poolScale?: number;
      fixtureType?: LightRecord['fixtureType'];
    },
  ) => {
    _tmpCol.setHex(hex);
    records.push({
      x,
      y,
      z,
      r: _tmpCol.r,
      g: _tmpCol.g,
      b: _tmpCol.b,
      size,
      mode: options?.mode ?? 0,
      hasGroundPool: options?.hasGroundPool ?? false,
      poolScale: options?.poolScale ?? 4.5,
      fixtureType: options?.fixtureType ?? 'none',
    });
  };

  if (includeRunwayBody) {
    // 1. High-Intensity Runway Edge Lights (HIRL)
    // Last 600 m toward departure/stop end (-Z) transitions to amber caution per ICAO Annex 14
    const edgeSpacing = 60;
    const edgeCount = Math.max(12, Math.floor((rwyLen - 40) / edgeSpacing));
    const amberCutoffZ = -halfLen + 600;
    for (let i = 0; i <= edgeCount; i++) {
      const z = -halfLen + 20 + (i / edgeCount) * (rwyLen - 40);
      const isCaution = z <= amberCutoffZ;
      const hex = isCaution ? 0xfbbf24 : 0xfff3d1;
      for (const side of [-1, 1]) {
        pushLight(side * (halfW + 1.5), 0.58, z, hex, 6.2, {
          hasGroundPool: true,
          poolScale: 6.4,
          fixtureType: 'elevated',
        });
      }
    }

    // 2. Runway Centerline Lights (RCL) - Flush inset every 30 m
    // Final 900m-300m alternating Red/White; final 300m solid Red
    const centerSpacing = 30;
    const centerCount = Math.max(20, Math.floor((rwyLen - 60) / centerSpacing));
    for (let i = 0; i <= centerCount; i++) {
      const z = -halfLen + 30 + (i / centerCount) * (rwyLen - 60);
      const distFromFarEnd = z - -halfLen;
      let hex = 0xfff8e7;
      if (distFromFarEnd < 300) {
        hex = 0xef4444;
      } else if (distFromFarEnd < 900 && i % 2 === 0) {
        hex = 0xef4444;
      }
      pushLight(0, 0.14, z, hex, 4.6, {
        hasGroundPool: true,
        poolScale: 3.4,
        fixtureType: 'inset',
      });
    }

    // 3. Touchdown Zone Lights (TDZL) - First 900m inward from approach threshold (+Z)
    for (let d = 60; d <= Math.min(900, rwyLen * 0.42); d += 30) {
      const z = halfLen - d;
      for (const side of [-1, 1]) {
        for (const barOffset of [-1.4, 0, 1.4]) {
          pushLight(side * 9.0 + barOffset, 0.14, z, 0xf8fafc, 4.0, {
            hasGroundPool: barOffset === 0,
            poolScale: 3.2,
            fixtureType: 'inset',
          });
        }
      }
    }

    // 4. Approach Threshold Lights (Emerald Green bar at +halfLen) + Wingbars
    for (let x = -halfW + 2; x <= halfW - 2; x += 4.4) {
      pushLight(x, 0.24, halfLen + 1.2, 0x22c55e, 6.8, {
        hasGroundPool: Math.abs(x) % 8.8 < 4.5,
        poolScale: 5.5,
        fixtureType: 'inset',
      });
    }
    for (const side of [-1, 1]) {
      for (let w = 0; w < 4; w++) {
        pushLight(side * (halfW + 3.5 + w * 2.5), 0.55, halfLen + 1.2, 0x22c55e, 7.2, {
          hasGroundPool: w === 1,
          poolScale: 6.0,
          fixtureType: 'elevated',
        });
      }
    }

    // 5. Runway End Lights (Crimson Red bar at -halfLen)
    for (let x = -halfW + 3; x <= halfW - 3; x += 6.0) {
      pushLight(x, 0.35, -halfLen - 1.2, 0xef4444, 6.8, {
        hasGroundPool: true,
        poolScale: 5.2,
        fixtureType: 'elevated',
      });
    }
  }

  if (includeApproachAndPapi) {
    // 6. Runway End Identifier Lights (REIL) - Synchronized flashing white strobes
    for (const side of [-1, 1]) {
      pushLight(side * (halfW + 9.5), 1.1, halfLen + 4.0, 0xf0f9ff, 12.5, {
        mode: -1,
        hasGroundPool: true,
        poolScale: 8.5,
        fixtureType: 'approach_mast',
      });
    }

    // 7. ALSF-2 Precision Approach Lighting System (+halfLen + 30m out to +halfLen + 720m)
    let seqIdx = 1;
    for (let d = 30; d <= 720; d += 30) {
      const z = halfLen + d;
      const mastH = 0.8 + (d / 720) * 1.4;
      const isDecisionBar = d === 300;
      const halfBarCount = isDecisionBar ? 5 : 2;
      for (let k = -halfBarCount; k <= halfBarCount; k++) {
        pushLight(k * 2.1, mastH, z, 0xfff8e8, isDecisionBar ? 7.6 : 6.4, {
          fixtureType: k === 0 || isDecisionBar ? 'approach_mast' : 'none',
        });
      }

      // Iconic ALSF-2 Red Side Row Bars along first 270m of approach
      if (d <= 270) {
        for (const side of [-1, 1]) {
          for (const rOff of [-1.2, 0, 1.2]) {
            pushLight(side * 9.5 + rOff, mastH, z, 0xef4444, 6.4, {
              fixtureType: rOff === 0 ? 'approach_mast' : 'none',
            });
          }
        }
      }

      // Sequenced Flashing "Rabbit" Strobe chasing inward toward runway threshold (d = 720 -> 180)
      if (d >= 180) {
        pushLight(0, mastH + 0.35, z, 0xe0f2fe, 14.5, {
          mode: seqIdx++,
        });
      }
    }
  }

  if (includeTaxiwayAndBeacon) {
    // 8. Taxiway Blue Edge Lights & Yellow Hold-Short Bars
    const taxiCenterX = taxiSide * 110;
    const taxiHalfW = 12;
    const taxiHalfLen = rwyLen * 0.46;
    const connectorZs = [-rwyLen * 0.35, 0, rwyLen * 0.35];
    const isNearConnector = (z: number) => connectorZs.some((cz) => Math.abs(z - cz) < 13.5);

    for (let z = -taxiHalfLen; z <= taxiHalfLen; z += 45) {
      // Outer edge of parallel taxiway (always blue)
      pushLight(taxiCenterX + taxiSide * (taxiHalfW + 0.8), 0.42, z, 0x38bdf8, 4.4, {
        hasGroundPool: true,
        poolScale: 3.6,
        fixtureType: 'elevated',
      });
      // Runway-facing edge of parallel taxiway (skip connector openings)
      if (!isNearConnector(z)) {
        pushLight(taxiCenterX - taxiSide * (taxiHalfW + 0.8), 0.42, z, 0x38bdf8, 4.4, {
          hasGroundPool: true,
          poolScale: 3.6,
          fixtureType: 'elevated',
        });
      }
    }

    const connMinX = taxiSide > 0 ? 28 : -96;
    const connMaxX = taxiSide > 0 ? 96 : -28;
    for (const cz of connectorZs) {
      // Connector blue edge lights
      for (let x = connMinX; x <= connMaxX; x += 22) {
        for (const zSide of [-1, 1]) {
          pushLight(x, 0.42, cz + zSide * 12.6, 0x38bdf8, 4.3, {
            hasGroundPool: true,
            poolScale: 3.2,
            fixtureType: 'elevated',
          });
        }
      }
      // Runway Hold-Short Amber Guard Bar across connector
      for (let hz = -9; hz <= 9; hz += 3.6) {
        pushLight(taxiSide * 44, 0.14, cz + hz, 0xf59e0b, 4.5, {
          fixtureType: 'inset',
        });
      }
    }

    // 9. Control Tower Rotating Beacon (Green + White dual head)
    pushLight(taxiSide * 185, 53.6, 140, 0x22c55e, 17.0, { mode: -2 });
    pushLight(taxiSide * 185, 53.6, 140, 0xf8fafc, 17.0, { mode: -3 });

    // 10. Terminal Apron Warm Work Illumination Pools
    for (let az = -230; az <= -10; az += 44) {
      pushLight(taxiSide * 176, 14.5, az, 0xfde68a, 8.5, {
        hasGroundPool: true,
        poolScale: 24.0,
      });
    }
  }

  // ---- Build Instanced Physical Fixtures ----
  const elevatedList = records.filter((r) => r.fixtureType === 'elevated');
  const insetList = records.filter((r) => r.fixtureType === 'inset');
  const mastList = records.filter((r) => r.fixtureType === 'approach_mast');
  const poolList = records.filter((r) => r.hasGroundPool);

  const postGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.46, 6);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.5,
    metalness: 0.3,
  });
  if (elevatedList.length > 0) {
    const elevatedPosts = new THREE.InstancedMesh(postGeo, postMat, elevatedList.length);
    for (let i = 0; i < elevatedList.length; i++) {
      const r = elevatedList[i];
      _dummy.position.set(r.x, 0.23, r.z);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      elevatedPosts.setMatrixAt(i, _dummy.matrix);
    }
    elevatedPosts.instanceMatrix.needsUpdate = true;
    elevatedPosts.computeBoundingSphere();
    group.add(elevatedPosts);
  }

  const mastGeo = new THREE.CylinderGeometry(0.09, 0.16, 1.0, 5);
  const mastMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.55,
    metalness: 0.4,
  });
  if (mastList.length > 0) {
    const mastPosts = new THREE.InstancedMesh(mastGeo, mastMat, mastList.length);
    for (let i = 0; i < mastList.length; i++) {
      const r = mastList[i];
      _dummy.position.set(r.x, r.y * 0.5, r.z);
      _dummy.scale.set(1, Math.max(0.4, r.y), 1);
      _dummy.updateMatrix();
      mastPosts.setMatrixAt(i, _dummy.matrix);
    }
    mastPosts.instanceMatrix.needsUpdate = true;
    mastPosts.computeBoundingSphere();
    group.add(mastPosts);
  }

  const insetGeo = new THREE.CylinderGeometry(0.28, 0.34, 0.08, 8);
  const insetMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.6,
    metalness: 0.5,
  });
  if (insetList.length > 0) {
    const insetBases = new THREE.InstancedMesh(insetGeo, insetMat, insetList.length);
    for (let i = 0; i < insetList.length; i++) {
      const r = insetList[i];
      _dummy.position.set(r.x, 0.03, r.z);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      insetBases.setMatrixAt(i, _dummy.matrix);
    }
    insetBases.instanceMatrix.needsUpdate = true;
    insetBases.computeBoundingSphere();
    group.add(insetBases);
  }

  // Small emissive glass bulb domes on all steady fixtures
  const bulbGeo = new THREE.SphereGeometry(0.24, 6, 6);
  const bulbMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    toneMapped: false,
  });
  if (records.length > 0) {
    const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, records.length);
    for (let i = 0; i < records.length; i++) {
      const r = records[i];
      _dummy.position.set(r.x, r.y, r.z);
      _dummy.scale.set(1, r.fixtureType === 'inset' ? 0.55 : 1.0, 1);
      _dummy.updateMatrix();
      bulbInst.setMatrixAt(i, _dummy.matrix);
      _tmpCol.setRGB(r.r, r.g, r.b);
      bulbInst.setColorAt(i, _tmpCol);
    }
    bulbInst.instanceMatrix.needsUpdate = true;
    if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;
    bulbInst.computeBoundingSphere();
    group.add(bulbInst);
  }

  // ---- Ground Light Spill Discs (Additive glow pools on runway/taxiway/apron) ----
  const glowTex = createGroundGlowTexture();
  const poolGeo = new THREE.PlaneGeometry(1, 1);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffffff,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    toneMapped: false,
  });
  let poolInst: THREE.InstancedMesh | null = null;
  if (poolList.length > 0) {
    poolInst = new THREE.InstancedMesh(poolGeo, poolMat, poolList.length);
    for (let i = 0; i < poolList.length; i++) {
      const r = poolList[i];
      const groundY = r.y > 10 ? 0.06 : 0.04;
      _dummy.position.set(r.x, groundY, r.z);
      _dummy.scale.set(r.poolScale, 1, r.poolScale);
      _dummy.updateMatrix();
      poolInst.setMatrixAt(i, _dummy.matrix);
      _tmpCol.setRGB(r.r, r.g, r.b);
      poolInst.setColorAt(i, _tmpCol);
    }
    poolInst.instanceMatrix.needsUpdate = true;
    if (poolInst.instanceColor) poolInst.instanceColor.needsUpdate = true;
    poolInst.computeBoundingSphere();
    group.add(poolInst);
  }

  // ---- Distance-Attenuated Billboard Light Halos (THREE.Points + Custom Shader) ----
  const count = records.length;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const modes = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = records[i];
    positions[i * 3] = r.x;
    positions[i * 3 + 1] = r.y;
    positions[i * 3 + 2] = r.z;
    colors[i * 3] = r.r;
    colors[i * 3 + 1] = r.g;
    colors[i * 3 + 2] = r.b;
    sizes[i] = r.size;
    modes[i] = r.mode;
  }

  const pointGeo = new THREE.BufferGeometry();
  pointGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  pointGeo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  pointGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  pointGeo.setAttribute('aMode', new THREE.BufferAttribute(modes, 1));
  pointGeo.computeBoundingSphere();

  const pointMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aMode;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(14.0, -mvPosition.z);

        float pulse = 1.0;
        if (aMode > 0.5) {
          // ALSF-2 sequenced approach "rabbit" strobes (1..18)
          float phase = fract(uTime * 2.15) * 18.0;
          float dPhase = abs(phase - (aMode - 1.0));
          dPhase = min(dPhase, 18.0 - dPhase);
          pulse = smoothstep(1.35, 0.0, dPhase) * 1.45;
        } else if (aMode < -2.5) {
          // Airport beacon white flash (opposite phase from green)
          pulse = pow(max(0.0, sin(uTime * 1.65 + 3.14159)), 12.0) * 1.5;
        } else if (aMode < -1.5) {
          // Airport beacon green flash
          pulse = pow(max(0.0, sin(uTime * 1.65)), 12.0) * 1.5;
        } else if (aMode < -0.5) {
          // REIL threshold strobe flash (~2 Hz)
          pulse = smoothstep(0.65, 0.98, sin(uTime * 12.5)) * 1.35;
        }

        float farFade = 1.0 - smoothstep(11500.0, 20000.0, dist);
        // Perspective size with minimum readable angular footprint at 2-7 km on approach
        float projSize = (aSize * 210.0) / dist;
        float minPx = aSize * 0.48 * mix(0.45, 1.05, uIntensity);
        gl_PointSize = clamp(max(projSize, minPx) * uPixelRatio * (0.72 + 0.55 * min(pulse, 1.4)), 1.5, 42.0);
        gl_Position = projectionMatrix * mvPosition;

        vColor = aColor;
        vAlpha = uIntensity * pulse * farFade * smoothstep(3.0, 12.0, -mvPosition.z);
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float r2 = dot(uv, uv) * 4.0;
        if (r2 > 1.0 || vAlpha <= 0.005) discard;
        float core = exp(-r2 * 10.5);
        float halo = exp(-r2 * 3.4) * 0.65;
        vec3 col = mix(vColor, vec3(1.0), core * 0.78);
        float alpha = clamp((core + halo) * vAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  const haloPoints = new THREE.Points(pointGeo, pointMat);
  haloPoints.frustumCulled = false;
  group.add(haloPoints);

  // ---- Dynamic Live PAPI (Precision Approach Path Indicator) ----
  const papiGroup = new THREE.Group();
  const papiZ = rwyLen * 0.34;
  const papiThresholdsDeg = [2.5, 2.8, 3.2, 3.5]; // p=0 (closest runway) -> p=3 (outermost)
  const papiHousingGeo = new THREE.BoxGeometry(2.6, 1.15, 1.4);
  const papiHousingMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.65,
    metalness: 0.4,
  });
  const papiLensGeo = new THREE.PlaneGeometry(1.7, 0.68);
  const papiMaterials: THREE.MeshBasicMaterial[] = [];
  const papiHaloMaterials: THREE.SpriteMaterial[] = [];

  if (includeApproachAndPapi) {
    for (let p = 0; p < 4; p++) {
      const px = -halfW - 14 - p * 5.2;
      const housing = new THREE.Mesh(papiHousingGeo, papiHousingMat);
      housing.position.set(px, 0.65, papiZ);
      papiGroup.add(housing);

      const initHex = p < 2 ? 0xfff7e0 : 0xff2a2a;
      const lensMat = new THREE.MeshBasicMaterial({
        color: initHex,
        toneMapped: false,
      });
      papiMaterials.push(lensMat);
      const lens = new THREE.Mesh(papiLensGeo, lensMat);
      lens.position.set(px, 0.72, papiZ + 0.73);
      papiGroup.add(lens);

      const spriteMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: initHex,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      papiHaloMaterials.push(spriteMat);
      const sprite = new THREE.Sprite(spriteMat);
      sprite.position.set(px, 0.72, papiZ + 0.9);
      sprite.scale.set(6.5, 6.5, 1);
      papiGroup.add(sprite);
    }
    group.add(papiGroup);
  }

  const update = (
    nightFactor: number,
    weatherBoost: number,
    elapsedSec: number,
    cameraWorldPos?: THREE.Vector3,
  ) => {
    const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
    const wb = THREE.MathUtils.clamp(weatherBoost, 0, 1);
    // Runway lights remain crisp in dusk/night/fog, gently dimmed in bright midday sun
    const runwayIntensity =
      THREE.MathUtils.clamp(0.18 + nf * 0.88 + wb * 0.58, 0.18, 1.15) * intensityScale;

    pointMat.uniforms.uTime.value = elapsedSec;
    pointMat.uniforms.uIntensity.value = runwayIntensity;

    // Ground glow pools glow strongest at night and in heavy overcast/rain
    poolMat.opacity = THREE.MathUtils.clamp((nf * 0.46 + wb * 0.16) * intensityScale, 0.02, 0.52);
    if (poolInst) poolInst.visible = poolMat.opacity > 0.03;

    // Update live glideslope PAPI guidance colors when camera is within 18 km on approach
    if (includeApproachAndPapi && cameraWorldPos && papiMaterials.length === 4) {
      _localCam.copy(cameraWorldPos);
      group.worldToLocal(_localCam);
      const dz = _localCam.z - papiZ;
      if (dz > 20 && dz < 18000 && Math.abs(_localCam.x) < 4000) {
        const angleDeg = Math.atan2(Math.max(0, _localCam.y), dz) * (180 / Math.PI);
        for (let p = 0; p < 4; p++) {
          const isWhite = angleDeg >= papiThresholdsDeg[p];
          const col = isWhite ? _papiWhite : _papiRed;
          papiMaterials[p].color.copy(col);
          papiHaloMaterials[p].color.copy(col);
          papiHaloMaterials[p].opacity = THREE.MathUtils.clamp(0.45 + nf * 0.5 + wb * 0.25, 0.4, 1.0);
        }
      }
    }
  };

  const dispose = () => {
    glowTex.dispose();
    postGeo.dispose();
    postMat.dispose();
    mastGeo.dispose();
    mastMat.dispose();
    insetGeo.dispose();
    insetMat.dispose();
    bulbGeo.dispose();
    bulbMat.dispose();
    poolGeo.dispose();
    poolMat.dispose();
    pointGeo.dispose();
    pointMat.dispose();
    papiHousingGeo.dispose();
    papiHousingMat.dispose();
    papiLensGeo.dispose();
    papiMaterials.forEach((m) => m.dispose());
    papiHaloMaterials.forEach((m) => m.dispose());
  };

  return { group, update, dispose };
}
