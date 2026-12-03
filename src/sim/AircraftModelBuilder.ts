import * as THREE from 'three';
import {
  AircraftId,
  AircraftLivery,
  AircraftSpec,
  FlightState,
} from '../types/aviation';
import {
  createEngineTexture,
  createFuselageTexture,
  createTailTexture,
} from './AircraftLiveryPainter';

export interface AircraftModelHandle {
  root: THREE.Group;
  exteriorGroup: THREE.Group;
  updateAnimations: (state: FlightState, dt: number, elapsed: number) => void;
  dispose: () => void;
}

function applyTailSilhouetteUVs(
  geo: THREE.BufferGeometry,
  zMin: number,
  zMax: number,
  yMin: number,
  yMax: number,
) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const zSpan = Math.max(0.01, zMax - zMin);
  const ySpan = Math.max(0.01, yMax - yMin);

  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    const nx = norm.getX(i);
    const uNorm = THREE.MathUtils.clamp((z - zMin) / zSpan, 0, 1);
    const vNorm = THREE.MathUtils.clamp((y - yMin) / ySpan, 0, 1);
    const u = nx > 0.05 ? 1.0 - uNorm * 0.5 : uNorm * 0.5;
    uv.setXY(i, u, vNorm);
  }
  uv.needsUpdate = true;
}

export function getFuselageCenterY(spec: AircraftSpec): number {
  return 3.25 + Math.max(0, spec.fuselageRadiusM - 2.0) * 1.1;
}

export function buildAircraftModel(
  spec: AircraftSpec,
  livery: AircraftLivery,
  maxAnisotropy: number,
): AircraftModelHandle {
  const root = new THREE.Group();
  const exteriorGroup = new THREE.Group();
  root.add(exteriorGroup);

  const isBoeing = spec.manufacturer === 'Boeing';
  const isB787 = spec.id === AircraftId.B787;
  const halfLen = spec.lengthM * 0.5;
  const r = spec.fuselageRadiusM;
  const fuselageCenterY = getFuselageCenterY(spec);
  const aniso = Math.min(8, maxAnisotropy);

  // Livery Textures
  const fuselageTex = createFuselageTexture(livery, spec);
  fuselageTex.anisotropy = aniso;

  const tailTex = createTailTexture(livery);
  tailTex.anisotropy = aniso;

  const engineTex = createEngineTexture(livery);
  engineTex.anisotropy = aniso;

  // Materials
  const fuselageMat = new THREE.MeshPhysicalMaterial({
    map: fuselageTex,
    roughness: 0.25,
    metalness: 0.1,
    clearcoat: 0.78,
    clearcoatRoughness: 0.15,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0xdce3ec,
    roughness: 0.34,
    metalness: 0.26,
  });
  const tailMat = new THREE.MeshPhysicalMaterial({
    map: tailTex,
    roughness: 0.28,
    metalness: 0.12,
    clearcoat: 0.72,
    clearcoatRoughness: 0.16,
  });
  const wingletMat = new THREE.MeshPhysicalMaterial({
    color: livery.tailColor,
    roughness: 0.28,
    metalness: 0.15,
    clearcoat: 0.7,
  });
  const wingletAccentMat = new THREE.MeshPhysicalMaterial({
    color: livery.accentColor,
    roughness: 0.3,
    metalness: 0.18,
    clearcoat: 0.65,
  });
  const engineCowlingMat = new THREE.MeshPhysicalMaterial({
    map: engineTex,
    roughness: 0.26,
    metalness: 0.18,
    clearcoat: 0.7,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.16,
    metalness: 0.92,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.55,
    metalness: 0.65,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.9,
    metalness: 0.05,
  });

  // 1. Fuselage via LatheGeometry (smooth nose, segmented cabin, tapered tailcone)
  const lathePts: THREE.Vector2[] = [];
  const noseLen = isB787 ? 8.4 : isBoeing ? 5.6 : 4.8;
  const tailLen = isB787 ? 13.5 : 9.5;
  const cabinLen = spec.lengthM - noseLen - tailLen;

  // Nose profile (B787 has a long sleek aerodynamic composite nose)
  const noseSegs = 16;
  const nosePow = isB787 ? 0.64 : isBoeing ? 0.78 : 0.68;
  for (let i = 0; i <= noseSegs; i++) {
    const t = i / noseSegs;
    const rad = r * Math.pow(Math.sin(t * Math.PI * 0.5), nosePow);
    const zPos = -halfLen + t * noseLen;
    lathePts.push(new THREE.Vector2(rad, zPos));
  }
  // Subdivided cylindrical cabin for crisp shading & linear UV interpolation
  const cabinSegs = 16;
  for (let i = 1; i <= cabinSegs; i++) {
    const t = i / cabinSegs;
    const zPos = -halfLen + noseLen + t * cabinLen;
    lathePts.push(new THREE.Vector2(r, zPos));
  }
  // Tailcone taper
  const tailSegs = 12;
  for (let i = 1; i <= tailSegs; i++) {
    const t = i / tailSegs;
    const rad = Math.max(0.18, r * (1 - Math.pow(t, 1.35)));
    const zPos = -halfLen + noseLen + cabinLen + t * tailLen;
    lathePts.push(new THREE.Vector2(rad, zPos));
  }
  lathePts.push(new THREE.Vector2(0, halfLen));

  const fuselageGeo = new THREE.LatheGeometry(lathePts, 48);
  fuselageGeo.rotateX(Math.PI / 2); // Align lathe Y axis along Z (nose at -Z, tail at +Z)

  // Remap V linearly along fuselage Z so nose->tail spans canvasY 0..H cleanly
  const fPos = fuselageGeo.attributes.position;
  const fUv = fuselageGeo.attributes.uv;
  for (let i = 0; i < fPos.count; i++) {
    const z = fPos.getZ(i);
    const zNorm = THREE.MathUtils.clamp((z + halfLen) / spec.lengthM, 0, 1);
    fUv.setY(i, 1 - zNorm);
  }
  fUv.needsUpdate = true;

  const fuselageMesh = new THREE.Mesh(fuselageGeo, fuselageMat);
  fuselageMesh.position.y = fuselageCenterY;
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  exteriorGroup.add(fuselageMesh);

  // Belly Wing-box Fairing
  const fairing = new THREE.Mesh(
    new THREE.CapsuleGeometry(r * 0.82, 8.2, 6, 16),
    new THREE.MeshStandardMaterial({ color: livery.bellyColor, roughness: 0.4, metalness: 0.2 }),
  );
  fairing.rotation.x = Math.PI / 2;
  fairing.scale.set(1.06, 1, 0.48);
  fairing.position.set(0, fuselageCenterY - r * 0.68, 0.8);
  exteriorGroup.add(fairing);

  // 2. Swept Main Wings (ExtrudeGeometry with airfoil thickness + Flap Track Fairings + Winglet/Sharklet/Raked Tip)
  const halfSpan = spec.wingspanM * 0.5;
  const wingZ = isB787 ? 0.6 : 0.2;
  const wingY = fuselageCenterY - r * 0.45;
  const rootChordFwd = isB787 ? -5.2 : -3.4;
  const rootChordAft = isB787 ? 4.0 : 2.4;
  const tipSweepLead = isB787 ? 9.6 : 2.8;
  const tipSweepTrail = isB787 ? 11.4 : 4.4;
  const baseDihedral = isB787 ? 0.092 : 0.085;

  const createWingHalf = (side: -1 | 1) => {
    const wingGroup = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, rootChordFwd); // Root leading edge
    shape.lineTo(side * (halfSpan - (isB787 ? 2.4 : 1.2)), tipSweepLead); // Tip leading edge
    shape.lineTo(side * (halfSpan - (isB787 ? 2.4 : 1.2)), tipSweepTrail); // Tip trailing edge
    shape.lineTo(0, rootChordAft); // Root trailing edge
    shape.closePath();

    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: isB787 ? 0.48 : 0.34,
      bevelEnabled: true,
      bevelThickness: isB787 ? 0.18 : 0.14,
      bevelSize: isB787 ? 0.24 : 0.18,
      bevelSegments: 2,
    });
    geo.rotateX(Math.PI / 2);
    const wingMesh = new THREE.Mesh(geo, wingMat);
    wingMesh.rotation.z = side * baseDihedral;
    wingMesh.castShadow = true;
    wingMesh.receiveShadow = true;
    wingGroup.add(wingMesh);

    // Underwing Flap Track Fairings ("Canoes")
    const podPositions = isB787 ? [5.8, 10.6, 15.8, 21.2] : [4.2, 7.8, 11.4];
    for (const podX of podPositions) {
      const pod = new THREE.Mesh(
        new THREE.CapsuleGeometry(isB787 ? 0.23 : 0.18, isB787 ? 2.4 : 1.8, 4, 8),
        wingMat,
      );
      pod.rotation.x = Math.PI / 2;
      pod.position.set(
        side * podX,
        Math.sin(baseDihedral) * podX - 0.28,
        (isB787 ? 3.2 : 1.8) + (podX / halfSpan) * (isB787 ? 7.6 : 2.2),
      );
      wingGroup.add(pod);
    }

    // Wingtip Treatment: Raked Wingtip (B787), Split Scimitar (B737), or Sharklet (Airbus)
    const tipX = side * (halfSpan - (isB787 ? 2.4 : 1.25));
    const tipY = Math.sin(baseDihedral) * Math.abs(tipX);
    if (isB787) {
      // Swept composite raked wingtip extending outward, aft, and subtly upward
      const rakeShape = new THREE.Shape();
      rakeShape.moveTo(0, tipSweepLead);
      rakeShape.lineTo(side * 2.55, tipSweepLead + 2.35);
      rakeShape.lineTo(side * 2.65, tipSweepLead + 2.85);
      rakeShape.lineTo(0, tipSweepTrail);
      rakeShape.closePath();

      const rakeGeo = new THREE.ExtrudeGeometry(rakeShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.06,
        bevelSegments: 2,
      });
      rakeGeo.rotateX(Math.PI / 2);
      const rakedTip = new THREE.Mesh(rakeGeo, wingletMat);
      rakedTip.position.set(tipX, tipY + 0.06, 0);
      rakedTip.rotation.z = side * 0.14;
      wingGroup.add(rakedTip);

      const rakeStripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.12, 0.26), wingletAccentMat);
      rakeStripe.position.set(tipX + side * 1.15, tipY + 0.22, tipSweepLead + 1.55);
      rakeStripe.rotation.y = side * -0.72;
      rakeStripe.rotation.z = side * 0.14;
      wingGroup.add(rakeStripe);
    } else {
      const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.15, 1.25), wingletMat);
      winglet.position.set(tipX, tipY + 0.96, 3.6);
      winglet.rotation.z = -side * 0.22;
      winglet.rotation.x = -0.35;
      wingGroup.add(winglet);

      const wingletStripe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 1.18), wingletAccentMat);
      wingletStripe.position.set(tipX, tipY + 1.55, 3.45);
      wingletStripe.rotation.z = -side * 0.22;
      wingletStripe.rotation.x = -0.35;
      wingGroup.add(wingletStripe);

      if (isBoeing) {
        // Lower ventral strake of split scimitar winglet on 737
        const lowerStrake = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, 0.8), wingletMat);
        lowerStrake.position.set(tipX, tipY - 0.4, 3.8);
        lowerStrake.rotation.z = side * 0.35;
        wingGroup.add(lowerStrake);
      }
    }

    // Animated Flap & Aileron Surfaces
    const flapPivot = new THREE.Group();
    flapPivot.position.set(
      side * (isB787 ? 9.8 : 5.8),
      Math.sin(baseDihedral) * (isB787 ? 9.8 : 5.8) - 0.1,
      isB787 ? 5.8 : 3.0,
    );
    flapPivot.rotation.y = side * (isB787 ? -0.34 : -0.22);
    flapPivot.rotation.z = side * baseDihedral;
    const flapMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isB787 ? 12.2 : 7.2, 0.14, isB787 ? 1.65 : 1.15),
      wingMat,
    );
    flapMesh.position.z = isB787 ? 0.65 : 0.45;
    flapPivot.add(flapMesh);
    wingGroup.add(flapPivot);

    const aileronPivot = new THREE.Group();
    const ailX = halfSpan - (isB787 ? 6.8 : 4.2);
    aileronPivot.position.set(
      side * ailX,
      Math.sin(baseDihedral) * ailX - 0.05,
      isB787 ? 9.3 : 3.8,
    );
    aileronPivot.rotation.y = side * (isB787 ? -0.36 : -0.28);
    aileronPivot.rotation.z = side * baseDihedral;
    const aileronMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isB787 ? 5.4 : 3.4, 0.11, isB787 ? 0.92 : 0.7),
      wingMat,
    );
    aileronMesh.position.z = 0.34;
    aileronPivot.add(aileronMesh);
    wingGroup.add(aileronPivot);

    // Animated Spoilers on upper wing surface
    const spoilerPivot = new THREE.Group();
    const splX = isB787 ? 10.4 : 6.2;
    spoilerPivot.position.set(
      side * splX,
      Math.sin(baseDihedral) * splX + 0.2,
      isB787 ? 4.4 : 2.1,
    );
    spoilerPivot.rotation.y = side * (isB787 ? -0.34 : -0.22);
    spoilerPivot.rotation.z = side * baseDihedral;
    const spoilerMesh = new THREE.Mesh(
      new THREE.BoxGeometry(isB787 ? 9.8 : 5.8, 0.07, isB787 ? 1.1 : 0.85),
      darkMetalMat,
    );
    spoilerMesh.position.z = 0.45;
    spoilerPivot.add(spoilerMesh);
    wingGroup.add(spoilerPivot);

    // Navigation Lights at Wingtips (Port=Red, Starboard=Green)
    const navColor = side === -1 ? 0xef4444 : 0x22c55e;
    const navX = isB787 ? tipX + side * 2.5 : tipX;
    const navY = isB787 ? tipY + 0.36 : tipY + 0.05;
    const navZ = isB787 ? tipSweepLead + 2.35 : 2.8;
    const navLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 10, 10),
      new THREE.MeshBasicMaterial({ color: navColor }),
    );
    navLamp.position.set(navX, navY, navZ);
    wingGroup.add(navLamp);

    const strobeLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
    );
    strobeLamp.position.set(navX, navY + 0.03, isB787 ? navZ + 0.55 : 4.3);
    wingGroup.add(strobeLamp);

    wingGroup.position.set(0, wingY, wingZ);
    exteriorGroup.add(wingGroup);
    return { wingGroup, flapPivot, aileronPivot, spoilerPivot, strobeLamp };
  };

  const leftWing = createWingHalf(-1);
  const rightWing = createWingHalf(1);

  // 3. Twin Underwing Turbofan Engines (GEnx-1B Chevron Nacelles on B787)
  const fanRotors: THREE.Group[] = [];
  const engScale = isB787 ? 1.38 : 1.0;
  for (const side of [-1, 1]) {
    const engGroup = new THREE.Group();
    const engX = side * (isB787 ? 9.8 : 6.1);
    const engY = wingY + Math.sin(baseDihedral) * (isB787 ? 9.8 : 6.1) - (isB787 ? 1.65 : 1.35);
    const engZ = wingZ - (isB787 ? 1.15 : 1.3);

    // Pylon
    const pylon = new THREE.Mesh(
      new THREE.BoxGeometry(0.34 * engScale, 1.15 * engScale, 2.7 * engScale),
      wingMat,
    );
    pylon.position.set(0, 0.78 * engScale, 0.65 * engScale);
    engGroup.add(pylon);

    // Outer Painted Nacelle Barrel
    const nacelle = new THREE.Mesh(
      new THREE.CylinderGeometry(1.08 * engScale, 1.02 * engScale, 3.6 * engScale, 32, 1, true),
      engineCowlingMat,
    );
    nacelle.rotation.x = Math.PI / 2;
    if (isBoeing && !isB787) nacelle.scale.set(1.06, 1, 0.92);
    nacelle.castShadow = true;
    engGroup.add(nacelle);

    // Inner dark acoustic fan duct liner
    const innerDuct = new THREE.Mesh(
      new THREE.CylinderGeometry(0.94 * engScale, 0.88 * engScale, 3.1 * engScale, 24, 1, true),
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.7,
        metalness: 0.3,
        side: THREE.BackSide,
      }),
    );
    innerDuct.rotation.x = Math.PI / 2;
    if (isBoeing && !isB787) innerDuct.scale.set(1.05, 1, 0.91);
    engGroup.add(innerDuct);

    // Chrome Intake Lip
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(1.04 * engScale, 0.11 * engScale, 12, 32),
      chromeMat,
    );
    lip.position.z = -1.78 * engScale;
    if (isBoeing && !isB787) lip.scale.set(1.06, 0.92, 1);
    engGroup.add(lip);

    // Signature B787 GEnx Serrated Noise-Reducing Chevron Nozzle Teeth
    if (isB787) {
      const chevronCount = 16;
      const toothGeo = new THREE.ConeGeometry(0.2 * engScale, 0.52 * engScale, 4);
      const chevronRingRadius = 1.0 * engScale;
      for (let c = 0; c < chevronCount; c++) {
        const a = (c / chevronCount) * Math.PI * 2;
        const tooth = new THREE.Mesh(toothGeo, engineCowlingMat);
        tooth.position.set(
          Math.cos(a) * chevronRingRadius,
          Math.sin(a) * chevronRingRadius,
          1.96 * engScale,
        );
        tooth.rotation.x = Math.PI / 2;
        tooth.rotation.z = a;
        engGroup.add(tooth);
      }
    }

    // Exhaust Cone
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.62 * engScale, 1.55 * engScale, 20),
      darkMetalMat,
    );
    cone.rotation.x = Math.PI / 2;
    cone.position.z = 2.25 * engScale;
    engGroup.add(cone);

    // Spinning N1 Fan Rotor + Spiral Spinner
    const rotor = new THREE.Group();
    rotor.position.z = -1.42 * engScale;
    const spinner = new THREE.Mesh(
      new THREE.ConeGeometry(0.32 * engScale, 0.7 * engScale, 16),
      darkMetalMat,
    );
    spinner.rotation.x = -Math.PI / 2;
    rotor.add(spinner);

    // White safety spiral mark on spinner nose
    const spinnerTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.14 * engScale, 0.28 * engScale, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }),
    );
    spinnerTip.rotation.x = -Math.PI / 2;
    spinnerTip.position.z = -0.22 * engScale;
    rotor.add(spinnerTip);

    const bladeGeo = new THREE.BoxGeometry(0.16 * engScale, 0.92 * engScale, 0.04 * engScale);
    for (let b = 0; b < 18; b++) {
      const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
      const a = (b / 18) * Math.PI * 2;
      blade.position.set(Math.cos(a) * 0.52 * engScale, Math.sin(a) * 0.52 * engScale, 0);
      blade.rotation.z = a + Math.PI / 2;
      blade.rotation.y = 0.35;
      rotor.add(blade);
    }
    engGroup.add(rotor);
    fanRotors.push(rotor);

    engGroup.position.set(engX, engY, engZ);
    exteriorGroup.add(engGroup);
  }

  // 4. Empennage (Vertical Fin + Seamless Swept Rudder, Horizontal Stabilizers + Elevators)
  const tailScale = isB787 ? 1.42 : 1.0;
  const tailZ = halfLen - (isB787 ? 6.4 : 4.2);
  const finBaseY = fuselageCenterY + r * 0.52;
  const finStartZ = tailZ - 1.6 * tailScale;

  // Vertical Stabilizer with dorsal fillet forward of hinge line
  const vFinShape = new THREE.Shape();
  vFinShape.moveTo(-1.3 * tailScale, 0); // Dorsal fillet forward toe
  vFinShape.lineTo(0.1 * tailScale, 1.0 * tailScale); // Leading edge root
  vFinShape.lineTo(3.85 * tailScale, 6.8 * tailScale); // Fin tip leading
  vFinShape.lineTo(4.55 * tailScale, 6.8 * tailScale); // Fin tip hinge
  vFinShape.lineTo(3.1 * tailScale, 0); // Hinge root
  vFinShape.closePath();

  const vFinGeo = new THREE.ExtrudeGeometry(vFinShape, {
    depth: 0.22 * tailScale,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.07,
    bevelSegments: 2,
  });
  vFinGeo.rotateY(-Math.PI / 2);
  vFinGeo.translate(0.11 * tailScale, 0, 0);
  applyTailSilhouetteUVs(vFinGeo, 0.0, 5.7 * tailScale, 0.0, 6.8 * tailScale);

  const vFin = new THREE.Mesh(vFinGeo, tailMat);
  vFin.position.set(0, finBaseY, finStartZ);
  vFin.castShadow = true;
  exteriorGroup.add(vFin);

  // Seamless Swept Rudder aligned to the fin trailing edge
  const rudderShape = new THREE.Shape();
  rudderShape.moveTo(3.12 * tailScale, 0);
  rudderShape.lineTo(4.57 * tailScale, 6.8 * tailScale);
  rudderShape.lineTo(5.68 * tailScale, 6.8 * tailScale);
  rudderShape.lineTo(4.25 * tailScale, 0);
  rudderShape.closePath();

  const rudderGeo = new THREE.ExtrudeGeometry(rudderShape, {
    depth: 0.16 * tailScale,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  rudderGeo.rotateY(-Math.PI / 2);
  rudderGeo.translate(0.08 * tailScale, 0, 0);
  applyTailSilhouetteUVs(rudderGeo, 0.0, 5.7 * tailScale, 0.0, 6.8 * tailScale);
  // Shift rudder geometry around the hinge line midpoint
  rudderGeo.translate(0, -3.4 * tailScale, -3.84 * tailScale);

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, finBaseY + 3.4 * tailScale, finStartZ + 3.84 * tailScale);
  const rudderMesh = new THREE.Mesh(rudderGeo, tailMat);
  rudderMesh.castShadow = true;
  rudderPivot.add(rudderMesh);
  exteriorGroup.add(rudderPivot);

  // Horizontal Stabilizers & Elevators
  const elevatorPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const hShape = new THREE.Shape();
    hShape.moveTo(0, -1.6 * tailScale);
    hShape.lineTo(side * 6.4 * tailScale, 1.4 * tailScale);
    hShape.lineTo(side * 6.4 * tailScale, 2.5 * tailScale);
    hShape.lineTo(0, 1.1 * tailScale);
    hShape.closePath();
    const hGeo = new THREE.ExtrudeGeometry(hShape, {
      depth: 0.18 * tailScale,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    hGeo.rotateX(Math.PI / 2);
    const hStab = new THREE.Mesh(hGeo, wingMat);
    hStab.position.set(0, fuselageCenterY + 0.35 * tailScale, tailZ + 1.4 * tailScale);
    hStab.rotation.z = side * 0.1;
    exteriorGroup.add(hStab);

    const elevPivot = new THREE.Group();
    elevPivot.position.set(side * 3.2 * tailScale, fuselageCenterY + 0.65 * tailScale, tailZ + 3.1 * tailScale);
    elevPivot.rotation.y = side * -0.35;
    const elevMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.2 * tailScale, 0.1 * tailScale, 0.85 * tailScale),
      wingMat,
    );
    elevMesh.position.z = 0.35 * tailScale;
    elevPivot.add(elevMesh);
    exteriorGroup.add(elevPivot);
    elevatorPivots.push(elevPivot);
  }

  // 5. Retractable Tricycle Landing Gear (Multi-part Struts, Drag Braces, Wheel Hubs & Bogies)
  const tireGroundY = 0.03;
  const wheelHubMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.3,
    metalness: 0.72,
  });

  // Nose Gear Assembly
  const noseMountY = fuselageCenterY - r * 0.68;
  const noseTireR = isB787 ? 0.45 : 0.36;
  const noseAxleY = -noseMountY + noseTireR + tireGroundY;
  const noseStrutLen = Math.max(0.6, Math.abs(noseAxleY));
  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, noseMountY, -halfLen + (isB787 ? 7.8 : 5.2));

  const noseUpperBarrelLen = noseStrutLen * 0.64;
  const noseUpperBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isB787 ? 0.145 : 0.115, isB787 ? 0.135 : 0.105, noseUpperBarrelLen, 14),
    wingMat,
  );
  noseUpperBarrel.position.y = -noseUpperBarrelLen * 0.5;

  const noseOleoLen = noseStrutLen - noseUpperBarrelLen + 0.08;
  const noseOleoPiston = new THREE.Mesh(
    new THREE.CylinderGeometry(isB787 ? 0.1 : 0.08, isB787 ? 0.1 : 0.08, noseOleoLen, 12),
    chromeMat,
  );
  noseOleoPiston.position.y = -noseUpperBarrelLen - noseOleoLen * 0.5 + 0.08;

  const noseDragBrace = new THREE.Mesh(
    new THREE.CylinderGeometry(0.045, 0.045, noseStrutLen * 0.68, 8),
    darkMetalMat,
  );
  noseDragBrace.position.set(0, -noseStrutLen * 0.34, 0.24);
  noseDragBrace.rotation.x = 0.52;

  const noseAxleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.075, 0.72, 12),
    darkMetalMat,
  );
  noseAxleBar.rotation.z = Math.PI / 2;
  noseAxleBar.position.y = noseAxleY;

  noseGearPivot.add(noseUpperBarrel, noseOleoPiston, noseDragBrace, noseAxleBar);

  const noseWheels: THREE.Mesh[] = [];
  for (const wx of [-0.26, 0.26]) {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(noseTireR, noseTireR, 0.21, 20), tireMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(wx, noseAxleY, 0);
    tire.castShadow = true;

    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(noseTireR * 0.56, noseTireR * 0.56, 0.225, 16),
      wheelHubMat,
    );
    rim.rotation.z = Math.PI / 2;
    rim.position.set(wx, noseAxleY, 0);

    noseGearPivot.add(tire, rim);
    noseWheels.push(tire);
  }
  exteriorGroup.add(noseGearPivot);

  // Left & Right Main Landing Gear Assemblies (anchored into underwing box)
  const mainTireR = isB787 ? 0.6 : 0.52;
  const mainGearX = isB787 ? 4.9 : 3.65;
  const mainGearZ = isB787 ? 2.9 : 1.5;
  const mainMountY = wingY + Math.sin(baseDihedral) * mainGearX - 0.14;
  const mainAxleY = -mainMountY + mainTireR + tireGroundY;
  const mainStrutLen = Math.max(0.8, Math.abs(mainAxleY));
  const mainGearPivots: Array<{ pivot: THREE.Group; side: -1 | 1; wheels: THREE.Mesh[] }> = [];

  for (const side of [-1, 1] as const) {
    const pivot = new THREE.Group();
    pivot.position.set(side * mainGearX, mainMountY, mainGearZ);

    const upperLen = mainStrutLen * 0.66;
    const upperStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(isB787 ? 0.2 : 0.15, isB787 ? 0.18 : 0.135, upperLen, 14),
      wingMat,
    );
    upperStrut.position.y = -upperLen * 0.5;
    pivot.add(upperStrut);

    const lowerLen = mainStrutLen - upperLen + 0.1;
    const lowerOleo = new THREE.Mesh(
      new THREE.CylinderGeometry(isB787 ? 0.145 : 0.11, isB787 ? 0.145 : 0.11, lowerLen, 12),
      chromeMat,
    );
    lowerOleo.position.y = -upperLen - lowerLen * 0.5 + 0.1;
    pivot.add(lowerOleo);

    // Side-stay diagonal brace & torque link knee
    const braceLen = mainStrutLen * 0.74;
    const sideStay = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.055, braceLen, 10),
      darkMetalMat,
    );
    sideStay.position.set(-side * 0.52, -mainStrutLen * 0.34, 0);
    sideStay.rotation.z = side * 0.68;
    pivot.add(sideStay);

    const torqueLink = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.38, 0.22), darkMetalMat);
    torqueLink.position.set(0, -upperLen + 0.05, 0.2);
    pivot.add(torqueLink);

    const wheelY = mainAxleY;
    const wheels: THREE.Mesh[] = [];
    if (isB787) {
      // Widebody 4-wheel tandem bogie beam + twin axles
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 1.56), darkMetalMat);
      beam.position.set(0, wheelY, 0);
      pivot.add(beam);

      for (const bz of [-0.68, 0.68]) {
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.94, 12), darkMetalMat);
        axle.rotation.z = Math.PI / 2;
        axle.position.set(0, wheelY, bz);
        pivot.add(axle);

        for (const wx of [-0.38, 0.38]) {
          const tire = new THREE.Mesh(new THREE.CylinderGeometry(mainTireR, mainTireR, 0.3, 22), tireMat);
          tire.rotation.z = Math.PI / 2;
          tire.position.set(wx, wheelY, bz);
          tire.castShadow = true;

          const rim = new THREE.Mesh(
            new THREE.CylinderGeometry(mainTireR * 0.54, mainTireR * 0.54, 0.315, 16),
            wheelHubMat,
          );
          rim.rotation.z = Math.PI / 2;
          rim.position.set(wx, wheelY, bz);

          pivot.add(tire, rim);
          wheels.push(tire);
        }
      }
    } else {
      const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.78, 12), darkMetalMat);
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, wheelY, 0);
      pivot.add(axle);

      for (const wx of [-0.29, 0.29]) {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(mainTireR, mainTireR, 0.27, 22), tireMat);
        tire.rotation.z = Math.PI / 2;
        tire.position.set(wx, wheelY, 0);
        tire.castShadow = true;

        const rim = new THREE.Mesh(
          new THREE.CylinderGeometry(mainTireR * 0.54, mainTireR * 0.54, 0.285, 16),
          wheelHubMat,
        );
        rim.rotation.z = Math.PI / 2;
        rim.position.set(wx, wheelY, 0);

        pivot.add(tire, rim);
        wheels.push(tire);
      }
    }
    exteriorGroup.add(pivot);
    mainGearPivots.push({ pivot, side, wheels });
  }

  // Landing Light Glow Cones
  const ldgGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.85,
  });
  const ldgLightMesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), ldgGlowMat);
  ldgLightMesh.position.set(0, -noseStrutLen * 0.55, -0.18);
  noseGearPivot.add(ldgLightMesh);

  let fanAngle = 0;

  const updateAnimations = (state: FlightState, dt: number, elapsed: number) => {
    // Control surfaces
    const aileronDefl = state.aileronInput * 0.38;
    leftWing.aileronPivot.rotation.x = THREE.MathUtils.damp(leftWing.aileronPivot.rotation.x, -aileronDefl, 12, dt);
    rightWing.aileronPivot.rotation.x = THREE.MathUtils.damp(rightWing.aileronPivot.rotation.x, aileronDefl, 12, dt);

    const flapDefl = state.flapsActual * 0.58;
    leftWing.flapPivot.rotation.x = flapDefl;
    rightWing.flapPivot.rotation.x = flapDefl;

    const spoilerDefl = -state.spoilersDetent * 0.75;
    leftWing.spoilerPivot.rotation.x = THREE.MathUtils.damp(leftWing.spoilerPivot.rotation.x, spoilerDefl, 10, dt);
    rightWing.spoilerPivot.rotation.x = THREE.MathUtils.damp(rightWing.spoilerPivot.rotation.x, spoilerDefl, 10, dt);

    // Composite aerodynamic wing flex (prominent on B787 Dreamliner in flight)
    if (isB787) {
      const airLoad = state.onGround
        ? 0
        : THREE.MathUtils.clamp((state.iasKts - 90) / 170, 0, 1) *
          (0.036 + THREE.MathUtils.clamp(state.gForce - 1, -0.5, 1.5) * 0.024);
      leftWing.wingGroup.rotation.z = THREE.MathUtils.damp(leftWing.wingGroup.rotation.z, -airLoad, 4, dt);
      rightWing.wingGroup.rotation.z = THREE.MathUtils.damp(rightWing.wingGroup.rotation.z, airLoad, 4, dt);
    }

    const elevDefl = state.elevatorInput * 0.38;
    elevatorPivots.forEach((ep) => {
      ep.rotation.x = THREE.MathUtils.damp(ep.rotation.x, elevDefl, 12, dt);
    });
    rudderPivot.rotation.y = THREE.MathUtils.damp(rudderPivot.rotation.y, state.rudderInput * 0.42, 12, dt);

    // Spinning fans
    const avgN1 = (state.eng1N1 + state.eng2N1) * 0.5;
    fanAngle += (avgN1 / 100) * 38 * dt;
    fanRotors.forEach((rMesh) => {
      rMesh.rotation.z = fanAngle;
    });

    // Landing Gear Retraction (nose swings forward into nose bay, main swings inward into belly bay)
    const retractProgress = 1 - state.gearPosition;
    noseGearPivot.rotation.x = retractProgress * 1.56;
    noseGearPivot.visible = state.gearPosition > 0.04;
    mainGearPivots.forEach(({ pivot, side, wheels }) => {
      pivot.rotation.z = -side * retractProgress * 1.52;
      pivot.visible = state.gearPosition > 0.04;
      if (state.onGround && state.groundSpeedKts > 0.5) {
        const wheelSpin = (state.groundSpeedKts * 0.514 * dt) / mainTireR;
        wheels.forEach((w) => (w.rotation.x -= wheelSpin));
      }
    });
    if (state.onGround && state.groundSpeedKts > 0.5) {
      const nSpin = (state.groundSpeedKts * 0.514 * dt) / noseTireR;
      noseWheels.forEach((w) => (w.rotation.x -= nSpin));
    }

    // Strobe & Landing Lights
    const strobeFlash = state.batteryOn && state.strobeLights && Math.sin(elapsed * 9) > 0.85;
    leftWing.strobeLamp.visible = strobeFlash;
    rightWing.strobeLamp.visible = strobeFlash;
    ldgLightMesh.visible = state.batteryOn && state.landingLights && state.gearPosition > 0.5;
  };

  const dispose = () => {
    fuselageTex.dispose();
    tailTex.dispose();
    engineTex.dispose();
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mat) => mat.dispose());
        else m.material?.dispose();
      }
    });
  };

  return {
    root,
    exteriorGroup,
    updateAnimations,
    dispose,
  };
}
