import * as THREE from 'three';
import { WeatherData } from '../types/aviation';
import { createCelestialSky } from './CelestialSkySystem';

export interface WeatherVisualsHandle {
  update: (
    weather: WeatherData,
    aircraftX: number,
    aircraftY: number,
    aircraftZ: number,
    dt: number,
    elapsed: number,
  ) => void;
  getNightFactor: () => number;
  dispose: () => void;
}

export function createWeatherVisuals(
  scene: THREE.Scene,
  isSoftwareGl: boolean,
  cloudDensity: 'high' | 'low',
  shadowMapSize = 2048,
): WeatherVisualsHandle {
  // 0. Celestial Sky Dome, Sun, Moon & Starfield
  const celestialSky = createCelestialSky(scene, isSoftwareGl);

  // 3-Point / Outdoor Daylight & Moonlight Rig
  const sunLight = new THREE.DirectionalLight(0xfff4e0, 2.2);
  sunLight.position.set(120, 180, 90);
  sunLight.castShadow = !isSoftwareGl;
  sunLight.shadow.mapSize.width = shadowMapSize;
  sunLight.shadow.mapSize.height = shadowMapSize;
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
  const _dayLightCol = new THREE.Color(0xfff5e4);
  const _goldenLightCol = new THREE.Color(0xfdba74);
  const _moonLightCol = new THREE.Color(0x88b4f7);
  const _hemiDaySky = new THREE.Color(0x87ceeb);
  const _hemiGoldenSky = new THREE.Color(0xfb923c);
  const _hemiNightSky = new THREE.Color(0x0b1426);
  const _hemiDayGround = new THREE.Color(0x3f4e3a);
  const _hemiGoldenGround = new THREE.Color(0x334155);
  const _hemiNightGround = new THREE.Color(0x020408);
  const _cloudDayCol = new THREE.Color(0xf8fafc);
  const _cloudRainCol = new THREE.Color(0x94a3b8);
  const _cloudGoldenCol = new THREE.Color(0xfed7aa);
  const _cloudNightCol = new THREE.Color(0x090f1c);
  const _rimDayCol = new THREE.Color(0xbae6fd);
  const _rimGoldenCol = new THREE.Color(0xfdba74);
  const _rimNightCol = new THREE.Color(0x1e293b);

  const update = (
    weather: WeatherData,
    aircraftX: number,
    aircraftY: number,
    aircraftZ: number,
    dt: number,
    elapsed: number,
  ) => {
    celestialSky.update(weather, aircraftX, aircraftY, aircraftZ, elapsed);

    const { sunDir, moonDir, dayFactor, goldenFactor, nightFactor } = celestialSky;
    const overcastMix = THREE.MathUtils.clamp((weather.cloudCoverPct - 35) / 65, 0, 0.85);

    // Thunderstorm lightning flash
    let lightningFlash = 0;
    if (weather.weatherCode >= 95 && Math.sin(elapsed * 3.7) * Math.cos(elapsed * 7.1) > 0.94) {
      lightningFlash = 1.6;
    }

    // Match background & fog cleanly to atmospheric horizon color
    bgColor.copy(celestialSky.horizonColor);
    fog.color.copy(bgColor);

    // Visibility-driven fog density
    const visMeters = Math.max(850, weather.visibilityKm * 1000);
    fog.density = 1.9 / visMeters;

    // Attenuate RoomEnvironment IBL intensity smoothly at night so unlit surfaces & shadows stay truly dark
    const lightPresence = Math.max(dayFactor, goldenFactor * 0.62);
    scene.environmentIntensity =
      THREE.MathUtils.lerp(0.08, 1.0, lightPresence) + (lightningFlash > 0 ? 0.35 : 0);

    // Key light follows Sun by day/twilight and smoothly shifts to Moon at night
    const useMoonKey = celestialSky.sunElev < -0.04 && celestialSky.moonElev > 0.02;
    const keyDir = useMoonKey ? moonDir : sunDir;
    const clampedKeyY = Math.max(0.18, keyDir.y);
    const rawHoriz = Math.hypot(keyDir.x, keyDir.z);
    const keyHorizScale =
      rawHoriz > 0.001 ? Math.sqrt(Math.max(0, 1 - clampedKeyY * clampedKeyY)) / rawHoriz : 0;
    const lightDist = 210;
    sunLight.position.set(
      aircraftX + keyDir.x * keyHorizScale * lightDist,
      aircraftY + clampedKeyY * lightDist,
      aircraftZ + keyDir.z * keyHorizScale * lightDist,
    );
    sunLight.target.position.set(aircraftX, aircraftY, aircraftZ);
    sunLight.target.updateMatrixWorld();

    // Rim light opposite key body
    rimLight.position.set(
      aircraftX - keyDir.x * 130,
      aircraftY + 55,
      aircraftZ - keyDir.z * 130,
    );

    // Smooth light colors & intensities across 24h cycle (deep nocturnal shadow contrast)
    sunLight.color
      .copy(_moonLightCol)
      .lerp(_dayLightCol, dayFactor)
      .lerp(_goldenLightCol, goldenFactor * 0.85);
    const baseDayIntensity = 2.3 - overcastMix * 1.1;
    const moonBoost = useMoonKey ? 0.25 - overcastMix * 0.14 : 0.09;
    sunLight.intensity =
      THREE.MathUtils.lerp(moonBoost, baseDayIntensity, Math.max(dayFactor, goldenFactor * 0.72)) +
      lightningFlash;

    hemiLight.color
      .copy(_hemiNightSky)
      .lerp(_hemiDaySky, dayFactor)
      .lerp(_hemiGoldenSky, goldenFactor * 0.65);
    hemiLight.groundColor
      .copy(_hemiNightGround)
      .lerp(_hemiDayGround, dayFactor)
      .lerp(_hemiGoldenGround, goldenFactor * 0.55);
    hemiLight.intensity =
      THREE.MathUtils.lerp(0.14, 0.92, Math.max(dayFactor, goldenFactor * 0.75)) +
      lightningFlash * 0.25;

    rimLight.color
      .copy(_rimNightCol)
      .lerp(_rimDayCol, dayFactor)
      .lerp(_rimGoldenCol, goldenFactor * 0.7);
    rimLight.intensity =
      THREE.MathUtils.lerp(0.08, 0.55, Math.max(dayFactor, goldenFactor * 0.7)) +
      lightningFlash * 0.35;

    // Clouds positioned around aircraft at cloud base (~1400m - 2200m)
    const activeClouds = Math.round((weather.cloudCoverPct / 100) * puffCount);
    const cloudBaseY = weather.visibilityKm < 3 ? 450 : 1450;

    puffMat.color
      .copy(_cloudNightCol)
      .lerp(weather.precipitationMm > 2 ? _cloudRainCol : _cloudDayCol, dayFactor)
      .lerp(_cloudGoldenCol, goldenFactor * (1 - overcastMix * 0.65));
    if (nightFactor > 0.7 && lightningFlash > 0) {
      puffMat.color.offsetHSL(0, 0, 0.2);
    }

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

  const getNightFactor = () => celestialSky.nightFactor;

  const dispose = () => {
    celestialSky.dispose();
    puffGeo.dispose();
    puffMat.dispose();
    rainGeo.dispose();
    rainMat.dispose();
  };

  return { update, getNightFactor, dispose };
}
