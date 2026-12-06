import * as THREE from 'three';
import {
  AircraftId,
  AircraftSpec,
  CockpitControlId,
  FlightState,
} from '../../types/aviation';
import { getFuselageCenterY } from '../AircraftModelBuilder';
import { AvionicsTextures } from './AvionicsDisplayRenderer';

export interface InteractiveControlMeta {
  id: CockpitControlId;
  label: string;
  mesh: THREE.Object3D;
  type: 'button' | 'lever' | 'switch';
}

export interface CockpitRig {
  group: THREE.Group;
  controls: InteractiveControlMeta[];
  raycastTargets: THREE.Object3D[];
  updateVisuals: (state: FlightState, dt: number) => void;
  setHoveredControl: (id: CockpitControlId | null) => void;
}

const INTERACTIVE_LAYER = 1;

export function getCockpitOrigin(aircraft: AircraftSpec): {
  y: number;
  z: number;
  scaleW: number;
} {
  const fuseY = getFuselageCenterY(aircraft);
  if (aircraft.id === AircraftId.B787) {
    return {
      y: fuseY + 0.14,
      z: -aircraft.lengthM * 0.405,
      scaleW: 1.14,
    };
  }
  return {
    y: fuseY - 0.18,
    z: -aircraft.lengthM * 0.36,
    scaleW: 1.0,
  };
}

export function buildInteractiveCockpit(
  aircraft: AircraftSpec,
  avionics: AvionicsTextures,
): CockpitRig {
  const group = new THREE.Group();
  const isBoeing = aircraft.cockpitType === 'boeing_yoke';
  const isB787 = aircraft.id === AircraftId.B787;
  const isAirbus = aircraft.id === AircraftId.A320 || aircraft.id === AircraftId.A321;
  const origin = getCockpitOrigin(aircraft);
  const sw = origin.scaleW;

  group.position.set(0, origin.y, origin.z);

  // Materials
  const panelColor = isB787 ? 0x262c35 : isBoeing ? 0x3b4450 : 0x3f4c5c;
  const panelMat = new THREE.MeshStandardMaterial({
    color: panelColor,
    roughness: 0.68,
    metalness: 0.2,
  });
  const darkHousingMat = new THREE.MeshStandardMaterial({
    color: isB787 ? 0x181d25 : 0x151a22,
    roughness: 0.82,
    metalness: 0.16,
  });
  const bezelMat = new THREE.MeshStandardMaterial({
    color: 0x0a0d13,
    roughness: 0.55,
    metalness: 0.42,
  });
  const metalKnobMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.85,
  });
  const greyGripMat = new THREE.MeshStandardMaterial({
    color: 0xbac2cc,
    roughness: 0.42,
    metalness: 0.28,
  });
  const lightTrimMat = new THREE.MeshStandardMaterial({
    color: 0xc2c9d2,
    roughness: 0.72,
    metalness: 0.08,
  });
  const midTrimMat = new THREE.MeshStandardMaterial({
    color: 0x6f7885,
    roughness: 0.76,
    metalness: 0.12,
  });
  const seatFabricMat = isB787
    ? new THREE.MeshStandardMaterial({
        map: avionics.sheepskinTexture,
        color: 0xd0d6de,
        roughness: 0.96,
        metalness: 0.02,
      })
    : new THREE.MeshStandardMaterial({
        color: 0x262d38,
        roughness: 0.92,
        metalness: 0.04,
      });
  const seatTrimMat = new THREE.MeshStandardMaterial({
    color: isB787 ? 0x1d232c : 0x111827,
    roughness: 0.78,
    metalness: 0.1,
  });
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x1b222c,
    roughness: 0.62,
    metalness: 0.35,
  });
  const redGuardMat = new THREE.MeshStandardMaterial({
    color: 0xb91c1c,
    roughness: 0.45,
    metalness: 0.2,
  });
  const tealBarMat = new THREE.MeshStandardMaterial({
    color: 0x0d9488,
    roughness: 0.45,
    metalness: 0.22,
  });
  const windshieldGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x93c5fd,
    transparent: true,
    opacity: isB787 ? 0.08 : 0.11,
    roughness: 0.08,
    metalness: 0.05,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  // Floor & Shell
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.58 * sw, 0.08, 2.45), darkHousingMat);
  floor.position.set(0, -0.58, 0.14);
  group.add(floor);

  const backBulkhead = new THREE.Mesh(new THREE.BoxGeometry(2.58 * sw, 1.58, 0.08), darkHousingMat);
  backBulkhead.position.set(0, 0.16, 1.24);
  group.add(backBulkhead);

  // Shared Screen Materials
  const pfdMat = new THREE.MeshBasicMaterial({ map: avionics.pfdTexture });
  const pfdFoMat = new THREE.MeshBasicMaterial({ map: avionics.pfdFoTexture });
  const standbyMat = new THREE.MeshBasicMaterial({ map: avionics.standbyTexture });
  const ndMat = new THREE.MeshBasicMaterial({ map: avionics.ndTexture });
  const ecamMat = new THREE.MeshBasicMaterial({ map: avionics.ecamTexture });
  const ecamLowerMat = new THREE.MeshBasicMaterial({ map: avionics.ecamLowerTexture });
  const ecpMat = new THREE.MeshBasicMaterial({ map: avionics.ecpTexture });
  const fcuMat = new THREE.MeshBasicMaterial({ map: avionics.fcuTexture });
  const mcduMat = new THREE.MeshBasicMaterial({ map: avionics.mcduTexture });
  const efbMat = new THREE.MeshBasicMaterial({ map: avionics.efbTexture });
  const overheadMat = new THREE.MeshBasicMaterial({ map: avionics.overheadTexture });
  const tcpMat = new THREE.MeshBasicMaterial({ map: avionics.tcpTexture });

  // Interactive Controls Registry
  const controls: InteractiveControlMeta[] = [];
  const raycastTargets: THREE.Object3D[] = [];
  const buttonMaterials = new Map<CockpitControlId, THREE.MeshStandardMaterial>();
  let hoveredId: CockpitControlId | null = null;

  const registerControl = (
    id: CockpitControlId,
    label: string,
    mesh: THREE.Object3D,
    type: 'button' | 'lever' | 'switch',
    mat?: THREE.MeshStandardMaterial,
  ) => {
    mesh.traverse((child) => {
      child.layers.enable(INTERACTIVE_LAYER);
      child.userData.controlId = id;
      child.userData.controlLabel = label;
    });
    controls.push({ id, label, mesh, type });
    raycastTargets.push(mesh);
    if (mat) buttonMaterials.set(id, mat);
  };

  const makePushButton = (
    id: CockpitControlId,
    label: string,
    parent: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    w = 0.055,
    h = 0.036,
    d = 0.028,
  ) => {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      emissive: 0x000000,
      emissiveIntensity: 0.9,
      roughness: 0.4,
      metalness: 0.2,
    });
    const btn = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    btn.position.set(x, y, z);
    parent.add(btn);
    registerControl(id, label, btn, 'button', mat);
    return btn;
  };

  const mountOverheadSwitches = (overheadGroup: THREE.Group, btnY: number) => {
    const planeW = 1.12 * sw;
    const planeD = 0.88;
    const placeOv = (
      cx: number,
      cy: number,
      id: CockpitControlId,
      label: string,
      w = 0.064,
      d = 0.042,
    ) => {
      const lx = (cx / 512 - 0.5) * planeW;
      const lz = (0.5 - cy / 512) * planeD;
      makePushButton(id, label, overheadGroup, lx, btnY, lz, w * sw, 0.024, d);
    };

    // Row 1: Electrical | APU | Fuel Pumps
    placeOv(54, 84, 'BAT_MASTER', 'BAT MASTER');
    placeOv(124, 84, 'AVIONICS_MASTER', 'EXT PWR / AVIONICS BUS');
    placeOv(218, 84, 'APU_MASTER', 'APU MASTER SW');
    placeOv(296, 84, 'APU_START', 'APU START');
    placeOv(424, 84, 'FUEL_PUMPS', 'FUEL PUMPS (L / C / R)', 0.078, 0.042);

    // Row 2: Pneumatic / Bleed Air | Engine Start Switches
    placeOv(56, 266, 'APU_BLEED', 'APU BLEED VALVE');
    placeOv(132, 266, 'CROSS_BLEED', 'X-BLEED / ISOL VALVE');
    placeOv(208, 266, 'PACKS_MASTER', 'AIR COND PACKS 1+2');
    placeOv(324, 266, 'ENG1_START', 'ENG 1 STARTER (GND / START)', 0.072, 0.044);
    placeOv(436, 266, 'ENG2_START', 'ENG 2 STARTER (GND / START)', 0.072, 0.044);

    // Row 3: Exterior Lights
    placeOv(292, 422, 'LDG_LIGHTS', 'LANDING LIGHTS');
    placeOv(372, 422, 'STRB_LIGHTS', 'STROBE LIGHTS');
    placeOv(452, 422, 'TAXI_LIGHTS', 'TAXI LIGHTS');
  };

  // Animated Control References
  const leftPedals: THREE.Mesh[] = [];
  const rightPedals: THREE.Mesh[] = [];
  const controlPivots: THREE.Group[] = [];
  const hudReticleMats: THREE.MeshBasicMaterial[] = [];
  const hudCombinerGroups: THREE.Group[] = [];
  let throttlePivot = new THREE.Group();
  let flapsPivot = new THREE.Group();
  let spoilerPivot = new THREE.Group();
  let gearPivot = new THREE.Group();

  const seatOffsetX = isB787 ? 0.49 * sw : 0.485 * sw;

  if (isB787) {
    // =========================================================================
    // BOEING 787-9 DREAMLINER PHOTO-FAITHFUL COCKPIT
    // =========================================================================

    // 1. Side Consoles + Light-Grey Sills + Angled Class-3 EFB Tablets + Nosewheel Steering Tillers
    for (const side of [-1, 1]) {
      const sideConsole = new THREE.Mesh(new THREE.BoxGeometry(0.36 * sw, 0.46, 1.56), panelMat);
      sideConsole.position.set(side * 0.94 * sw, -0.32, -0.02);
      group.add(sideConsole);

      const sillCap = new THREE.Mesh(new THREE.BoxGeometry(0.32 * sw, 0.04, 1.46), midTrimMat);
      sillCap.position.set(side * 0.94 * sw, -0.075, -0.02);
      sillCap.rotation.z = side * -0.14;
      group.add(sillCap);

      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 1.72), frameMat);
      sideWall.position.set(side * 1.15 * sw, 0.04, 0.05);
      group.add(sideWall);

      // Angled Boeing 787 EFB Tablet Unit (facing pilot)
      const efbGroup = new THREE.Group();
      efbGroup.position.set(side * 0.89 * sw, -0.02, -0.45);
      efbGroup.rotation.y = side * -0.48;
      efbGroup.rotation.x = -0.34;
      const efbBezel = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.27, 0.028), bezelMat);
      const efbScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.185, 0.215), efbMat);
      efbScreen.position.set(0, 0.005, 0.0155);
      const efbKeys = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.018, 0.01), darkHousingMat);
      efbKeys.position.set(0, -0.115, 0.014);
      efbGroup.add(efbBezel, efbScreen, efbKeys);
      group.add(efbGroup);

      // Curved Black Nosewheel Steering Tiller directly aft/below EFB
      const tillerBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.058, 0.068, 0.04, 16),
        darkHousingMat,
      );
      tillerBase.position.set(side * 0.94 * sw, -0.09, -0.2);
      tillerBase.rotation.z = side * 0.38;
      group.add(tillerBase);

      const tillerGrip = new THREE.Mesh(
        new THREE.TorusGeometry(0.055, 0.015, 10, 18, Math.PI * 1.15),
        bezelMat,
      );
      tillerGrip.position.set(side * 0.92 * sw, -0.055, -0.2);
      tillerGrip.rotation.y = side * Math.PI * 0.45;
      tillerGrip.rotation.x = Math.PI * 0.35;
      group.add(tillerGrip);
    }

    // 2. Iconic Grey Sheepskin Pilot Seats (Cutout Front Cushion + Molded Spine + Wrap-around Headrest + Red Belt Anchors)
    for (const sideX of [-seatOffsetX, seatOffsetX]) {
      const seatGroup = new THREE.Group();
      const basePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.38), darkHousingMat);
      basePedestal.position.set(0, -0.46, 0.45);

      // Molded Light-Grey Composite Seat Shell (visible along edges & rear spine)
      const shellBottom = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.07, 0.52), midTrimMat);
      shellBottom.position.set(0, -0.36, 0.42);
      const shellBack = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.72, 0.06), midTrimMat);
      shellBack.position.set(0, 0.03, 0.68);
      shellBack.rotation.x = 0.09;

      // Plush Grey Sheepskin Pan with authentic U-shaped center thigh notch for yoke travel
      const panRear = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.26), seatFabricMat);
      panRear.position.set(0, -0.3, 0.53);
      const thighLeft = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.24), seatFabricMat);
      thighLeft.position.set(-0.15, -0.3, 0.29);
      const thighRight = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.24), seatFabricMat);
      thighRight.position.set(0.15, -0.3, 0.29);

      // Plush Sheepskin Contoured Lumbar Backrest & Side Bolsters
      const backrestFleece = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.64, 0.08), seatFabricMat);
      backrestFleece.position.set(0, 0.03, 0.625);
      backrestFleece.rotation.x = 0.09;
      for (const bx of [-0.19, 0.19]) {
        const bolster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.56, 0.12), seatFabricMat);
        bolster.position.set(bx, 0.02, 0.59);
        bolster.rotation.x = 0.09;
        seatGroup.add(bolster);
      }

      // Red Lap-Belt Buckles & Dark Harness Straps (visible at sides in photo)
      for (const bx of [-0.23, 0.23]) {
        const redAnchor = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.09), redGuardMat);
        redAnchor.position.set(bx, -0.27, 0.45);
        const armRest = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.055, 0.36), seatTrimMat);
        armRest.position.set(bx * 1.08, -0.14, 0.46);
        seatGroup.add(redAnchor, armRest);
      }

      // Sculpted Wrap-Around Black Headrest + Circular Side Adjustment Discs
      const headrest = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.22, 16), seatTrimMat);
      headrest.position.set(0, 0.46, 0.67);
      headrest.scale.set(1.05, 1, 0.68);
      for (const hx of [-0.145, 0.145]) {
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.02, 14), midTrimMat);
        disc.rotation.z = Math.PI / 2;
        disc.position.set(hx, 0.46, 0.67);
        seatGroup.add(disc);
      }

      seatGroup.add(basePedestal, shellBottom, shellBack, panRear, thighLeft, thighRight, backrestFleece, headrest);
      seatGroup.position.x = sideX;
      group.add(seatGroup);
    }

    // 3. Rudder Pedals
    for (const seatX of [-seatOffsetX, seatOffsetX]) {
      const lPedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.03), metalKnobMat);
      lPedal.position.set(seatX - 0.1, -0.45, -0.62);
      lPedal.rotation.x = -0.35;
      const rPedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.03), metalKnobMat);
      rPedal.position.set(seatX + 0.1, -0.45, -0.62);
      rPedal.rotation.x = -0.35;
      group.add(lPedal, rPedal);
      leftPedals.push(lPedal);
      rightPedals.push(rPedal);
    }

    // 4. Panoramic 4-Pane Windshield, Center Wiper/Compass Post & Light-Grey Ceiling Fairings + Speakers
    const centerPillar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.78, 0.085), frameMat);
    centerPillar.position.set(0, 0.48, -0.82);
    centerPillar.rotation.x = -0.5;
    group.add(centerPillar);

    // Signature Black Compass/Wiper Pod hanging under top-center windshield brow
    const compassPod = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.12, 12), bezelMat);
    compassPod.position.set(0, 0.66, -0.73);
    group.add(compassPod);

    const topBrowArch = new THREE.Mesh(new THREE.BoxGeometry(2.26 * sw, 0.085, 0.13), frameMat);
    topBrowArch.position.set(0, 0.79, -0.58);
    group.add(topBrowArch);

    for (const side of [-1, 1]) {
      const sidePillar = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.75, 0.09), frameMat);
      sidePillar.position.set(side * 0.89 * sw, 0.45, -0.66);
      sidePillar.rotation.x = -0.44;
      sidePillar.rotation.z = side * 0.28;
      group.add(sidePillar);

      // Front panoramic pane
      const frontPane = new THREE.Mesh(new THREE.PlaneGeometry(0.86 * sw, 0.66), windshieldGlassMat);
      frontPane.position.set(side * 0.43 * sw, 0.46, -0.74);
      frontPane.rotation.x = -0.48;
      frontPane.rotation.y = side * -0.16;
      group.add(frontPane);

      // Side quarter window pane
      const sidePane = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.56), windshieldGlassMat);
      sidePane.position.set(side * 1.08 * sw, 0.36, -0.25);
      sidePane.rotation.y = side * -Math.PI / 2;
      group.add(sidePane);

      // Light-Grey Sculpted Ceiling Fairing flanking Overhead Panel (matching photo)
      const ceilingFairing = new THREE.Mesh(new THREE.BoxGeometry(0.56 * sw, 0.07, 1.05), lightTrimMat);
      ceilingFairing.position.set(side * 0.82 * sw, 0.78, -0.12);
      ceilingFairing.rotation.z = side * 0.34;
      ceilingFairing.rotation.x = -0.26;
      group.add(ceilingFairing);

      // Circular Recessed Stereo Speaker Grille in Ceiling Fairing
      const speakerRing = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.095, 0.025, 20),
        midTrimMat,
      );
      speakerRing.position.set(side * 0.84 * sw, 0.695, -0.28);
      speakerRing.rotation.z = side * 0.34;
      speakerRing.rotation.x = -0.26;
      const speakerMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.028, 20), bezelMat);
      speakerMesh.position.copy(speakerRing.position);
      speakerMesh.rotation.copy(speakerRing.rotation);
      group.add(speakerRing, speakerMesh);
    }

    // 5. Silkscreened Charcoal Overhead Panel with White Sub-Box Borders + Interactive Switches
    const overheadGroup = new THREE.Group();
    overheadGroup.position.set(0, 0.88, -0.14);
    overheadGroup.rotation.x = -0.34;
    group.add(overheadGroup);

    const overheadHousing = new THREE.Mesh(new THREE.BoxGeometry(1.16 * sw, 0.07, 0.92), panelMat);
    overheadGroup.add(overheadHousing);

    const overheadFace = new THREE.Mesh(new THREE.PlaneGeometry(1.12 * sw, 0.88), overheadMat);
    overheadFace.rotation.x = Math.PI / 2;
    overheadFace.position.set(0, -0.036, 0);
    overheadGroup.add(overheadFace);

    // 3D Silver Rotary Knobs on Overhead Panel outer trim
    for (const [kx, kz] of [
      [-0.48 * sw, -0.32],
      [0.48 * sw, -0.32],
      [-0.48 * sw, 0.34],
      [0.48 * sw, 0.34],
    ]) {
      const ovKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.02, 12), metalKnobMat);
      ovKnob.position.set(kx, -0.044, kz);
      overheadGroup.add(ovKnob);
    }

    mountOverheadSwitches(overheadGroup, -0.045);

    // 6. Dual Curved-Bottom Rose-Tinted Boeing 787 HUD Optical Combiners (Captain + FO)
    const hudShape = new THREE.Shape();
    hudShape.moveTo(-0.145, 0.085);
    hudShape.lineTo(0.145, 0.085);
    hudShape.quadraticCurveTo(0.165, 0.04, 0.145, -0.045);
    hudShape.quadraticCurveTo(0.12, -0.105, 0.0, -0.112);
    hudShape.quadraticCurveTo(-0.12, -0.105, -0.145, -0.045);
    hudShape.quadraticCurveTo(-0.165, 0.04, -0.145, 0.085);

    const hudGeo = new THREE.ShapeGeometry(hudShape, 24);
    const hudGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4a6ba,
      emissive: 0x3b1322,
      emissiveIntensity: 0.18,
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.15,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    for (const sideX of [-seatOffsetX, seatOffsetX]) {
      const hudGrp = new THREE.Group();
      hudGrp.position.set(sideX, 0.445, -0.56);

      const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.15, 0.09), darkHousingMat);
      bracket.position.set(0, 0.17, -0.04);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.022), bezelMat);
      topBar.position.set(0, 0.092, 0);

      const lens = new THREE.Mesh(hudGeo, hudGlassMat);
      lens.rotation.x = 0.22;

      const reticleMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.62,
        side: THREE.DoubleSide,
      });
      const horizonBar = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.003), reticleMat);
      horizonBar.position.set(0, 0.01, 0.002);
      const boreDot = new THREE.Mesh(new THREE.RingGeometry(0.007, 0.01, 14), reticleMat);
      boreDot.position.set(0, 0.01, 0.002);
      lens.add(horizonBar, boreDot);

      hudGrp.add(bracket, topBar, lens);
      group.add(hudGrp);
      hudCombinerGroups.push(hudGrp);
      hudReticleMats.push(reticleMat);
    }

    // 7. Main Instrument Panel (MIP) + Winged Glareshield + Master Warning Hood + 4 Huge Top MFDs
    const mainPanelGroup = new THREE.Group();
    mainPanelGroup.position.set(0, -0.075, -0.77);
    mainPanelGroup.rotation.x = -0.17;
    group.add(mainPanelGroup);

    const mipBase = new THREE.Mesh(new THREE.BoxGeometry(2.14 * sw, 0.46, 0.24), panelMat);
    mainPanelGroup.add(mipBase);

    // Sculpted Winged Glareshield
    const glareshieldCenter = new THREE.Mesh(new THREE.BoxGeometry(1.18 * sw, 0.145, 0.36), darkHousingMat);
    glareshieldCenter.position.set(0, 0.305, 0.05);
    mainPanelGroup.add(glareshieldCenter);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.56 * sw, 0.125, 0.34), darkHousingMat);
      wing.position.set(side * 0.78 * sw, 0.285, 0.04);
      wing.rotation.z = side * -0.09;
      mainPanelGroup.add(wing);

      const visorWing = new THREE.Mesh(new THREE.BoxGeometry(0.58 * sw, 0.028, 0.4), bezelMat);
      visorWing.position.set(side * 0.78 * sw, 0.35, 0.075);
      visorWing.rotation.z = side * -0.09;
      mainPanelGroup.add(visorWing);
    }

    const visorCenter = new THREE.Mesh(new THREE.BoxGeometry(1.2 * sw, 0.03, 0.42), bezelMat);
    visorCenter.position.set(0, 0.378, 0.085);
    mainPanelGroup.add(visorCenter);

    // Signature Elevated Center Master Warning / Caution / Fire Hood above MCP
    const warnHood = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.075, 0.14), bezelMat);
    warnHood.position.set(0, 0.425, 0.14);
    mainPanelGroup.add(warnHood);
    for (const [wx, wCol] of [
      [-0.12, 0x991b1b],
      [0.12, 0x991b1b],
    ] as Array<[number, number]>) {
      const warnBtn = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, 0.028, 0.012),
        new THREE.MeshStandardMaterial({ color: wCol, emissive: wCol, emissiveIntensity: 0.45 }),
      );
      warnBtn.position.set(wx, 0.425, 0.202);
      mainPanelGroup.add(warnBtn);
    }

    // Center MCP Live LCD & Silver Rotary Encoders
    const fcuLcdPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.066), fcuMat);
    fcuLcdPanel.position.set(0, 0.328, 0.233);
    mainPanelGroup.add(fcuLcdPanel);

    for (const kx of [-0.52, -0.43, -0.28, -0.11, 0.11, 0.28, 0.43, 0.52]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.024, 14), metalKnobMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(kx, 0.255, 0.232);
      mainPanelGroup.add(knob);
    }

    // 10 Interactive MCP Autopilot Pushbuttons
    makePushButton('AP_FD', 'Flight Director (FD)', mainPanelGroup, -0.34, 0.278, 0.22, 0.048, 0.032);
    makePushButton('A_THR', 'A/T Arm (Auto-Throttle)', mainPanelGroup, -0.27, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_LNAV', 'LNAV', mainPanelGroup, -0.2, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_HDG', 'HDG HOLD', mainPanelGroup, -0.13, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_MASTER', 'AP CMD MASTER', mainPanelGroup, -0.04, 0.292, 0.22, 0.062, 0.04);
    makePushButton('AP_VNAV', 'VNAV', mainPanelGroup, 0.05, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_FLC', 'FLCH / SPD', mainPanelGroup, 0.12, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_ALT', 'ALT HOLD', mainPanelGroup, 0.19, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_VS', 'V/S HOLD', mainPanelGroup, 0.26, 0.278, 0.22, 0.052, 0.032);
    makePushButton('AP_APP', 'APP / ILS CAT III', mainPanelGroup, 0.33, 0.278, 0.22, 0.056, 0.032);

    // 4 HUGE Wide-Landscape Top MFDs (#1 Capt PFD, #2 Capt EICAS/ND, #3 FO ND/RADAR, #4 FO Unmirrored PFD)
    const mountMfd = (x: number, y: number, w: number, h: number, mat: THREE.Material) => {
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.026, h + 0.026, 0.022), bezelMat);
      bezel.position.set(x, y, 0.12);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      screen.position.set(x, y, 0.133);
      mainPanelGroup.add(bezel, screen);
    };

    mountMfd(-0.715 * sw, 0.045, 0.35, 0.265, pfdMat);
    mountMfd(-0.355 * sw, 0.045, 0.35, 0.265, ecamMat);
    mountMfd(0.355 * sw, 0.045, 0.35, 0.265, ndMat);
    mountMfd(0.715 * sw, 0.045, 0.35, 0.265, pfdFoMat);

    // Narrow Center Column between #2 & #3: Standby ISFD stacked above Landing Gear Lever
    const isfdBezel = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.125, 0.024), bezelMat);
    isfdBezel.position.set(0, 0.12, 0.122);
    const isfdScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.095, 0.105), standbyMat);
    isfdScreen.position.set(0, 0.12, 0.136);
    mainPanelGroup.add(isfdBezel, isfdScreen);

    const gearHousing = new THREE.Group();
    gearHousing.position.set(0, -0.035, 0.13);
    mainPanelGroup.add(gearHousing);

    gearPivot = new THREE.Group();
    const gearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.09, 10), metalKnobMat);
    gearShaft.rotation.x = Math.PI / 2;
    gearShaft.position.z = 0.045;
    const gearWheelKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 16), lightTrimMat);
    gearWheelKnob.rotation.z = Math.PI / 2;
    gearWheelKnob.position.z = 0.09;
    gearPivot.add(gearShaft, gearWheelKnob);
    gearHousing.add(gearPivot);

    const gearHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.12, 0.13),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    gearHit.position.set(0, 0, 0.05);
    gearHousing.add(gearHit);
    const gearMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 });
    const gearLed = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.016, 0.01), gearMat);
    gearLed.position.set(0, 0.068, 0);
    gearHousing.add(gearLed);
    registerControl('GEAR_LEVER', 'Landing Gear Lever (G)', gearHousing, 'lever', gearMat);

    // 8. Boeing 787 Center Pedestal (Sloped 5th Huge MFD facing pilots + Throttle + Fuel Switches + Dual TCPs)
    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -0.34, -0.17);
    group.add(pedestalGroup);

    const pedestalBody = new THREE.Mesh(new THREE.BoxGeometry(0.56 * sw, 0.34, 1.06), panelMat);
    pedestalGroup.add(pedestalBody);

    // Sloped Forward Bay: 5th HUGE MFD tilted TOWARD the pilots (+X rotation)
    const lowerMfdSlope = new THREE.Group();
    lowerMfdSlope.position.set(0, 0.195, -0.38);
    lowerMfdSlope.rotation.x = 0.58;
    pedestalGroup.add(lowerMfdSlope);

    const mfd5Housing = new THREE.Mesh(new THREE.BoxGeometry(0.54 * sw, 0.04, 0.28), bezelMat);
    const mfd5Screen = new THREE.Mesh(new THREE.PlaneGeometry(0.35 * sw, 0.22), mcduMat);
    mfd5Screen.rotation.x = -Math.PI / 2;
    mfd5Screen.position.set(0, 0.022, 0);
    const mfd5Led = new THREE.Mesh(
      new THREE.BoxGeometry(0.35 * sw, 0.006, 0.01),
      new THREE.MeshStandardMaterial({ color: 0x05140e, emissive: 0x10b981, emissiveIntensity: 0.45 }),
    );
    mfd5Led.position.set(0, 0.021, 0.12);
    lowerMfdSlope.add(mfd5Housing, mfd5Screen, mfd5Led);

    // Flanking Multi-Function Keypads beside 5th MFD
    for (const kx of [-0.22 * sw, 0.22 * sw]) {
      const kPad = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.018, 0.2), darkHousingMat);
      kPad.position.set(kx, 0.022, 0);
      lowerMfdSlope.add(kPad);
      for (let row = -3; row <= 3; row++) {
        for (let col = -1; col <= 1; col++) {
          const btn = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.008, 0.014), bezelMat);
          btn.position.set(kx + col * 0.019, 0.032, row * 0.024);
          lowerMfdSlope.add(btn);
        }
      }
    }
    registerControl('OPEN_MCDU', '787 LOWER MFD / FMS (M)', lowerMfdSlope, 'button', mfd5Led.material as THREE.MeshStandardMaterial);

    // Middle Flat Throttle Quadrant: Dual Grey-Capped Thrust Levers + Speedbrake + Notched Flaps + Red-Guarded Fuel Switches
    const quadrantDeck = new THREE.Mesh(new THREE.BoxGeometry(0.48 * sw, 0.022, 0.3), darkHousingMat);
    quadrantDeck.position.set(0, 0.172, -0.09);
    pedestalGroup.add(quadrantDeck);

    // Calibrated Notched Flap Track Plate
    const flapTrack = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.22), lightTrimMat);
    flapTrack.position.set(0.165, 0.176, -0.09);
    pedestalGroup.add(flapTrack);

    throttlePivot = new THREE.Group();
    throttlePivot.position.set(0, 0.175, -0.1);
    pedestalGroup.add(throttlePivot);
    for (const tx of [-0.048, 0.048]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.165, 0.032), bezelMat);
      arm.position.set(tx, 0.082, 0);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.082, 16), greyGripMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(tx, 0.165, 0);
      const revPaddle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.022), bezelMat);
      revPaddle.position.set(tx, 0.18, -0.028);
      throttlePivot.add(arm, handle, revPaddle);
    }
    const thrHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 0.21, 0.16),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    thrHit.position.set(0, 0.1, 0);
    throttlePivot.add(thrHit);
    registerControl('THROTTLE_LEVER', 'Thrust Levers (Click/Drag)', throttlePivot, 'lever');

    makePushButton('REV_THRUST', 'Reverse Thrust Toggle', pedestalGroup, 0, 0.184, -0.21, 0.11, 0.024, 0.036);

    // Speedbrake Lever (Left)
    spoilerPivot = new THREE.Group();
    spoilerPivot.position.set(-0.16, 0.175, -0.09);
    pedestalGroup.add(spoilerPivot);
    const spArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.125, 10), metalKnobMat);
    spArm.position.y = 0.062;
    const spKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), bezelMat);
    spKnob.position.y = 0.125;
    spoilerPivot.add(spArm, spKnob);
    registerControl('SPOILER_LEVER', 'Speedbrake / Spoilers', spoilerPivot, 'lever');

    // Flaps Lever (Right)
    flapsPivot = new THREE.Group();
    flapsPivot.position.set(0.165, 0.175, -0.09);
    pedestalGroup.add(flapsPivot);
    const flArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.125, 10), metalKnobMat);
    flArm.position.y = 0.062;
    const flKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.036, 12), greyGripMat);
    flKnob.rotation.z = Math.PI / 2;
    flKnob.position.y = 0.125;
    flapsPivot.add(flArm, flKnob);
    registerControl('FLAPS_LEVER', 'Flaps Lever (UP / 1 / 5 / 15 / 30)', flapsPivot, 'lever');

    // Signature Red-Guarded Fuel Control Switches directly aft of Thrust Levers
    for (const [fx, id, lbl] of [
      [-0.065, 'ENG1_MASTER', 'FUEL CONTROL L (RUN/CUTOFF)'],
      [0.065, 'ENG2_MASTER', 'FUEL CONTROL R (RUN/CUTOFF)'],
    ] as Array<[number, CockpitControlId, string]>) {
      const guardL = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.032, 0.056), redGuardMat);
      guardL.position.set(fx - 0.024, 0.188, 0.05);
      const guardR = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.032, 0.056), redGuardMat);
      guardR.position.set(fx + 0.024, 0.188, 0.05);
      pedestalGroup.add(guardL, guardR);
      makePushButton(id, lbl, pedestalGroup, fx, 0.184, 0.05, 0.036, 0.024, 0.044);
    }

    // Aft Pedestal: Side-by-Side Tuning Control Panels (TCP 1 & TCP 2)
    for (const tx of [-0.145 * sw, 0.145 * sw]) {
      const tcpBezel = new THREE.Mesh(new THREE.BoxGeometry(0.19 * sw, 0.022, 0.12), bezelMat);
      tcpBezel.position.set(tx, 0.174, 0.16);
      const tcpFace = new THREE.Mesh(new THREE.PlaneGeometry(0.155 * sw, 0.088), tcpMat);
      tcpFace.rotation.x = -Math.PI / 2;
      tcpFace.position.set(tx, 0.186, 0.16);
      pedestalGroup.add(tcpBezel, tcpFace);
    }

    // Audio / Transponder / Cursor Control Touchpads + Parking Brake + Signature Teal Aft Function Bar
    const aftPanel = new THREE.Mesh(new THREE.BoxGeometry(0.48 * sw, 0.02, 0.22), midTrimMat);
    aftPanel.position.set(0, 0.172, 0.34);
    pedestalGroup.add(aftPanel);

    for (const cx of [-0.14 * sw, 0.14 * sw]) {
      const touchPad = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.075), darkHousingMat);
      touchPad.position.set(cx, 0.184, 0.37);
      pedestalGroup.add(touchPad);
    }
    for (const rx of [-0.04, 0.04]) {
      const xpdrKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.018, 12), metalKnobMat);
      xpdrKnob.position.set(rx, 0.188, 0.31);
      pedestalGroup.add(xpdrKnob);
    }

    makePushButton('PARKING_BRAKE', 'PARKING BRAKE', pedestalGroup, 0, 0.185, 0.25, 0.075, 0.024, 0.042);

    const tealAftBar = new THREE.Mesh(new THREE.BoxGeometry(0.46 * sw, 0.026, 0.05), tealBarMat);
    tealAftBar.position.set(0, 0.182, 0.48);
    pedestalGroup.add(tealAftBar);

    // 9. Dual Boeing 787 Sculpted Control Yokes (positioned cleanly below MFD horizon line)
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * seatOffsetX, -0.5, -0.36);
      const column = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.4, 12), darkHousingMat);
      column.position.set(0, 0.2, 0);
      const yokeHub = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.078, 0.064), darkHousingMat);
      yokeHub.position.set(0, 0.4, 0.02);
      const leftHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.175, 10), bezelMat);
      leftHorn.position.set(-0.135, 0.44, 0.02);
      leftHorn.rotation.z = 0.2;
      const rightHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.175, 10), bezelMat);
      rightHorn.position.set(0.135, 0.44, 0.02);
      rightHorn.rotation.z = -0.2;
      const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.03, 0.032), darkHousingMat);
      crossBar.position.set(0, 0.37, 0.02);
      const checklistBadge = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.038, 0.012), lightTrimMat);
      checklistBadge.position.set(0, 0.4, 0.055);
      pivot.add(column, yokeHub, leftHorn, rightHorn, crossBar, checklistBadge);
      group.add(pivot);
      controlPivots.push(pivot);
    }
  } else {
    // =========================================================================
    // STANDARD AIRBUS A320 / A321 & BOEING 737 COCKPIT
    // =========================================================================
    for (const side of [-1, 1]) {
      const consoleMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34 * sw, 0.48, 1.48), panelMat);
      consoleMesh.position.set(side * 0.94 * sw, -0.31, -0.05);
      group.add(consoleMesh);

      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.75, 1.65), frameMat);
      sideWall.position.set(side * 1.12 * sw, 0.05, 0.05);
      group.add(sideWall);
    }

    for (const side of [-seatOffsetX, seatOffsetX]) {
      const seatGroup = new THREE.Group();
      const basePedestal = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.36), darkHousingMat);
      basePedestal.position.set(0, -0.46, 0.44);
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.1, 0.5), seatFabricMat);
      cushion.position.set(0, -0.35, 0.42);
      const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.68, 0.1), seatFabricMat);
      backrest.position.set(0, 0.01, 0.65);
      backrest.rotation.x = 0.08;
      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.2, 0.09), seatTrimMat);
      headrest.position.set(0, 0.45, 0.68);
      seatGroup.add(basePedestal, cushion, backrest, headrest);

      for (const armX of [-0.24, 0.24]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, 0.34), seatTrimMat);
        arm.position.set(armX, -0.15, 0.46);
        seatGroup.add(arm);
      }
      seatGroup.position.x = side;
      group.add(seatGroup);
    }

    for (const seatX of [-seatOffsetX, seatOffsetX]) {
      const lPedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.03), metalKnobMat);
      lPedal.position.set(seatX - 0.1, -0.45, -0.62);
      lPedal.rotation.x = -0.35;
      const rPedal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.03), metalKnobMat);
      rPedal.position.set(seatX + 0.1, -0.45, -0.62);
      rPedal.rotation.x = -0.35;
      group.add(lPedal, rPedal);
      leftPedals.push(lPedal);
      rightPedals.push(rPedal);
    }

    const mainPanelGroup = new THREE.Group();
    mainPanelGroup.position.set(0, -0.025, -0.76);
    mainPanelGroup.rotation.x = -0.17;
    group.add(mainPanelGroup);

    const mipBase = new THREE.Mesh(new THREE.BoxGeometry(2.08 * sw, 0.48, 0.24), panelMat);
    mainPanelGroup.add(mipBase);

    if (!isBoeing) {
      for (const side of [-1, 1]) {
        const tray = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.025, 0.24), darkHousingMat);
        tray.position.set(side * 0.485, -0.21, 0.15);
        mainPanelGroup.add(tray);
      }
    }

    const glareshield = new THREE.Mesh(new THREE.BoxGeometry(2.08 * sw, 0.135, 0.32), darkHousingMat);
    glareshield.position.set(0, 0.302, 0.02);
    mainPanelGroup.add(glareshield);

    const visorLip = new THREE.Mesh(new THREE.BoxGeometry(2.1 * sw, 0.026, 0.36), bezelMat);
    visorLip.position.set(0, 0.365, 0.05);
    mainPanelGroup.add(visorLip);

    const fcuLcdPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 0.068), fcuMat);
    fcuLcdPanel.position.set(0, 0.328, 0.183);
    mainPanelGroup.add(fcuLcdPanel);

    for (const kx of [-0.28, -0.11, 0.11, 0.28]) {
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.024, 14), metalKnobMat);
      knob.rotation.x = Math.PI / 2;
      knob.position.set(kx, 0.26, 0.195);
      mainPanelGroup.add(knob);
    }

    const centerPillar = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.76, 0.075), frameMat);
    centerPillar.position.set(0, 0.48, -0.82);
    centerPillar.rotation.x = -0.52;
    group.add(centerPillar);

    const topBrowArch = new THREE.Mesh(new THREE.BoxGeometry(2.1 * sw, 0.08, 0.12), frameMat);
    topBrowArch.position.set(0, 0.78, -0.58);
    group.add(topBrowArch);

    for (const side of [-1, 1]) {
      const sidePillar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.72, 0.085), frameMat);
      sidePillar.position.set(side * 0.92 * sw, 0.44, -0.66);
      sidePillar.rotation.x = -0.45;
      sidePillar.rotation.z = side * 0.26;
      group.add(sidePillar);

      const frontPane = new THREE.Mesh(new THREE.PlaneGeometry(0.84 * sw, 0.64), windshieldGlassMat);
      frontPane.position.set(side * 0.44 * sw, 0.46, -0.74);
      frontPane.rotation.x = -0.5;
      frontPane.rotation.y = side * -0.18;
      group.add(frontPane);
    }

    // Overhead Panel tilted DOWN & AFT toward pilots (-X rotation)
    const overheadGroup = new THREE.Group();
    overheadGroup.position.set(0, 0.85, -0.16);
    overheadGroup.rotation.x = -0.38;
    group.add(overheadGroup);

    const overheadPanel = new THREE.Mesh(new THREE.BoxGeometry(1.18 * sw, 0.08, 0.92), panelMat);
    overheadGroup.add(overheadPanel);

    const overheadFace = new THREE.Mesh(new THREE.PlaneGeometry(1.12 * sw, 0.88), overheadMat);
    overheadFace.rotation.x = Math.PI / 2;
    overheadFace.position.set(0, -0.041, 0);
    overheadGroup.add(overheadFace);

    for (const ox of [-0.56 * sw, 0.56 * sw]) {
      const bayDivider = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.082, 0.9), bezelMat);
      bayDivider.position.set(ox, -0.002, 0);
      overheadGroup.add(bayDivider);
    }

    const pedestalGroup = new THREE.Group();
    pedestalGroup.position.set(0, -0.405, -0.18);
    group.add(pedestalGroup);

    const pedestalBody = new THREE.Mesh(new THREE.BoxGeometry(0.56 * sw, 0.34, 0.94), panelMat);
    pedestalGroup.add(pedestalBody);

    const flapTrack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.025, 0.2), bezelMat);
    flapTrack.position.set(0.16, 0.172, -0.05);
    pedestalGroup.add(flapTrack);

    const radioBezel = new THREE.Mesh(new THREE.BoxGeometry(0.46 * sw, 0.02, 0.2), bezelMat);
    radioBezel.position.set(0, 0.172, 0.35);
    pedestalGroup.add(radioBezel);

    const mountDisplay = (x: number, y: number, w: number, h: number, mat: THREE.Material) => {
      const bezel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.022, h + 0.022, 0.02), bezelMat);
      bezel.position.set(x, y, 0.12);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      screen.position.set(x, y, 0.132);
      mainPanelGroup.add(bezel, screen);
      return screen;
    };

    // Symmetrical Captain (-0.64 / -0.375) & First Officer (+0.375 / +0.64) PFD/ND + Spacious Center Bay (Standby | ECAMs | Gear)
    mountDisplay(-0.64, 0.055, 0.23, 0.23, pfdMat);
    mountDisplay(-0.375, 0.055, 0.23, 0.23, ndMat);
    if (isAirbus) {
      const upperEcamScreen = mountDisplay(0.0, 0.132, 0.188, 0.188, ecamMat);
      const lowerEcamScreen = mountDisplay(0.0, -0.082, 0.188, 0.188, ecamLowerMat);
      registerControl('OPEN_ECAM', 'LOWER ECAM / ECP PANEL', lowerEcamScreen, 'button');
      registerControl('OPEN_ECAM', 'UPPER ECAM / ECP PANEL', upperEcamScreen, 'button');
    } else {
      mountDisplay(0.0, 0.06, 0.205, 0.215, ecamMat);
    }
    mountDisplay(0.375, 0.055, 0.23, 0.23, ndMat);
    mountDisplay(0.64, 0.055, 0.23, 0.23, pfdMat);

    const standbyBezel = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.082, 0.024), bezelMat);
    standbyBezel.position.set(-0.172, 0.135, 0.122);
    const standbyFace = new THREE.Mesh(new THREE.PlaneGeometry(0.066, 0.066), standbyMat);
    standbyFace.position.set(-0.172, 0.135, 0.135);
    mainPanelGroup.add(standbyBezel, standbyFace);

    const clockBezel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.072, 0.024), bezelMat);
    clockBezel.position.set(-0.172, 0.025, 0.122);
    mainPanelGroup.add(clockBezel);

    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      if (isBoeing) {
        pivot.position.set(side * seatOffsetX, -0.5, -0.36);
        const column = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.4, 12), darkHousingMat);
        column.position.set(0, 0.2, 0);
        const yokeHub = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.076, 0.06), darkHousingMat);
        yokeHub.position.set(0, 0.4, 0.02);
        const leftHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 10), darkHousingMat);
        leftHorn.position.set(-0.135, 0.44, 0.02);
        leftHorn.rotation.z = 0.2;
        const rightHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.17, 10), darkHousingMat);
        rightHorn.position.set(0.135, 0.44, 0.02);
        rightHorn.rotation.z = -0.2;
        const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.028, 0.03), darkHousingMat);
        crossBar.position.set(0, 0.37, 0.02);
        const checklistBadge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.038, 0.01), metalKnobMat);
        checklistBadge.position.set(0, 0.4, 0.052);
        pivot.add(column, yokeHub, leftHorn, rightHorn, crossBar, checklistBadge);
      } else {
        pivot.position.set(side * 0.86 * sw, -0.1, -0.28);
        const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.06, 12), darkHousingMat);
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.2, 12), darkHousingMat);
        shaft.position.set(0, 0.11, 0);
        const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.07, 4, 10), bezelMat);
        grip.position.set(0, 0.2, 0);
        pivot.add(boot, shaft, grip);
      }
      group.add(pivot);
      controlPivots.push(pivot);
    }

    makePushButton('AP_FD', 'Flight Director (FD)', mainPanelGroup, -0.34, 0.282, 0.18, 0.048, 0.034);
    makePushButton('A_THR', 'A/THR (Auto-Throttle)', mainPanelGroup, -0.27, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_LNAV', 'LNAV (Managed Route)', mainPanelGroup, -0.2, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_HDG', 'HDG HOLD', mainPanelGroup, -0.13, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_MASTER', isBoeing ? 'AP CMD MASTER' : 'AP1 MASTER', mainPanelGroup, -0.04, 0.295, 0.18, 0.062, 0.042);
    makePushButton('AP_VNAV', 'VNAV (Profile)', mainPanelGroup, 0.05, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_FLC', isBoeing ? 'FLCH / SPD' : 'FLC / OP CLB', mainPanelGroup, 0.12, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_ALT', 'ALT HOLD', mainPanelGroup, 0.19, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_VS', 'V/S HOLD', mainPanelGroup, 0.26, 0.282, 0.18, 0.052, 0.034);
    makePushButton('AP_APP', 'APP / ILS CAT III', mainPanelGroup, 0.33, 0.282, 0.18, 0.056, 0.034);

    const gearHousing = new THREE.Group();
    gearHousing.position.set(0.175, 0.03, 0.13);
    mainPanelGroup.add(gearHousing);

    gearPivot = new THREE.Group();
    const gearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.09, 10), metalKnobMat);
    gearShaft.rotation.x = Math.PI / 2;
    gearShaft.position.z = 0.045;
    const gearWheelKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 16), metalKnobMat);
    gearWheelKnob.rotation.z = Math.PI / 2;
    gearWheelKnob.position.z = 0.09;
    gearPivot.add(gearShaft, gearWheelKnob);
    gearHousing.add(gearPivot);

    const gearHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.11, 0.12),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    gearHit.position.set(0, 0, 0.05);
    gearHousing.add(gearHit);
    const gearMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x16a34a, emissiveIntensity: 0.7 });
    const gearLed = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.016, 0.01), gearMat);
    gearLed.position.set(0, 0.065, 0);
    gearHousing.add(gearLed);
    registerControl('GEAR_LEVER', 'Landing Gear Lever (G)', gearHousing, 'lever', gearMat);

    throttlePivot = new THREE.Group();
    throttlePivot.position.set(0, 0.17, -0.07);
    pedestalGroup.add(throttlePivot);
    for (const tx of [-0.045, 0.045]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.16, 0.03), metalKnobMat);
      arm.position.set(tx, 0.08, 0);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.075, 14), darkHousingMat);
      handle.rotation.z = Math.PI / 2;
      handle.position.set(tx, 0.16, 0);
      const revLatch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.024, 0.016), metalKnobMat);
      revLatch.position.set(tx, 0.175, -0.025);
      throttlePivot.add(arm, handle, revLatch);
    }
    const thrHit = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.2, 0.14),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    thrHit.position.set(0, 0.1, 0);
    throttlePivot.add(thrHit);
    registerControl('THROTTLE_LEVER', 'Thrust Levers (Click/Drag)', throttlePivot, 'lever');

    makePushButton('REV_THRUST', 'Reverse Thrust Toggle', pedestalGroup, 0, 0.175, -0.19, 0.09, 0.03);

    spoilerPivot = new THREE.Group();
    spoilerPivot.position.set(-0.16, 0.17, -0.05);
    pedestalGroup.add(spoilerPivot);
    const spArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 10), metalKnobMat);
    spArm.position.y = 0.06;
    const spKnob = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), bezelMat);
    spKnob.position.y = 0.12;
    spoilerPivot.add(spArm, spKnob);
    registerControl('SPOILER_LEVER', 'Speedbrake / Spoilers', spoilerPivot, 'lever');

    flapsPivot = new THREE.Group();
    flapsPivot.position.set(0.16, 0.17, -0.05);
    pedestalGroup.add(flapsPivot);
    const flArm = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 10), metalKnobMat);
    flArm.position.y = 0.06;
    const flKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12), metalKnobMat);
    flKnob.rotation.z = Math.PI / 2;
    flKnob.position.y = 0.12;
    flapsPivot.add(flArm, flKnob);
    registerControl('FLAPS_LEVER', 'Flaps Lever (0 / 1 / 2 / 3 / FULL)', flapsPivot, 'lever');

    makePushButton('ENG1_MASTER', isBoeing ? 'FUEL RUN 1' : 'ENG 1 MASTER', pedestalGroup, -0.06, 0.175, 0.09, 0.06, 0.04);
    makePushButton('ENG2_MASTER', isBoeing ? 'FUEL RUN 2' : 'ENG 2 MASTER', pedestalGroup, 0.06, 0.175, 0.09, 0.06, 0.04);
    makePushButton('PARKING_BRAKE', 'PARKING BRAKE', pedestalGroup, 0, 0.175, 0.21, 0.09, 0.045);

    const mcduFrameMat = new THREE.MeshStandardMaterial({
      color: 0x05140e,
      emissive: 0x10b981,
      emissiveIntensity: 0.35,
      roughness: 0.35,
    });
    // Dual Sloped Forward MCDU / FMC Units tilted TOWARD the pilots (+X rotation)
    for (const mx of [-0.165 * sw, 0.165 * sw]) {
      const mcduUnit = new THREE.Group();
      mcduUnit.position.set(mx, 0.184, -0.34);
      mcduUnit.rotation.x = 0.24;
      const casing = new THREE.Mesh(new THREE.BoxGeometry(0.138, 0.032, 0.19), darkHousingMat);
      const crtFace = new THREE.Mesh(new THREE.PlaneGeometry(0.106, 0.088), mcduMat);
      crtFace.rotation.x = -Math.PI / 2;
      crtFace.position.set(0, 0.017, -0.038);
      const keypad = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.075), frameMat);
      keypad.position.set(0, 0.015, 0.046);
      const mcduLed = new THREE.Mesh(new THREE.BoxGeometry(0.096, 0.005, 0.006), mcduFrameMat);
      mcduLed.position.set(0, 0.017, 0.01);
      mcduUnit.add(casing, crtFace, keypad, mcduLed);
      pedestalGroup.add(mcduUnit);
      registerControl('OPEN_MCDU', isBoeing ? 'FMC CDU (M)' : 'MCDU / FMS (M)', mcduUnit, 'button', mx < 0 ? mcduFrameMat : undefined);
    }

    if (isAirbus) {
      // Center Pedestal ECAM Control Panel (ECP) between the two MCDUs (Airbus A320 / A321 only)
      const ecpGroup = new THREE.Group();
      ecpGroup.position.set(0, 0.184, -0.34);
      ecpGroup.rotation.x = 0.24;
      const ecpW = 0.144;
      const ecpD = 0.072;
      const ecpBase = new THREE.Mesh(new THREE.BoxGeometry(ecpW + 0.008, 0.024, ecpD + 0.008), darkHousingMat);
      const ecpFace = new THREE.Mesh(new THREE.PlaneGeometry(ecpW, ecpD), ecpMat);
      ecpFace.rotation.x = -Math.PI / 2;
      ecpFace.position.set(0, 0.013, 0);
      ecpGroup.add(ecpBase, ecpFace);

      const placeEcpHit = (cx: number, cy: number, cw: number, ch: number, id: CockpitControlId, label: string) => {
        const lx = (cx / 512 - 0.5) * ecpW;
        const lz = (cy / 256 - 0.5) * ecpD;
        const hit = new THREE.Mesh(
          new THREE.BoxGeometry((cw / 512) * ecpW, 0.016, (ch / 256) * ecpD),
          new THREE.MeshBasicMaterial({ visible: false }),
        );
        hit.position.set(lx, 0.018, lz);
        ecpGroup.add(hit);
        registerControl(id, label, hit, 'button');
      };
      placeEcpHit(60, 84, 60, 60, 'ECAM_UPPER_BRT', 'ECAM UPPER DISPLAY (OFF/BRT)');
      placeEcpHit(60, 184, 60, 60, 'ECAM_LOWER_BRT', 'ECAM LOWER DISPLAY (OFF/BRT)');
      placeEcpHit(228, 37, 60, 42, 'ECAM_TO_CONFIG', 'ECAM T.O CONFIG TEST');
      placeEcpHit(352, 37, 60, 42, 'ECAM_EMER_CANC', 'ECAM EMER CANC');
      placeEcpHit(161, 97, 54, 46, 'ECAM_ENG', 'ECAM ENG');
      placeEcpHit(221, 97, 54, 46, 'ECAM_BLEED', 'ECAM BLEED');
      placeEcpHit(281, 97, 54, 46, 'ECAM_PRESS', 'ECAM CAB PRESS');
      placeEcpHit(341, 97, 54, 46, 'ECAM_ELEC', 'ECAM ELEC');
      placeEcpHit(401, 97, 54, 46, 'ECAM_HYD', 'ECAM HYD');
      placeEcpHit(461, 97, 54, 46, 'ECAM_FUEL', 'ECAM FUEL');
      placeEcpHit(161, 153, 54, 46, 'ECAM_APU', 'ECAM APU');
      placeEcpHit(221, 153, 54, 46, 'ECAM_COND', 'ECAM COND');
      placeEcpHit(281, 153, 54, 46, 'ECAM_DOOR', 'ECAM DOOR/OXY');
      placeEcpHit(341, 153, 54, 46, 'ECAM_WHEEL', 'ECAM WHEEL');
      placeEcpHit(401, 153, 54, 46, 'ECAM_F_CTL', 'ECAM F/CTL');
      placeEcpHit(461, 153, 54, 46, 'ECAM_ALL', 'ECAM ALL PAGES');
      placeEcpHit(161, 211, 54, 46, 'ECAM_CLR', 'ECAM CLR');
      placeEcpHit(281, 211, 54, 46, 'ECAM_STS', 'ECAM STATUS');
      placeEcpHit(341, 211, 54, 46, 'ECAM_RCL', 'ECAM RCL');
      placeEcpHit(461, 211, 54, 46, 'ECAM_CLR', 'ECAM CLR');

      pedestalGroup.add(ecpGroup);
    }

    mountOverheadSwitches(overheadGroup, -0.05);
  }

  // Cockpit dome & warm instrument flood light
  const cockpitLight = new THREE.PointLight(0xfff1d6, isB787 ? 1.1 : 0.95, 4.2, 1.4);
  cockpitLight.position.set(0, 0.56, -0.18);
  group.add(cockpitLight);

  const setHoveredControl = (id: CockpitControlId | null) => {
    hoveredId = id;
  };

  const updateVisuals = (state: FlightState, dt: number) => {
    controlPivots.forEach((pivot) => {
      if (isBoeing) {
        pivot.rotation.x = THREE.MathUtils.damp(pivot.rotation.x, state.elevatorInput * 0.22, 10, dt);
        pivot.rotation.z = THREE.MathUtils.damp(pivot.rotation.z, -state.aileronInput * 0.45, 10, dt);
      } else {
        pivot.rotation.x = THREE.MathUtils.damp(pivot.rotation.x, -state.elevatorInput * 0.28, 12, dt);
        pivot.rotation.z = THREE.MathUtils.damp(pivot.rotation.z, -state.aileronInput * 0.3, 12, dt);
      }
    });

    const targetThrRot = state.reverseThrust ? 0.55 : 0.4 - state.throttle * 0.95;
    throttlePivot.rotation.x = THREE.MathUtils.damp(throttlePivot.rotation.x, targetThrRot, 12, dt);
    flapsPivot.rotation.x = THREE.MathUtils.damp(flapsPivot.rotation.x, -0.35 + state.flapsActual * 0.85, 12, dt);
    spoilerPivot.rotation.x = THREE.MathUtils.damp(spoilerPivot.rotation.x, -0.35 + state.spoilersDetent * 0.85, 12, dt);
    gearPivot.rotation.x = THREE.MathUtils.damp(gearPivot.rotation.x, state.gearDown ? 0.45 : -0.45, 12, dt);

    const pedalTravel = state.rudderInput * 0.07;
    leftPedals.forEach((p) => {
      p.position.z = THREE.MathUtils.damp(p.position.z, -0.62 + pedalTravel, 12, dt);
    });
    rightPedals.forEach((p) => {
      p.position.z = THREE.MathUtils.damp(p.position.z, -0.62 - pedalTravel, 12, dt);
    });

    if (hudCombinerGroups.length > 0) {
      const pwrOn = state.batteryOn && state.avionicsOn;
      hudCombinerGroups.forEach((grp) => {
        grp.visible = true;
      });
      hudReticleMats.forEach((mat) => {
        mat.opacity = pwrOn ? 0.68 : 0.06;
      });
    }

    const updateLamp = (id: CockpitControlId, active: boolean, activeColor = 0x22c55e, offColor = 0x1e293b) => {
      const mat = buttonMaterials.get(id);
      if (!mat) return;
      const isHovered = hoveredId === id;
      if (active) {
        mat.color.setHex(activeColor);
        mat.emissive.setHex(isHovered ? 0xffffff : activeColor);
        mat.emissiveIntensity = isHovered ? 0.9 : 0.55;
      } else {
        mat.color.setHex(offColor);
        mat.emissive.setHex(isHovered ? 0x38bdf8 : 0x000000);
        mat.emissiveIntensity = isHovered ? 0.65 : 0;
      }
    };

    const pwr = state.batteryOn;
    updateLamp('BAT_MASTER', state.batteryOn, 0x38bdf8);
    updateLamp('AVIONICS_MASTER', pwr && state.avionicsOn, 0x38bdf8);
    updateLamp('APU_MASTER', pwr && state.apuMasterOn, 0x38bdf8);
    updateLamp(
      'APU_START',
      pwr && (state.apuAvail || state.apuStartSwitch),
      state.apuAvail ? 0x22c55e : 0xf59e0b,
    );
    updateLamp('FUEL_PUMPS', pwr && state.fuelPumpsOn, 0x22c55e, pwr ? 0x78350f : 0x1e293b);
    updateLamp(
      'APU_BLEED',
      pwr && state.apuBleedOn,
      state.apuAvail ? 0x22c55e : 0xf59e0b,
    );
    updateLamp('CROSS_BLEED', pwr && state.crossBleedOpen, 0x38bdf8);
    updateLamp('PACKS_MASTER', pwr && state.packsOn, 0x22c55e, pwr ? 0x92400e : 0x1e293b);
    updateLamp(
      'ENG1_START',
      pwr && state.eng1StarterOn,
      state.ductPressurePsi >= 24 ? 0x38bdf8 : 0xef4444,
    );
    updateLamp(
      'ENG2_START',
      pwr && state.eng2StarterOn,
      state.ductPressurePsi >= 24 ? 0x38bdf8 : 0xef4444,
    );
    updateLamp('AP_MASTER', pwr && state.apMaster, 0x22c55e);
    updateLamp('AP_FD', pwr && state.apFlightDirector, 0x38bdf8);
    updateLamp('A_THR', pwr && state.autoThrottle, 0x22c55e);
    updateLamp('AP_LNAV', pwr && state.apLnav, 0x22c55e);
    updateLamp('AP_HDG', pwr && state.apHeadingHold, 0x22c55e);
    updateLamp('AP_VNAV', pwr && state.apVnav, 0x22c55e);
    updateLamp('AP_FLC', pwr && state.apFlc, 0x22c55e);
    updateLamp('AP_ALT', pwr && state.apAltHold, 0x22c55e);
    updateLamp('AP_VS', pwr && state.apVsHold, 0x22c55e);
    updateLamp('AP_APP', pwr && state.apApproach, 0xe879f9);
    updateLamp(
      'ENG1_MASTER',
      state.eng1Running || state.eng1FuelOpen,
      state.eng1Running ? 0x22c55e : 0xf59e0b,
      0x7f1d1d,
    );
    updateLamp(
      'ENG2_MASTER',
      state.eng2Running || state.eng2FuelOpen,
      state.eng2Running ? 0x22c55e : 0xf59e0b,
      0x7f1d1d,
    );
    updateLamp('PARKING_BRAKE', state.parkingBrake, 0xf59e0b);
    updateLamp('REV_THRUST', state.reverseThrust, 0xf59e0b);
    updateLamp('LDG_LIGHTS', pwr && state.landingLights, 0xfef08a);
    updateLamp('STRB_LIGHTS', pwr && state.strobeLights, 0xfef08a);
    updateLamp('TAXI_LIGHTS', pwr && state.taxiLights, 0xfef08a);
    updateLamp('OPEN_MCDU', pwr && state.avionicsOn, isBoeing ? 0x10b981 : 0x22c55e, 0x090d16);

    const gearLedMat = buttonMaterials.get('GEAR_LEVER');
    if (gearLedMat) {
      const gearColor = !pwr ? 0x0f172a : state.gearPosition > 0.95 ? 0x22c55e : state.gearPosition < 0.05 ? 0x334155 : 0xef4444;
      gearLedMat.color.setHex(gearColor);
      gearLedMat.emissive.setHex(hoveredId === 'GEAR_LEVER' ? 0x38bdf8 : gearColor);
    }

    cockpitLight.intensity = pwr ? (isB787 ? 1.25 : 1.15) : 0.35;
  };

  return {
    group,
    controls,
    raycastTargets,
    updateVisuals,
    setHoveredControl,
  };
}
