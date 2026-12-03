import * as THREE from 'three';
import { WeatherData } from '../types/aviation';

export interface WeatherVisualsHandle {
  update: (
    weather: WeatherData,
    aircraftX: number,
    aircraftY: number,
    aircraftZ: number,
    dt: number,
    elapsed: number,
  ) => void;
  dispose: () => void;
}

export function createWeatherVisuals(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  cloudDensity: 'high' | 'low',
): WeatherVisualsHandle {
  // 3-Point / Outdoor Daylight Rig
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sunLight.position.set(120, 180, 90);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  sunLight.shadow.camera.near = 10;
  sunLight.shadow.camera.far = 450;
  const d = 65;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const hemiLight = new THREE.HemisphereLight(0x87ceeb, 0x3b4d38, 0.85);
  scene.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.55);
  rimLight.position.set(-100, 60, -140);
  scene.add(rimLight);

  // Horizon-matched Exponential Fog
  const fog = new THREE.FogExp2(0x9bc4e2, 0.000045);
  scene.fog = fog;
  const bgColor = new THREE.Color(0x9bc4e2);
  scene.background = bgColor;

  // Volumetric-style Instanced Cumulus Clouds
  const puffCount = cloudDensity === 'high' ? 180 : 80;
  const puffGeo = new THREE.IcosahedronGeometry(1, 1);
  const puffMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0.0,
    transparent: true,
    opacity: 0.88,
  });
  const cloudsInst = new THREE.InstancedMesh(puffGeo, puffMat, puffCount);
  cloudsInst.frustumCulled = false;
  scene.add(cloudsInst);

  const cloudOffsets = Array.from({ length: puffCount }, (_, i) => {
    const angle = (i * 137.5 * Math.PI) / 180;
    const dist = 1200 + ((i * 211) % 16000);
    return {
      dx: Math.cos(angle) * dist,
      dz: Math.sin(angle) * dist,
      dy: ((i * 53) % 450) - 100,
      sx: 240 + ((i * 67) % 360),
      sy: 75 + ((i * 31) % 95),
      sz: 210 + ((i * 83) % 320),
    };
  });

  // 3D Rain Streak Particles
  const rainCount = 700;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = (Math.random() - 0.5) * 90;
    rainPositions[i * 3 + 1] = (Math.random() - 0.5) * 50;
    rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xcbd5e1,
    size: 0.35,
    transparent: true,
    opacity: 0.65,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.frustumCulled = false;
  rainPoints.visible = false;
  scene.add(rainPoints);

  const dummy = new THREE.Object3D();
  const skyDay = new THREE.Color(0x88bde8);
  const skyOvercast = new THREE.Color(0x64748b);
  const skySunset = new THREE.Color(0xd97757);
  const skyNight = new THREE.Color(0x09111f);
  const targetSky = new THREE.Color();

  const update = (
    weather: WeatherData,
    aircraftX: number,
    aircraftY: number,
    aircraftZ: number,
    dt: number,
    elapsed: number,
  ) => {
    const hr = weather.timeOfDayHours;
    // Sun elevation factor: midday 12 -> +1, dawn/dusk 6/18 -> 0, night -> -1
    const sunPhase = Math.cos(((hr - 12) / 12) * Math.PI);
    const isSunset = hr >= 16.5 && hr <= 19.0 || hr >= 5.2 && hr <= 7.2;
    const isNight = sunPhase < -0.15;

    // Sky & Fog Color blending
    if (isNight) {
      targetSky.copy(skyNight);
    } else if (isSunset) {
      targetSky.copy(skyDay).lerp(skySunset, 0.72);
    } else {
      targetSky.copy(skyDay);
    }
    const overcastMix = THREE.MathUtils.clamp((weather.cloudCoverPct - 35) / 65, 0, 0.85);
    targetSky.lerp(skyOvercast, overcastMix);

    // Thunderstorm lightning flash
    let lightningFlash = 0;
    if (weather.weatherCode >= 95 && Math.sin(elapsed * 3.7) * Math.cos(elapsed * 7.1) > 0.94) {
      lightningFlash = 1.6;
    }

    bgColor.copy(targetSky);
    if (lightningFlash > 0) bgColor.offsetHSL(0, 0, 0.35);
    fog.color.copy(bgColor);

    // Visibility-driven fog density
    const visMeters = Math.max(850, weather.visibilityKm * 1000);
    fog.density = 1.9 / visMeters;

    // Sun position follows aircraft for tight crisp shadows
    const sunElev = Math.max(0.18, sunPhase * 0.9 + 0.25);
    sunLight.position.set(
      aircraftX + 110,
      aircraftY + sunElev * 160,
      aircraftZ + 80,
    );
    sunLight.target.position.set(aircraftX, aircraftY, aircraftZ);
    sunLight.target.updateMatrixWorld();

    if (isNight) {
      sunLight.intensity = 0.38 + lightningFlash;
      sunLight.color.setHex(0x93c5fd);
      hemiLight.intensity = 0.42;
      hemiLight.color.setHex(0x1e293b);
      hemiLight.groundColor.setHex(0x090d16);
    } else if (isSunset) {
      sunLight.intensity = 1.85 + lightningFlash;
      sunLight.color.setHex(0xfdba74);
      hemiLight.intensity = 0.75;
      hemiLight.color.setHex(0xfb923c);
      hemiLight.groundColor.setHex(0x334155);
    } else {
      sunLight.intensity = (2.3 - overcastMix * 1.1) + lightningFlash;
      sunLight.color.setHex(0xfff5e4);
      hemiLight.intensity = 0.92;
      hemiLight.color.setHex(0x87ceeb);
      hemiLight.groundColor.setHex(0x3f4e3a);
    }

    // Clouds positioned around aircraft at cloud base (~1400m - 2200m)
    const activeClouds = Math.round((weather.cloudCoverPct / 100) * puffCount);
    const cloudBaseY = weather.visibilityKm < 3 ? 450 : 1450;
    puffMat.color.setHex(isNight ? 0x1e293b : isSunset ? 0xfed7aa : weather.precipitationMm > 2 ? 0x94a3b8 : 0xf8fafc);

    for (let i = 0; i < puffCount; i++) {
      if (i < activeClouds) {
        const c = cloudOffsets[i];
        dummy.position.set(aircraftX + c.dx, cloudBaseY + c.dy, aircraftZ + c.dz);
        dummy.scale.set(c.sx, c.sy, c.sz);
      } else {
        dummy.position.set(0, -5000, 0);
        dummy.scale.set(0.01, 0.01, 0.01);
      }
      dummy.updateMatrix();
      cloudsInst.setMatrixAt(i, dummy.matrix);
    }
    cloudsInst.instanceMatrix.needsUpdate = true;

    // Rain particle box anchored around aircraft
    const hasRain = weather.precipitationMm > 0.2;
    rainPoints.visible = hasRain;
    if (hasRain) {
      rainPoints.position.set(aircraftX, aircraftY, aircraftZ);
      const posAttr = rainGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < rainCount; i++) {
        let ry = posAttr.getY(i) - 42 * dt;
        if (ry < -25) ry = 25;
        posAttr.setY(i, ry);
      }
      posAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    puffGeo.dispose();
    puffMat.dispose();
    rainGeo.dispose();
    rainMat.dispose();
  };

  return { update, dispose };
}
