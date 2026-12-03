import * as THREE from 'three';
import { Airport } from '../types/aviation';
import { latLonToWorldXZ } from './FlightPhysicsEngine';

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

function createRunwayTexture(runwayName: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 2048;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 512, 2048);

  // Tire rubber marks near touchdown zones
  const grad1 = ctx.createRadialGradient(256, 360, 10, 256, 360, 140);
  grad1.addColorStop(0, 'rgba(10, 10, 12, 0.55)');
  grad1.addColorStop(1, 'rgba(10, 10, 12, 0)');
  ctx.fillStyle = grad1;
  ctx.fillRect(100, 200, 312, 320);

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

  // Runway designation number
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 84px "Outfit", sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(256, 1780);
  ctx.fillText(runwayName, 0, 0);
  ctx.restore();

  // Centerline dashed markings
  for (let y = 260; y < 1640; y += 95) {
    ctx.fillRect(249, y, 14, 52);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAirportCluster(
  airport: Airport,
  originLat: number,
  originLon: number,
  maxAnisotropy: number,
  groundY: number,
): THREE.Group {
  const group = new THREE.Group();
  const pos = latLonToWorldXZ(airport.lat, airport.lon, originLat, originLon);
  group.position.set(pos.x, groundY + 0.04, pos.z);
  group.rotation.y = -(airport.runwayHeadingDeg * DEG2RAD);

  const rwyLen = airport.runwayLengthM;
  const rwyWidth = 52;

  // Runway surface
  const rwyTex = createRunwayTexture(airport.runwayName);
  rwyTex.anisotropy = Math.min(8, maxAnisotropy);
  const rwyMat = new THREE.MeshStandardMaterial({
    map: rwyTex,
    roughness: 0.82,
    metalness: 0.06,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const rwyMesh = new THREE.Mesh(new THREE.PlaneGeometry(rwyWidth, rwyLen), rwyMat);
  rwyMesh.rotation.x = -Math.PI / 2;
  rwyMesh.receiveShadow = true;
  group.add(rwyMesh);

  // Parallel Taxiway + Connectors
  const taxiMat = new THREE.MeshStandardMaterial({ color: 0x333a45, roughness: 0.88 });
  const taxiway = new THREE.Mesh(new THREE.PlaneGeometry(24, rwyLen * 0.92), taxiMat);
  taxiway.rotation.x = -Math.PI / 2;
  taxiway.position.set(110, 0.02, 0);
  group.add(taxiway);

  for (const cz of [-rwyLen * 0.35, 0, rwyLen * 0.35]) {
    const conn = new THREE.Mesh(new THREE.PlaneGeometry(88, 24), taxiMat);
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(65, 0.015, cz);
    group.add(conn);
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
  terminal.position.set(215, 8, -120);
  terminal.castShadow = true;
  terminal.receiveShadow = true;
  group.add(terminal);

  const termRoof = new THREE.Mesh(new THREE.BoxGeometry(68, 2.5, 266), glassMat);
  termRoof.position.set(215, 17, -120);
  group.add(termRoof);

  // Control Tower
  const towerShaft = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 6.2, 46, 12), termMat);
  towerShaft.position.set(185, 23, 140);
  towerShaft.castShadow = true;
  const towerCab = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 7.0, 8, 12), glassMat);
  towerCab.position.set(185, 48, 140);
  group.add(towerShaft, towerCab);

  // Runway Edge & Approach Lights (InstancedMesh for high performance)
  const lightGeo = new THREE.SphereGeometry(0.65, 6, 6);
  const edgeLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
  const edgeCount = 70;
  const edgeLights = new THREE.InstancedMesh(lightGeo, edgeLightMat, edgeCount);
  const dummy = new THREE.Object3D();
  let idx = 0;
  for (let i = 0; i < 35; i++) {
    const z = -rwyLen * 0.48 + (i / 34) * rwyLen * 0.96;
    for (const lx of [-rwyWidth * 0.52, rwyWidth * 0.52]) {
      dummy.position.set(lx, 0.5, z);
      dummy.updateMatrix();
      edgeLights.setMatrixAt(idx++, dummy.matrix);
    }
  }
  edgeLights.instanceMatrix.needsUpdate = true;
  edgeLights.computeBoundingSphere();
  group.add(edgeLights);

  // PAPI Approach Lights (left of touchdown zone at approach end +Z)
  for (let p = 0; p < 4; p++) {
    const papiColor = p < 2 ? 0xef4444 : 0xffffff;
    const papi = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.2, 1.2),
      new THREE.MeshBasicMaterial({ color: papiColor }),
    );
    papi.position.set(-rwyWidth * 0.5 - 14 - p * 5, 0.8, rwyLen * 0.34);
    group.add(papi);
  }

  // Surrounding urban/hangar blocks around airport
  const cityGeo = new THREE.BoxGeometry(1, 1, 1);
  const cityMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.78 });
  const bldgCount = 65;
  const cityInst = new THREE.InstancedMesh(cityGeo, cityMat, bldgCount);
  for (let i = 0; i < bldgCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const bx = side * (320 + ((i * 97) % 1400));
    const bz = -2200 + ((i * 313) % 4400);
    const bh = 12 + ((i * 29) % 45);
    const bw = 28 + ((i * 41) % 46);
    dummy.position.set(bx, bh * 0.5, bz);
    dummy.scale.set(bw, bh, bw);
    dummy.updateMatrix();
    cityInst.setMatrixAt(i, dummy.matrix);
  }
  cityInst.instanceMatrix.needsUpdate = true;
  cityInst.computeBoundingSphere();
  group.add(cityInst);

  return group;
}

export interface WorldTerrainHandle {
  group: THREE.Group;
  getGroundHeightM: (x: number, z: number) => number;
  updateTerrainAroundAircraft: (lat: number, lon: number, tilesEnabled: boolean) => void;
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

  const depPos = latLonToWorldXZ(depAirport.lat, depAirport.lon, originLat, originLon);
  const arrPos = latLonToWorldXZ(arrAirport.lat, arrAirport.lon, originLat, originLon);
  const arrGroundY = (arrAirport.elevationFt - depAirport.elevationFt) * 0.3048;

  // Mountain factor (Innsbruck LOWI has Alps surrounding the valley!)
  const isMountainous = depAirport.icao === 'LOWI' || arrAirport.icao === 'LOWI';

  const getGroundHeightM = (x: number, z: number): number => {
    const dDep = Math.hypot(x - depPos.x, z - depPos.z);
    const dArr = Math.hypot(x - arrPos.x, z - arrPos.z);
    // Keep flat runway plateau within 3.8 km of airports
    const depFlat = THREE.MathUtils.smoothstep(dDep, 3200, 6800);
    const arrFlat = THREE.MathUtils.smoothstep(dArr, 3200, 6800);
    const flatBlend = Math.min(depFlat, arrFlat);

    const baseElev = dArr < dDep ? arrGroundY * (1 - arrFlat) : 0;
    const ridgeScale = isMountainous ? 420 : 55;
    const hill =
      (Math.sin(x * 0.00028) * Math.cos(z * 0.00025) +
        0.5 * Math.sin((x + z) * 0.0006)) *
      ridgeScale;

    return baseElev + Math.max(0, hill) * flatBlend;
  };

  // Build Departure & Arrival Airport Clusters
  const depCluster = buildAirportCluster(depAirport, originLat, originLon, maxAnisotropy, 0);
  group.add(depCluster);

  if (arrAirport.icao !== depAirport.icao) {
    const arrCluster = buildAirportCluster(arrAirport, originLat, originLon, maxAnisotropy, arrGroundY);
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
            color: isNight ? 0x334155 : 0xffffff,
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

  // Initial tile pass at departure airport
  updateTerrainAroundAircraft(depAirport.lat, depAirport.lon, true);

  const dispose = () => {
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
    dispose,
  };
}
