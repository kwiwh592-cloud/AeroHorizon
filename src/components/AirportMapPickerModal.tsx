import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Compass,
  Globe2,
  MapPin,
  Navigation,
  Route,
  Search,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  AIRPORTS,
  AIRPORT_MAP,
  getPhysicalRunwayStrips,
  haversineDistanceNm,
  initialBearingDeg,
  resolveAirportWithRunway,
} from '../data/aviationData';
import { getLocalizedCountry, getTranslations } from '../i18n/translations';
import { Airport, AppLanguage } from '../types/aviation';

interface AirportMapPickerModalProps {
  depIcao: string;
  arrIcao: string;
  depRunway?: string;
  arrRunway?: string;
  initialTarget?: 'dep' | 'arr';
  language: AppLanguage;
  onApply: (depIcao: string, arrIcao: string, depRunway: string, arrRunway: string) => void;
  onClose: () => void;
}

const MIN_ZOOM = 2;
const MAX_ZOOM = 12;
const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

function lonToWorldPx(lon: number, zoom: number): number {
  return ((lon + 180) / 360) * 256 * Math.pow(2, zoom);
}

function latToWorldPx(lat: number, zoom: number): number {
  const clamped = Math.max(-85.05, Math.min(85.05, lat));
  const sinLat = Math.sin(clamped * DEG2RAD);
  const y = 0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI);
  return y * 256 * Math.pow(2, zoom);
}

function worldPxToLatLon(wx: number, wy: number, zoom: number): { lat: number; lon: number } {
  const scale = 256 * Math.pow(2, zoom);
  const lon = (wx / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * wy) / scale;
  const lat = RAD2DEG * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat: Math.max(-85, Math.min(85, lat)), lon };
}

function sampleGreatCircle(
  lat1Deg: number,
  lon1Deg: number,
  lat2Deg: number,
  lon2Deg: number,
  segments = 48,
): Array<{ lat: number; lon: number }> {
  const lat1 = lat1Deg * DEG2RAD;
  const lon1 = lon1Deg * DEG2RAD;
  const lat2 = lat2Deg * DEG2RAD;
  const lon2 = lon2Deg * DEG2RAD;

  const x1 = Math.cos(lat1) * Math.cos(lon1);
  const y1 = Math.cos(lat1) * Math.sin(lon1);
  const z1 = Math.sin(lat1);

  const x2 = Math.cos(lat2) * Math.cos(lon2);
  const y2 = Math.cos(lat2) * Math.sin(lon2);
  const z2 = Math.sin(lat2);

  const dot = Math.max(-1, Math.min(1, x1 * x2 + y1 * y2 + z1 * z2));
  const omega = Math.acos(dot);
  const pts: Array<{ lat: number; lon: number }> = [];

  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    let x: number;
    let y: number;
    let z: number;
    if (omega < 1e-5) {
      x = x1 + (x2 - x1) * f;
      y = y1 + (y2 - y1) * f;
      z = z1 + (z2 - z1) * f;
    } else {
      const sinO = Math.sin(omega);
      const a = Math.sin((1 - f) * omega) / sinO;
      const b = Math.sin(f * omega) / sinO;
      x = a * x1 + b * x2;
      y = a * y1 + b * y2;
      z = a * z1 + b * z2;
    }
    const hyp = Math.hypot(x, y);
    pts.push({
      lat: Math.atan2(z, hyp) * RAD2DEG,
      lon: Math.atan2(y, x) * RAD2DEG,
    });
  }
  return pts;
}

export function AirportMapPickerModal({
  depIcao,
  arrIcao,
  depRunway,
  arrRunway,
  initialTarget = 'dep',
  language,
  onApply,
  onClose,
}: AirportMapPickerModalProps) {
  const t = getTranslations(language).airportMap;
  const [draftDep, setDraftDep] = useState(depIcao);
  const [draftArr, setDraftArr] = useState(arrIcao);
  const [draftDepRwy, setDraftDepRwy] = useState(
    depRunway ?? (AIRPORT_MAP[depIcao] ?? AIRPORTS[0]).runwayName,
  );
  const [draftArrRwy, setDraftArrRwy] = useState(
    arrRunway ?? (AIRPORT_MAP[arrIcao] ?? AIRPORTS[1]).runwayName,
  );
  const [activeTarget, setActiveTarget] = useState<'dep' | 'arr'>(initialTarget);
  const [searchQuery, setSearchQuery] = useState('');
  const [hoveredIcao, setHoveredIcao] = useState<string | null>(null);

  const depBaseAirport = AIRPORT_MAP[draftDep] ?? AIRPORTS[0];
  const arrBaseAirport = AIRPORT_MAP[draftArr] ?? AIRPORTS[1];
  const depAirport = useMemo(
    () => resolveAirportWithRunway(depBaseAirport, draftDepRwy),
    [depBaseAirport, draftDepRwy],
  );
  const arrAirport = useMemo(
    () => resolveAirportWithRunway(arrBaseAirport, draftArrRwy),
    [arrBaseAirport, draftArrRwy],
  );

  const [zoom, setZoom] = useState<number>(() => {
    const dist = haversineDistanceNm(depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon);
    if (depAirport.icao === arrAirport.icao) return 6;
    if (dist < 450) return 6;
    if (dist < 1400) return 4.5;
    return 3;
  });
  const [center, setCenter] = useState<{ lat: number; lon: number }>(() => ({
    lat: (depAirport.lat + arrAirport.lat) * 0.5,
    lon: (depAirport.lon + arrAirport.lon) * 0.5,
  }));

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tileCacheRef = useRef<Map<string, HTMLImageElement | 'loading' | 'error'>>(new Map());
  const [tileTick, setTileTick] = useState(0);
  const [canvasSize, setCanvasSize] = useState({ w: 720, h: 460 });

  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: number;
  } | null>(null);

  const filteredAirports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return AIRPORTS;
    return AIRPORTS.filter((ap) => {
      const country = getLocalizedCountry(ap.country, language).toLowerCase();
      return (
        ap.icao.toLowerCase().includes(q) ||
        ap.iata.toLowerCase().includes(q) ||
        ap.name.toLowerCase().includes(q) ||
        ap.city.toLowerCase().includes(q) ||
        country.includes(q)
      );
    });
  }, [searchQuery, language]);

  const routeStats = useMemo(() => {
    const isSame = depAirport.icao === arrAirport.icao;
    const distNm = isSame
      ? 32
      : haversineDistanceNm(depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon);
    const bearingDeg = isSame
      ? depAirport.runwayHeadingDeg
      : initialBearingDeg(depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon);
    return { isSame, distNm, bearingDeg };
  }, [depAirport, arrAirport]);

  const fitBoundsToAirports = useCallback(
    (points: Airport[], maxZoomCap = 8) => {
      let minLat = 90;
      let maxLat = -90;
      let minLon = 180;
      let maxLon = -180;
      for (const ap of points) {
        minLat = Math.min(minLat, ap.lat);
        maxLat = Math.max(maxLat, ap.lat);
        minLon = Math.min(minLon, ap.lon);
        maxLon = Math.max(maxLon, ap.lon);
      }
      const midLat = (minLat + maxLat) * 0.5;
      const midLon = (minLon + maxLon) * 0.5;
      let bestZ = MIN_ZOOM;
      for (let z = maxZoomCap; z >= MIN_ZOOM; z -= 0.5) {
        const spanX = Math.abs(lonToWorldPx(maxLon, z) - lonToWorldPx(minLon, z));
        const spanY = Math.abs(latToWorldPx(minLat, z) - latToWorldPx(maxLat, z));
        if (spanX < canvasSize.w * 0.72 && spanY < canvasSize.h * 0.72) {
          bestZ = z;
          break;
        }
      }
      setCenter({ lat: midLat, lon: midLon });
      setZoom(bestZ);
    },
    [canvasSize.h, canvasSize.w],
  );

  const handleFitRoute = useCallback(() => {
    if (depAirport.icao === arrAirport.icao) {
      setCenter({ lat: depAirport.lat, lon: depAirport.lon });
      setZoom(7);
    } else {
      fitBoundsToAirports([depAirport, arrAirport], 8);
    }
  }, [arrAirport, depAirport, fitBoundsToAirports]);

  const handleWorldView = useCallback(() => {
    setCenter({ lat: 24, lon: 35 });
    setZoom(2);
  }, []);

  const assignAirport = useCallback(
    (icao: string, slot: 'dep' | 'arr' = activeTarget) => {
      const ap = AIRPORT_MAP[icao];
      if (slot === 'dep') {
        setDraftDep(icao);
        if (ap) setDraftDepRwy(ap.runwayName);
      } else {
        setDraftArr(icao);
        if (ap) setDraftArrRwy(ap.runwayName);
      }
    },
    [activeTarget],
  );

  // Measure responsive canvas container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setCanvasSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Draw Slippy Map, Graticule, Geodesic Route & Interactive Airport Pins
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let disposed = false;
    const { w, h } = canvasSize;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(w * dpr);
    const targetH = Math.round(h * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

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
      if (!existing) {
        cache.set(key, 'loading');
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!disposed) {
            cache.set(key, img);
            setTileTick((n) => (n + 1) % 100000);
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

    ctx.save();
    ctx.scale(dpr, dpr);

    // Base ocean backdrop
    ctx.fillStyle = '#07101f';
    ctx.fillRect(0, 0, w, h);

    const tileZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(zoom)));
    const scaleFactor = Math.pow(2, zoom - tileZ);
    const tileDrawPx = 256 * scaleFactor;

    const centerWX = lonToWorldPx(center.lon, zoom);
    const centerWY = latToWorldPx(center.lat, zoom);
    const originWX = centerWX - w / 2;
    const originWY = centerWY - h / 2;

    const toScreen = (lat: number, lon: number) => ({
      x: lonToWorldPx(lon, zoom) - originWX,
      y: latToWorldPx(lat, zoom) - originWY,
    });

    // 1. Satellite Map Tiles
    const maxT = 1 << tileZ;
    const txMin = Math.floor(originWX / tileDrawPx);
    const txMax = Math.floor((originWX + w) / tileDrawPx);
    const tyMin = Math.floor(originWY / tileDrawPx);
    const tyMax = Math.floor((originWY + h) / tileDrawPx);

    for (let ty = tyMin; ty <= tyMax; ty++) {
      if (ty < 0 || ty >= maxT) continue;
      for (let tx = txMin; tx <= txMax; tx++) {
        const dx = tx * tileDrawPx - originWX;
        const dy = ty * tileDrawPx - originWY;
        const img = getTile(tileZ, tx, ty);
        if (img) {
          ctx.drawImage(img, dx, dy, tileDrawPx + 0.5, tileDrawPx + 0.5);
        } else if (tileZ > MIN_ZOOM) {
          const pTx = Math.floor(tx / 2);
          const pTy = Math.floor(ty / 2);
          const pWrappedX = ((pTx % (1 << (tileZ - 1))) + (1 << (tileZ - 1))) % (1 << (tileZ - 1));
          const pImg = tileCacheRef.current.get(`${tileZ - 1}/${pWrappedX}/${pTy}`);
          if (pImg && pImg !== 'loading' && pImg !== 'error') {
            const sx = (tx % 2 === 0 ? 0 : 128);
            const sy = (ty % 2 === 0 ? 0 : 128);
            ctx.drawImage(pImg, sx, sy, 128, 128, dx, dy, tileDrawPx + 0.5, tileDrawPx + 0.5);
          }
        }
      }
    }

    // Subtle dark atmospheric tint so aviation pins & geodesic route remain sharp
    ctx.fillStyle = 'rgba(7, 13, 25, 0.34)';
    ctx.fillRect(0, 0, w, h);

    // 2. Lat / Lon Graticule Grid
    const gridStep = zoom >= 6 ? 2 : zoom >= 4 ? 10 : 30;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    for (let lon = -180; lon <= 180; lon += gridStep) {
      const sx = lonToWorldPx(lon, zoom) - originWX;
      if (sx < -2 || sx > w + 2) continue;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
    }
    for (let lat = -60; lat <= 75; lat += gridStep) {
      const sy = latToWorldPx(lat, zoom) - originWY;
      if (sy < -2 || sy > h + 2) continue;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
      ctx.stroke();
    }

    // 3. Geodesic Great Circle Route Line (or local circuit ring if DEP === ARR)
    if (depAirport.icao === arrAirport.icao) {
      const p = toScreen(depAirport.lat, depAirport.lon);
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else {
      const gcPts = sampleGreatCircle(depAirport.lat, depAirport.lon, arrAirport.lat, arrAirport.lon, 56);
      // Glow under-stroke
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      let prevX = 0;
      for (let i = 0; i < gcPts.length; i++) {
        const pt = toScreen(gcPts[i].lat, gcPts[i].lon);
        if (i === 0 || Math.abs(pt.x - prevX) > w * 0.65) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
        prevX = pt.x;
      }
      ctx.stroke();

      // Main dashed route arc
      const depScr = toScreen(depAirport.lat, depAirport.lon);
      const arrScr = toScreen(arrAirport.lat, arrAirport.lon);
      const grad = ctx.createLinearGradient(depScr.x, depScr.y, arrScr.x, arrScr.y);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(1, '#34d399');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 4]);
      ctx.beginPath();
      prevX = 0;
      for (let i = 0; i < gcPts.length; i++) {
        const pt = toScreen(gcPts[i].lat, gcPts[i].lon);
        if (i === 0 || Math.abs(pt.x - prevX) > w * 0.65) {
          ctx.moveTo(pt.x, pt.y);
        } else {
          ctx.lineTo(pt.x, pt.y);
        }
        prevX = pt.x;
      }
      ctx.stroke();
      ctx.restore();

      // Direction arrow at route midpoint
      const midIdx = Math.floor(gcPts.length / 2);
      const pA = toScreen(gcPts[midIdx - 1].lat, gcPts[midIdx - 1].lon);
      const pB = toScreen(gcPts[midIdx + 1].lat, gcPts[midIdx + 1].lon);
      const pMid = toScreen(gcPts[midIdx].lat, gcPts[midIdx].lon);
      if (Math.abs(pB.x - pA.x) < w * 0.5) {
        const ang = Math.atan2(pB.y - pA.y, pB.x - pA.x);
        ctx.save();
        ctx.translate(pMid.x, pMid.y);
        ctx.rotate(ang);
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, -4.5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // 4. Airport Pins (draw unselected first, then hovered, then ARR, then DEP on top)
    const orderedAirports = [...AIRPORTS].sort((a, b) => {
      const rank = (icao: string) =>
        icao === draftDep ? 4 : icao === draftArr ? 3 : icao === hoveredIcao ? 2 : 1;
      return rank(a.icao) - rank(b.icao);
    });

    for (const ap of orderedAirports) {
      const isDep = ap.icao === draftDep;
      const isArr = ap.icao === draftArr;
      const isHover = ap.icao === hoveredIcao;
      const pos = toScreen(ap.lat, ap.lon);
      if (pos.x < -80 || pos.x > w + 80 || pos.y < -50 || pos.y > h + 50) continue;

      const primaryColor = isDep ? '#38bdf8' : isArr ? '#34d399' : isHover ? '#f8fafc' : '#cbd5e1';

      // Physical runway strips orientation (highlight active takeoff/landing runway)
      const strips = getPhysicalRunwayStrips(ap);
      const pxPerMeter = (1 / ((156543.03 * Math.cos(ap.lat * DEG2RAD)) / Math.pow(2, zoom)));
      ctx.save();
      for (const strip of strips) {
        const isDepActive =
          isDep && (strip.primary.id === depAirport.runwayName || strip.reciprocal?.id === depAirport.runwayName);
        const isArrActive =
          isArr && (strip.primary.id === arrAirport.runwayName || strip.reciprocal?.id === arrAirport.runwayName);
        const rwyRad = strip.primary.headingDeg * DEG2RAD;
        const useTrueScale = zoom >= 9.5;
        const halfLenPx = useTrueScale
          ? Math.max(8, strip.primary.lengthM * 0.5 * pxPerMeter)
          : Math.max(8, (strip.primary.lengthM / 3500) * 11.5);
        const offsetPxX = useTrueScale
          ? strip.offsetEastM * pxPerMeter
          : Math.max(-7, Math.min(7, strip.offsetEastM / 220));
        const offsetPxY = useTrueScale
          ? -strip.offsetNorthM * pxPerMeter
          : Math.max(-7, Math.min(7, -strip.offsetNorthM / 220));
        const cxStrip = pos.x + offsetPxX;
        const cyStrip = pos.y + offsetPxY;
        const rx = Math.sin(rwyRad) * halfLenPx;
        const ry = -Math.cos(rwyRad) * halfLenPx;

        ctx.strokeStyle = isDepActive
          ? '#38bdf8'
          : isArrActive
            ? '#34d399'
            : isDep || isArr
              ? 'rgba(226, 232, 240, 0.72)'
              : 'rgba(203, 213, 225, 0.52)';
        ctx.lineWidth = isDepActive || isArrActive ? 3 : isDep || isArr ? 1.8 : 1.4;
        ctx.beginPath();
        ctx.moveTo(cxStrip - rx, cyStrip - ry);
        ctx.lineTo(cxStrip + rx, cyStrip + ry);
        ctx.stroke();
      }

      // Selection halo ring
      if (isDep || isArr || isHover) {
        ctx.strokeStyle = isDep
          ? 'rgba(56, 189, 248, 0.7)'
          : isArr
            ? 'rgba(52, 211, 153, 0.7)'
            : 'rgba(248, 250, 252, 0.55)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isDep || isArr ? 12 : 10, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Inner pin dot
      ctx.fillStyle = isDep || isArr ? primaryColor : '#0f172a';
      ctx.strokeStyle = primaryColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, isDep || isArr ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Clean high-contrast aviation label beside pin
      const tagPrefix = isDep && isArr ? 'DEP/ARR · ' : isDep ? 'DEP · ' : isArr ? 'ARR · ' : '';
      const labelTitle = `${tagPrefix}${ap.icao}`;
      const labelSub = `${ap.city} (${ap.iata})`;
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      const w1 = ctx.measureText(labelTitle).width;
      ctx.font = '500 10px "Plus Jakarta Sans", system-ui, sans-serif';
      const w2 = ctx.measureText(labelSub).width;
      const boxW = Math.max(w1, w2) + 12;
      const boxH = 30;
      const labelX = pos.x + 13 + boxW > w - 8 ? pos.x - 13 - boxW : pos.x + 13;
      const labelY = pos.y - boxH / 2;

      ctx.fillStyle = isDep || isArr ? 'rgba(9, 14, 26, 0.92)' : 'rgba(9, 14, 26, 0.8)';
      ctx.strokeStyle = isDep
        ? 'rgba(56, 189, 248, 0.7)'
        : isArr
          ? 'rgba(52, 211, 153, 0.7)'
          : 'rgba(71, 85, 105, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(labelX, labelY, boxW, boxH, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDep ? '#7dd3fc' : isArr ? '#6ee7b7' : '#f1f5f9';
      ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText(labelTitle, labelX + 6, labelY + 12);

      ctx.fillStyle = '#cbd5e1';
      ctx.font = '500 10px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(labelSub, labelX + 6, labelY + 24);
      ctx.restore();
    }

    ctx.restore();

    return () => {
      disposed = true;
    };
  }, [arrAirport, canvasSize, center, depAirport, draftArr, draftDep, hoveredIcao, tileTick, zoom]);

  const findAirportAtScreen = useCallback(
    (clientX: number, clientY: number): Airport | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const originWX = lonToWorldPx(center.lon, zoom) - canvasSize.w / 2;
      const originWY = latToWorldPx(center.lat, zoom) - canvasSize.h / 2;

      let closest: Airport | null = null;
      let bestDist = 28;
      for (const ap of AIRPORTS) {
        const ax = lonToWorldPx(ap.lon, zoom) - originWX;
        const ay = latToWorldPx(ap.lat, zoom) - originWY;
        const d = Math.hypot(ax - sx, ay - sy);
        if (d < bestDist) {
          bestDist = d;
          closest = ap;
        }
      }
      return closest;
    },
    [canvasSize.h, canvasSize.w, center.lat, center.lon, zoom],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.moved += Math.hypot(dx, dy);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      const curWX = lonToWorldPx(center.lon, zoom) - dx;
      const curWY = latToWorldPx(center.lat, zoom) - dy;
      setCenter(worldPxToLatLon(curWX, curWY, zoom));
      return;
    }
    const hit = findAirportAtScreen(e.clientX, e.clientY);
    setHoveredIcao(hit ? hit.icao : null);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const moved = drag.moved;
    dragRef.current = null;
    if (moved < 8) {
      const hit = findAirportAtScreen(e.clientX, e.clientY);
      if (hit) {
        assignAirport(hit.icao, activeTarget);
      }
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.65 : -0.65;
    setZoom((z) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number((z + delta).toFixed(2)))));
  };

  const handleSwapAirports = () => {
    setDraftDep(draftArr);
    setDraftArr(draftDep);
    setDraftDepRwy(draftArrRwy);
    setDraftArrRwy(draftDepRwy);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-slate-700/90 bg-[#0b111e] text-slate-100 shadow-2xl">
        {/* Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 sm:px-5 py-3 shrink-0">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              {t.modalTitle}
            </h2>
            <div className="flex rounded-lg border border-slate-800 bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setActiveTarget('dep')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTarget === 'dep'
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <MapPin className="h-3.5 w-3.5" />
                <span>{t.selectDepTab}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTarget('arr')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  activeTarget === 'arr'
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>{t.selectArrTab}</span>
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.closeAria}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
          {/* Interactive Map Canvas */}
          <div
            ref={containerRef}
            className="relative lg:col-span-8 min-h-[280px] lg:min-h-0 bg-[#07101f] overflow-hidden border-b lg:border-b-0 lg:border-r border-slate-800"
          >
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              className={`block h-full w-full touch-none ${
                hoveredIcao ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
              }`}
            />

            {/* Active Mode Instruction Overlay */}
            <div className="pointer-events-none absolute top-3 left-3 max-w-[calc(100%-6rem)] rounded-lg border border-slate-700/80 bg-[#0b111e]/90 px-3 py-1.5 text-xs text-slate-200">
              <span className={activeTarget === 'dep' ? 'text-sky-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                {activeTarget === 'dep' ? 'DEP' : 'ARR'}
              </span>
              <span className="mx-1.5 text-slate-500">·</span>
              <span>{activeTarget === 'dep' ? t.pickingDepHint : t.pickingArrHint}</span>
            </div>

            {/* Map Navigation Toolbar */}
            <div className="absolute top-3 right-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 1))}
                title={t.zoomIn}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0b111e]/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 1))}
                title={t.zoomOut}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0b111e]/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleFitRoute}
                title={t.fitRoute}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0b111e]/90 text-sky-400 hover:bg-slate-800 cursor-pointer"
              >
                <Route className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleWorldView}
                title={t.worldView}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-[#0b111e]/90 text-slate-200 hover:bg-slate-800 cursor-pointer"
              >
                <Globe2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right Airport Directory */}
          <aside className="lg:col-span-4 flex flex-col min-h-0 bg-[#0a0f1c]">
            <div className="p-3.5 border-b border-slate-800 shrink-0">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto custom-scroll p-3 space-y-2">
              {filteredAirports.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">{t.noResults}</div>
              ) : (
                filteredAirports.map((ap) => {
                  const isDep = ap.icao === draftDep;
                  const isArr = ap.icao === draftArr;
                  return (
                    <div
                      key={ap.icao}
                      onMouseEnter={() => setHoveredIcao(ap.icao)}
                      onMouseLeave={() => setHoveredIcao(null)}
                      className={`rounded-lg border p-3 transition-colors ${
                        isDep && isArr
                          ? 'border-sky-400 bg-sky-500/15'
                          : isDep
                            ? 'border-sky-500/80 bg-sky-500/12'
                            : isArr
                              ? 'border-emerald-500/80 bg-emerald-500/12'
                              : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            assignAirport(ap.icao, activeTarget);
                            setCenter({ lat: ap.lat, lon: ap.lon });
                            setZoom((z) => Math.max(z, 6));
                          }}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 font-mono-tabular text-xs">
                            <span className="font-bold text-white">
                              {ap.icao} · {ap.iata}
                            </span>
                            {isDep && <span className="text-sky-400 font-semibold">DEP</span>}
                            {isArr && <span className="text-emerald-400 font-semibold">ARR</span>}
                          </div>
                          <div className="mt-0.5 text-xs font-semibold text-slate-200 truncate">
                            {ap.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {ap.city} · {getLocalizedCountry(ap.country, language)}
                          </div>
                          <div className="mt-1 text-[11px] font-mono-tabular text-slate-400">
                            {t.runwayLabel}{' '}
                            {getPhysicalRunwayStrips(ap)
                              .map((s) => (s.reciprocal ? `${s.primary.id}/${s.reciprocal.id}` : s.primary.id))
                              .join(', ')}{' '}
                            · {t.elevLabel} {ap.elevationFt}ft
                          </div>
                        </button>

                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              assignAirport(ap.icao, 'dep');
                              setCenter({ lat: ap.lat, lon: ap.lon });
                              setZoom((z) => Math.max(z, 5.5));
                            }}
                            className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isDep
                                ? 'border-sky-400 bg-sky-500 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-sky-500/70 hover:text-white'
                            }`}
                          >
                            {t.setDepShort}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              assignAirport(ap.icao, 'arr');
                              setCenter({ lat: ap.lat, lon: ap.lon });
                              setZoom((z) => Math.max(z, 5.5));
                            }}
                            className={`rounded border px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                              isArr
                                ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-emerald-500/70 hover:text-white'
                            }`}
                          >
                            {t.setArrShort}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>

        {/* Footer Route Summary & Actions */}
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 bg-[#080d17] px-4 sm:px-5 py-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs min-w-0">
            <div className="flex items-center gap-1.5 font-mono-tabular">
              <span className="text-sky-400 font-bold">{depAirport.icao}</span>
              <select
                aria-label={t.depRwyLabel}
                value={depAirport.runwayName}
                onChange={(e) => setDraftDepRwy(e.target.value)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-sky-300 focus:border-sky-500 focus:outline-none cursor-pointer"
              >
                {depBaseAirport.runways.map((r) => (
                  <option key={r.id} value={r.id}>
                    RWY {r.id} ({r.lengthM}m)
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleSwapAirports}
              title={t.swapBtn}
              className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-medium text-slate-300 hover:border-sky-500/60 hover:text-white whitespace-nowrap cursor-pointer"
            >
              <ArrowLeftRight className="h-3 w-3" />
              <span>{t.swapBtn}</span>
            </button>

            <div className="flex items-center gap-1.5 font-mono-tabular">
              <span className="text-emerald-400 font-bold">{arrAirport.icao}</span>
              <select
                aria-label={t.arrRwyLabel}
                value={arrAirport.runwayName}
                onChange={(e) => setDraftArrRwy(e.target.value)}
                className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-semibold text-emerald-300 focus:border-emerald-500 focus:outline-none cursor-pointer"
              >
                {arrBaseAirport.runways.map((r) => (
                  <option key={r.id} value={r.id}>
                    RWY {r.id} ({r.lengthM}m)
                  </option>
                ))}
              </select>
            </div>

            <span className="hidden sm:inline text-slate-600">|</span>

            <div className="flex items-center gap-2 font-mono-tabular text-slate-300">
              {routeStats.isSame ? (
                <span className="text-amber-300">{t.localPatternLabel}</span>
              ) : (
                <>
                  <span>
                    {t.distanceLabel}: <strong className="text-white">{Math.round(routeStats.distNm)} NM</strong> (
                    {Math.round(routeStats.distNm * 1.852)} km)
                  </span>
                  <span className="text-slate-600">·</span>
                  <span className="inline-flex items-center gap-1">
                    <Compass className="h-3 w-3 text-sky-400" />
                    <span>{String(Math.round(routeStats.bearingDeg)).padStart(3, '0')}°</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              {t.cancelBtn}
            </button>
            <button
              type="button"
              onClick={() => onApply(draftDep, draftArr, depAirport.runwayName, arrAirport.runwayName)}
              className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 whitespace-nowrap cursor-pointer"
            >
              {t.confirmBtn}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
