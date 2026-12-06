import * as THREE from 'three';
import { AircraftSpec, FlightState } from '../types/aviation';

export interface WingRigHandles {
  wingGroup: THREE.Group;
  flapPivot: THREE.Group;
  aileronPivot: THREE.Group;
  spoilerPivot: THREE.Group;
  strobeLamp: THREE.Mesh;
}

export interface MainGearRigHandles {
  pivot: THREE.Group;
  side: -1 | 1;
  lowerGroup: THREE.Group;
  bogiePivot: THREE.Group | null;
  bogieActuator: THREE.Mesh | null;
  torqueUpperPivot: THREE.Group;
  torqueLowerPivot: THREE.Group;
  torqueUpperY: number;
  torqueLowerY: number;
  torqueArmLen: number;
  bellyDoorPivot: THREE.Group | null;
  wheels: THREE.Group[];
}

export interface NoseGearRigHandles {
  pivot: THREE.Group;
  steerGroup: THREE.Group;
  lowerGroup: THREE.Group;
  torqueUpperPivot: THREE.Group;
  torqueLowerPivot: THREE.Group;
  torqueUpperY: number;
  torqueLowerY: number;
  torqueArmLen: number;
  doorLeftPivot: THREE.Group | null;
  doorRightPivot: THREE.Group | null;
  wheels: THREE.Group[];
  lightLenses: THREE.Mesh[];
  noseLandingSpot?: THREE.SpotLight;
}

export interface AircraftPhysicsRig {
  exteriorGroup: THREE.Group;
  leftWing: WingRigHandles;
  rightWing: WingRigHandles;
  hStabPivots: THREE.Group[];
  elevatorPivots: THREE.Group[];
  rudderPivot: THREE.Group;
  fanRotors: THREE.Group[];
  noseGear: NoseGearRigHandles;
  mainGears: MainGearRigHandles[];
  mainMaxStrokeM: number;
  noseMaxStrokeM: number;
}

export interface PhysicsAnimRuntime {
  fanAngleRad: number;
}

/**
 * Applies solved aerodynamics, Center of Gravity offset, stabilizer trim, aeroelastic
 * wing bending (Lift), dynamic control surface blowdown, engine spool, and 3-point oleo
 * landing gear kinematics directly onto the 3D aircraft rig.
 * Zero heap allocations per frame.
 */
export function applyAerodynamicsTo3DModel(
  rig: AircraftPhysicsRig,
  state: FlightState,
  spec: AircraftSpec,
  runtime: PhysicsAnimRuntime,
  dt: number,
  elapsed: number,
): void {
  // 1. Speed-dependent control blowdown (high IAS limits maximum surface travel smoothly)
  const blowdown = THREE.MathUtils.clamp(1.08 - Math.max(0, state.iasKts - 160) / 520, 0.45, 1.0);

  const aileronDefl = state.aileronInput * 0.38 * blowdown;
  rig.leftWing.aileronPivot.rotation.x = THREE.MathUtils.damp(
    rig.leftWing.aileronPivot.rotation.x,
    -aileronDefl,
    12,
    dt,
  );
  rig.rightWing.aileronPivot.rotation.x = THREE.MathUtils.damp(
    rig.rightWing.aileronPivot.rotation.x,
    aileronDefl,
    12,
    dt,
  );

  const flapDefl = state.flapsActual * 0.58;
  rig.leftWing.flapPivot.rotation.x = THREE.MathUtils.damp(
    rig.leftWing.flapPivot.rotation.x,
    flapDefl,
    8,
    dt,
  );
  rig.rightWing.flapPivot.rotation.x = THREE.MathUtils.damp(
    rig.rightWing.flapPivot.rotation.x,
    flapDefl,
    8,
    dt,
  );

  const spoilerDefl = -state.spoilersDetent * 0.75;
  rig.leftWing.spoilerPivot.rotation.x = THREE.MathUtils.damp(
    rig.leftWing.spoilerPivot.rotation.x,
    spoilerDefl,
    10,
    dt,
  );
  rig.rightWing.spoilerPivot.rotation.x = THREE.MathUtils.damp(
    rig.rightWing.spoilerPivot.rotation.x,
    spoilerDefl,
    10,
    dt,
  );

  // 2. Aeroelastic Wing Flex driven by computed aerodynamic Lift & G-load (all aircraft)
  const targetWingFlexRad = THREE.MathUtils.clamp(state.wingFlexRatio, -0.025, 0.14);
  rig.leftWing.wingGroup.rotation.z = THREE.MathUtils.damp(
    rig.leftWing.wingGroup.rotation.z,
    -targetWingFlexRad,
    5.5,
    dt,
  );
  rig.rightWing.wingGroup.rotation.z = THREE.MathUtils.damp(
    rig.rightWing.wingGroup.rotation.z,
    targetWingFlexRad,
    5.5,
    dt,
  );

  // 3. All-moving Horizontal Stabilizer (THS) trim angle driven by CG % MAC + speed
  const hStabTrimRad = THREE.MathUtils.degToRad(
    THREE.MathUtils.clamp(-state.stabTrimDeg * 0.65, -4, 9),
  );
  for (let i = 0; i < rig.hStabPivots.length; i++) {
    rig.hStabPivots[i].rotation.x = THREE.MathUtils.damp(
      rig.hStabPivots[i].rotation.x,
      hStabTrimRad,
      6,
      dt,
    );
  }

  // Elevators & Rudder with speed blowdown
  const elevDefl = state.elevatorInput * 0.38 * blowdown;
  for (let i = 0; i < rig.elevatorPivots.length; i++) {
    rig.elevatorPivots[i].rotation.x = THREE.MathUtils.damp(
      rig.elevatorPivots[i].rotation.x,
      elevDefl,
      12,
      dt,
    );
  }
  const rudderDefl = state.rudderInput * 0.42 * blowdown;
  rig.rudderPivot.rotation.y = THREE.MathUtils.damp(rig.rudderPivot.rotation.y, rudderDefl, 12, dt);

  // 4. Engine N1 Fan Rotation (proportional to altitude-lapsed N1 spool)
  const avgN1 = (state.eng1N1 + state.eng2N1) * 0.5;
  runtime.fanAngleRad = (runtime.fanAngleRad + (avgN1 / 100) * 38 * dt) % (Math.PI * 2);
  for (let i = 0; i < rig.fanRotors.length; i++) {
    rig.fanRotors[i].rotation.z = runtime.fanAngleRad;
  }

  // 5. Center of Gravity longitudinal offset & Oleo-Pneumatic Landing Gear Suspension
  const gearPos = state.gearPosition;
  const retractProgress = 1 - gearPos;
  const leftStrokeM = state.gearLeftCompression * rig.mainMaxStrokeM * gearPos;
  const rightStrokeM = state.gearRightCompression * rig.mainMaxStrokeM * gearPos;
  const avgMainStrokeM = (leftStrokeM + rightStrokeM) * 0.5;
  const noseStrokeM = state.gearNoseCompression * rig.noseMaxStrokeM * gearPos;

  // Apply subtle CG shift relative to airframe datum & vertical oleo squat
  const targetCgShiftZ = state.onGround ? 0 : THREE.MathUtils.clamp(-state.cgOffsetZM * 0.3, -0.4, 0.4);
  rig.exteriorGroup.position.y = -avgMainStrokeM;
  rig.exteriorGroup.position.z = THREE.MathUtils.damp(rig.exteriorGroup.position.z, targetCgShiftZ, 4, dt);

  // Also subtle differential wing roll bias on ground from asymmetric main gear compression
  if (state.onGround && gearPos > 0.5) {
    const rollSquatBias = (leftStrokeM - rightStrokeM) / Math.max(4, spec.wingspanM * 0.25);
    rig.exteriorGroup.rotation.z = THREE.MathUtils.damp(rig.exteriorGroup.rotation.z, rollSquatBias, 8, dt);
  } else {
    rig.exteriorGroup.rotation.z = THREE.MathUtils.damp(rig.exteriorGroup.rotation.z, 0, 8, dt);
  }

  // Nose Gear Doors, Retraction, Steering & Scissor Links
  const ng = rig.noseGear;
  if (ng.doorLeftPivot && ng.doorRightPivot) {
    const noseDoorOpen = gearPos > 0.03 ? Math.max(0.92, state.gearDoorPosition) : state.gearDoorPosition;
    ng.doorLeftPivot.rotation.z = -noseDoorOpen * 1.48;
    ng.doorRightPivot.rotation.z = noseDoorOpen * 1.48;
  }
  ng.pivot.rotation.x = retractProgress * 1.56;
  ng.pivot.visible = gearPos > 0.03;
  ng.steerGroup.rotation.y = THREE.MathUtils.degToRad(state.gearNoseSteerDeg) * gearPos;
  ng.lowerGroup.position.y = noseStrokeM;

  const noseSpan = Math.max(0.14, ng.torqueUpperY - (ng.torqueLowerY + noseStrokeM));
  const noseHalfSpan = THREE.MathUtils.clamp(noseSpan * 0.5, 0.06, ng.torqueArmLen * 0.96);
  const noseScissorTheta = Math.acos(noseHalfSpan / ng.torqueArmLen);
  ng.torqueUpperPivot.rotation.x = -noseScissorTheta;
  ng.torqueLowerPivot.rotation.x = noseScissorTheta;

  if (state.gearNoseWheelRadSec > 0.05) {
    const nSpin = state.gearNoseWheelRadSec * dt;
    for (let i = 0; i < ng.wheels.length; i++) {
      ng.wheels[i].rotation.x -= nSpin;
    }
  }

  // Main Gear Doors, Retraction, Scissor Links, Bogie Tilt & Wheel Spin
  const bogieTiltRad = THREE.MathUtils.degToRad(state.gearBogieTiltDeg);
  for (let i = 0; i < rig.mainGears.length; i++) {
    const gear = rig.mainGears[i];
    const sideStrokeM = gear.side === -1 ? leftStrokeM : rightStrokeM;

    if (gear.bellyDoorPivot) {
      gear.bellyDoorPivot.rotation.z = gear.side * state.gearDoorPosition * 1.46;
    }

    gear.pivot.rotation.z = -gear.side * retractProgress * 1.52;
    gear.pivot.visible = gearPos > 0.03;
    gear.lowerGroup.position.y = sideStrokeM;

    const curSpan = Math.max(0.16, gear.torqueUpperY - (gear.torqueLowerY + sideStrokeM));
    const halfSpan = THREE.MathUtils.clamp(curSpan * 0.5, 0.07, gear.torqueArmLen * 0.96);
    const scissorTheta = Math.acos(halfSpan / gear.torqueArmLen);
    gear.torqueUpperPivot.rotation.x = -scissorTheta;
    gear.torqueLowerPivot.rotation.x = scissorTheta;

    if (gear.bogiePivot) gear.bogiePivot.rotation.x = bogieTiltRad;
    if (gear.bogieActuator) gear.bogieActuator.rotation.x = 0.56 + bogieTiltRad * 0.55;

    if (state.gearMainWheelRadSec > 0.05) {
      const wSpin = state.gearMainWheelRadSec * dt;
      for (let w = 0; w < gear.wheels.length; w++) {
        gear.wheels[w].rotation.x -= wSpin;
      }
    }
  }

  // 6. Exterior Strobe & Landing/Taxi Lights
  const strobeFlash = state.batteryOn && state.strobeLights && Math.sin(elapsed * 9) > 0.85;
  rig.leftWing.strobeLamp.visible = strobeFlash;
  rig.rightWing.strobeLamp.visible = strobeFlash;
  const noseLightsOn = state.batteryOn && (state.landingLights || state.taxiLights) && gearPos > 0.5;
  for (let i = 0; i < ng.lightLenses.length; i++) {
    ng.lightLenses[i].visible = noseLightsOn;
  }
  if (ng.noseLandingSpot) {
    ng.noseLandingSpot.intensity = noseLightsOn ? (state.landingLights ? 65 : 28) : 0;
  }
}
