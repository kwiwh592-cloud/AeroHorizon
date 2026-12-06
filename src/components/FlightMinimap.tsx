import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Crosshair,
  EyeOff,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Route,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AIRPORT_MAP,
  getPhysicalRunwayStrips,
  resolveAirportWithRunway,
} from '../data/aviationData';
import { getTranslations } from '../i18n/translations';
import { Airport, AppLanguage, FlightSchedule, FlightState } from '../types/aviation';

interface FlightMinimapProps {
  stateRef: MutableRefObject<FlightState>;
  depAirport: Airport;
  arrAirport: Airport;
  schedule: FlightSchedule;
  tilesEnabled: boolean;
  uiScale?: number;
  language?: AppLanguage;
}

const MIN_ZOOM = 4;
const MAX_ZOOM = 15;

function lonToWorldPx(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * 256 * Math.pow(2, zoom);
}

function latToWorldPx(lat: number, zoom: number): number {
  const clamped = Math.max(-85.05, Math.min(85.05, lat));
  const sinLat = Math.sin((clamped * Math.PI) / 180);
  const y = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return y * 256 * Math.pow(2, zoom);
}

function worldPxToLatLon(wx: number, wy: number, zoom: number): { lat: number; lon: number } {
  const scale = 256 * Math.pow(2, zoom);
  const lon = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lon };
}

function computeNiceScaleNm(metersPerPx: number): { px: number; label: string } {
  const targetMeters = metersPerPx * 64;
  const targetNm = targetMeters / 1852;
  const steps = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500];
  let best = steps[0];
  for (const s of steps) {
    if (s <= targetNm * 1.45) best = s;
  }
  const px = Math.max(24, Math.min(96, (best * 1852) / metersPerPx));
  return { px, label: `${best} NM` };
}

export function FlightMinimap({
  stateRef,
  depAirport,
  arrAirport,
  schedule,
  tilesEnabled,
  uiScale = 1,
  language = 'vi',
}: FlightMinimapProps) {
  const t = getTranslations(language).minimap;
  const [isOpen, setIsOpen] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [zoom, setZoom] = useState(11);
  const [followAircraft, setFollowAircraft] = useState(true);
  const [panCenter, setPanCenter] = useState<{ lat: number; lon: number }>({
    lat: depAirport.lat,
    lon: depAirport.lon,
  });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileCacheRef = useRef<Map<string, HTMLImageElement | 'loading' | 'error'>>(new Map());
  const trailRef = useRef<Array<{ lat: number; lon: number }>>([]);
  const dragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    centerLat: number;
    centerLon: number;
  } | null>(null);

  // Refs synced for rAF loop
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const followRef = useRef(followAircraft);
  followRef.current = followAircraft;
  const panRef = useRef(panCenter);
  panRef.current = panCenter;
  const tilesEnabledRef = useRef(tilesEnabled);
  tilesEnabledRef.current = tilesEnabled;

  // Reset trail & recenter when flight route changes
  useEffect(() => {
    trailRef.current = [{ lat: stateRef.current.lat, lon: stateRef.current.lon }];
    setFollowAircraft(true);
    setPanCenter({ lat: stateRef.current.lat, lon: stateRef.current.lon });
  }, [depAirport.icao, arrAirport.icao, schedule.id, stateRef]);

  const buildRouteNodesFromState = useCallback(() => {
    const fms = stateRef.current.fms;
    const effDep = resolveAirportWithRunway(
      (fms?.departureIcao && AIRPORT_MAP[fms.departureIcao]) || depAirport,
      fms?.departureRunway,
    );
    const effArr = resolveAirportWithRunway(
      (fms?.arrivalIcao && AIRPORT_MAP[fms.arrivalIcao]) || arrAirport,
      fms?.arrivalRunway,
    );
    const wpts = fms?.waypoints?.length ? fms.waypoints : schedule.waypoints;

    const nodes: Array<{
      ident: string;
      lat: number;
      lon: number;
      kind: 'DEP' | 'ARR' | 'WPT';
      airport?: Airport;
      runwayHeadingDeg?: number;
      runwayName?: string;
    }> = [];

    nodes.push({
      ident: effDep.icao,
      lat: effDep.lat,
      lon: effDep.lon,
      kind: 'DEP',
      airport: effDep,
      runwayHeadingDeg: effDep.runwayHeadingDeg,
      runwayName: effDep.runwayName,
    });

    for (let i = 0; i < wpts.length; i++) {
      const wp = wpts[i];
      const nearDep = Math.hypot(wp.lat - effDep.lat, wp.lon - effDep.lon) < 0.004;
      const nearArr = Math.hypot(wp.lat - effArr.lat, wp.lon - effArr.lon) < 0.004;
      if (nearDep && i === 0) continue;
      if (nearArr && i === wpts.length - 1) continue;
      nodes.push({
        ident: wp.ident,
        lat: wp.lat,
        lon: wp.lon,
        kind: 'WPT',
      });
    }

    if (effArr.icao !== effDep.icao) {
      nodes.push({
        ident: effArr.icao,
        lat: effArr.lat,
        lon: effArr.lon,
        kind: 'ARR',
        airport: effArr,
        runwayHeadingDeg: effArr.runwayHeadingDeg,
        runwayName: effArr.runwayName,
      });
    }

    return { nodes, wpts, effDep, effArr };
  }, [depAirport, arrAirport, schedule.waypoints, stateRef]);

  const routeNodes = useMemo(() => buildRouteNodesFromState().nodes, [buildRouteNodesFromState]);

  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const clampedScale = Math.min(1.3, Math.max(0.75, uiScale));
  const rawWidthPx = Math.round((expanded ? 372 : 256) * clampedScale);
  const narrowCapPx =
    !expanded && viewport.w < 640
      ? Math.max(184, Math.round((viewport.w - 32) * 0.54))
      : viewport.w - 24;
  const widthPx = Math.min(rawWidthPx, Math.max(180, Math.min(viewport.w - 24, narrowCapPx)));
  const heightPx = Math.min(
    Math.round((expanded ? 256 : 176) * clampedScale),
    Math.max(120, Math.round(viewport.h * 0.42)),
  );

  const fitFullRoute = useCallback(() => {
    const liveNodes = buildRouteNodesFromState().nodes;
    let minLat = 90;
    let maxLat = -90;
    let minLon = 180;
    let maxLon = -180;
    for (const n of liveNodes) {
      minLat = Math.min(minLat, n.lat);
      maxLat = Math.max(maxLat, n.lat);
      minLon = Math.min(minLon, n.lon);
      maxLon = Math.max(maxLon, n.lon);
    }
    // Include current aircraft position too
    const s = stateRef.current;
    minLat = Math.min(minLat, s.lat);
    maxLat = Math.max(maxLat, s.lat);
    minLon = Math.min(minLon, s.lon);
    maxLon = Math.max(maxLon, s.lon);

    const midLat = (minLat + maxLat) * 0.5;
    const midLon = (minLon + maxLon) * 0.5;

    // Pick highest integer zoom where bounding box fits comfortably inside canvas
    let chosenZoom = MIN_ZOOM;
    for (let z = MAX_ZOOM; z >= MIN_ZOOM; z--) {
      const spanX = Math.abs(lonToWorldPx(maxLon, z) - lonToWorldPx(minLon, z));
      const spanY = Math.abs(latToWorldPx(minLat, z) - latToWorldPx(maxLat, z));
      if (spanX < widthPx * 0.74 && spanY < heightPx * 0.72) {
        chosenZoom = z;
        break;
      }
    }

    setFollowAircraft(false);
    setPanCenter({ lat: midLat, lon: midLon });
    setZoom(chosenZoom);
  }, [buildRouteNodesFromState, stateRef, widthPx, heightPx]);

  const handleZoomIn = () => {
    setZoom((z) => Math.min(MAX_ZOOM, z + 1));
  };

  const handleZoomOut = () => {
    setZoom((z) => Math.max(MIN_ZOOM, z - 1));
  };

  const handleCenterAircraft = () => {
    setFollowAircraft(true);
    setPanCenter({ lat: stateRef.current.lat, lon: stateRef.current.lon });
  };

  // Render 2D map canvas at ~20Hz while open
  useEffect(() => {
    if (!isOpen) return;
    let rafId = 0;
    let lastDraw = 0;
    let disposed = false;

    const getTile = (z: number, tx: number, ty: number): HTMLImageElement | null => {
      const maxT = 1 << z;
      if (ty < 0 || ty >= maxT) return null;
      const wrappedX = ((tx % maxT) + maxT) % maxT;
      const key = `${z}/${wrappedX}/${ty}`;
      const cache = tileCacheRef.current;
      const existing = cache.get(key);
      if (existing && existing !== 'loading' && existing !== 'error') {
        return existing;
      }
      if (!existing && tilesEnabledRef.current) {
        cache.set(key, 'loading');
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!disposed) {
            cache.set(key, img);
          }
        };
        img.onerror = () => {
          if (!disposed) {
            cache.set(key, 'error');
          }
        };
        img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${ty}/${wrappedX}`;
      }
      return null;
    };

    const draw = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(draw);
      if (now - lastDraw < 50) return;
      lastDraw = now;

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(widthPx * dpr);
      const targetH = Math.round(heightPx * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const s = stateRef.current;

      // Record flown track breadcrumb
      const trail = trailRef.current;
      const lastPt = trail[trail.length - 1];
      if (!lastPt || Math.hypot(s.lat - lastPt.lat, s.lon - lastPt.lon) > 0.0007) {
        trail.push({ lat: s.lat, lon: s.lon });
        if (trail.length > 450) trail.shift();
      }

      const curZoom = zoomRef.current;
      const centerLat = followRef.current ? s.lat : panRef.current.lat;
      const centerLon = followRef.current ? s.lon : panRef.current.lon;

      const centerWX = lonToWorldPx(centerLon, curZoom);
      const centerWY = latToWorldPx(centerLat, curZoom);
      const originWX = centerWX - widthPx / 2;
      const originWY = centerWY - heightPx / 2;

      const toScreen = (lat: number, lon: number) => ({
        x: lonToWorldPx(lon, curZoom) - originWX,
        y: latToWorldPx(lat, curZoom) - originWY,
      });

      // 1. Background ocean/map slate
      ctx.fillStyle = '#0a1424';
      ctx.fillRect(0, 0, widthPx, heightPx);

      // 2. Render 2D Slippy Map Tiles
      if (tilesEnabledRef.current) {
        const tileZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(curZoom)));
        const maxT = 1 << tileZ;
        const txMin = Math.floor(originWX / 256);
        const txMax = Math.floor((originWX + widthPx) / 256);
        const tyMin = Math.floor(originWY / 256);
        const tyMax = Math.floor((originWY + heightPx) / 256);

        for (let ty = tyMin; ty <= tyMax; ty++) {
          if (ty < 0 || ty >= maxT) continue;
          for (let tx = txMin; tx <= txMax; tx++) {
            const dx = tx * 256 - originWX;
            const dy = ty * 256 - originWY;
            const img = getTile(tileZ, tx, ty);
            if (img) {
              ctx.drawImage(img, dx, dy, 256, 256);
            } else if (tileZ > MIN_ZOOM) {
              // Instant parent-tile fallback while child tile streams
              const pTx = Math.floor(tx / 2);
              const pTy = Math.floor(ty / 2);
              const pImg = tileCacheRef.current.get(
                `${tileZ - 1}/${((pTx % (maxT >> 1)) + (maxT >> 1)) % (maxT >> 1)}/${pTy}`,
              );
              if (pImg && pImg !== 'loading' && pImg !== 'error') {
                const subX = (tx & 1) * 128;
                const subY = (ty & 1) * 128;
                ctx.drawImage(pImg, subX, subY, 128, 128, dx, dy, 256, 256);
              }
            }
          }
        }

        // Subtle dark aviation map overlay so route lines & aircraft icon stay high-contrast
        ctx.fillStyle = 'rgba(7, 13, 24, 0.38)';
        ctx.fillRect(0, 0, widthPx, heightPx);
      }

      // 3. Subtle Lat/Lon Grid Overlay
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 1;
      const gridStepDeg = curZoom >= 12 ? 0.05 : curZoom >= 9 ? 0.25 : curZoom >= 6 ? 2 : 5;
      const topLeftLatLon = worldPxToLatLon(originWX, originWY, curZoom);
      const botRightLatLon = worldPxToLatLon(originWX + widthPx, originWY + heightPx, curZoom);
      const startLon = Math.floor(topLeftLatLon.lon / gridStepDeg) * gridStepDeg;
      for (let gLon = startLon; gLon <= botRightLatLon.lon + gridStepDeg; gLon += gridStepDeg) {
        const gx = lonToWorldPx(gLon, curZoom) - originWX;
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, heightPx);
        ctx.stroke();
      }
      const startLat = Math.floor(botRightLatLon.lat / gridStepDeg) * gridStepDeg;
      for (let gLat = startLat; gLat <= topLeftLatLon.lat + gridStepDeg; gLat += gridStepDeg) {
        const gy = latToWorldPx(gLat, curZoom) - originWY;
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(widthPx, gy);
        ctx.stroke();
      }

      // 4. Flight Route Path (live FMS waypoints & airports)
      const { nodes: liveNodes, wpts: liveWpts } = buildRouteNodesFromState();
      if (liveNodes.length >= 2) {
        const activeWpIdent = liveWpts[s.activeWaypointIndex]?.ident;
        const activeNodeIdx = liveNodes.findIndex((n) => n.ident === activeWpIdent);

        for (let i = 0; i < liveNodes.length - 1; i++) {
          const a = toScreen(liveNodes[i].lat, liveNodes[i].lon);
          const b = toScreen(liveNodes[i + 1].lat, liveNodes[i + 1].lon);
          const isPassed = activeNodeIdx > 0 && i + 1 < activeNodeIdx;
          const isActiveLeg = activeNodeIdx >= 0 && i + 1 === activeNodeIdx;

          ctx.save();
          if (isPassed) {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 4]);
          } else if (isActiveLeg) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 2.8;
            ctx.shadowColor = '#38bdf8';
            ctx.shadowBlur = 6;
          } else {
            ctx.strokeStyle = '#e879f9';
            ctx.lineWidth = 2.2;
          }
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. Flown Aircraft Breadcrumb Trail
      if (trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = '#34d399';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        for (let i = 0; i < trail.length; i++) {
          const p = toScreen(trail[i].lat, trail[i].lon);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // 6. Direct Bearing Line from Aircraft to Active Waypoint
      const activeWp = liveWpts[s.activeWaypointIndex];
      if (activeWp) {
        const acPt = toScreen(s.lat, s.lon);
        const wpPt = toScreen(activeWp.lat, activeWp.lon);
        ctx.save();
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(acPt.x, acPt.y);
        ctx.lineTo(wpPt.x, wpPt.y);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Airport Runways & Waypoint Markers
      for (const node of liveNodes) {
        const pt = toScreen(node.lat, node.lon);
        if (pt.x < -40 || pt.x > widthPx + 40 || pt.y < -40 || pt.y > heightPx + 40) continue;

        if (node.kind === 'DEP' || node.kind === 'ARR') {
          const isDep = node.kind === 'DEP';
          const color = isDep ? '#38bdf8' : '#34d399';

          // Runway alignment bars (draw all physical runways at zoomed-in views)
          if (node.airport) {
            const strips = getPhysicalRunwayStrips(node.airport);
            const mPerPx =
              (156543.03392 * Math.cos((node.lat * Math.PI) / 180)) / Math.pow(2, curZoom);
            for (const strip of strips) {
              const isSelected =
                strip.primary.id === node.runwayName || strip.reciprocal?.id === node.runwayName;
              const rad = (strip.primary.headingDeg * Math.PI) / 180;
              const useReal = curZoom >= 12;
              const rLen = useReal
                ? Math.max(9, (strip.primary.lengthM * 0.5) / mPerPx)
                : 10;
              const offX = useReal ? strip.offsetEastM / mPerPx : Math.max(-5, Math.min(5, strip.offsetEastM / 250));
              const offY = useReal ? -strip.offsetNorthM / mPerPx : Math.max(-5, Math.min(5, -strip.offsetNorthM / 250));
              ctx.save();
              ctx.translate(pt.x + offX, pt.y + offY);
              ctx.rotate(rad);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = isSelected ? 6 : 4;
              ctx.beginPath();
              ctx.moveTo(0, -rLen);
              ctx.lineTo(0, rLen);
              ctx.stroke();

              ctx.strokeStyle = isSelected ? color : 'rgba(148, 163, 184, 0.72)';
              ctx.lineWidth = isSelected ? 3 : 1.8;
              ctx.beginPath();
              ctx.moveTo(0, -rLen + 1);
              ctx.lineTo(0, rLen - 1);
              ctx.stroke();
              ctx.restore();
            }
          }

          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          // ICAO Label badge
          const label = node.runwayName ? `${node.ident}·${node.runwayName}` : node.ident;
          ctx.font = '700 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(label).width;
          ctx.fillStyle = 'rgba(9, 13, 22, 0.85)';
          ctx.fillRect(pt.x + 7, pt.y - 8, tw + 8, 14);
          ctx.fillStyle = color;
          ctx.fillText(label, pt.x + 11, pt.y + 2.5);
        } else {
          const isActive = liveWpts[s.activeWaypointIndex]?.ident === node.ident;
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = isActive ? '#facc15' : '#e879f9';
          ctx.fillRect(-3, -3, 6, 6);
          ctx.strokeStyle = '#090d16';
          ctx.lineWidth = 1;
          ctx.strokeRect(-3, -3, 6, 6);
          ctx.restore();

          if (curZoom >= 6 || isActive) {
            ctx.font = '600 9px "JetBrains Mono", monospace';
            ctx.fillStyle = isActive ? '#fde047' : '#f1f5f9';
            ctx.strokeStyle = 'rgba(9, 13, 22, 0.9)';
            ctx.lineWidth = 2.5;
            ctx.strokeText(node.ident, pt.x + 6, pt.y + 3);
            ctx.fillText(node.ident, pt.x + 6, pt.y + 3);
          }
        }
      }

      // 8. Current Aircraft Position + Heading Ray + Silhouette Icon
      const ac = toScreen(s.lat, s.lon);
      ctx.save();
      ctx.translate(ac.x, ac.y);
      ctx.rotate(s.heading);

      // Forward heading line
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -10);
      ctx.lineTo(0, -34);
      ctx.stroke();

      // Subtle beacon halo
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();

      // Commercial jet silhouette pointing UP (heading = 0 -> North)
      ctx.fillStyle = '#facc15';
      ctx.strokeStyle = '#090d16';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -11); // Nose
      ctx.lineTo(2.1, -4);
      ctx.lineTo(10, 2.5); // Right wingtip
      ctx.lineTo(10, 4.8);
      ctx.lineTo(2.1, 2.2);
      ctx.lineTo(1.7, 7);
      ctx.lineTo(5, 9.6); // Right tailplane
      ctx.lineTo(5, 11);
      ctx.lineTo(0, 9.4);
      ctx.lineTo(-5, 11); // Left tailplane
      ctx.lineTo(-5, 9.6);
      ctx.lineTo(-1.7, 7);
      ctx.lineTo(-2.1, 2.2);
      ctx.lineTo(-10, 4.8); // Left wingtip
      ctx.lineTo(-10, 2.5);
      ctx.lineTo(-2.1, -4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // 9. Scale Bar & Compass North Indicator
      const metersPerPx =
        (156543.03392 * Math.cos((centerLat * Math.PI) / 180)) / Math.pow(2, curZoom);
      const scaleInfo = computeNiceScaleNm(metersPerPx);

      ctx.fillStyle = 'rgba(9, 13, 22, 0.78)';
      ctx.fillRect(8, heightPx - 22, scaleInfo.px + 12, 16);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(14, heightPx - 12);
      ctx.lineTo(14, heightPx - 9);
      ctx.lineTo(14 + scaleInfo.px, heightPx - 9);
      ctx.lineTo(14 + scaleInfo.px, heightPx - 12);
      ctx.stroke();

      ctx.font = '600 9px "JetBrains Mono", monospace';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(scaleInfo.label, 16, heightPx - 13);

      // North badge top-right of map canvas
      ctx.fillStyle = 'rgba(9, 13, 22, 0.78)';
      ctx.fillRect(widthPx - 26, 6, 20, 16);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText('N', widthPx - 19, 17);

      ctx.restore();
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, [isOpen, widthPx, heightPx, buildRouteNodesFromState, stateRef]);

  const liveDepIcao = stateRef.current.fms?.departureIcao || depAirport.icao;
  const liveArrIcao = stateRef.current.fms?.arrivalIcao || arrAirport.icao;

  if (!isOpen) {
    return (
      <button
        onClick={() => setIsOpen(true)}
        onPointerDown={(e) => e.stopPropagation()}
        title={t.openTitle}
        className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white shadow-lg cursor-pointer"
        style={{ backgroundColor: 'rgba(9, 13, 22, 0.88)' }}
      >
        <MapIcon className="h-3.5 w-3.5 text-sky-400" />
        <span>{t.openBtn}</span>
      </button>
    );
  }

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="pointer-events-auto flex flex-col rounded-xl border border-white/15 shadow-2xl overflow-hidden select-none"
      style={{
        width: widthPx,
        backgroundColor: 'rgba(9, 13, 22, 0.92)',
      }}
    >
      {/* Minimap Top Toolbar */}
      <div className="flex items-center justify-between gap-1 border-b border-white/10 px-2 py-1.5">
        <div className="flex items-center gap-1 min-w-0">
          <MapIcon className="h-3.5 w-3.5 text-sky-400 shrink-0" />
          <span className="font-mono-tabular text-[11px] font-semibold text-white truncate">
            {liveDepIcao} → {liveArrIcao}
          </span>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={handleZoomIn}
            disabled={zoom >= MAX_ZOOM}
            title={t.zoomIn}
            className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <ZoomIn className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <button
            onClick={handleZoomOut}
            disabled={zoom <= MIN_ZOOM}
            title={t.zoomOut}
            className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-40 cursor-pointer"
          >
            <ZoomOut className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <button
            onClick={handleCenterAircraft}
            title={t.followAircraft}
            className={`flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded cursor-pointer ${
              followAircraft
                ? 'bg-sky-500/20 text-sky-400'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Crosshair className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <button
            onClick={fitFullRoute}
            title={t.fitRoute}
            className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <Route className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
          </button>
          <button
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? t.shrinkPanel : t.expandPanel}
            className="flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            {expanded ? (
              <Minimize2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            ) : (
              <Maximize2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            )}
          </button>
          <button
            onClick={() => setIsOpen(false)}
            title={t.hideTitle}
            className="flex h-5 sm:h-6 items-center gap-1 rounded px-1 sm:px-1.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <EyeOff className="h-3 w-3" />
            {widthPx >= 235 && <span>{t.hideBtn}</span>}
          </button>
        </div>
      </div>

      {/* 2D Interactive Map Canvas (Drag to pan, Wheel to zoom) */}
      <div
        className="relative cursor-grab active:cursor-grabbing touch-none"
        style={{ width: widthPx, height: heightPx }}
        onWheel={(e) => {
          e.stopPropagation();
          if (e.deltaY < 0) handleZoomIn();
          else if (e.deltaY > 0) handleZoomOut();
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          const s = stateRef.current;
          const startLat = followRef.current ? s.lat : panRef.current.lat;
          const startLon = followRef.current ? s.lon : panRef.current.lon;
          dragRef.current = {
            pointerId: e.pointerId,
            lastX: e.clientX,
            lastY: e.clientY,
            centerLat: startLat,
            centerLon: startLon,
          };
          setFollowAircraft(false);
          setPanCenter({ lat: startLat, lon: startLon });
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d || d.pointerId !== e.pointerId) return;
          e.stopPropagation();
          const dx = e.clientX - d.lastX;
          const dy = e.clientY - d.lastY;
          d.lastX = e.clientX;
          d.lastY = e.clientY;

          const curZoom = zoomRef.current;
          const nextWX = lonToWorldPx(d.centerLon, curZoom) - dx;
          const nextWY = latToWorldPx(d.centerLat, curZoom) - dy;
          const next = worldPxToLatLon(nextWX, nextWY, curZoom);
          d.centerLat = next.lat;
          d.centerLon = next.lon;
          setPanCenter({ lat: next.lat, lon: next.lon });
        }}
        onPointerUp={(e) => {
          if (dragRef.current?.pointerId === e.pointerId) {
            dragRef.current = null;
          }
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <canvas
          ref={canvasRef}
          style={{ width: widthPx, height: heightPx }}
          className="block"
        />
      </div>
    </div>
  );
}
