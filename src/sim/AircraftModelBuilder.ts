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
import {
  AircraftPhysicsRig,
  applyAerodynamicsTo3DModel,
  MainGearRigHandles,
  PhysicsAnimRuntime,
} from './AircraftPhysics3DBinding';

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

  // Trimmable Horizontal Stabilizers (THS) & Elevators
  const hStabPivots: THREE.Group[] = [];
  const elevatorPivots: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const hStabPivot = new THREE.Group();
    hStabPivot.position.set(0, fuselageCenterY + 0.35 * tailScale, tailZ + 1.4 * tailScale);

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
    hStab.rotation.z = side * 0.1;
    hStab.castShadow = true;
    hStabPivot.add(hStab);

    const elevPivot = new THREE.Group();
    elevPivot.position.set(side * 3.2 * tailScale, 0.3 * tailScale, 1.7 * tailScale);
    elevPivot.rotation.y = side * -0.35;
    const elevMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.2 * tailScale, 0.1 * tailScale, 0.85 * tailScale),
      wingMat,
    );
    elevMesh.position.z = 0.35 * tailScale;
    elevPivot.add(elevMesh);
    hStabPivot.add(elevPivot);

    exteriorGroup.add(hStabPivot);
    hStabPivots.push(hStabPivot);
    elevatorPivots.push(elevPivot);
  }

  // 5. Retractable Tricycle Landing Gear (B787 Physical Oleo Suspension, Scissor Links, Sequenced Doors & Tilting Bogies)
  const tireGroundY = 0.02;
  const strutPaintMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.34,
    metalness: 0.24,
  });
  const wheelHubMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.26,
    metalness: 0.78,
  });
  const brakePackMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.72,
    metalness: 0.45,
  });
  const brakeCaliperMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.5,
    metalness: 0.65,
  });
  const wheelBayMat = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    roughness: 0.88,
    metalness: 0.15,
    side: THREE.DoubleSide,
  });

  // Helper to build a realistic multi-part aviation wheel (tire + sidewall bead + machined rim + axle hubcap)
  const buildWheelMesh = (
    tireR: number,
    tireWidth: number,
    addBrakeRotor: boolean,
    brakeSide: -1 | 1,
  ): THREE.Group => {
    const wheelGroup = new THREE.Group();

    const tire = new THREE.Mesh(
      new THREE.CylinderGeometry(tireR, tireR, tireWidth, 24),
      tireMat,
    );
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    tire.receiveShadow = true;
    wheelGroup.add(tire);

    // Chamfered tire shoulder sidewall rings
    const shoulderRing = new THREE.Mesh(
      new THREE.TorusGeometry(tireR * 0.84, tireWidth * 0.16, 8, 24),
      tireMat,
    );
    shoulderRing.rotation.y = Math.PI / 2;
    wheelGroup.add(shoulderRing);

    // Machined alloy wheel hub
    const rim = new THREE.Mesh(
      new THREE.CylinderGeometry(tireR * 0.55, tireR * 0.55, tireWidth * 1.03, 18),
      wheelHubMat,
    );
    rim.rotation.z = Math.PI / 2;
    wheelGroup.add(rim);

    // Center axle hubcap
    const hubCap = new THREE.Mesh(
      new THREE.CylinderGeometry(tireR * 0.22, tireR * 0.2, tireWidth * 1.12, 12),
      darkMetalMat,
    );
    hubCap.rotation.z = Math.PI / 2;
    wheelGroup.add(hubCap);

    if (addBrakeRotor) {
      const rotor = new THREE.Mesh(
        new THREE.CylinderGeometry(tireR * 0.46, tireR * 0.46, tireWidth * 0.36, 16),
        brakePackMat,
      );
      rotor.rotation.z = Math.PI / 2;
      rotor.position.x = -brakeSide * (tireWidth * 0.34);
      wheelGroup.add(rotor);
    }

    return wheelGroup;
  };

  // Nose Gear Assembly & Nose Wheel Well Bay
  const noseMountY = fuselageCenterY - r * 0.68;
  const noseGearZ = -halfLen + (isB787 ? 7.8 : 5.2);
  const noseTireR = isB787 ? 0.45 : 0.36;
  const noseAxleY = -noseMountY + noseTireR + tireGroundY;
  const noseStrutLen = Math.max(0.6, Math.abs(noseAxleY));
  const noseMaxStrokeM = isB787 ? 0.34 : 0.22;

  // Nose Wheel Well Bay & Sequenced Clamshell Doors (B787)
  let noseDoorLeftPivot: THREE.Group | null = null;
  let noseDoorRightPivot: THREE.Group | null = null;
  if (isB787) {
    const noseBay = new THREE.Mesh(
      new THREE.BoxGeometry(1.02, 0.78, 2.95),
      wheelBayMat,
    );
    noseBay.position.set(0, noseMountY + 0.32, noseGearZ - 1.35);
    exteriorGroup.add(noseBay);

    for (const side of [-1, 1] as const) {
      const doorPivot = new THREE.Group();
      doorPivot.position.set(side * 0.52, noseMountY - 0.08, noseGearZ - 1.35);

      const doorPanel = new THREE.Mesh(
        new THREE.BoxGeometry(0.51, 0.05, 2.86),
        strutPaintMat,
      );
      doorPanel.position.x = -side * 0.255;
      doorPivot.add(doorPanel);

      const innerFrame = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.04, 2.65),
        wheelBayMat,
      );
      innerFrame.position.set(-side * 0.255, 0.035, 0);
      doorPivot.add(innerFrame);

      exteriorGroup.add(doorPivot);
      if (side === -1) noseDoorLeftPivot = doorPivot;
      else noseDoorRightPivot = doorPivot;
    }
  }

  const noseGearPivot = new THREE.Group();
  noseGearPivot.position.set(0, noseMountY, noseGearZ);

  const noseUpperBarrelLen = noseStrutLen * 0.64;
  const noseUpperBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(isB787 ? 0.15 : 0.115, isB787 ? 0.14 : 0.105, noseUpperBarrelLen, 16),
    strutPaintMat,
  );
  noseUpperBarrel.position.y = -noseUpperBarrelLen * 0.5;
  noseGearPivot.add(noseUpperBarrel);

  // Articulated Forward Folding Drag Brace (Upper + Lower Link)
  const noseDragUpper = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.044, noseStrutLen * 0.42, 10),
    darkMetalMat,
  );
  noseDragUpper.position.set(0, -noseStrutLen * 0.22, -0.34);
  noseDragUpper.rotation.x = -0.68;
  noseGearPivot.add(noseDragUpper);

  const noseDragLower = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.046, noseStrutLen * 0.38, 10),
    strutPaintMat,
  );
  noseDragLower.position.set(0, -noseStrutLen * 0.46, -0.26);
  noseDragLower.rotation.x = 0.56;
  noseGearPivot.add(noseDragLower);

  // Dual Nose Strut Taxi / Landing Light Cluster
  const ldgGlowMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0.92,
  });
  const noseLightHousing = new THREE.Mesh(
    new THREE.BoxGeometry(isB787 ? 0.36 : 0.26, 0.13, 0.14),
    darkMetalMat,
  );
  noseLightHousing.position.set(0, -noseStrutLen * 0.48, -0.17);
  noseGearPivot.add(noseLightHousing);

  const noseLightLenses: THREE.Mesh[] = [];
  for (const lx of isB787 ? [-0.09, 0.09] : [0]) {
    const lens = new THREE.Mesh(new THREE.SphereGeometry(isB787 ? 0.065 : 0.08, 10, 10), ldgGlowMat);
    lens.position.set(lx, -noseStrutLen * 0.48, -0.23);
    noseGearPivot.add(lens);
    noseLightLenses.push(lens);
  }

  // Forward runway/taxi SpotLight beam (zero extra shadow pass cost)
  const noseLandingSpot = new THREE.SpotLight(0xfff4d6, 0, 260, Math.PI * 0.16, 0.55, 1.05);
  noseLandingSpot.castShadow = false;
  noseLandingSpot.position.set(0, -noseStrutLen * 0.48, -0.32);
  const noseLandingSpotTarget = new THREE.Object3D();
  noseLandingSpotTarget.position.set(0, -noseStrutLen - 1.6, -58);
  noseLandingSpot.target = noseLandingSpotTarget;
  noseGearPivot.add(noseLandingSpot, noseLandingSpotTarget);

  // Steerable Nose Fork + Telescoping Chrome Oleo + Scissor Torque Link
  const noseSteerGroup = new THREE.Group();
  noseGearPivot.add(noseSteerGroup);

  // Hydraulic Steering Collar & Twin Actuators
  if (isB787) {
    const steerCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.185, 0.185, 0.16, 16),
      darkMetalMat,
    );
    steerCollar.position.y = -noseUpperBarrelLen + 0.12;
    noseSteerGroup.add(steerCollar);

    for (const sx of [-0.14, 0.14]) {
      const steerCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.036, 0.036, 0.38, 10),
        chromeMat,
      );
      steerCyl.rotation.x = Math.PI / 2;
      steerCyl.position.set(sx, -noseUpperBarrelLen + 0.12, 0.14);
      noseSteerGroup.add(steerCyl);
    }
  }

  const noseLowerGroup = new THREE.Group();
  noseSteerGroup.add(noseLowerGroup);

  const noseOleoLen = noseStrutLen * 0.54;
  const noseOleoPiston = new THREE.Mesh(
    new THREE.CylinderGeometry(isB787 ? 0.105 : 0.08, isB787 ? 0.105 : 0.08, noseOleoLen, 14),
    chromeMat,
  );
  noseOleoPiston.position.y = noseAxleY + noseOleoLen * 0.5;
  noseLowerGroup.add(noseOleoPiston);

  const noseAxleBar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.078, 0.078, isB787 ? 0.82 : 0.68, 12),
    darkMetalMat,
  );
  noseAxleBar.rotation.z = Math.PI / 2;
  noseAxleBar.position.y = noseAxleY;
  noseLowerGroup.add(noseAxleBar);

  // Nose Gravel/Spray Deflector Bar (B787)
  if (isB787) {
    const sprayBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.05, 0.14),
      darkMetalMat,
    );
    sprayBar.position.set(0, noseAxleY - 0.14, 0.34);
    noseLowerGroup.add(sprayBar);
  }

  // Articulated Nose Scissor Torque Links
  const noseTorqueUpperY = -noseUpperBarrelLen + 0.06;
  const noseTorqueLowerY = noseAxleY + noseTireR * 0.58;
  const noseTorqueSpan = Math.max(0.35, noseTorqueUpperY - noseTorqueLowerY);
  const noseTorqueArmLen = noseTorqueSpan * 0.64;

  const noseTorqueUpperPivot = new THREE.Group();
  noseTorqueUpperPivot.position.set(0, noseTorqueUpperY, 0.15);
  const noseTorqueUpperArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, noseTorqueArmLen, 0.075),
    strutPaintMat,
  );
  noseTorqueUpperArm.position.y = -noseTorqueArmLen * 0.5;
  noseTorqueUpperPivot.add(noseTorqueUpperArm);
  noseSteerGroup.add(noseTorqueUpperPivot);

  const noseTorqueLowerPivot = new THREE.Group();
  noseTorqueLowerPivot.position.set(0, noseTorqueLowerY, 0.15);
  const noseTorqueLowerArm = new THREE.Mesh(
    new THREE.BoxGeometry(0.085, noseTorqueArmLen, 0.075),
    strutPaintMat,
  );
  noseTorqueLowerArm.position.y = noseTorqueArmLen * 0.5;
  noseTorqueLowerPivot.add(noseTorqueLowerArm);
  noseLowerGroup.add(noseTorqueLowerPivot);

  const noseWheels: THREE.Group[] = [];
  for (const wx of isB787 ? [-0.31, 0.31] : [-0.25, 0.25]) {
    const wheel = buildWheelMesh(noseTireR, isB787 ? 0.24 : 0.2, false, wx < 0 ? -1 : 1);
    wheel.position.set(wx, noseAxleY, 0);
    noseLowerGroup.add(wheel);
    noseWheels.push(wheel);
  }
  exteriorGroup.add(noseGearPivot);

  // Left & Right Main Landing Gear Assemblies (Underwing Trunnions, Wheel Wells, Sequenced Belly Doors & 4-Wheel Tilting Bogies)
  const mainTireR = isB787 ? 0.62 : 0.52;
  const mainGearX = isB787 ? 4.9 : 3.65;
  const mainGearZ = isB787 ? 2.9 : 1.5;
  const mainMountY = wingY + Math.sin(baseDihedral) * mainGearX - 0.14;
  const mainAxleY = -mainMountY + mainTireR + tireGroundY;
  const mainStrutLen = Math.max(0.8, Math.abs(mainAxleY));
  const mainMaxStrokeM = isB787 ? 0.42 : 0.26;

  const mainGearPivots: MainGearRigHandles[] = [];

  for (const side of [-1, 1] as const) {
    // Underwing / Belly Main Wheel Well Bay + Sequenced Inboard Keel Door (B787)
    let bellyDoorPivot: THREE.Group | null = null;
    if (isB787) {
      const mainBay = new THREE.Mesh(
        new THREE.BoxGeometry(3.45, 0.72, 2.75),
        wheelBayMat,
      );
      mainBay.position.set(side * 2.15, fuselageCenterY - r * 0.64, mainGearZ);
      exteriorGroup.add(mainBay);

      const doorPivot = new THREE.Group();
      doorPivot.position.set(side * 0.22, fuselageCenterY - r * 0.86, mainGearZ);
      const keelDoorPanel = new THREE.Mesh(
        new THREE.BoxGeometry(2.1, 0.06, 2.55),
        new THREE.MeshStandardMaterial({ color: livery.bellyColor, roughness: 0.4, metalness: 0.2 }),
      );
      keelDoorPanel.position.x = side * 1.05;
      doorPivot.add(keelDoorPanel);

      const keelInnerRib = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.045, 2.35),
        wheelBayMat,
      );
      keelInnerRib.position.set(side * 1.05, 0.04, 0);
      doorPivot.add(keelInnerRib);

      exteriorGroup.add(doorPivot);
      bellyDoorPivot = doorPivot;
    }

    const pivot = new THREE.Group();
    pivot.position.set(side * mainGearX, mainMountY, mainGearZ);

    const upperLen = mainStrutLen * 0.64;
    const upperStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(isB787 ? 0.22 : 0.15, isB787 ? 0.195 : 0.135, upperLen, 16),
      strutPaintMat,
    );
    upperStrut.position.y = -upperLen * 0.5;
    upperStrut.castShadow = true;
    pivot.add(upperStrut);

    // Wing-mounted Strut Fairing Door (follows main strut cleanly on retraction)
    if (isB787) {
      const strutDoor = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, upperLen * 0.96, 1.35),
        new THREE.MeshStandardMaterial({ color: livery.bellyColor, roughness: 0.36, metalness: 0.22 }),
      );
      strutDoor.position.set(side * 0.29, -upperLen * 0.46, 0);
      pivot.add(strutDoor);
    }

    // Folding Side-Stay Brace & Jury Strut
    const braceLen = mainStrutLen * 0.74;
    const sideStay = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.06, braceLen, 12),
      strutPaintMat,
    );
    sideStay.position.set(-side * 0.56, -mainStrutLen * 0.33, 0);
    sideStay.rotation.z = side * 0.72;
    pivot.add(sideStay);

    const juryStrut = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, mainStrutLen * 0.42, 8),
      darkMetalMat,
    );
    juryStrut.position.set(-side * 0.28, -mainStrutLen * 0.18, 0.18);
    juryStrut.rotation.z = -side * 0.45;
    pivot.add(juryStrut);

    // Lower Telescoping Chrome Oleo Group (moves vertically with side compression)
    const lowerGroup = new THREE.Group();
    pivot.add(lowerGroup);

    const lowerLen = mainStrutLen * 0.54;
    const lowerOleo = new THREE.Mesh(
      new THREE.CylinderGeometry(isB787 ? 0.155 : 0.11, isB787 ? 0.155 : 0.11, lowerLen, 14),
      chromeMat,
    );
    lowerOleo.position.y = mainAxleY + lowerLen * 0.5;
    lowerGroup.add(lowerOleo);

    // Articulated Rear Scissor Torque-Link Assembly
    const torqueUpperY = -upperLen + 0.08;
    const torqueLowerY = mainAxleY + mainTireR * 0.72;
    const torqueSpan = Math.max(0.4, torqueUpperY - torqueLowerY);
    const torqueArmLen = torqueSpan * 0.64;

    const torqueUpperPivot = new THREE.Group();
    torqueUpperPivot.position.set(0, torqueUpperY, 0.23);
    const torqueUpperArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, torqueArmLen, 0.095),
      strutPaintMat,
    );
    torqueUpperArm.position.y = -torqueArmLen * 0.5;
    torqueUpperPivot.add(torqueUpperArm);
    pivot.add(torqueUpperPivot);

    const torqueLowerPivot = new THREE.Group();
    torqueLowerPivot.position.set(0, torqueLowerY, 0.23);
    const torqueLowerArm = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, torqueArmLen, 0.095),
      strutPaintMat,
    );
    torqueLowerArm.position.y = torqueArmLen * 0.5;
    torqueLowerPivot.add(torqueLowerArm);
    lowerGroup.add(torqueLowerPivot);

    const wheels: THREE.Group[] = [];
    let bogiePivot: THREE.Group | null = null;
    let bogieActuator: THREE.Mesh | null = null;

    if (isB787) {
      // Boeing 787 4-Wheel Tandem Articulated Bogie Truck + Hydraulic Tilt Actuator
      bogiePivot = new THREE.Group();
      bogiePivot.position.set(0, mainAxleY, 0);
      lowerGroup.add(bogiePivot);

      const trunnionClevis = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.44, 14),
        darkMetalMat,
      );
      trunnionClevis.rotation.z = Math.PI / 2;
      bogiePivot.add(trunnionClevis);

      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.22, 1.88),
        strutPaintMat,
      );
      beam.castShadow = true;
      bogiePivot.add(beam);

      // Hydraulic Bogie Pitch Trimmer Actuator connecting lower oleo collar to forward truck beam
      const actuatorCyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.052, 0.044, 0.88, 10),
        chromeMat,
      );
      actuatorCyl.position.set(0, mainAxleY + 0.42, -0.34);
      actuatorCyl.rotation.x = 0.56;
      lowerGroup.add(actuatorCyl);
      bogieActuator = actuatorCyl;

      for (const bz of [-0.78, 0.78]) {
        const axle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.092, 0.092, 1.04, 14),
          darkMetalMat,
        );
        axle.rotation.z = Math.PI / 2;
        axle.position.set(0, 0, bz);
        bogiePivot.add(axle);

        for (const wx of [-0.42, 0.42]) {
          const wSide: -1 | 1 = wx < 0 ? -1 : 1;
          // Non-rotating Brake Caliper Bracket fixed to axle
          const caliper = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.28, 0.34),
            brakeCaliperMat,
          );
          caliper.position.set(wx - wSide * 0.16, 0.06, bz);
          bogiePivot.add(caliper);

          const wheel = buildWheelMesh(mainTireR, 0.34, true, wSide);
          wheel.position.set(wx, 0, bz);
          bogiePivot.add(wheel);
          wheels.push(wheel);
        }
      }
    } else {
      const axle = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 0.78, 12),
        darkMetalMat,
      );
      axle.rotation.z = Math.PI / 2;
      axle.position.set(0, mainAxleY, 0);
      lowerGroup.add(axle);

      for (const wx of [-0.29, 0.29]) {
        const wSide: -1 | 1 = wx < 0 ? -1 : 1;
        const wheel = buildWheelMesh(mainTireR, 0.27, true, wSide);
        wheel.position.set(wx, mainAxleY, 0);
        lowerGroup.add(wheel);
        wheels.push(wheel);
      }
    }

    exteriorGroup.add(pivot);
    mainGearPivots.push({
      pivot,
      side,
      lowerGroup,
      bogiePivot,
      bogieActuator,
      torqueUpperPivot,
      torqueLowerPivot,
      torqueUpperY,
      torqueLowerY,
      torqueArmLen,
      bellyDoorPivot,
      wheels,
    });
  }

  const animRuntime: PhysicsAnimRuntime = { fanAngleRad: 0 };
  const physicsRig: AircraftPhysicsRig = {
    exteriorGroup,
    leftWing,
    rightWing,
    hStabPivots,
    elevatorPivots,
    rudderPivot,
    fanRotors,
    noseGear: {
      pivot: noseGearPivot,
      steerGroup: noseSteerGroup,
      lowerGroup: noseLowerGroup,
      torqueUpperPivot: noseTorqueUpperPivot,
      torqueLowerPivot: noseTorqueLowerPivot,
      torqueUpperY: noseTorqueUpperY,
      torqueLowerY: noseTorqueLowerY,
      torqueArmLen: noseTorqueArmLen,
      doorLeftPivot: noseDoorLeftPivot,
      doorRightPivot: noseDoorRightPivot,
      wheels: noseWheels,
      lightLenses: noseLightLenses,
      noseLandingSpot,
    },
    mainGears: mainGearPivots,
    mainMaxStrokeM,
    noseMaxStrokeM,
  };

  const updateAnimations = (state: FlightState, dt: number, elapsed: number) => {
    applyAerodynamicsTo3DModel(physicsRig, state, spec, animRuntime, dt, elapsed);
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
