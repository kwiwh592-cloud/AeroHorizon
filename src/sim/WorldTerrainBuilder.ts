import * as THREE from 'three';
import { getPhysicalRunwayStrips, PhysicalRunwayStrip } from '../data/aviationData';
import { Airport } from '../types/aviation';
import { latLonToWorldXZ } from './FlightPhysicsEngine';
import { buildRunwayLighting, RunwayLightingHandle } from './RunwayLightingBuilder';

const DEG2RAD = Math.PI / 180;

function lonLatToTile(lat: number, lon: number, zoom: number): { tx: number; ty: number } {
  const n = Math.pow(2, zoom);
  const tx = Math.floor(((lon + 180) / 360) * n);
  const latRad = lat * DEG2RAD;
  const ty = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n,
  );
  return { tx, ty };
}

function tileToBoundsLatLon(tx: number, ty: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const lonLeft = (tx / n) * 360 - 180;
  const lonRight = ((tx + 1) / n) * 360 - 180;
  const latTop = (Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) * 180) / Math.PI;
  const latBottom = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (ty + 1)) / n))) * 180) / Math.PI;
  return { lonLeft, lonRight, latTop, latBottom };
}

function createProceduralTerrainFallback(isNight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = isNight ? '#0e1722' : '#2f452d';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle agricultural/urban grid patches
  for (let i = 0; i < 60; i++) {
    const x = (i * 73) % 240;
    const y = (i * 137) % 240;
    const w = 16 + ((i * 19) % 28);
    const h = 14 + ((i * 23) % 26);
    ctx.fillStyle =
      i % 5 === 0
        ? isNight
          ? '#1a2433'
          : '#42523a'
        : i % 3 === 0
          ? isNight
            ? '#121d2a'
            : '#374f32'
          : isNight
            ? '#0c131d'
            : '#283d27';
    ctx.fillRect(x, y, w, h);
  }
  // Road lines
  ctx.strokeStyle = isNight ? 'rgba(251, 191, 36, 0.22)' : 'rgba(148, 163, 184, 0.25)';
  ctx.lineWidth = 1.5;
  for (let g = 32; g < 256; g += 64) {
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(256, g);
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createRunwayTexture(primaryName: string, reciprocalName?: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 512, 2048);

  // Tire rubber marks near both touchdown zones
  for (const touchY of [360, 1688]) {
    const grad = ctx.createRadialGradient(256, touchY, 10, 256, touchY, 135);
    grad.addColorStop(0, 'rgba(10, 10, 12, 0.52)');
    grad.addColorStop(1, 'rgba(10, 10, 12, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(100, touchY - 150, 312, 300);
  }

  // Side stripes
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(18, 20, 10, 2008);
  ctx.fillRect(484, 20, 10, 2008);

  // Threshold piano keys (bottom & top)
  for (const ty of [40, 1920]) {
    for (let k = 0; k < 8; k++) {
      ctx.fillRect(48 + k * 54, ty, 28, 90);
    }
  }

  // Primary runway designation number (+Z threshold end)
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 84px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(256, 1780);
  ctx.fillText(primaryName, 0, 0);
  ctx.restore();

  // Reciprocal runway designation number (-Z threshold end, facing incoming opposite traffic)
  if (reciprocalName) {
    ctx.save();
    ctx.translate(256, 268);
    ctx.rotate(Math.PI);
    ctx.fillText(reciprocalName, 0, 0);
    ctx.restore();
  }

  // Centerline dashed markings
  for (let y = 360; y < 1680; y += 95) {
    ctx.fillRect(249, y, 14, 52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

interface AirportClusterMaterials {
  rwyMats: THREE.MeshStandardMaterial[];
  taxiMat: THREE.MeshStandardMaterial;
  termMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  cityMat: THREE.MeshStandardMaterial;
}

function isInsideAnyRunwayZone(
  clusterX: number,
  clusterZ: number,
  strips: PhysicalRunwayStrip[],
  padWidthM: number,
  padLengthM: number,
): boolean {
  for (let i = 0; i < strips.length; i++) {
    const s = strips[i];
    const dx = clusterX - s.offsetEastM;
    const dz = clusterZ + s.offsetNorthM;
    const rot = -(s.primary.headingDeg * DEG2RAD);
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    // Transform cluster offset into strip local frame
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (
      Math.abs(lx) < s.widthM * 0.5 + padWidthM &&
      Math.abs(lz) < s.primary.lengthM * 0.5 + padLengthM
    ) {
      return true;
    }
  }
  return false;
}

function buildAirportCluster(
  airport: Airport,
  originLat: number,
  originLon: number,
  maxAnisotropy: number,
  groundY: number,
  clusterMaterials: AirportClusterMaterials[],
  runwayLightings: RunwayLightingHandle[],
  activeRunwayIds: string[],
): THREE.Group {
  const group = new THREE.Group();
  const pos = latLonToWorldXZ(airport.lat, airport.lon, originLat, originLon);
  group.position.set(pos.x, groundY + 0.04, pos.z);

  const strips = getPhysicalRunwayStrips(airport);
  const primaryStrip = strips[0];
  const rwyMats: THREE.MeshStandardMaterial[] = [];

  // Choose terminal/taxiway side (+1 or -1) on primary strip that avoids secondary parallel strips
  let taxiSide: 1 | -1 = 1;
  if (primaryStrip && strips.length > 1) {
    const pRot = -(primaryStrip.primary.headingDeg * DEG2RAD);
    const cosP = Math.cos(pRot);
    const sinP = Math.sin(pRot);
    const testSide = (side: 1 | -1) => {
      const lx = side * 175;
      const cx = primaryStrip.offsetEastM + lx * cosP;
      const cz = -primaryStrip.offsetNorthM - lx * sinP;
      return isInsideAnyRunwayZone(cx, cz, strips.slice(1), 110, 120);
    };
    if (testSide(1) && !testSide(-1)) {
      taxiSide = -1;
    }
  }

  // Render every physical runway strip of the airport with dual-end markings & lighting
  let taxiLightingMounted = false;
  for (let i = 0; i < strips.length; i++) {
    const s = strips[i];
    const stripGroup = new THREE.Group();
    stripGroup.position.set(s.offsetEastM, i * 0.005, -s.offsetNorthM);
    stripGroup.rotation.y = -(s.primary.headingDeg * DEG2RAD);

    const rwyTex = createRunwayTexture(s.primary.id, s.reciprocal?.id);
    rwyTex.anisotropy = Math.min(8, maxAnisotropy);
    const rwyMat = new THREE.MeshStandardMaterial({
      map: rwyTex,
      roughness: 0.82,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1 - i,
      polygonOffsetUnits: -1 - i,
    });
    rwyMats.push(rwyMat);

    const rwyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(s.widthM, s.primary.lengthM),
      rwyMat,
    );
    rwyMesh.rotation.x = -Math.PI / 2;
    rwyMesh.receiveShadow = true;
    stripGroup.add(rwyMesh);
    group.add(stripGroup);

    // Mount active ICAO runway/approach lighting or secondary strip lighting
    const activeEnds = [s.primary, s.reciprocal].filter(
      (r): r is NonNullable<typeof r> => Boolean(r && activeRunwayIds.includes(r.id)),
    );

    if (activeEnds.length === 0) {
      const mountTaxiHere = i === 0 && !taxiLightingMounted;
      if (mountTaxiHere) taxiLightingMounted = true;
      const rl = buildRunwayLighting(s.primary.lengthM, s.widthM, {
        includeRunwayBody: true,
        includeApproachAndPapi: false,
        includeTaxiwayAndBeacon: mountTaxiHere,
        taxiSide,
        intensityScale: 0.68,
      });
      rl.group.position.set(s.offsetEastM, 0.01, -s.offsetNorthM);
      rl.group.rotation.y = -(s.primary.headingDeg * DEG2RAD);
      group.add(rl.group);
      runwayLightings.push(rl);
    } else {
      const firstEnd = activeEnds[0];
      const mountTaxiHere = !taxiLightingMounted && (i === 0 || strips.length === 1);
      if (mountTaxiHere) taxiLightingMounted = true;
      const rl1 = buildRunwayLighting(firstEnd.lengthM, s.widthM, {
        includeRunwayBody: true,
        includeApproachAndPapi: true,
        includeTaxiwayAndBeacon: mountTaxiHere,
        taxiSide,
      });
      rl1.group.position.set(s.offsetEastM, 0.01, -s.offsetNorthM);
      rl1.group.rotation.y = -(firstEnd.headingDeg * DEG2RAD);
      group.add(rl1.group);
      runwayLightings.push(rl1);

      // Same-airport reciprocal runway selected for landing vs takeoff
      if (activeEnds.length > 1) {
        const secondEnd = activeEnds[1];
        const rl2 = buildRunwayLighting(secondEnd.lengthM, s.widthM, {
          includeRunwayBody: false,
          includeApproachAndPapi: true,
          includeTaxiwayAndBeacon: false,
        });
        rl2.group.position.set(s.offsetEastM, 0.01, -s.offsetNorthM);
        rl2.group.rotation.y = -(secondEnd.headingDeg * DEG2RAD);
        group.add(rl2.group);
        runwayLightings.push(rl2);
      }
    }
  }

  // Parallel Taxiway, Connectors, Terminal & Control Tower attached to primary strip frame
  const refLen = primaryStrip?.primary.lengthM ?? airport.runwayLengthM;
  const refHdg = primaryStrip?.primary.headingDeg ?? airport.runwayHeadingDeg;
  const terminalGroup = new THREE.Group();
  terminalGroup.position.set(
    primaryStrip?.offsetEastM ?? 0,
    0,
    -(primaryStrip?.offsetNorthM ?? 0),
  );
  terminalGroup.rotation.y = -(refHdg * DEG2RAD);

  const taxiMat = new THREE.MeshStandardMaterial({ color: 0x333a45, roughness: 0.88 });
  const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(24, refLen * 0.92), taxiMat);
  taxiway.rotation.x = -Math.PI / 2;
  taxiway.position.set(taxiSide * 110, 0.02, 0);
  terminalGroup.add(taxiway);

  for (const cz of [-refLen * 0.35, 0, refLen * 0.35]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(88, 24), taxiMat);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(taxiSide * 65, 0.015, cz);
    terminalGroup.add(conn);
  }

  // Airport Terminal & Control Tower
  const termMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.25 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.25,
    roughness: 0.2,
    metalness: 0.6,
  });

  const terminal = new THREE.Mesh(new THREE.BoxGeometry(64, 16, 260), termMat);
  terminal.position.set(taxiSide * 215, 8, -120);
  terminal.castShadow = true;
  terminal.receiveShadow = true;
  terminalGroup.add(terminal);

  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(68, 2.5, 266), glassMat);
  termRoof.position.set(taxiSide * 215, 17, -120);
  terminalGroup.add(termRoof);

  // Control Tower
  const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.2, 46, 12), termMat);
  towerShaft.position.set(taxiSide * 185, 23, 140);
  towerShaft.castShadow = true;
  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 7.0, 8, 12), glassMat);
  towerCab.position.set(taxiSide * 185, 48, 140);
  terminalGroup.add(towerShaft, towerCab);
  group.add(terminalGroup);

  const dummy = new THREE.Object3D();

  // Surrounding urban/hangar blocks around airport (filtered clear of ALL runway strips)
  const cityGeo = new THREE.BoxGeometry(1, 1, 1);
  const cityMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0,
    roughness: 0.78,
  });
  const bldgPositions: Array<{ x: number; z: number; h: number; w: number }> = [];
  const refRot = -(refHdg * DEG2RAD);
  const cosR = Math.cos(refRot);
  const sinR = Math.sin(refRot);
  for (let i = 0; i < 85 && bldgPositions.length < 65; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const lx = side * (360 + ((i * 97) % 1600));
    const lz = -2400 + ((i * 313) % 4800);
    // Rotate candidate block from primary runway frame into airport cluster frame
    const cx = lx * cosR - lz * sinR;
    const cz = lx * sinR + lz * cosR;
    if (isInsideAnyRunwayZone(cx, cz, strips, 120, 420)) continue;
    bldgPositions.push({
      x: cx,
      z: cz,
      h: 12 + ((i * 29) % 45),
      w: 28 + ((i * 41) % 46),
    });
  }
  if (bldgPositions.length > 0) {
    const cityInst = new THREE.InstancedMesh(cityGeo, cityMat, bldgPositions.length);
    for (let i = 0; i < bldgPositions.length; i++) {
      const b = bldgPositions[i];
      dummy.position.set(b.x, b.h * 0.5, b.z);
      dummy.rotation.y = refRot;
      dummy.scale.set(b.w, b.h, b.w);
      dummy.updateMatrix();
      cityInst.setMatrixAt(i, dummy.matrix);
    }
    cityInst.instanceMatrix.needsUpdate = true;
    cityInst.computeBoundingSphere();
    group.add(cityInst);
  }

  clusterMaterials.push({ rwyMats, taxiMat, termMat, glassMat, cityMat });
  return group;
}

export interface WorldTerrainHandle {
  group: THREE.Group;
  getGroundHeightM: (x: number, z: number) => number;
  updateTerrainAroundAircraft: (lat: number, lon: number, tilesEnabled: boolean) => void;
  setNightFactor: (nightFactor: number) => void;
  updateRunwayLighting: (
    nightFactor: number,
    weatherBoost: number,
    elapsedSec: number,
    cameraWorldPos?: THREE.Vector3,
  ) => void;
  dispose: () => void;
}

export function createWorldTerrain(
  depAirport: Airport,
  arrAirport: Airport,
  maxAnisotropy: number,
  isNight: boolean,
): WorldTerrainHandle {
  const group = new THREE.Group();
  const originLat = depAirport.lat;
  const originLon = depAirport.lon;
  const clusterMaterials: AirportClusterMaterials[] = [];
  const runwayLightings: RunwayLightingHandle[] = [];

  const depPos = latLonToWorldXZ(depAirport.lat, depAirport.lon, originLat, originLon);
  const arrPos = latLonToWorldXZ(arrAirport.lat, arrAirport.lon, originLat, originLon);
  const arrGroundY = (arrAirport.elevationFt - depAirport.elevationFt) * 0.3048;

  // Mountain factor (Innsbruck LOWI has Alps surrounding the valley!)
  const isMountainous = depAirport.icao === 'LOWI' || arrAirport.icao === 'LOWI';

  const getGroundHeightM = (x: number, z: number): number => {
    const dDep = Math.hypot(x - depPos.x, z - depPos.z);
    const dArr = Math.hypot(x - arrPos.x, z - arrPos.z);
    // Keep flat runway plateau within 4.2 km of multi-runway airport centers
    const depFlat = THREE.MathUtils.smoothstep(dDep, 4200, 7600);
    const arrFlat = THREE.MathUtils.smoothstep(dArr, 4200, 7600);
    const flatBlend = Math.min(depFlat, arrFlat);

    const baseElev = dArr < dDep ? arrGroundY * (1 - arrFlat) : 0;
    const ridgeScale = isMountainous ? 420 : 55;
    const hill =
      (Math.sin(x * 0.00028) * Math.cos(z * 0.00025) +
        0.5 * Math.sin((x + z) * 0.0006)) *
      ridgeScale;

    return baseElev + Math.max(0, hill) * flatBlend;
  };

  // Build Departure & Arrival Airport Clusters with all physical runways
  const sameAirport = depAirport.icao === arrAirport.icao;
  const depActiveRunways = sameAirport && arrAirport.runwayName !== depAirport.runwayName
    ? [depAirport.runwayName, arrAirport.runwayName]
    : [depAirport.runwayName];

  const depCluster = buildAirportCluster(
    depAirport,
    originLat,
    originLon,
    maxAnisotropy,
    0,
    clusterMaterials,
    runwayLightings,
    depActiveRunways,
  );
  group.add(depCluster);

  if (!sameAirport) {
    const arrCluster = buildAirportCluster(
      arrAirport,
      originLat,
      originLon,
      maxAnisotropy,
      arrGroundY,
      clusterMaterials,
      runwayLightings,
      [arrAirport.runwayName],
    );
    group.add(arrCluster);
  }

  // Real-World Slippy Map Tile Grid (Zoom 12: ~9.7 km per tile, 5x5 grid = ~48x48 km live satellite view!)
  const ZOOM = 12;
  const fallbackTex = createProceduralTerrainFallback(isNight);
  const textureLoader = new THREE.TextureLoader();
  textureLoader.setCrossOrigin('anonymous');

  const loadedTiles = new Map<string, { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial }>();
  const tileGroup = new THREE.Group();
  group.add(tileGroup);

  // Far horizon base plane so world never ends abruptly
  const horizonGeo = new THREE.PlaneGeometry(160000, 160000);
  const horizonMat = new THREE.MeshStandardMaterial({
    color: isNight ? 0x0b121c : 0x2c4232,
    roughness: 0.95,
    metalness: 0.02,
  });
  const horizonPlane = new THREE.Mesh(horizonGeo, horizonMat);
  horizonPlane.rotation.x = -Math.PI / 2;
  horizonPlane.position.y = -4;
  group.add(horizonPlane);

  let lastCenterTileKey = '';

  const updateTerrainAroundAircraft = (lat: number, lon: number, tilesEnabled: boolean) => {
    const { tx, ty } = lonLatToTile(lat, lon, ZOOM);
    const centerKey = `${tx}_${ty}_${tilesEnabled}`;
    if (centerKey === lastCenterTileKey) return;
    lastCenterTileKey = centerKey;

    const radius = 2; // 5x5 = 25 tiles
    const needed = new Set<string>();

    for (let dx = -radius; dx <= radius; dx++) {
      for (let dy = -radius; dy <= radius; dy++) {
        const curX = tx + dx;
        const curY = ty + dy;
        const key = `${curX}_${curY}`;
        needed.add(key);

        if (!loadedTiles.has(key)) {
          const bounds = tileToBoundsLatLon(curX, curY, ZOOM);
          const topLeft = latLonToWorldXZ(bounds.latTop, bounds.lonLeft, originLat, originLon);
          const botRight = latLonToWorldXZ(bounds.latBottom, bounds.lonRight, originLat, originLon);
          const width = Math.abs(botRight.x - topLeft.x);
          const depth = Math.abs(botRight.z - topLeft.z);
          const centerX = (topLeft.x + botRight.x) * 0.5;
          const centerZ = (topLeft.z + botRight.z) * 0.5;

          const segs = isMountainous ? 20 : 10;
          const geo = new THREE.PlaneGeometry(width, depth, segs, segs);
          geo.rotateX(-Math.PI / 2);

          // Apply terrain elevation to tile vertices
          const posAttr = geo.attributes.position;
          for (let i = 0; i < posAttr.count; i++) {
            const wx = centerX + posAttr.getX(i);
            const wz = centerZ + posAttr.getZ(i);
            posAttr.setY(i, getGroundHeightM(wx, wz));
          }
          geo.computeVertexNormals();

          const mat = new THREE.MeshStandardMaterial({
            map: fallbackTex,
            roughness: 0.92,
            metalness: 0.04,
            color: currentTileTint.clone(),
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(centerX, -0.15, centerZ);
          mesh.receiveShadow = true;
          tileGroup.add(mesh);
          loadedTiles.set(key, { mesh, mat });

          if (tilesEnabled) {
            const tileUrl = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${ZOOM}/${curY}/${curX}`;
            textureLoader.load(
              tileUrl,
              (tex) => {
                if (!loadedTiles.has(key)) {
                  tex.dispose();
                  return;
                }
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.anisotropy = Math.min(4, maxAnisotropy);
                mat.map = tex;
                mat.needsUpdate = true;
              },
              undefined,
              () => {
                // Keep procedural fallback silently on error
              },
            );
          }
        }
      }
    }

    // Prune far tiles to keep memory bounded
    for (const [k, entry] of loadedTiles.entries()) {
      if (!needed.has(k)) {
        tileGroup.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        if (entry.mat.map && entry.mat.map !== fallbackTex) {
          entry.mat.map.dispose();
        }
        entry.mat.dispose();
        loadedTiles.delete(k);
      }
    }

    horizonPlane.position.set(
      latLonToWorldXZ(lat, lon, originLat, originLon).x,
      -6,
      latLonToWorldXZ(lat, lon, originLat, originLon).z,
    );
  };

  const _tileDayCol = new THREE.Color(0xffffff);
  const _tileNightCol = new THREE.Color(0x162238);
  const _horizonDayCol = new THREE.Color(0x2c4232);
  const _horizonNightCol = new THREE.Color(0x030710);
  const _rwyDayCol = new THREE.Color(0xffffff);
  const _rwyNightCol = new THREE.Color(0x475569);
  const _taxiDayCol = new THREE.Color(0x333a45);
  const _taxiNightCol = new THREE.Color(0x111722);
  const _termDayCol = new THREE.Color(0xcbd5e1);
  const _termNightCol = new THREE.Color(0x1e293b);
  const _cityDayCol = new THREE.Color(0x64748b);
  const _cityNightCol = new THREE.Color(0x0b1220);

  let lastAppliedNight = -1;
  const currentTileTint = new THREE.Color(isNight ? 0x162238 : 0xffffff);

  const setNightFactor = (nightFactor: number) => {
    const nf = THREE.MathUtils.clamp(nightFactor, 0, 1);
    if (lastAppliedNight >= 0 && Math.abs(nf - lastAppliedNight) < 0.01) return;
    lastAppliedNight = nf;

    currentTileTint.copy(_tileDayCol).lerp(_tileNightCol, nf);
    for (const entry of loadedTiles.values()) {
      entry.mat.color.copy(currentTileTint);
    }

    horizonMat.color.copy(_horizonDayCol).lerp(_horizonNightCol, nf);

    for (let i = 0; i < clusterMaterials.length; i++) {
      const cm = clusterMaterials[i];
      for (let r = 0; r < cm.rwyMats.length; r++) {
        cm.rwyMats[r].color.copy(_rwyDayCol).lerp(_rwyNightCol, nf);
      }
      cm.taxiMat.color.copy(_taxiDayCol).lerp(_taxiNightCol, nf);
      cm.termMat.color.copy(_termDayCol).lerp(_termNightCol, nf);
      cm.glassMat.emissiveIntensity = THREE.MathUtils.lerp(0.25, 1.15, nf);
      cm.cityMat.color.copy(_cityDayCol).lerp(_cityNightCol, nf);
      cm.cityMat.emissiveIntensity = nf * 0.14;
    }
  };

  const updateRunwayLighting = (
    nightFactor: number,
    weatherBoost: number,
    elapsedSec: number,
    cameraWorldPos?: THREE.Vector3,
  ) => {
    for (let i = 0; i < runwayLightings.length; i++) {
      runwayLightings[i].update(nightFactor, weatherBoost, elapsedSec, cameraWorldPos);
    }
  };

  // Initial tile pass & night shading at departure airport
  group.updateMatrixWorld(true);
  updateTerrainAroundAircraft(depAirport.lat, depAirport.lon, true);
  setNightFactor(isNight ? 1 : 0);
  updateRunwayLighting(isNight ? 1 : 0, 0, 0);

  const dispose = () => {
    for (let i = 0; i < runwayLightings.length; i++) {
      runwayLightings[i].dispose();
    }
    fallbackTex.dispose();
    for (const entry of loadedTiles.values()) {
      entry.mesh.geometry.dispose();
      if (entry.mat.map && entry.mat.map !== fallbackTex) entry.mat.map.dispose();
      entry.mat.dispose();
    }
    loadedTiles.clear();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) m.material.forEach((mt) => mt.dispose());
        else m.material?.dispose();
      }
    });
  };

  return {
    group,
    getGroundHeightM,
    updateTerrainAroundAircraft,
    setNightFactor,
    updateRunwayLighting,
    dispose,
  };
}
