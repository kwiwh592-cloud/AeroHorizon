import * as THREE from 'three';
import {
  AircraftId,
  AircraftSpec,
  Airport,
  FlightSchedule,
  FlightState,
  WeatherData,
} from '../../types/aviation';
import {
  AIRPORT_MAP,
  getPhysicalRunwayStrips,
  haversineDistanceNm,
  initialBearingDeg,
  resolveAirportWithRunway,
} from '../../data/aviationData';
import { collectEcamWarnings, renderUpperEcamEngine } from './ecamLowerRenderer';
export {
  collectEcamWarnings,
  renderEcamControlPanelTexture,
  renderLowerECAM,
  resolveActiveEcamPage,
  triggerEcamButton,
} from './ecamLowerRenderer';

export interface AvionicsTextures {
  pfdCanvas: HTMLCanvasElement;
  pfdCtx: CanvasRenderingContext2D;
  pfdTexture: THREE.CanvasTexture;
  ndCanvas: HTMLCanvasElement;
  ndCtx: CanvasRenderingContext2D;
  ndTexture: THREE.CanvasTexture;
  ecamCanvas: HTMLCanvasElement;
  ecamCtx: CanvasRenderingContext2D;
  ecamTexture: THREE.CanvasTexture;
  ecamLowerCanvas: HTMLCanvasElement;
  ecamLowerCtx: CanvasRenderingContext2D;
  ecamLowerTexture: THREE.CanvasTexture;
  ecpCanvas: HTMLCanvasElement;
  ecpCtx: CanvasRenderingContext2D;
  ecpTexture: THREE.CanvasTexture;
  fcuCanvas: HTMLCanvasElement;
  fcuCtx: CanvasRenderingContext2D;
  fcuTexture: THREE.CanvasTexture;
  mcduCanvas: HTMLCanvasElement;
  mcduCtx: CanvasRenderingContext2D;
  mcduTexture: THREE.CanvasTexture;
  efbCanvas: HTMLCanvasElement;
  efbCtx: CanvasRenderingContext2D;
  efbTexture: THREE.CanvasTexture;
  overheadCanvas: HTMLCanvasElement;
  overheadCtx: CanvasRenderingContext2D;
  overheadTexture: THREE.CanvasTexture;
  tcpCanvas: HTMLCanvasElement;
  tcpCtx: CanvasRenderingContext2D;
  tcpTexture: THREE.CanvasTexture;
  pfdFoCanvas: HTMLCanvasElement;
  pfdFoCtx: CanvasRenderingContext2D;
  pfdFoTexture: THREE.CanvasTexture;
  standbyCanvas: HTMLCanvasElement;
  standbyCtx: CanvasRenderingContext2D;
  standbyTexture: THREE.CanvasTexture;
  sheepskinTexture: THREE.CanvasTexture;
  dispose: () => void;
}

function createSheepskinTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#aeb5be';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle deterministic wool tuft variation so seats look tactile and plush
  let seed = 48271;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 4800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 1.1 + rand() * 2.6;
    const shade = Math.floor(150 + rand() * 48);
    ctx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = Math.min(8, maxAnisotropy);
  return tex;
}

export function createAvionicsTextures(maxAnisotropy: number): AvionicsTextures {
  const makeScreen = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return { canvas, ctx, tex };
  };

  const pfd = makeScreen(512, 512);
  const nd = makeScreen(512, 512);
  const ecam = makeScreen(512, 512);
  const ecamLower = makeScreen(512, 512);
  const ecp = makeScreen(512, 256);
  const fcu = makeScreen(512, 64);
  const mcdu = makeScreen(512, 512);
  const efb = makeScreen(256, 256);
  const overhead = makeScreen(512, 512);
  const tcp = makeScreen(256, 128);
  const pfdFo = makeScreen(512, 512);
  const standby = makeScreen(256, 256);
  const sheepskinTexture = createSheepskinTexture(maxAnisotropy);

  return {
    pfdCanvas: pfd.canvas,
    pfdCtx: pfd.ctx,
    pfdTexture: pfd.tex,
    ndCanvas: nd.canvas,
    ndCtx: nd.ctx,
    ndTexture: nd.tex,
    ecamCanvas: ecam.canvas,
    ecamCtx: ecam.ctx,
    ecamTexture: ecam.tex,
    ecamLowerCanvas: ecamLower.canvas,
    ecamLowerCtx: ecamLower.ctx,
    ecamLowerTexture: ecamLower.tex,
    ecpCanvas: ecp.canvas,
    ecpCtx: ecp.ctx,
    ecpTexture: ecp.tex,
    fcuCanvas: fcu.canvas,
    fcuCtx: fcu.ctx,
    fcuTexture: fcu.tex,
    mcduCanvas: mcdu.canvas,
    mcduCtx: mcdu.ctx,
    mcduTexture: mcdu.tex,
    efbCanvas: efb.canvas,
    efbCtx: efb.ctx,
    efbTexture: efb.tex,
    overheadCanvas: overhead.canvas,
    overheadCtx: overhead.ctx,
    overheadTexture: overhead.tex,
    tcpCanvas: tcp.canvas,
    tcpCtx: tcp.ctx,
    tcpTexture: tcp.tex,
    pfdFoCanvas: pfdFo.canvas,
    pfdFoCtx: pfdFo.ctx,
    pfdFoTexture: pfdFo.tex,
    standbyCanvas: standby.canvas,
    standbyCtx: standby.ctx,
    standbyTexture: standby.tex,
    sheepskinTexture,
    dispose: () => {
      pfd.tex.dispose();
      nd.tex.dispose();
      ecam.tex.dispose();
      ecamLower.tex.dispose();
      ecp.tex.dispose();
      fcu.tex.dispose();
      mcdu.tex.dispose();
      efb.tex.dispose();
      overhead.tex.dispose();
      tcp.tex.dispose();
      pfdFo.tex.dispose();
      standby.tex.dispose();
      sheepskinTexture.dispose();
    },
  };
}

function drawOffScreen(ctx: CanvasRenderingContext2D, label: string) {
  ctx.fillStyle = '#05070b';
  ctx.fillRect(0, 0, 512, 512);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 496);
  ctx.fillStyle = '#334155';
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${label} · NO POWER`, 256, 250);
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText('TURN ON BAT & AVIONICS', 256, 278);
}

// Aspect ratio correction factor for circular elements on 4:3 B787 MFD planes (0.34m x 0.26m)
const B787_CIRCLE_X_SCALE = 0.26 / 0.34;

export function renderB787OutboardMfd(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  _aircraft: AircraftSpec,
  weather: WeatherData,
  side: 'CAPT' | 'FO',
  depAirport?: Airport,
  arrAirport?: Airport,
  schedule?: FlightSchedule,
): void {
  if (!state.batteryOn || !state.avionicsOn) {
    drawOffScreen(ctx, side === 'CAPT' ? 'L OUTBD PFD' : 'R OUTBD PFD');
    return;
  }

  const W = 512;
  const H = 512;
  ctx.fillStyle = '#020408';
  ctx.fillRect(0, 0, W, H);

  const auxW = 166;
  const pfdW = W - auxW; // 346
  const auxX = side === 'CAPT' ? 0 : pfdW;
  const pfdX = side === 'CAPT' ? auxW : 0;

  // =========================================================================
  // 1. AUXILIARY FLIGHT INFO + ANALOG CLOCK PANEL (Left on CAPT, Right on FO)
  // =========================================================================
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  const monthNames = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const dateStr = `${String(now.getUTCDate()).padStart(2, '0')} ${monthNames[now.getUTCMonth()]} ${String(now.getUTCFullYear()).slice(-2)}`;

  ctx.fillStyle = '#485968';
  ctx.fillRect(auxX, 0, auxW, 136);
  ctx.fillStyle = '#334150';
  ctx.fillRect(auxX, 138, auxW, 44);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(auxX, 137);
  ctx.lineTo(auxX + auxW, 137);
  ctx.moveTo(auxX, 182);
  ctx.lineTo(auxX + auxW, 182);
  ctx.stroke();

  const infoRows: Array<[string, string]> = [
    ['FLT', state.fms.flightNumber || 'BOE001'],
    ['MIC', side === 'CAPT' ? 'FLT' : '127.85 VHF'],
    ['XPDR', '1200'],
    ['SELCAL', side === 'CAPT' ? 'GR-AB' : 'KR-WT'],
    ['TAIL', side === 'CAPT' ? 'JA802A' : 'JA801A'],
  ];

  // Clock positioning (top-right on CAPT like Image 1, top-left on FO like Image 3)
  const clkCx = auxX + (side === 'CAPT' ? 128 : 34);
  const clkCy = 46;
  const clkR = 30;

  if (side === 'CAPT') {
    infoRows.forEach(([k, v], idx) => {
      const ry = 18 + idx * 20;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(k, auxX + 6, ry);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.fillText(v, auxX + 46, ry);
    });
  } else {
    infoRows.forEach(([k, v], idx) => {
      const ry = 20 + idx * 21;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#38bdf8';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.fillText(k, auxX + 66, ry);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.fillText(v, auxX + 102, ry);
    });
  }

  // Analog Clock
  ctx.save();
  ctx.translate(clkCx, clkCy);
  ctx.scale(B787_CIRCLE_X_SCALE, 1);
  ctx.fillStyle = '#090d14';
  ctx.beginPath();
  ctx.arc(0, 0, clkR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(Math.sin(a) * (clkR - 7), -Math.cos(a) * (clkR - 7));
    ctx.lineTo(Math.sin(a) * (clkR - 2), -Math.cos(a) * (clkR - 2));
    ctx.stroke();
  }

  const hrA = ((now.getUTCHours() % 12) + now.getUTCMinutes() / 60) * (Math.PI / 6);
  const minA = (now.getUTCMinutes() + now.getUTCSeconds() / 60) * (Math.PI / 30);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.sin(hrA) * 15, -Math.cos(hrA) * 15);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.sin(minA) * 23, -Math.cos(minA) * 23);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${hh}:${mm}:${ss}`, clkCx, 102);

  // UTC TIME | DATE | ELAPSED strip
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('UTC TIME', auxX + 5, 153);
  ctx.textAlign = 'center';
  ctx.fillText('DATE', auxX + 90, 153);
  ctx.textAlign = 'right';
  ctx.fillText('ELAPSED', auxX + auxW - 5, 153);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${hh}:${mm}:${ss}z`, auxX + 5, 173);
  ctx.textAlign = 'center';
  ctx.fillText(dateStr, auxX + 90, 173);
  ctx.textAlign = 'right';
  ctx.fillText('01:02', auxX + auxW - 5, 173);

  // Vertical separator between AUX and PFD/ND
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(side === 'CAPT' ? auxW : pfdW, 0);
  ctx.lineTo(side === 'CAPT' ? auxW : pfdW, H);
  ctx.stroke();

  // =========================================================================
  // 2. UPPER FULL-BLEED BOEING 787 PFD (y: 0..336)
  // =========================================================================
  const pfdH = 336;
  const cx = pfdX + pfdW * 0.49;
  const cy = 176;

  ctx.save();
  ctx.beginPath();
  ctx.rect(pfdX, 0, pfdW, pfdH);
  ctx.clip();

  // Full-bleed Blue Sky & Brown Ground
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  const pitchPx = state.pitch * (180 / Math.PI) * 3.6;
  ctx.translate(0, pitchPx);

  ctx.fillStyle = '#067be0';
  ctx.fillRect(-520, -600, 1040, 600);
  ctx.fillStyle = '#924f10';
  ctx.fillRect(-520, 0, 1040, 600);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-520, 0);
  ctx.lineTo(520, 0);
  ctx.stroke();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.lineWidth = 1.8;
  for (let deg = -30; deg <= 30; deg += 2.5) {
    if (deg === 0) continue;
    const yOff = -deg * 3.6;
    const absDeg = Math.abs(deg);
    const isTen = absDeg % 10 === 0;
    const isFive = absDeg % 5 === 0 && !isTen;
    const halfLen = isTen ? 34 : isFive ? 16 : 8;
    ctx.beginPath();
    ctx.moveTo(-halfLen, yOff);
    ctx.lineTo(halfLen, yOff);
    ctx.stroke();
    if (isTen) {
      ctx.textAlign = 'right';
      ctx.fillText(String(absDeg), -halfLen - 6, yOff + 4);
      ctx.textAlign = 'left';
      ctx.fillText(String(absDeg), halfLen + 6, yOff + 4);
    }
  }
  ctx.restore();

  // Bank Scale Arc & Rotating Roll Pointer
  const rollArcR = 92;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(B787_CIRCLE_X_SCALE, 1);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, rollArcR, -Math.PI * 0.75, -Math.PI * 0.25);
  ctx.stroke();
  for (const bDeg of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) {
    ctx.save();
    ctx.rotate((bDeg * Math.PI) / 180);
    if (bDeg === 0) {
      ctx.beginPath();
      ctx.moveTo(0, -rollArcR);
      ctx.lineTo(-6, -rollArcR - 10);
      ctx.lineTo(6, -rollArcR - 10);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -rollArcR);
      ctx.lineTo(0, -rollArcR - (Math.abs(bDeg) === 30 ? 10 : 6));
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.save();
  ctx.rotate(-state.roll);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -rollArcR + 2);
  ctx.lineTo(-7, -rollArcR + 14);
  ctx.lineTo(7, -rollArcR + 14);
  ctx.closePath();
  ctx.fill();
  const slipPx = THREE.MathUtils.clamp(state.sideslipDeg * 1.8, -18, 18);
  ctx.strokeRect(slipPx - 7, -rollArcR + 16, 14, 5);
  ctx.restore();
  ctx.restore();

  // Fixed Boeing Aircraft Reference Symbol + Magenta FD Crossbars
  ctx.save();
  ctx.translate(cx, cy);
  for (const sSide of [-1, 1]) {
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sSide * 24, -3);
    ctx.lineTo(sSide * 62, -3);
    ctx.lineTo(sSide * 62, 4);
    ctx.lineTo(sSide * 30, 4);
    ctx.lineTo(sSide * 30, 12);
    ctx.lineTo(sSide * 24, 12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#ffffff';
  ctx.fillRect(-3.5, -3.5, 7, 7);
  ctx.strokeRect(-3.5, -3.5, 7, 7);

  if (state.apFlightDirector || state.apMaster) {
    const pitchDegNow = (state.pitch * 180) / Math.PI;
    const rollDegNow = (state.roll * 180) / Math.PI;
    const fdPitchErrPx = THREE.MathUtils.clamp((pitchDegNow - state.fdPitchCmdDeg) * 3.6, -44, 44);
    const fdRollErrPx = THREE.MathUtils.clamp((state.fdRollCmdDeg - rollDegNow) * 1.8, -44, 44);
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-42, fdPitchErrPx);
    ctx.lineTo(42, fdPitchErrPx);
    ctx.moveTo(fdRollErrPx, -42);
    ctx.lineTo(fdRollErrPx, 42);
    ctx.stroke();
  }
  ctx.restore();

  // Top 3-Column FMA Strip (THR REF | LNAV | VNAV PTH)
  const fmaW = 216;
  const fmaStartX = cx - fmaW / 2;
  ctx.fillStyle = 'rgba(71, 85, 105, 0.72)';
  ctx.fillRect(fmaStartX, 4, fmaW, 24);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(fmaStartX, 4, fmaW, 24);
  for (const dx of [fmaStartX + 72, fmaStartX + 144]) {
    ctx.beginPath();
    ctx.moveTo(dx, 4);
    ctx.lineTo(dx, 28);
    ctx.stroke();
  }
  ctx.textAlign = 'center';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  const thrLbl = state.autoThrottle
    ? state.fmaThrustMode === 'THR CLB'
      ? 'THR REF'
      : state.fmaThrustMode
    : 'THR';
  if (state.autoThrottle) {
    ctx.strokeStyle = '#22c55e';
    ctx.strokeRect(fmaStartX + 2, 5, 68, 22);
  }
  ctx.fillStyle = state.autoThrottle ? '#22c55e' : '#cbd5e1';
  ctx.fillText(thrLbl, fmaStartX + 36, 20);

  ctx.fillStyle = state.apMaster ? '#22c55e' : state.apFlightDirector ? '#38bdf8' : '#e2e8f0';
  ctx.fillText(state.fmaLatMode, fmaStartX + 108, 20);
  const vertLbl = state.fmaVertMode === 'OP CLB' ? 'FLCH' : state.fmaVertMode;
  ctx.fillText(vertLbl, fmaStartX + 180, 20);

  ctx.fillStyle = state.apMaster ? '#22c55e' : '#38bdf8';
  ctx.font = '800 13px "JetBrains Mono", monospace';
  ctx.fillText(
    state.apMaster ? (state.apApproach ? 'LAND 3' : 'CMD') : state.apFlightDirector ? 'FLT DIR' : '',
    cx,
    46,
  );

  if (state.radioAltFt < 2500) {
    ctx.fillStyle = state.radioAltFt < 200 ? '#22c55e' : '#ffffff';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(`RADIO ${Math.round(state.radioAltFt)}`, cx + 42, pfdH - 36);
  }
  if (state.stallWarning || (state.radioAltFt < 250 && state.verticalSpeedFpm < -1000)) {
    ctx.fillStyle = '#ef4444';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('PULL UP', cx, pfdH - 58);
  }

  // Translucent Airspeed Tape
  const spdX = pfdX + 8;
  const spdW = 54;
  const tapeY = 44;
  const tapeH = 240;
  const ias = state.iasKts;
  const tapeIas = Math.max(30, ias);
  const pxPerKt = 2.25;

  ctx.fillStyle = '#e879f9';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    state.apSpeedMode === 'MACH' ? `.${Math.round(state.targetMach * 100)}` : String(Math.round(state.targetSpeedKts)),
    spdX + spdW / 2,
    30,
  );

  ctx.save();
  ctx.fillStyle = 'rgba(71, 85, 105, 0.52)';
  ctx.fillRect(spdX, tapeY, spdW, tapeH);
  ctx.beginPath();
  ctx.rect(spdX, tapeY, spdW + 12, tapeH);
  ctx.clip();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1.6;
  const minSpdTick = Math.max(30, Math.floor((tapeIas - 60) / 10) * 10);
  const maxSpdTick = Math.ceil((tapeIas + 60) / 10) * 10;
  for (let k = minSpdTick; k <= maxSpdTick; k += 10) {
    const yPos = cy + (tapeIas - k) * pxPerKt;
    const isTwenty = k % 20 === 0;
    ctx.beginPath();
    ctx.moveTo(spdX + spdW - (isTwenty ? 10 : 6), yPos);
    ctx.lineTo(spdX + spdW, yPos);
    ctx.stroke();
    if (isTwenty) ctx.fillText(String(k), spdX + spdW - 12, yPos + 4);
  }

  if (state.fms?.vSpeedsConfirmed && state.radioAltFt < 2400) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    for (const [vLbl, vVal] of [
      ['1', state.fms.v1Kts],
      ['R', state.fms.vrKts],
      ['V2', state.fms.v2Kts],
    ] as Array<[string, number]>) {
      const vy = cy + (tapeIas - vVal) * pxPerKt;
      ctx.fillRect(spdX + spdW, vy - 1, 6, 2);
      ctx.fillText(vLbl, spdX + spdW + 7, vy + 3);
    }
  }
  ctx.restore();

  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(spdX - 2, cy - 16);
  ctx.lineTo(spdX + spdW - 6, cy - 16);
  ctx.lineTo(spdX + spdW + 4, cy);
  ctx.lineTo(spdX + spdW - 6, cy + 16);
  ctx.lineTo(spdX - 2, cy + 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.round(ias)).padStart(2, '0'), spdX + spdW - 7, cy + 6);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`.${Math.round(Math.max(0.2, state.mach) * 1000).toString().padStart(3, '0')}`, spdX + 6, pfdH - 12);

  // Translucent Altitude Tape
  const altX = pfdX + pfdW - 94;
  const altW = 54;
  const alt = state.altitudeFt;
  const pxPerFt = 0.19;

  ctx.fillStyle = '#e879f9';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(state.targetAltitudeFt)), altX + altW / 2, 30);

  ctx.save();
  ctx.fillStyle = 'rgba(71, 85, 105, 0.52)';
  ctx.fillRect(altX, tapeY, altW, tapeH);
  ctx.beginPath();
  ctx.rect(altX - 8, tapeY, altW + 8, tapeH);
  ctx.clip();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1.6;
  const minAltTick = Math.floor((alt - 700) / 100) * 100;
  const maxAltTick = Math.ceil((alt + 700) / 100) * 100;
  for (let a = minAltTick; a <= maxAltTick; a += 100) {
    const yPos = cy + (alt - a) * pxPerFt;
    const is200 = ((a % 200) + 200) % 200 === 0;
    ctx.beginPath();
    ctx.moveTo(altX, yPos);
    ctx.lineTo(altX + (is200 ? 9 : 5), yPos);
    ctx.stroke();
    if (is200) ctx.fillText(String(Math.max(0, a)), altX + altW - 4, yPos + 4);
  }
  const tgtAltY = cy + (alt - state.targetAltitudeFt) * pxPerFt;
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 2;
  ctx.strokeRect(altX - 5, tgtAltY - 10, 9, 20);
  ctx.restore();

  const altRounded = Math.max(0, Math.round(alt));
  const hundredsPart = Math.floor(altRounded / 100);
  const tensPart = altRounded % 100;
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.fillRect(altX - 2, cy - 15, 58, 30);
  ctx.strokeRect(altX - 2, cy - 15, 58, 30);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(hundredsPart).padStart(2, '0'), altX + 34, cy + 6);
  ctx.fillStyle = '#22c55e';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText(String(Math.floor(tensPart / 20) * 20).padStart(2, '0'), altX + 52, cy + 5);

  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(altX - 2, pfdH - 28, 44, 20);
  ctx.fillStyle = '#eab308';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(weather.pressureHpa)}`, altX + 20, pfdH - 13);
  ctx.fillStyle = '#22c55e';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('HPA', altX + 44, pfdH - 14);

  // Far-Right VSI Tape
  const vsX = pfdX + pfdW - 34;
  ctx.fillStyle = 'rgba(71, 85, 105, 0.45)';
  ctx.beginPath();
  ctx.moveTo(vsX, 68);
  ctx.lineTo(vsX + 28, 86);
  ctx.lineTo(vsX + 28, 266);
  ctx.lineTo(vsX, 284);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  const vsNorm = THREE.MathUtils.clamp(state.verticalSpeedFpm / 4000, -1, 1);
  const vsNeedleY = cy - vsNorm * 90;
  for (const [lbl, off] of [
    ['6', -88],
    ['2', -64],
    ['1', -34],
    ['1', 34],
    ['2', 64],
    ['6', 88],
  ] as Array<[string, number]>) {
    ctx.fillText(lbl, vsX + 14, cy + off + 3);
  }
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(vsX + 34, cy);
  ctx.lineTo(vsX + 12, vsNeedleY);
  ctx.stroke();

  if (state.apApproach || state.distanceToDestNm < 22) {
    const gsX = altX - 10;
    for (const off of [-48, -24, 24, 48]) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(gsX - 2, cy + off - 2, 4, 4);
    }
    const gsY = cy - THREE.MathUtils.clamp(state.ilsGsDeviation, -1, 1) * 48;
    ctx.fillStyle = '#e879f9';
    ctx.beginPath();
    ctx.moveTo(gsX, gsY - 6);
    ctx.lineTo(gsX + 5, gsY);
    ctx.lineTo(gsX, gsY + 6);
    ctx.lineTo(gsX - 5, gsY);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore(); // end upper PFD clip

  // =========================================================================
  // 3. LOWER MINI-ND COMPASS ARC (y: 336..512)
  // =========================================================================
  ctx.fillStyle = '#020408';
  ctx.fillRect(pfdX, pfdH, pfdW, H - pfdH);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(pfdX, pfdH);
  ctx.lineTo(pfdX + pfdW, pfdH);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText('GS', pfdX + 8, pfdH + 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText(String(Math.round(state.groundSpeedKts)), pfdX + 28, pfdH + 18);

  const effectiveDep = (state.fms?.departureIcao && AIRPORT_MAP[state.fms.departureIcao]) || depAirport;
  const effectiveArr = (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport;
  const routeWpts = state.fms?.waypoints?.length ? state.fms.waypoints : schedule?.waypoints || [];
  const nextWp = routeWpts[Math.min(state.activeWaypointIndex, Math.max(0, routeWpts.length - 1))];
  const distNext = nextWp
    ? haversineDistanceNm(state.lat, state.lon, nextWp.lat, nextWp.lon)
    : state.distanceToDestNm;

  ctx.textAlign = 'right';
  ctx.fillStyle = '#e879f9';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.fillText(nextWp ? nextWp.ident : effectiveArr?.icao || 'DEST', pfdX + pfdW - 8, pfdH + 18);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.fillText(`${distNext.toFixed(1)} NM`, pfdX + pfdW - 8, pfdH + 34);

  const ndCx = cx;
  const ndCy = H - 24;
  const ndR = 118;
  const hdgDeg = ((state.heading * 180) / Math.PI + 360) % 360;

  ctx.save();
  ctx.translate(ndCx, ndCy);
  ctx.scale(B787_CIRCLE_X_SCALE, 1);

  ctx.save();
  ctx.rotate(-state.heading);
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, ndR, 0, Math.PI * 2);
  ctx.stroke();

  for (let deg = 0; deg < 360; deg += 10) {
    const relErr = ((deg - hdgDeg + 540) % 360) - 180;
    if (Math.abs(relErr) > 65) continue;
    const rad = (deg * Math.PI) / 180;
    const is30 = deg % 30 === 0;
    ctx.beginPath();
    ctx.moveTo(Math.sin(rad) * ndR, -Math.cos(rad) * ndR);
    ctx.lineTo(Math.sin(rad) * (ndR - (is30 ? 9 : 5)), -Math.cos(rad) * (ndR - (is30 ? 9 : 5)));
    ctx.stroke();
    if (is30) {
      ctx.save();
      ctx.translate(Math.sin(rad) * (ndR - 20), -Math.cos(rad) * (ndR - 20));
      ctx.rotate(rad);
      ctx.fillText(String(deg / 10).padStart(2, '0'), 0, 4);
      ctx.restore();
    }
  }

  const tgtRad = (state.targetHeadingDeg * Math.PI) / 180;
  ctx.save();
  ctx.rotate(tgtRad);
  ctx.strokeStyle = '#e879f9';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -ndR);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.strokeRect(-6, -ndR - 5, 12, 5);
  ctx.restore();
  ctx.restore();

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.lineTo(0, -ndR);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('5', -5, -ndR * 0.52);

  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -13);
  ctx.lineTo(9, 10);
  ctx.lineTo(-9, 10);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (effectiveDep) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(effectiveDep.icao, ndCx + 18, ndCy - 2);
  }
  ctx.fillStyle = '#e879f9';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`SEL HDG ${String(Math.round(state.targetHeadingDeg) % 360).padStart(3, '0')}`, ndCx, H - 5);

  if (side === 'FO') {
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('ADF L', pfdX + 8, H - 18);
    ctx.fillText('890.0', pfdX + 8, H - 6);
    ctx.textAlign = 'right';
    ctx.fillText('ADF R', pfdX + pfdW - 8, H - 18);
    ctx.fillText('890.0', pfdX + pfdW - 8, H - 6);
  }
}

export function renderStandbyISFD(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
): void {
  const W = 256;
  const H = 256;
  if (!state.batteryOn || !state.avionicsOn) {
    ctx.fillStyle = '#05080f';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#334155';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ISFD OFF', W / 2, H / 2);
    return;
  }

  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-state.roll);
  ctx.translate(0, state.pitch * (180 / Math.PI) * 3.5);
  ctx.fillStyle = '#067be0';
  ctx.fillRect(-300, -400, 600, 400);
  ctx.fillStyle = '#924f10';
  ctx.fillRect(-300, 0, 600, 400);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-300, 0);
  ctx.lineTo(300, 0);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 36, H / 2);
  ctx.lineTo(W / 2 - 12, H / 2);
  ctx.lineTo(W / 2 - 12, H / 2 + 10);
  ctx.moveTo(W / 2 + 36, H / 2);
  ctx.lineTo(W / 2 + 12, H / 2);
  ctx.lineTo(W / 2 + 12, H / 2 + 10);
  ctx.stroke();

  ctx.fillStyle = '#000000';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.fillRect(6, H / 2 - 18, 56, 36);
  ctx.strokeRect(6, H / 2 - 18, 56, 36);
  ctx.fillRect(W - 70, H / 2 - 18, 64, 36);
  ctx.strokeRect(W - 70, H / 2 - 18, 64, 36);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(state.iasKts)), 34, H / 2 + 6);
  ctx.fillText(String(Math.max(0, Math.round(state.altitudeFt))), W - 38, H / 2 + 6);
}

export function renderPFD(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
  weather: WeatherData,
  arrAirport?: Airport,
  depAirport?: Airport,
  schedule?: FlightSchedule,
): void {
  if (aircraft.id === AircraftId.B787) {
    renderB787OutboardMfd(ctx, state, aircraft, weather, 'CAPT', depAirport, arrAirport, schedule);
    return;
  }

  if (!state.batteryOn || !state.avionicsOn) {
    drawOffScreen(ctx, 'PFD');
    return;
  }

  const W = 512;
  const H = 512;
  const isBoeing = aircraft.manufacturer === 'Boeing';

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, W, H);

  if (isBoeing) {
    // 1B. Boeing 3-Column FMA + Large CMD/FD Annunciator
    ctx.fillStyle = '#111827';
    ctx.fillRect(46, 8, 408, 44);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.5;
    for (const divX of [182, 318]) {
      ctx.beginPath();
      ctx.moveTo(divX, 10);
      ctx.lineTo(divX, 50);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.fillStyle = state.autoThrottle ? '#22c55e' : '#cbd5e1';
    ctx.fillText(
      state.fmaThrustMode === 'THR CLB' ? 'N1' : state.fmaThrustMode === 'SPEED' ? 'SPD' : state.fmaThrustMode,
      114,
      36,
    );
    ctx.fillStyle = state.apMaster ? '#22c55e' : state.apFlightDirector ? '#38bdf8' : '#cbd5e1';
    ctx.fillText(state.fmaLatMode, 250, 36);
    const boeingVert =
      state.apVsHold && state.fmaVertMode === 'V/S'
        ? `V/S ${state.targetVsFpm >= 0 ? '+' : ''}${Math.round(state.targetVsFpm / 100)}`
        : state.fmaVertMode === 'OP CLB'
          ? 'FLCH SPD'
          : state.fmaVertMode;
    ctx.fillText(boeingVert, 386, 36);

    // Boeing CMD / FD Status Banner
    ctx.fillStyle = state.apMaster ? '#22c55e' : state.apFlightDirector ? '#38bdf8' : '#64748b';
    ctx.font = '800 18px "JetBrains Mono", monospace';
    ctx.fillText(state.apMaster ? (state.apApproach ? 'LAND 3' : 'CMD') : state.apFlightDirector ? 'FD' : '', 250, 76);
  } else {
    // 1A. Airbus 5-Column FMA (Flight Mode Annunciator)
    const fmaBottom = 74;
    ctx.strokeStyle = '#6b7280';
    ctx.lineWidth = 1.5;
    for (const divX of [104, 214, 326, 424]) {
      ctx.beginPath();
      ctx.moveTo(divX, 6);
      ctx.lineTo(divX, fmaBottom);
      ctx.stroke();
    }

    ctx.textAlign = 'center';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    // Col 1: Thrust Mode
    ctx.fillStyle =
      state.fmaThrustMode === 'A.FLOOR'
        ? '#ef4444'
        : state.fmaThrustMode === 'RETARD'
          ? '#facc15'
          : state.autoThrottle
            ? '#00e600'
            : '#e2e8f0';
    ctx.fillText(state.fmaThrustMode, 52, 27);

    // Col 2: Vertical Mode
    ctx.fillStyle =
      state.autolandPhase === 'FLARE'
        ? '#facc15'
        : state.apMaster
          ? '#00e600'
          : state.apFlightDirector
            ? '#00e5ff'
            : '#94a3b8';
    const vertDisplay =
      state.apVsHold && state.fmaVertMode === 'V/S'
        ? `V/S ${state.targetVsFpm >= 0 ? '+' : ''}${Math.round(state.targetVsFpm / 100)}`
        : state.fmaVertMode;
    ctx.fillText(vertDisplay, 159, 27);

    // Col 3: Lateral Mode
    ctx.fillStyle = state.apMaster ? '#00e600' : state.apFlightDirector ? '#00e5ff' : '#e2e8f0';
    ctx.fillText(state.fmaLatMode, 270, 27);

    // Col 4: Approach Capability / Autobrake Status
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    if (state.apApproach) {
      ctx.fillText('CAT3', 375, 27);
      ctx.fillText(state.apMaster ? 'DUAL' : 'SINGLE', 375, 49);
    } else if (state.autobrakeMode !== 'OFF') {
      ctx.fillText('ABRK', 375, 27);
      ctx.fillText(state.autobrakeMode, 375, 49);
    }

    // Col 5: AP / FD / ATHR Engagement Status
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    if (state.apMaster) {
      ctx.fillText(state.apApproach ? 'AP1+2' : 'AP1', 468, 24);
    }
    if (state.apFlightDirector || state.apMaster) {
      ctx.fillText('1 FD 2', 468, 46);
    }
    if (state.autoThrottle) {
      ctx.fillText('A/THR', 468, 68);
    }
  }

  // 2. Center Artificial Horizon (Airbus Squircle or Boeing Rounded Attitude Indicator)
  const cx = isBoeing ? 242 : 224;
  const cy = 252;
  const halfW = isBoeing ? 104 : 108;
  const sphereR = isBoeing ? 116 : 126;

  ctx.save();
  if (isBoeing) {
    ctx.beginPath();
    ctx.roundRect(cx - halfW, cy - halfW, halfW * 2, halfW * 2, 26);
    ctx.clip();
  } else {
    // Clip to vertical sides AND outer circle for authentic Airbus barrel shape
    ctx.beginPath();
    ctx.rect(cx - halfW, cy - sphereR, halfW * 2, sphereR * 2);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx, cy, sphereR, 0, Math.PI * 2);
    ctx.clip();
  }

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  const pitchPx = state.pitch * (180 / Math.PI) * 4.2;
  ctx.translate(0, pitchPx);

  // Airbus Sky & Ground colors
  ctx.fillStyle = '#1392ff';
  ctx.fillRect(-350, -500, 700, 500);
  ctx.fillStyle = '#9a4e12';
  ctx.fillRect(-350, 0, 700, 500);

  // Horizon line + 5 deg small ground ticks
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-350, 0);
  ctx.lineTo(350, 0);
  for (let d = -60; d <= 60; d += 15) {
    if (d === 0) continue;
    ctx.moveTo(d, 0);
    ctx.lineTo(d, 5);
  }
  ctx.stroke();

  // Airbus Pitch Ladder (2.5, 5, 7.5, 10, 15, 20, 30)
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.lineWidth = 1.8;
  for (let deg = -30; deg <= 30; deg += 2.5) {
    if (deg === 0) continue;
    const yOff = -deg * 4.2;
    const absDeg = Math.abs(deg);
    const isTen = absDeg % 10 === 0;
    const isFive = absDeg % 5 === 0 && !isTen;
    const halfLen = isTen ? 34 : isFive ? 16 : 8;

    ctx.beginPath();
    ctx.moveTo(-halfLen, yOff);
    ctx.lineTo(halfLen, yOff);
    ctx.stroke();

    if (isTen) {
      ctx.textAlign = 'right';
      ctx.fillText(String(absDeg), -halfLen - 8, yOff + 4);
      ctx.textAlign = 'left';
      ctx.fillText(String(absDeg), halfLen + 8, yOff + 4);
    }
  }

  // Green Pitch Protection Limit Symbols (=) at +30 and -15 deg
  ctx.strokeStyle = '#00e600';
  ctx.lineWidth = 2;
  for (const protDeg of [30, -15]) {
    const py = -protDeg * 4.2;
    ctx.beginPath();
    ctx.moveTo(-30, py - 2);
    ctx.lineTo(-18, py - 2);
    ctx.moveTo(-30, py + 2);
    ctx.lineTo(-18, py + 2);
    ctx.moveTo(18, py - 2);
    ctx.lineTo(30, py - 2);
    ctx.moveTo(18, py + 2);
    ctx.lineTo(30, py + 2);
    ctx.stroke();
  }
  ctx.restore();

  // Rotating Roll Pointer & Sideslip Trapezoid inside top of sphere
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 2;
  // Upper triangle
  ctx.beginPath();
  ctx.moveTo(0, -(sphereR - 12));
  ctx.lineTo(-10, -(sphereR - 25));
  ctx.lineTo(10, -(sphereR - 25));
  ctx.closePath();
  ctx.stroke();
  // Beta sideslip target trapezoid
  const slipPx = THREE.MathUtils.clamp(state.sideslipDeg * 2.2, -22, 22);
  ctx.beginPath();
  ctx.moveTo(slipPx - 12, -(sphereR - 28));
  ctx.lineTo(slipPx + 12, -(sphereR - 28));
  ctx.lineTo(slipPx + 17, -(sphereR - 36));
  ctx.lineTo(slipPx - 17, -(sphereR - 36));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Fixed Aircraft Reference Symbol & Flight Director Crossbars
  ctx.save();
  ctx.translate(cx, cy);
  if (isBoeing) {
    // Classic Boeing Black & White L-Brackets + Center Dot
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#000000';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(side * 38, -4);
      ctx.lineTo(side * 86, -4);
      ctx.lineTo(side * 86, 4);
      ctx.lineTo(side * 46, 4);
      ctx.lineTo(side * 46, 15);
      ctx.lineTo(side * 38, 15);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeRect(-4, -4, 8, 8);
  } else {
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#000000';
      ctx.strokeStyle = '#ffff00';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(side * 44, -4);
      ctx.lineTo(side * 96, -4);
      ctx.lineTo(side * 96, 4);
      ctx.lineTo(side * 52, 4);
      ctx.lineTo(side * 52, 16);
      ctx.lineTo(side * 44, 16);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#ffff00';
    ctx.lineWidth = 2;
    ctx.fillRect(-4, -4, 8, 8);
    ctx.strokeRect(-4, -4, 8, 8);
  }

  // Flight Director Crossbars (Boeing = Magenta, Airbus = Green)
  if (state.apFlightDirector || state.apMaster) {
    const pitchDegNow = (state.pitch * 180) / Math.PI;
    const rollDegNow = (state.roll * 180) / Math.PI;
    const fdPitchErrPx = THREE.MathUtils.clamp((pitchDegNow - state.fdPitchCmdDeg) * 4.2, -54, 54);
    const fdRollErrPx = THREE.MathUtils.clamp((state.fdRollCmdDeg - rollDegNow) * 2.2, -54, 54);

    ctx.strokeStyle = isBoeing ? '#f052f0' : '#00e600';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(-58, fdPitchErrPx);
    ctx.lineTo(58, fdPitchErrPx);
    ctx.moveTo(fdRollErrPx, -58);
    ctx.lineTo(fdRollErrPx, 58);
    ctx.stroke();
  }
  ctx.restore();

  // Radio Altimeter inside bottom of sphere (when < 2500 ft)
  if (state.radioAltFt < 2500) {
    if (isBoeing) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fillRect(cx - 32, cy + sphereR - 40, 64, 22);
      ctx.fillStyle = state.radioAltFt < 200 ? '#f59e0b' : '#ffffff';
    } else {
      ctx.fillStyle = state.radioAltFt < 200 ? '#f59e0b' : '#00e600';
    }
    ctx.font = '700 20px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(state.radioAltFt)), cx, cy + sphereR - (isBoeing ? 23 : 14));
  }
  ctx.restore(); // end Attitude Sphere clip

  // Outer Bank Angle Scale Arc & Fixed Yellow 0-Deg Triangle
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, -(sphereR + 2));
  ctx.lineTo(-7, -(sphereR + 14));
  ctx.lineTo(7, -(sphereR + 14));
  ctx.closePath();
  ctx.stroke();

  // Hollow rectangular ticks at ±10, ±20; line ticks at ±30, ±45
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  for (const bDeg of [-45, -30, -20, -10, 10, 20, 30, 45]) {
    ctx.save();
    ctx.rotate((bDeg * Math.PI) / 180);
    if (Math.abs(bDeg) <= 20) {
      ctx.strokeRect(-2.5, -(sphereR + 12), 5, 10);
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -(sphereR + 2));
      ctx.lineTo(0, -(sphereR + 14));
      ctx.stroke();
    }
    ctx.restore();
  }
  // Green bank protection double-ticks at ±67 deg
  ctx.strokeStyle = '#00e600';
  ctx.lineWidth = 1.8;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate((side * 67 * Math.PI) / 180);
    ctx.beginPath();
    ctx.moveTo(-2, -(sphereR + 1));
    ctx.lineTo(-2, -(sphereR + 10));
    ctx.moveTo(2, -(sphereR + 1));
    ctx.lineTo(2, -(sphereR + 10));
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  // 3. ILS Glideslope & Localizer Scales (White Circles + Magenta Hollow Diamonds)
  // Glideslope (Right of sphere)
  const gsX = cx + halfW + 17;
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(gsX - 8, cy);
  ctx.lineTo(gsX + 8, cy);
  ctx.stroke();
  for (const off of [-64, -32, 32, 64]) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(gsX, cy + off, 3.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  const gsY = cy - state.ilsGsDeviation * 64;
  ctx.strokeStyle = '#f052f0';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(gsX, gsY - 10);
  ctx.lineTo(gsX + 8, gsY);
  ctx.lineTo(gsX, gsY + 10);
  ctx.lineTo(gsX - 8, gsY);
  ctx.closePath();
  ctx.stroke();

  // Localizer (Below sphere)
  const locY = cy + sphereR + 22;
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, locY - 9);
  ctx.lineTo(cx, locY + 9);
  ctx.stroke();
  for (const off of [-64, -32, 32, 64]) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + off, locY, 3.6, 0, Math.PI * 2);
    ctx.stroke();
  }
  const locX = cx + state.ilsLocDeviation * 64;
  ctx.strokeStyle = '#f052f0';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(locX, locY - 10);
  ctx.lineTo(locX + 8, locY);
  ctx.lineTo(locX, locY + 10);
  ctx.lineTo(locX - 8, locY);
  ctx.closePath();
  ctx.stroke();

  // 4. Airspeed Tape (Left — Airbus Grey or Boeing Slate with Black Readout Box)
  const spdX = isBoeing ? 14 : 4;
  const spdW = 58;
  const tapeY = 122;
  const tapeH = 268;
  const ias = state.iasKts;
  const tapeIas = Math.max(30, ias);
  const pxPerKt = 2.65;

  // Target speed readout above tape (Boeing = Magenta, Airbus = Cyan)
  ctx.fillStyle = isBoeing ? '#f052f0' : '#00e5ff';
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const spdTopLabel =
    state.apSpeedMode === 'MACH'
      ? `.${Math.round(state.targetMach * 100)}`
      : String(Math.round(state.targetSpeedKts));
  ctx.fillText(spdTopLabel, spdX + spdW / 2, tapeY - 8);

  ctx.save();
  ctx.fillStyle = isBoeing ? '#334155' : '#6b7280';
  ctx.fillRect(spdX, tapeY, spdW, tapeH);
  ctx.beginPath();
  ctx.rect(spdX, tapeY, spdW + 14, tapeH);
  ctx.clip();

  // Speed scale ticks & labels
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1.8;
  const minSpdTick = Math.max(30, Math.floor((tapeIas - 65) / 10) * 10);
  const maxSpdTick = Math.ceil((tapeIas + 65) / 10) * 10;
  for (let k = minSpdTick; k <= maxSpdTick; k += 10) {
    const yPos = cy + (tapeIas - k) * pxPerKt;
    const isTwenty = k % 20 === 0;
    ctx.beginPath();
    ctx.moveTo(spdX + spdW - (isTwenty ? 12 : 8), yPos);
    ctx.lineTo(spdX + spdW, yPos);
    ctx.stroke();
    if (isTwenty) {
      ctx.fillText(String(k), spdX + spdW - 15, yPos + 5);
    }
  }

  // Vmax Red/Black barber pole (right edge of speed tape)
  const vMax = Math.max(175, aircraft.vMoKts - state.flapsActual * 155);
  const vMaxY = cy + (tapeIas - vMax) * pxPerKt;
  for (let by = vMaxY - 220; by < vMaxY; by += 14) {
    ctx.fillStyle = ((by / 14) | 0) % 2 === 0 ? '#ef4444' : '#000000';
    ctx.fillRect(spdX + spdW + 1, by, 7, 14);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 1;
    ctx.strokeRect(spdX + spdW + 1, by, 7, 14);
  }

  // VLS Amber hook & Alpha-Prot red/black strip
  const vAlphaMax = aircraft.vStallCleanKts * (1 - 0.18 * state.flapsActual);
  const vLs = vAlphaMax * 1.15;
  const vLsY = cy + (tapeIas - vLs) * pxPerKt;
  const vAlphaY = cy + (tapeIas - vAlphaMax) * pxPerKt;
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(spdX + spdW + 1, vLsY);
  ctx.lineTo(spdX + spdW + 7, vLsY);
  ctx.lineTo(spdX + spdW + 7, vAlphaY);
  ctx.stroke();

  for (let by = vAlphaY; by < vAlphaY + 180; by += 12) {
    ctx.fillStyle = ((by / 12) | 0) % 2 === 0 ? '#ef4444' : '#d97706';
    ctx.fillRect(spdX + spdW + 1, by, 7, 12);
  }

  // Takeoff V1 / VR / V2 and Approach VAPP Markers on Speed Tape
  if (state.fms?.vSpeedsConfirmed && state.radioAltFt < 2400) {
    // V1 cyan tick + "1"
    const v1Y = cy + (tapeIas - state.fms.v1Kts) * pxPerKt;
    if (v1Y >= tapeY && v1Y <= tapeY + tapeH) {
      ctx.strokeStyle = '#00e5ff';
      ctx.fillStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(spdX + spdW - 6, v1Y);
      ctx.lineTo(spdX + spdW + 10, v1Y);
      ctx.stroke();
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('1', spdX + spdW + 12, v1Y + 4);
    }

    // VR cyan circle
    const vrY = cy + (tapeIas - state.fms.vrKts) * pxPerKt;
    if (vrY >= tapeY && vrY <= tapeY + tapeH) {
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(spdX + spdW + 5, vrY, 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // V2 magenta bug bar
    const v2Y = cy + (tapeIas - state.fms.v2Kts) * pxPerKt;
    if (v2Y >= tapeY && v2Y <= tapeY + tapeH) {
      ctx.fillStyle = '#f052f0';
      ctx.fillRect(spdX + spdW + 1, v2Y - 2, 10, 4);
    }
  }

  // VAPP magenta triangle when Approach Phase / APP is active
  if (state.fms && (state.fms.approachPhaseActive || state.apApproach)) {
    const vAppY = cy + (tapeIas - state.fms.vAppKts) * pxPerKt;
    ctx.strokeStyle = '#f052f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spdX + spdW + 1, vAppY);
    ctx.lineTo(spdX + spdW + 11, vAppY - 5);
    ctx.lineTo(spdX + spdW + 11, vAppY + 5);
    ctx.closePath();
    ctx.stroke();
  }

  // Target Speed Cyan Triangle Bug (◁)
  const tgtSpdY = cy + (tapeIas - state.targetSpeedKts) * pxPerKt;
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(spdX + spdW + 1, tgtSpdY);
  ctx.lineTo(spdX + spdW + 13, tgtSpdY - 7);
  ctx.lineTo(spdX + spdW + 13, tgtSpdY + 7);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // White Speed Tape Border (top, right, bottom)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(spdX, tapeY);
  ctx.lineTo(spdX + spdW, tapeY);
  ctx.lineTo(spdX + spdW, tapeY + tapeH);
  ctx.lineTo(spdX, tapeY + tapeH);
  ctx.stroke();

  // Fixed Speed Pointer / Boeing Black Current Speed Box
  if (isBoeing) {
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spdX - 2, cy - 17);
    ctx.lineTo(spdX + spdW - 6, cy - 17);
    ctx.lineTo(spdX + spdW + 5, cy);
    ctx.lineTo(spdX + spdW - 6, cy + 17);
    ctx.lineTo(spdX - 2, cy + 17);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 19px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(ias)).padStart(3, '0'), spdX + spdW - 8, cy + 7);
  } else {
    ctx.strokeStyle = '#ffff00';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.lineTo(10, cy);
    ctx.moveTo(spdX + spdW - 14, cy);
    ctx.lineTo(spdX + spdW + 10, cy);
    ctx.stroke();
  }

  // Digital Current Speed + Mach readout cleanly below tape
  ctx.fillStyle = isBoeing ? '#ffffff' : '#00e600';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(ias)}KT`, spdX + 2, tapeY + tapeH + 20);
  if (state.mach >= 0.35) {
    ctx.fillText(`.${Math.round(state.mach * 100).toString().padStart(2, '0')}`, spdX + 2, tapeY + tapeH + 38);
  }

  // 5. Altitude Tape & Readout Box (Right)
  const altX = isBoeing ? 380 : 374;
  const altW = 54;
  const alt = state.altitudeFt;
  const pxPerFt = 0.21;

  // Target Altitude above tape (Boeing = Magenta, Airbus = Cyan)
  ctx.fillStyle = isBoeing ? '#f052f0' : '#00e5ff';
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(state.targetAltitudeFt)), altX + altW / 2, tapeY - 8);

  ctx.save();
  ctx.fillStyle = isBoeing ? '#334155' : '#6b7280';
  ctx.fillRect(altX, tapeY, altW, tapeH);
  ctx.beginPath();
  ctx.rect(altX - 10, tapeY, altW + 10, tapeH);
  ctx.clip();

  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1.8;

  const minAltTick = Math.floor((alt - 750) / 100) * 100;
  const maxAltTick = Math.ceil((alt + 750) / 100) * 100;
  for (let a = minAltTick; a <= maxAltTick; a += 100) {
    const yPos = cy + (alt - a) * pxPerFt;
    const is500 = ((a % 500) + 500) % 500 === 0;
    ctx.beginPath();
    ctx.moveTo(altX + altW - (is500 ? 11 : 7), yPos);
    ctx.lineTo(altX + altW, yPos);
    ctx.stroke();
    if (is500) {
      const flHundreds = Math.round(a / 100);
      const label =
        flHundreds < 0
          ? String(flHundreds)
          : String(flHundreds).padStart(3, '0');
      ctx.fillText(label, altX + altW - 13, yPos + 5);
      // Small chevron '>' on left of 500ft marks
      ctx.beginPath();
      ctx.moveTo(altX - 6, yPos - 4);
      ctx.lineTo(altX - 1, yPos);
      ctx.lineTo(altX - 6, yPos + 4);
      ctx.stroke();
    }
  }

  // Cyan Target Altitude Bug brackets
  const tgtAltY = cy + (alt - state.targetAltitudeFt) * pxPerFt;
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 2.2;
  ctx.strokeRect(altX - 6, tgtAltY - 12, 10, 24);
  ctx.restore();

  // White Altitude Tape Border (top, right, bottom)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(altX, tapeY);
  ctx.lineTo(altX + altW, tapeY);
  ctx.lineTo(altX + altW, tapeY + tapeH);
  ctx.lineTo(altX, tapeY + tapeH);
  ctx.stroke();

  // Stepped Altitude Window (Airbus = Yellow border + Green digits, Boeing = White border + White digits)
  const altRounded = Math.round(alt);
  const altSign = altRounded < 0 ? '-' : '';
  const absAlt = Math.abs(altRounded);
  const hundredsPart = Math.floor(absAlt / 100);
  const tensPart = absAlt % 100; // 0..99

  ctx.save();
  // Draw stepped polygon path
  ctx.fillStyle = '#000000';
  ctx.strokeStyle = isBoeing ? '#ffffff' : '#ffff00';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(altX - 2, cy - 16);
  ctx.lineTo(altX + 41, cy - 16);
  ctx.lineTo(altX + 41, cy - 26);
  ctx.lineTo(altX + 74, cy - 26);
  ctx.lineTo(altX + 74, cy + 26);
  ctx.lineTo(altX + 41, cy + 26);
  ctx.lineTo(altX + 41, cy + 16);
  ctx.lineTo(altX - 2, cy + 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Hundreds/Thousands Digits
  ctx.fillStyle = isBoeing ? '#ffffff' : '#00e600';
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${altSign}${hundredsPart}`, altX + 39, cy + 7);

  // Scrolling Tens Drum (00, 20, 40, 60, 80)
  ctx.beginPath();
  ctx.rect(altX + 42, cy - 24, 30, 48);
  ctx.clip();
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  const baseTwenty = Math.floor(tensPart / 20) * 20;
  const frac = (tensPart - baseTwenty) / 20;
  for (let offset = -1; offset <= 1; offset++) {
    const val = (((baseTwenty + offset * 20) % 100) + 100) % 100;
    const drumY = cy + 5 - (offset - frac) * 18;
    ctx.fillText(String(val).padStart(2, '0'), altX + 57, drumY);
  }
  ctx.restore();

  // QNH Baro Readout below Altitude Tape
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = isBoeing ? '#22c55e' : '#ffffff';
  ctx.fillText(isBoeing ? `${Math.round(weather.pressureHpa)} HPA` : 'QNH', altX, tapeY + tapeH + 46);
  if (!isBoeing) {
    ctx.fillStyle = '#00e5ff';
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.round(weather.pressureHpa)), altX + altW + 14, tapeY + tapeH + 46);
  }

  // 6. Far-Right Airbus Vertical Speed Indicator (VSI)
  const vsX = 468;
  const vsW = 30;
  const vsTop = 98;
  const vsBot = 414;
  ctx.save();
  ctx.fillStyle = '#6b7280';
  ctx.beginPath();
  ctx.moveTo(vsX, vsTop);
  ctx.lineTo(vsX + vsW, vsTop + 14);
  ctx.lineTo(vsX + vsW, vsBot - 14);
  ctx.lineTo(vsX, vsBot);
  ctx.closePath();
  ctx.fill();

  // VSI Scale Marks (6, 2, 1, 0, 1, 2, 6 in thousands fpm)
  const vsYForFpm = (fpm: number) => {
    const s = Math.sign(fpm);
    const a = Math.abs(fpm);
    let norm = 0;
    if (a <= 1000) norm = (a / 1000) * 0.44;
    else if (a <= 2000) norm = 0.44 + ((a - 1000) / 1000) * 0.25;
    else norm = 0.69 + (Math.min(6000, a - 2000) / 4000) * 0.31;
    return cy - s * norm * 140;
  };

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#ffffff';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.lineWidth = 1.6;
  for (const val of [6000, 4000, 2000, 1500, 1000, 500, -500, -1000, -1500, -2000, -4000, -6000]) {
    const ty = vsYForFpm(val);
    const absV = Math.abs(val);
    if (absV === 6000 || absV === 2000 || absV === 1000) {
      ctx.fillText(String(absV / 1000), vsX + 12, ty + 4);
      ctx.fillRect(vsX + 14, ty - 2, 5, 4);
    } else {
      ctx.beginPath();
      ctx.moveTo(vsX + 14, ty);
      ctx.lineTo(vsX + 20, ty);
      ctx.stroke();
    }
  }

  // Yellow zero reference tick
  ctx.strokeStyle = '#ffff00';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(vsX, cy);
  ctx.lineTo(vsX + 16, cy);
  ctx.stroke();

  // Green VSI Needle & Digital 2-digit V/S Box
  const vsNeedleTargetY = vsYForFpm(THREE.MathUtils.clamp(state.verticalSpeedFpm, -6000, 6000));
  ctx.strokeStyle = '#00e600';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(W + 6, cy);
  ctx.lineTo(vsX + 12, vsNeedleTargetY);
  ctx.stroke();

  if (Math.abs(state.verticalSpeedFpm) >= 150) {
    const vsHundreds = Math.min(99, Math.round(Math.abs(state.verticalSpeedFpm) / 100));
    const boxY = THREE.MathUtils.clamp(vsNeedleTargetY - 9, vsTop + 6, vsBot - 24);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#00e600';
    ctx.lineWidth = 1.6;
    ctx.fillRect(vsX + 2, boxY, 24, 18);
    ctx.strokeRect(vsX + 2, boxY, 24, 18);
    ctx.fillStyle = '#00e600';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(vsHundreds).padStart(2, '0'), vsX + 14, boxY + 13);
  }
  ctx.restore();

  // 7. Airbus Bottom Heading Tape
  const hdgY = 456;
  const hdgW = 244;
  ctx.save();
  ctx.fillStyle = '#6b7280';
  ctx.fillRect(cx - hdgW / 2, hdgY, hdgW, 38);
  ctx.beginPath();
  ctx.rect(cx - hdgW / 2, hdgY, hdgW, 38);
  ctx.clip();

  const hdgDeg = ((state.heading * 180) / Math.PI + 360) % 360;
  const pxPerDeg = 4.4;
  ctx.strokeStyle = '#ffffff';
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.lineWidth = 1.8;
  for (let offset = -35; offset <= 35; offset += 5) {
    const tickDeg = Math.round((hdgDeg + offset) / 5) * 5;
    const diff = tickDeg - hdgDeg;
    const xPos = cx + diff * pxPerDeg;
    const isTen = ((tickDeg % 10) + 10) % 10 === 0;
    ctx.beginPath();
    ctx.moveTo(xPos, hdgY);
    ctx.lineTo(xPos, hdgY + (isTen ? 11 : 7));
    ctx.stroke();
    if (isTen) {
      const disp = Math.round((((tickDeg % 360) + 360) % 360) / 10) % 36;
      ctx.fillText(String(disp).padStart(2, '0'), xPos, hdgY + 30);
    }
  }
  ctx.restore();

  // Heading border (top, left, right)
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - hdgW / 2, hdgY + 38);
  ctx.lineTo(cx - hdgW / 2, hdgY);
  ctx.lineTo(cx + hdgW / 2, hdgY);
  ctx.lineTo(cx + hdgW / 2, hdgY + 38);
  ctx.stroke();

  // Fixed Yellow Vertical Lubber Bar
  ctx.fillStyle = '#ffff00';
  ctx.fillRect(cx - 2, hdgY - 18, 4, 24);

  // Green Track Diamond (◇) on heading tape
  const trkDiff = ((state.sideslipDeg + 540) % 360) - 180;
  const trkX = THREE.MathUtils.clamp(cx - trkDiff * pxPerDeg, cx - hdgW / 2 + 8, cx + hdgW / 2 - 8);
  ctx.strokeStyle = '#00e600';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(trkX, hdgY + 2);
  ctx.lineTo(trkX + 5, hdgY + 9);
  ctx.lineTo(trkX, hdgY + 16);
  ctx.lineTo(trkX - 5, hdgY + 9);
  ctx.closePath();
  ctx.stroke();

  // 8. Bottom-Left ILS / DME Info Block & Course Dagger
  const baseArr = (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport;
  const effectiveArr = baseArr
    ? resolveAirportWithRunway(baseArr, state.fms?.arrivalRunway)
    : undefined;
  const crsTarget = state.fms?.ilsCourseDeg ?? (effectiveArr ? effectiveArr.runwayHeadingDeg : state.targetHeadingDeg);
  const crsErr = ((crsTarget - hdgDeg + 540) % 360) - 180;
  if (Math.abs(crsErr) < 26) {
    const crsX = cx + crsErr * pxPerDeg;
    ctx.strokeStyle = '#f052f0';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(crsX, hdgY + 4);
    ctx.lineTo(crsX, hdgY + 34);
    ctx.moveTo(crsX - 7, hdgY + 20);
    ctx.lineTo(crsX + 7, hdgY + 20);
    ctx.stroke();
  }

  const ilsIdent = effectiveArr ? `I${effectiveArr.icao.slice(1)}` : 'ILS';
  const ilsFreq = state.fms?.ilsFreq || (effectiveArr ? effectiveArr.ilsFreq : '108.70');
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f052f0';
  ctx.fillText(ilsIdent, 4, 464);
  ctx.fillText(ilsFreq, 4, 484);
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(`${state.distanceToDestNm.toFixed(1)} NM`, 4, 504);
}

export function renderND(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  schedule: FlightSchedule,
  depAirport: Airport,
  arrAirport: Airport,
  weather: WeatherData,
  aircraft?: AircraftSpec,
): void {
  if (!state.batteryOn || !state.avionicsOn) {
    drawOffScreen(ctx, 'ND');
    return;
  }

  const W = 512;
  const H = 512;
  const isB787 = aircraft?.id === AircraftId.B787;
  ctx.fillStyle = isB787 ? '#020408' : '#050911';
  ctx.fillRect(0, 0, W, H);

  if (isB787) {
    // Top 787 ND Tab Bar matching Image 3 (MAP | PLAN | MENU)
    const tabs = ['MAP', 'PLAN', 'MENU'];
    tabs.forEach((lbl, idx) => {
      const tx = 6 + idx * 90;
      ctx.fillStyle = idx === 0 ? '#22c55e' : '#1e293b';
      ctx.fillRect(tx, 4, 84, 24);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tx, 4, 84, 24);
      ctx.fillStyle = idx === 0 ? '#020617' : '#cbd5e1';
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, tx + 42, 20);
    });

    // TRK MAG box & RANGE 20 box matching Image 2/3
    const hdgNum = String(Math.round(((state.heading * 180) / Math.PI + 360) % 360)).padStart(3, '0');
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('TRK', 228, 52);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(234, 34, 46, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(hdgNum, 257, 52);
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('MAG', 286, 52);
  }

  // Top Telemetry Header (GS, TAS, Wind | Active Waypoint)
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#22c55e';
  ctx.fillText(`GS ${Math.round(state.groundSpeedKts)}`, 14, isB787 ? 50 : 26);
  ctx.fillText(`TAS ${Math.round(state.tasKts)}`, 92, isB787 ? 50 : 26);
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(
    `${String(Math.round(weather.windDirectionDeg)).padStart(3, '0')}°/${Math.round(weather.windSpeedKts)}KT`,
    14,
    isB787 ? 72 : 48,
  );

  // Wind arrow
  const hdgDeg = (state.heading * 180) / Math.PI;
  const relWindRad = ((weather.windDirectionDeg + 180 - hdgDeg) * Math.PI) / 180;
  ctx.save();
  ctx.translate(isB787 ? 128 : 150, isB787 ? 68 : 44);
  ctx.rotate(relWindRad);
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.lineTo(0, -10);
  ctx.lineTo(-4, -4);
  ctx.moveTo(0, -10);
  ctx.lineTo(4, -4);
  ctx.stroke();
  ctx.restore();

  const effectiveDep = resolveAirportWithRunway(
    (state.fms?.departureIcao && AIRPORT_MAP[state.fms.departureIcao]) || depAirport,
    state.fms?.departureRunway,
  );
  const effectiveArr = resolveAirportWithRunway(
    (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport,
    state.fms?.arrivalRunway,
  );
  const routeWpts = state.fms?.waypoints?.length ? state.fms.waypoints : schedule.waypoints;
  const nextWp = routeWpts[Math.min(state.activeWaypointIndex, Math.max(0, routeWpts.length - 1))];
  ctx.textAlign = 'right';
  ctx.fillStyle = state.apLnav ? '#e879f9' : '#22c55e';
  ctx.fillText(
    `${nextWp ? nextWp.ident : effectiveArr.icao}${state.apLnav ? ' [LNAV]' : ''}`,
    W - 14,
    24,
  );
  ctx.fillStyle = '#e879f9';
  const brngNext = nextWp
    ? initialBearingDeg(state.lat, state.lon, nextWp.lat, nextWp.lon)
    : state.bearingToDestDeg;
  const distNext = nextWp
    ? haversineDistanceNm(state.lat, state.lon, nextWp.lat, nextWp.lon)
    : state.distanceToDestNm;
  ctx.fillText(`${String(Math.round(brngNext)).padStart(3, '0')}°  ${distNext.toFixed(1)} NM`, W - 14, 46);
  if (Math.abs(state.crossTrackNm) >= 0.05) {
    const side = state.crossTrackNm >= 0 ? 'R' : 'L';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`XTK ${Math.abs(state.crossTrackNm).toFixed(2)} NM ${side}`, W - 14, 64);
  }

  // Compass Rose Center (Expanded Arc on B787 like Image 3, Full Rose on Airbus/737)
  const cx = 256;
  const cy = isB787 ? 388 : 310;
  const maxRangeNm = isB787 ? 20 : 40;
  const radiusPx = isB787 ? 275 : 185;
  const pxPerNm = radiusPx / maxRangeNm;

  ctx.save();
  ctx.translate(cx, cy);
  if (isB787) ctx.scale(B787_CIRCLE_X_SCALE, 1);

  // Weather radar returns if rain/storm
  if (weather.precipitationMm > 0.3 || weather.cloudCoverPct > 65) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radiusPx, -Math.PI * 0.92, -Math.PI * 0.08);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.clip();
    const wxAlpha = Math.min(0.42, 0.12 + weather.precipitationMm * 0.03);
    ctx.fillStyle = `rgba(34, 197, 94, ${wxAlpha})`;
    ctx.beginPath();
    ctx.arc(-55, -135, 64, 0, Math.PI * 2);
    ctx.arc(68, -155, 52, 0, Math.PI * 2);
    ctx.fill();
    if (weather.precipitationMm > 4) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.38)';
      ctx.beginPath();
      ctx.arc(-55, -135, 28, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Range Rings
  ctx.strokeStyle = isB787 ? '#94a3b8' : '#334155';
  ctx.lineWidth = 1.2;
  ctx.setLineDash(isB787 ? [] : [4, 6]);
  for (const rNm of isB787 ? [5, 10, 15, 20] : [10, 20, 30, 40]) {
    ctx.beginPath();
    ctx.arc(0, 0, rNm * pxPerNm, isB787 ? -Math.PI * 0.9 : 0, isB787 ? -Math.PI * 0.1 : Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = isB787 ? '#ffffff' : '#64748b';
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(rNm), 5, -rNm * pxPerNm + 12);
  }
  ctx.setLineDash([]);

  // Compass Rose Rotating Ring
  ctx.save();
  ctx.rotate(-state.heading);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, radiusPx, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  for (let deg = 0; deg < 360; deg += 10) {
    const rad = (deg * Math.PI) / 180;
    const is30 = deg % 30 === 0;
    const x1 = Math.sin(rad) * radiusPx;
    const y1 = -Math.cos(rad) * radiusPx;
    const x2 = Math.sin(rad) * (radiusPx - (is30 ? 13 : 7));
    const y2 = -Math.cos(rad) * (radiusPx - (is30 ? 13 : 7));
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    if (is30) {
      ctx.save();
      ctx.translate(Math.sin(rad) * (radiusPx - 28), -Math.cos(rad) * (radiusPx - 28));
      ctx.rotate(rad);
      const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
      ctx.fillText(label, 0, 5);
      ctx.restore();
    }
  }

  // Target Heading Bug
  const tgtRad = (state.targetHeadingDeg * Math.PI) / 180;
  ctx.save();
  ctx.rotate(tgtRad);
  ctx.strokeStyle = isB787 ? '#e879f9' : '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-7, -(radiusPx + 2));
  ctx.lineTo(7, -(radiusPx + 2));
  ctx.lineTo(0, -(radiusPx - 10));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Flight Plan Legs & Waypoints (relative to aircraft lat/lon in NM)
  const cosLat = Math.max(0.1, Math.cos((state.lat * Math.PI) / 180));
  const toMapXY = (lat: number, lon: number) => {
    const dLatNm = (lat - state.lat) * 60;
    const dLonNm = (lon - state.lon) * 60 * cosLat;
    return { x: dLonNm * pxPerNm, y: -dLatNm * pxPerNm };
  };

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, radiusPx - 10, 0, Math.PI * 2);
  ctx.clip();

  // Route path (Boeing 787 = Magenta, Airbus = Green)
  ctx.strokeStyle = isB787 ? '#e879f9' : '#22c55e';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  routeWpts.forEach((wp, idx) => {
    const pt = toMapXY(wp.lat, wp.lon);
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.stroke();

  // Waypoint symbols
  routeWpts.forEach((wp, idx) => {
    const pt = toMapXY(wp.lat, wp.lon);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(state.heading); // Keep labels upright
    const isActive = idx === state.activeWaypointIndex;
    ctx.strokeStyle = isActive ? '#e879f9' : '#22c55e';
    ctx.fillStyle = isActive ? '#e879f9' : '#22c55e';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(5, 0);
    ctx.lineTo(0, 6);
    ctx.lineTo(-5, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(wp.ident, 8, 4);
    ctx.restore();
  });

  // Departure & Arrival Airports
  for (const ap of [effectiveDep, effectiveArr]) {
    const pt = toMapXY(ap.lat, ap.lon);
    ctx.save();
    ctx.translate(pt.x, pt.y);
    ctx.rotate(state.heading);
    ctx.strokeStyle = isB787 ? '#22c55e' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = isB787 ? '#22c55e' : '#38bdf8';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(ap.icao, 10, -6);
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();

  // Fixed Vertical Track Line, Heading Lubber & Aircraft Icon at Center
  if (isB787) {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, -radiusPx);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(10, 12);
    ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(-1.5, -(radiusPx + 11), 3, 18);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(0, 12);
    ctx.moveTo(-11, 0);
    ctx.lineTo(11, 0);
    ctx.moveTo(-5, 9);
    ctx.lineTo(5, 9);
    ctx.stroke();
  }
  ctx.restore();

  // Bottom destination distance strip / VOR labels
  if (isB787) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('VOR L', 12, H - 14);
    ctx.textAlign = 'right';
    ctx.fillText('VOR R', W - 12, H - 14);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`DEST ${effectiveArr.icao} · ${state.distanceToDestNm.toFixed(1)} NM`, cx, H - 14);
  } else {
    ctx.fillStyle = '#0c1320';
    ctx.fillRect(10, H - 34, W - 20, 26);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`DEST ${effectiveArr.icao} · RWY ${effectiveArr.runwayName} ILS ${effectiveArr.ilsFreq}`, 18, H - 17);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${state.distanceToDestNm.toFixed(1)} NM`, W - 18, H - 17);
  }
}

function drawEngineDial(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  value: number,
  maxVal: number,
  unit: string,
  running: boolean,
  warnThreshold: number,
) {
  const r = 52;
  const startA = Math.PI * 0.75;
  const sweepA = Math.PI * 1.45;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(x, y, r, startA, startA + sweepA);
  ctx.stroke();

  const ratio = THREE.MathUtils.clamp(value / maxVal, 0, 1);
  const valAngle = startA + sweepA * ratio;
  ctx.strokeStyle = value > warnThreshold ? '#ef4444' : running ? '#22c55e' : '#64748b';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(x, y, r, startA, valAngle);
  ctx.stroke();

  // Needle
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(valAngle) * (r - 4), y + Math.sin(valAngle) * (r - 4));
  ctx.stroke();

  // Digital Box
  ctx.fillStyle = '#020617';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.fillRect(x - 32, y + 14, 64, 26);
  ctx.strokeRect(x - 32, y + 14, 64, 26);
  ctx.fillStyle = running ? '#22c55e' : '#f59e0b';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(value)}${unit}`, x, y + 32);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(label, x, y - r - 10);
}

function drawB787WedgeGauge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  value: number,
  maxVal: number,
  maxLimitLabel: string | null,
  running: boolean,
) {
  const startA = -Math.PI * 0.5;
  const sweepA = Math.PI * 1.45;
  const ratio = THREE.MathUtils.clamp(value / maxVal, 0, 1);
  const valAngle = startA + sweepA * ratio;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(B787_CIRCLE_X_SCALE, 1);

  // Grey filled wedge sector matching Image 2 (win787_2)
  if (ratio > 0.01) {
    ctx.fillStyle = running ? '#6b7280' : '#374151';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r - 2, startA, valAngle);
    ctx.closePath();
    ctx.fill();
  }

  // Outer dial arc
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, r, startA, startA + sweepA);
  ctx.stroke();

  // Red & amber max limit ticks near end of arc
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 3;
  const redA = startA + sweepA * 0.94;
  ctx.beginPath();
  ctx.moveTo(Math.cos(redA) * (r - 5), Math.sin(redA) * (r - 5));
  ctx.lineTo(Math.cos(redA) * (r + 4), Math.sin(redA) * (r + 4));
  ctx.stroke();

  // White pointer needle
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(Math.cos(valAngle) * (r + 4), Math.sin(valAngle) * (r + 4));
  ctx.stroke();
  ctx.restore();

  // Digital white-bordered readout box overlapping upper-right quadrant (like Image 2)
  if (maxLimitLabel) {
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(maxLimitLabel, x + 16, y - 24);
  }
  ctx.fillStyle = '#020408';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.6;
  ctx.fillRect(x - 4, y - 20, 42, 20);
  ctx.strokeRect(x - 4, y - 20, 42, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.round(value)), x + 17, y - 5);
}

export function renderECAM(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
  schedule?: FlightSchedule,
  depAirport?: Airport,
  arrAirport?: Airport,
  weather?: WeatherData,
): void {
  if (!state.batteryOn || !state.avionicsOn) {
    drawOffScreen(ctx, aircraft.manufacturer === 'Boeing' ? 'EICAS' : 'ECAM');
    return;
  }
  if (!isB787Check(aircraft) && state.ecamUpperBrightness <= 0.02) {
    ctx.fillStyle = '#030508';
    ctx.fillRect(0, 0, 512, 512);
    return;
  }

  const W = 512;
  const H = 512;
  const isBoeing = aircraft.manufacturer === 'Boeing';

  // =========================================================================
  // BOEING 787 INBOARD MFD #2: LEFT 50% ND+VSD | RIGHT 50% EICAS (Image 2)
  // =========================================================================
  if (aircraft.id === AircraftId.B787) {
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, 0, W, H);

    // Center vertical divider
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 0);
    ctx.lineTo(256, H);
    ctx.stroke();

    // --- LEFT HALF: ND (y: 0..374) ---
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, 255, 374);
    ctx.clip();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#22c55e';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.fillText(`GS ${Math.round(state.groundSpeedKts)}`, 8, 18);
    ctx.fillText(`TAS ${Math.round(state.tasKts)}`, 56, 18);
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(104, 6, 32, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('20', 112, 24);

    const hdgDeg = ((state.heading * 180) / Math.PI + 360) % 360;
    ctx.fillStyle = '#22c55e';
    ctx.fillText('TRK', 140, 20);
    ctx.strokeRect(160, 6, 30, 20);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.fillText(String(Math.round(hdgDeg)).padStart(3, '0'), 164, 21);
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('MAG', 193, 20);

    const routeWpts = state.fms?.waypoints?.length ? state.fms.waypoints : schedule?.waypoints || [];
    const nextWp = routeWpts[Math.min(state.activeWaypointIndex, Math.max(0, routeWpts.length - 1))];
    const effectiveDep = (state.fms?.departureIcao && AIRPORT_MAP[state.fms.departureIcao]) || depAirport;
    const effectiveArr = (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport;
    const distNext = nextWp
      ? haversineDistanceNm(state.lat, state.lon, nextWp.lat, nextWp.lon)
      : state.distanceToDestNm;

    ctx.textAlign = 'right';
    ctx.fillStyle = '#e879f9';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText(nextWp ? nextWp.ident : effectiveArr?.icao || 'DEST', 250, 18);
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText(`${distNext.toFixed(1)}NM`, 250, 34);

    // Compass Arc & Range Rings
    const ndCx = 128;
    const ndCy = 326;
    const ndR = 230;
    ctx.save();
    ctx.translate(ndCx, ndCy);
    ctx.scale(B787_CIRCLE_X_SCALE, 1);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    for (const rRing of [115, 230]) {
      ctx.beginPath();
      ctx.arc(0, 0, rRing, -Math.PI * 0.92, -Math.PI * 0.08);
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = '600 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText('10', -6, -118);

    ctx.save();
    ctx.rotate(-state.heading);
    for (let deg = 0; deg < 360; deg += 15) {
      const rel = ((deg - hdgDeg + 540) % 360) - 180;
      if (Math.abs(rel) > 65) continue;
      const rad = (deg * Math.PI) / 180;
      ctx.beginPath();
      ctx.moveTo(Math.sin(rad) * ndR, -Math.cos(rad) * ndR);
      ctx.lineTo(Math.sin(rad) * (ndR - 10), -Math.cos(rad) * (ndR - 10));
      ctx.stroke();
      if (deg % 30 === 0) {
        ctx.save();
        ctx.translate(Math.sin(rad) * (ndR - 22), -Math.cos(rad) * (ndR - 22));
        ctx.rotate(rad);
        ctx.textAlign = 'center';
        ctx.fillText(String(deg / 10).padStart(2, '0'), 0, 4);
        ctx.restore();
      }
    }
    // Magenta route line
    const tgtRad = (state.targetHeadingDeg * Math.PI) / 180;
    ctx.rotate(tgtRad);
    ctx.strokeStyle = '#e879f9';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -ndR);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Vertical track line & white aircraft triangle
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(0, -ndR);
    ctx.stroke();
    ctx.strokeStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.lineTo(9, 10);
    ctx.lineTo(-9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = '#22c55e';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(effectiveDep?.icao || 'DEP', ndCx + 18, ndCy - 4);
    ctx.fillText('VOR L', 6, 366);
    ctx.textAlign = 'right';
    ctx.fillText('VOR R', 250, 366);
    ctx.fillStyle = '#22c55e';
    ctx.textAlign = 'center';
    ctx.fillText('RNP 2.00  ANP 1.00', ndCx, 366);
    ctx.restore();

    // --- LEFT BOTTOM: VSD (Vertical Situation Display, y: 374..512) matching Image 2 ---
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, 374);
    ctx.lineTo(255, 374);
    ctx.stroke();

    ctx.fillStyle = '#e879f9';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(String(Math.round(state.targetAltitudeFt)), 6, 390);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.fillText('12000', 4, 408);
    ctx.fillText('8000', 4, 438);
    ctx.fillText('4000', 4, 468);
    ctx.fillText('000', 10, 496);

    // VSD axes & green ground terrain line
    ctx.strokeStyle = '#94a3b8';
    ctx.beginPath();
    ctx.moveTo(42, 394);
    ctx.lineTo(42, 496);
    ctx.lineTo(250, 496);
    ctx.stroke();

    ctx.strokeStyle = '#22c55e';
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(42, 493);
    ctx.lineTo(250, 493);
    ctx.stroke();
    ctx.setLineDash([]);

    // Target alt dashed magenta line inside VSD
    const vsdAltY = (altFt: number) => 494 - THREE.MathUtils.clamp(altFt / 14000, 0, 1) * 96;
    const tgtVsdY = vsdAltY(state.targetAltitudeFt);
    const acVsdY = vsdAltY(state.altitudeFt);
    ctx.strokeStyle = '#e879f9';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(42, tgtVsdY);
    ctx.lineTo(250, tgtVsdY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Projected flight path line & white aircraft profile triangle
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(56, acVsdY);
    ctx.lineTo(175, tgtVsdY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(44, acVsdY);
    ctx.lineTo(62, acVsdY);
    ctx.lineTo(44, acVsdY - 12);
    ctx.closePath();
    ctx.stroke();

    if (nextWp) {
      ctx.fillStyle = '#e879f9';
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(nextWp.ident, 175, 392);
      ctx.fillText(`${Math.round(nextWp.altFt)}`, 175, 404);
    }
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('0', 62, 508);
    ctx.fillText('10', 148, 508);
    ctx.fillText('20', 238, 508);

    // --- RIGHT HALF: BOEING 787 EICAS (x: 256..512) matching Image 2 ---
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.fillText('TAT', 264, 18);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('+13 C', 290, 18);
    ctx.fillStyle = '#22c55e';
    ctx.fillText('D-TO  +10C', 348, 18);

    // 4 Boeing 787 Grey-Wedge Dial Gauges (N1 x2 + EGT x2)
    drawB787WedgeGauge(ctx, 294, 72, 32, state.eng1N1, 105, '102', state.eng1Running);
    drawB787WedgeGauge(ctx, 368, 72, 32, state.eng2N1, 105, '102', state.eng2Running);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N1', 332, 118);

    drawB787WedgeGauge(ctx, 294, 162, 32, state.eng1Egt, 950, null, state.eng1Running);
    drawB787WedgeGauge(ctx, 368, 162, 32, state.eng2Egt, 950, null, state.eng2Running);
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('EGT', 332, 208);

    // Fuel Flow, Total FOB, APU & Bleed Duct PSI under EGT dials
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`FF ${Math.round(state.fuelFlowKgH)} KG/H`, 264, 236);
    ctx.fillText(`FOB ${(state.fuelKg / 1000).toFixed(1)} T`, 264, 252);

    ctx.strokeStyle = '#1e293b';
    ctx.beginPath();
    ctx.moveTo(264, 266);
    ctx.lineTo(398, 266);
    ctx.stroke();

    ctx.fillStyle = state.eng1StarterOn || state.eng1N2 > 1 ? '#38bdf8' : '#64748b';
    ctx.fillText(`N2  ${state.eng1N2.toFixed(0)}% / ${state.eng2N2.toFixed(0)}%`, 264, 282);
    ctx.fillStyle = state.apuAvail ? '#22c55e' : state.apuStartSwitch ? '#f59e0b' : '#64748b';
    ctx.fillText(`APU ${Math.round(state.apuN1)}% ${state.apuAvail ? 'AVAIL' : state.apuStartSwitch ? 'STRT' : 'OFF'}`, 264, 298);
    ctx.fillStyle = state.ductPressurePsi >= 24 ? '#22c55e' : state.ductPressurePsi > 0 ? '#f59e0b' : '#64748b';
    ctx.fillText(`BLEED ${Math.round(state.ductPressurePsi)} PSI`, 264, 314);

    // Right Caution / Memo List (like Image 2)
    ctx.textAlign = 'left';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    if (state.stallWarning) {
      ctx.fillStyle = '#ef4444';
      ctx.fillText('STALL WARNING', 410, 42);
    } else if (state.overspeedWarning) {
      ctx.fillStyle = '#ef4444';
      ctx.fillText('OVERSPEED', 410, 42);
    } else if (!state.eng1Running || !state.eng2Running) {
      ctx.fillStyle = '#eab308';
      ctx.fillText(
        !state.eng1Running && !state.eng2Running ? 'ENG SHUTDOWN' : !state.eng1Running ? 'ENG 1 OFF' : 'ENG 2 OFF',
        408,
        36,
      );
    } else {
      ctx.fillStyle = '#eab308';
      ctx.fillText('LANDING ALT', 416, 36);
    }

    const b787Memos: string[] = [];
    if (state.eng1StarterOn || state.eng2StarterOn) {
      b787Memos.push(`START VLV ${state.eng1StarterOn ? '1' : ''}${state.eng2StarterOn ? '2' : ''}`);
    }
    if (state.apuAvail) b787Memos.push('APU RUNNING');
    if (!state.packsOn) b787Memos.push('PACKS L+R OFF');
    if (state.parkingBrake) b787Memos.push('PARK BRAKE SET');
    if (state.spoilersArmed) b787Memos.push('SPLRS ARMED');
    if (state.reverseThrust) b787Memos.push('REV THRUST');
    if (state.landingLights) b787Memos.push('LDG LIGHTS ON');
    if (b787Memos.length === 0) b787Memos.push('RECIRC FANS ON');
    ctx.fillStyle = '#ffffff';
    b787Memos.slice(0, 3).forEach((m, idx) => {
      ctx.fillText(m, 408, 108 + idx * 14);
    });
    ctx.fillStyle = '#38bdf8';
    ctx.fillText('STATUS', 428, 158);

    // Green Boxed GEAR DOWN Indicator (matching Image 2)
    const gearBoxColor = state.gearPosition > 0.96 ? '#22c55e' : state.gearPosition < 0.04 ? '#94a3b8' : '#ef4444';
    const gearLabel = state.gearPosition > 0.96 ? 'DOWN' : state.gearPosition < 0.04 ? 'UP' : 'TRANS';
    ctx.strokeStyle = gearBoxColor;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(422, 178, 54, 20);
    ctx.fillStyle = gearBoxColor;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(gearLabel, 449, 193);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.fillText('GEAR', 449, 212);

    // Vertical FLAPS Bar Indicator + Green Position Text (matching Image 2)
    const flapsLabels = ['UP', '1', '5', '15', '30'];
    const barX = 442;
    const barY = 230;
    const barW = 14;
    const barH = 74;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX, barY, barW, barH);
    const flRatio = THREE.MathUtils.clamp(state.flapsActual, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(barX + 1, barY + 1, barW - 2, Math.max(4, barH * flRatio - 2));
    const ptrY = barY + Math.max(6, barH * flRatio);
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(barX - 4, ptrY);
    ctx.lineTo(barX + barW + 6, ptrY);
    ctx.stroke();

    ctx.fillStyle = '#22c55e';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(flapsLabels[state.flapsDetent] || 'UP', barX + barW + 10, ptrY + 5);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    'FLAPS'.split('').forEach((ch, idx) => {
      ctx.fillText(ch, barX - 10, barY + 14 + idx * 12);
    });

    return;
  }

  if (!isBoeing) {
    renderUpperEcamEngine(ctx, state, aircraft, weather);
    return;
  }

  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, W, H);

  // Header
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(10, 10, W - 20, 32);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(
    isBoeing ? `${aircraft.id} EICAS · PRIMARY` : `${aircraft.id} ENGINE & SYSTEMS`,
    20,
    31,
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  const fobDisplay =
    state.fuelKg >= 10000
      ? `FOB ${(state.fuelKg / 1000).toFixed(1)} T`
      : `FOB ${Math.round(state.fuelKg)} KG`;
  ctx.fillText(fobDisplay, W - 20, 31);

  // N1 & EGT Gauges
  drawEngineDial(ctx, 136, 130, 'ENG 1 N1', state.eng1N1, 105, '%', state.eng1Running, 99);
  drawEngineDial(ctx, 376, 130, 'ENG 2 N1', state.eng2N1, 105, '%', state.eng2Running, 99);
  drawEngineDial(ctx, 136, 265, 'ENG 1 EGT', state.eng1Egt, 950, '°', state.eng1Running, 880);
  drawEngineDial(ctx, 376, 265, 'ENG 2 EGT', state.eng2Egt, 950, '°', state.eng2Running, 880);

  // Center N2 %, Fuel Flow & Thrust
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('N2 %', 256, 120);
  ctx.fillStyle = state.eng1StarterOn || state.eng2StarterOn ? '#38bdf8' : '#22c55e';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText(`${Math.round(state.eng1N2)} / ${Math.round(state.eng2N2)}`, 256, 140);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText('FF KG/H', 256, 185);
  ctx.fillStyle = '#22c55e';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText(String(Math.round(state.fuelFlowKgH)), 256, 206);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText('BLEED PSI', 256, 240);
  ctx.fillStyle = state.ductPressurePsi >= 24 ? '#22c55e' : state.ductPressurePsi > 0 ? '#f59e0b' : '#64748b';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText(`${Math.round(state.ductPressurePsi)} PSI`, 256, 260);

  // Divider
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16, 336);
  ctx.lineTo(W - 16, 336);
  ctx.stroke();

  // Flaps, Gear, Spoilers, Brakes Memo
  const flapsLabels = isBoeing ? ['UP', '1', '5', '15', '30'] : ['0', '1', '2', '3', 'FULL'];
  ctx.textAlign = 'left';
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('FLAPS', 20, 366);
  ctx.fillStyle = '#22c55e';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText(flapsLabels[state.flapsDetent] || '0', 84, 366);

  // Flaps bar
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(145, 353, 120, 14);
  ctx.fillStyle = '#22c55e';
  ctx.fillRect(145, 353, 120 * state.flapsActual, 14);

  // Gear Triangles
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "JetBrains Mono", monospace';
  ctx.fillText('LDG GEAR', 20, 404);
  const gearColor = state.gearPosition > 0.96 ? '#22c55e' : state.gearPosition < 0.04 ? '#475569' : '#ef4444';
  for (const gx of [125, 165, 205]) {
    ctx.fillStyle = gearColor;
    ctx.beginPath();
    ctx.moveTo(gx, 408);
    ctx.lineTo(gx - 10, 390);
    ctx.lineTo(gx + 10, 390);
    ctx.closePath();
    ctx.fill();
  }

  // Right Memo Column (Warnings & States synced with ECAM Control Panel CLR/RCL/EMER CANC/T.O CONFIG)
  ctx.textAlign = 'left';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  const rawWarnings = collectEcamWarnings(state).filter(
    (item) => !state.ecamClearedMsgs.includes(item.id),
  );
  const memos: Array<{ text: string; color: string }> = rawWarnings.map((w) => ({
    text: w.text,
    color: w.color,
  }));
  if (state.ecamEmerCancel) {
    memos.unshift({ text: 'EMER CANCEL ACTIVE', color: '#fb7185' });
  }
  if (state.fms && state.fms.extraFuelKg < 0) {
    memos.push({ text: 'FUEL RSV LOW', color: '#f59e0b' });
  }
  if (state.spoilersArmed) memos.push({ text: 'GND SPLRS ARMED', color: '#38bdf8' });
  if (memos.length === 0) memos.push({ text: 'ALL SYSTEMS NORM', color: '#22c55e' });

  memos.slice(0, 5).forEach((m, i) => {
    ctx.fillStyle = m.color;
    ctx.fillText(m.text, 286, 366 + i * 24);
  });

  // Footer aero & APU summary
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(10, H - 36, W - 20, 26);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "JetBrains Mono", monospace';
  ctx.fillText(
    `APU ${Math.round(state.apuN1)}% (${Math.round(state.apuEgt)}°C)  ·  PUMPS ${state.fuelPumpsOn ? 'ON' : 'OFF'}  ·  X-BLD ${state.crossBleedOpen ? 'OPEN' : 'SHUT'}`,
    20,
    H - 18,
  );

  // Upper ECAM Brightness Dimming
  const upperBrt = THREE.MathUtils.clamp(state.ecamUpperBrightness, 0, 1);
  if (upperBrt < 0.99) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - upperBrt).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function isB787Check(aircraft: AircraftSpec): boolean {
  return aircraft.id === AircraftId.B787;
}

export function renderFcuGlareshield(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
): void {
  const W = 512;
  const H = 64;
  ctx.fillStyle = '#05080f';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, W - 4, H - 4);

  if (!state.batteryOn || !state.avionicsOn) {
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('---  FCU / MCP STANDBY  ---', W / 2, 38);
    return;
  }

  const isBoeing = aircraft.manufacturer === 'Boeing';
  const digitColor = isBoeing ? '#e2e8f0' : '#f59e0b';
  const labelColor = isBoeing ? '#94a3b8' : '#cbd5e1';

  const drawSlot = (x: number, label: string, val: string, accent?: string) => {
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(x, 6, 118, 52);
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.strokeRect(x, 6, 118, 52);

    ctx.fillStyle = labelColor;
    ctx.font = '600 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, 20);

    ctx.fillStyle = accent ?? digitColor;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(val, x + 110, 48);
  };

  const spdStr =
    state.apSpeedMode === 'MACH'
      ? `.${Math.round(state.targetMach * 100)}`
      : String(Math.round(state.targetSpeedKts)).padStart(3, '0');
  const hdgStr = state.apLnav
    ? 'LNAV'
    : `${String(Math.round(state.targetHeadingDeg) % 360).padStart(3, '0')}°`;
  const altStr = String(Math.round(state.targetAltitudeFt)).padStart(5, '0');
  const vsStr = state.apAltHold
    ? 'ALT HLD'
    : `${state.targetVsFpm >= 0 ? '+' : ''}${Math.round(state.targetVsFpm)}`;

  drawSlot(8, state.apSpeedMode === 'MACH' ? 'MACH' : 'IAS / SPD', spdStr);
  drawSlot(134, state.apLnav ? 'LAT · NAV' : 'HDG SEL', hdgStr, state.apLnav ? '#22c55e' : digitColor);
  drawSlot(260, 'ALTITUDE', altStr);
  drawSlot(386, 'VERT SPD', vsStr, state.apMaster ? '#38bdf8' : digitColor);
}

export function renderMcduMiniScreen(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
): void {
  const W = 512;
  const H = 512;
  ctx.fillStyle = '#030806';
  ctx.fillRect(0, 0, W, H);

  if (!state.batteryOn || !state.avionicsOn) {
    ctx.fillStyle = '#1e293b';
    ctx.font = '600 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(aircraft.id === AircraftId.B787 ? 'MFD / CDU INOP' : 'FMS INOP', W / 2, H / 2);
    return;
  }

  const isBoeing = aircraft.manufacturer === 'Boeing';
  const isB787 = aircraft.id === AircraftId.B787;
  const fms = state.fms;

  if (isB787) {
    // Boeing 787 5th Lower Sloped MFD (Split Dual-Window: Left = FMS/COMM/Legs, Right = EICAS/Fuel/Hyd Synoptic)
    ctx.fillStyle = '#070c14';
    ctx.fillRect(0, 0, W, H);

    // Top Header Tabs across the 5th MFD
    const tabs = ['COMM', 'NAV', 'SYS', 'CDU', 'CHKL'];
    tabs.forEach((tab, idx) => {
      const tx = 10 + idx * 99;
      ctx.fillStyle = idx === 3 ? '#1e293b' : '#0f172a';
      ctx.fillRect(tx, 8, 92, 34);
      ctx.strokeStyle = idx === 3 ? '#38bdf8' : '#334155';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, 8, 92, 34);
      ctx.fillStyle = idx === 3 ? '#38bdf8' : '#94a3b8';
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(tab, tx + 46, 30);
    });

    // Vertical split divider
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 50);
    ctx.lineTo(256, H - 12);
    ctx.stroke();

    // Left Half: B787 ACT RTE / LEGS
    ctx.textAlign = 'left';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = '#34d399';
    ctx.fillText(`ACT RTE 1 · ${fms.flightNumber}`, 16, 76);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.fillText(`${fms.departureIcao} → ${fms.arrivalIcao}`, 16, 104);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(`CRZ FL${Math.round(fms.cruiseAltFt / 100)}  CI ${fms.costIndex}`, 16, 128);

    const wpts = fms.waypoints;
    for (let i = 0; i < 4; i++) {
      const wpIdx = state.activeWaypointIndex + i;
      const yPos = 166 + i * 38;
      if (wpIdx < wpts.length) {
        const wp = wpts[wpIdx];
        const legDist = haversineDistanceNm(state.lat, state.lon, wp.lat, wp.lon);
        ctx.fillStyle = i === 0 ? '#e879f9' : '#22c55e';
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.fillText(i === 0 ? `▶ ${wp.ident}` : `  ${wp.ident}`, 16, yPos);
        ctx.textAlign = 'right';
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${legDist.toFixed(0)}NM  ${Math.round(wp.altFt / 100)}`, 242, yPos);
      }
    }

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(14, 336, 228, 114);
    ctx.strokeStyle = '#1e3a2f';
    ctx.strokeRect(14, 336, 228, 114);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.fillText(`V1 ${fms.v1Kts}   VR ${fms.vrKts}   V2 ${fms.v2Kts}`, 24, 366);
    ctx.fillStyle = fms.extraFuelKg < 0 ? '#f59e0b' : '#22c55e';
    ctx.fillText(`EFOB ${(fms.estimatedLandingFuelKg / 1000).toFixed(1)} T`, 24, 398);
    ctx.fillStyle = fms.execPending ? '#f59e0b' : '#38bdf8';
    ctx.fillText(fms.execPending ? 'EXEC* PENDING' : 'OPEN FMS / CDU (M)', 24, 432);

    // Right Half: B787 Secondary SYS / FUEL / HYD / CABIN
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText('B787 SYSTEMS / STAT', 272, 76);

    // Fuel tanks graphic
    ctx.strokeStyle = '#475569';
    ctx.strokeRect(274, 96, 222, 92);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(274, 96, 222, 92);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText('TOTAL FUEL', 286, 122);
    ctx.fillStyle = '#22c55e';
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.fillText(`${(state.fuelKg / 1000).toFixed(1)} T`, 286, 152);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(`FF ${Math.round(state.fuelFlowKgH)} KG/H`, 286, 174);

    // Hydraulic & Elec bars
    const rows = [
      {
        label: 'ELEC GEN L/R',
        val:
          state.eng1Running || state.eng2Running
            ? 'ON / 115V'
            : state.apuGenOn
              ? 'APU GEN 115V'
              : 'BATT ONLY',
        ok: state.eng1Running || state.eng2Running || state.apuGenOn,
      },
      {
        label: 'PNEU BLEED PSI',
        val: `${Math.round(state.ductPressurePsi)} PSI · ${state.packsOn ? 'PACKS ON' : 'PACKS OFF'}`,
        ok: state.ductPressurePsi >= 24,
      },
      { label: 'HYD L / C / R', val: '3000 PSI', ok: true },
      { label: 'CABIN ALT', val: `${Math.round(Math.min(7800, state.altitudeFt * 0.18))} FT`, ok: true },
      { label: 'BRAKES TEMP', val: state.parkingBrake ? 'PARK SET' : 'NORM 0.4', ok: true },
      { label: 'HUD SYMBOLOGY', val: 'COLLIMATED', ok: true },
    ];
    rows.forEach((r, idx) => {
      const ry = 222 + idx * 46;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(r.label, 274, ry);
      ctx.fillStyle = r.ok ? '#22c55e' : '#f59e0b';
      ctx.textAlign = 'right';
      ctx.fillText(r.val, 496, ry);
      ctx.strokeStyle = '#1e293b';
      ctx.beginPath();
      ctx.moveTo(274, ry + 12);
      ctx.lineTo(496, ry + 12);
      ctx.stroke();
    });

    ctx.fillStyle = '#38bdf8';
    ctx.textAlign = 'center';
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText('CLICK SCREEN TO EDIT FMS', 256, H - 20);
    return;
  }

  // Standard 512x512 Airbus/B737 MCDU Mini Screen
  ctx.fillStyle = '#0a1914';
  ctx.fillRect(12, 12, W - 24, 56);

  ctx.textAlign = 'left';
  ctx.font = '700 24px "JetBrains Mono", monospace';
  ctx.fillStyle = isBoeing ? '#34d399' : '#e2e8f0';
  ctx.fillText(isBoeing ? `${aircraft.id} FMC ACT` : 'F-PLN ACT', 26, 48);

  ctx.textAlign = 'right';
  ctx.fillStyle = fms.execPending ? '#f59e0b' : '#38bdf8';
  ctx.fillText(fms.flightNumber, W - 26, 48);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#38bdf8';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText(`${fms.departureIcao} → ${fms.arrivalIcao}   FL${Math.round(fms.cruiseAltFt / 100)}`, 26, 112);

  const wpts = fms.waypoints;
  for (let i = 0; i < 3; i++) {
    const wpIdx = state.activeWaypointIndex + i;
    const yPos = 172 + i * 62;
    if (wpIdx < wpts.length) {
      const wp = wpts[wpIdx];
      const legDist = haversineDistanceNm(state.lat, state.lon, wp.lat, wp.lon);
      ctx.fillStyle = i === 0 ? '#e879f9' : '#22c55e';
      ctx.font = '700 24px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(i === 0 ? `▶ ${wp.ident}` : `  ${wp.ident}`, 26, yPos);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${legDist.toFixed(0)}NM  FL${Math.round(wp.altFt / 100)}`, W - 26, yPos);
    }
  }

  ctx.strokeStyle = '#1e3a2f';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(22, 358);
  ctx.lineTo(W - 22, 358);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(`V1 ${fms.v1Kts} · VR ${fms.vrKts} · V2 ${fms.v2Kts}`, 26, 404);

  ctx.fillStyle = fms.extraFuelKg < 0 ? '#f59e0b' : '#22c55e';
  ctx.fillText(`EFOB ${(fms.estimatedLandingFuelKg / 1000).toFixed(1)}T`, 26, 448);

  ctx.textAlign = 'right';
  ctx.fillStyle = fms.execPending ? '#f59e0b' : '#38bdf8';
  ctx.fillText(fms.execPending ? 'EXEC*' : 'CLK TO OPEN', W - 26, 486);
}

export function renderEfbChart(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
  depAirport: Airport,
  arrAirport: Airport,
): void {
  const W = 256;
  const H = 256;
  if (!state.batteryOn || !state.avionicsOn) {
    ctx.fillStyle = '#070a0f';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, W - 8, H - 8);
    ctx.fillStyle = '#475569';
    ctx.font = '600 14px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('EFB OFF', W / 2, H / 2);
    return;
  }

  // Light parchment/chart white paper style just like the B787 Jeppesen airport diagram in the photo!
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, W, H);

  // Header strip
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, W, 32);
  const focusIsArr = state.distanceToDestNm < 40;
  const focusAp = resolveAirportWithRunway(
    focusIsArr
      ? (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport
      : (state.fms?.departureIcao && AIRPORT_MAP[state.fms.departureIcao]) || depAirport,
    focusIsArr ? state.fms?.arrivalRunway : state.fms?.departureRunway,
  );
  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${focusAp.icao} · APT CHART`, 10, 20);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText(`RWY ${focusAp.runwayName}`, W - 10, 20);

  // Chart Grid & Apron Blocks
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 1;
  for (let gx = 32; gx < W; gx += 32) {
    ctx.beginPath();
    ctx.moveTo(gx, 32);
    ctx.lineTo(gx, H - 24);
    ctx.stroke();
  }
  for (let gy = 64; gy < H - 24; gy += 32) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Terminal / Apron polygons
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(36, 72, 46, 36);
  ctx.fillRect(156, 140, 54, 42);

  // Taxiways
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(46, 128);
  ctx.lineTo(210, 128);
  ctx.moveTo(76, 98);
  ctx.lineTo(76, 178);
  ctx.moveTo(182, 112);
  ctx.lineTo(182, 160);
  ctx.stroke();

  // Render all physical airport runways scaled cleanly to fit 168px viewport span
  const strips = getPhysicalRunwayStrips(focusAp);
  let maxExtentM = 2000;
  for (const strip of strips) {
    const ext = Math.hypot(strip.offsetEastM, strip.offsetNorthM) + strip.primary.lengthM * 0.5;
    if (ext > maxExtentM) maxExtentM = ext;
  }
  const pxPerMeter = 84 / maxExtentM;

  for (const strip of strips) {
    const isActive =
      strip.primary.id === focusAp.runwayName || strip.reciprocal?.id === focusAp.runwayName;
    const lenPx = Math.max(46, strip.primary.lengthM * pxPerMeter);
    const widthPx = Math.max(7, Math.min(18, strip.widthM * pxPerMeter * 3.5));
    const cxRwy = 128 + strip.offsetEastM * pxPerMeter;
    const cyRwy = 134 - strip.offsetNorthM * pxPerMeter;

    ctx.save();
    ctx.translate(cxRwy, cyRwy);
    ctx.rotate((strip.primary.headingDeg * Math.PI) / 180);
    ctx.fillStyle = isActive ? '#0f172a' : '#475569';
    ctx.fillRect(-widthPx * 0.5, -lenPx * 0.5, widthPx, lenPx);
    if (isActive) {
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-widthPx * 0.5, -lenPx * 0.5, widthPx, lenPx);
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = isActive ? 1.5 : 1;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, -lenPx * 0.45);
    ctx.lineTo(0, lenPx * 0.45);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Ownship magenta triangle
  ctx.save();
  ctx.translate(128, 150);
  ctx.rotate(state.heading);
  ctx.fillStyle = '#d946ef';
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(7, 8);
  ctx.lineTo(-7, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Footer Telemetry
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, H - 26, W, 26);
  ctx.fillStyle = '#38bdf8';
  ctx.font = '600 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(`${aircraft.id} · ELEV ${focusAp.elevationFt}FT`, 8, H - 9);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#22c55e';
  ctx.fillText(`GS ${Math.round(state.groundSpeedKts)}KT`, W - 8, H - 9);
}

export function renderOverheadPanelMap(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft?: AircraftSpec,
): void {
  const W = 512;
  const H = 512;
  const isAirbus = aircraft?.manufacturer === 'Airbus';
  ctx.fillStyle = isAirbus ? '#2b3644' : '#232931';
  ctx.fillRect(0, 0, W, H);

  const pwr = state.batteryOn;

  const drawSection = (x: number, y: number, w: number, h: number, title: string) => {
    ctx.fillStyle = isAirbus ? '#222b36' : '#1b2028';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, y, w, h);

    ctx.fillStyle = isAirbus ? '#2b3644' : '#232931';
    const titleW = Math.min(w - 14, title.length * 7.8 + 14);
    ctx.fillRect(x + w / 2 - titleW / 2, y - 8, titleW, 15);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + 3);
  };

  const drawSwitchSlot = (
    cx: number,
    cy: number,
    label: string,
    statusText: string,
    statusColor: string,
    active = true,
  ) => {
    // Silkscreen title strictly above 3D pushbutton footprint
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy - 26);

    // Subtle socket frame behind the 3D switch
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 18, cy - 15, 36, 30);

    // Illuminated annunciator bar below switch
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 26, cy + 20, 52, 16);
    ctx.strokeStyle = pwr && active ? statusColor : '#334155';
    ctx.strokeRect(cx - 26, cy + 20, 52, 16);
    ctx.fillStyle = pwr ? statusColor : '#475569';
    ctx.font = '700 9px "JetBrains Mono", monospace';
    ctx.fillText(pwr ? statusText : 'NO PWR', cx, cy + 31);
  };

  // --- ROW 1 (cy: 16..148): ELEC | APU | FUEL ---
  drawSection(12, 16, 154, 132, 'ELEC POWER');
  drawSwitchSlot(54, 84, 'BAT', state.batteryOn ? 'ON' : 'OFF', state.batteryOn ? '#38bdf8' : '#f59e0b');
  drawSwitchSlot(
    124,
    84,
    'EXT / BUS',
    state.avionicsOn ? 'ON' : 'OFF',
    state.avionicsOn ? '#38bdf8' : '#94a3b8',
  );

  drawSection(174, 16, 166, 132, 'APU CONTROL');
  drawSwitchSlot(
    218,
    84,
    'MASTER',
    state.apuMasterOn ? 'ON' : 'OFF',
    state.apuMasterOn ? '#38bdf8' : '#94a3b8',
  );
  drawSwitchSlot(
    296,
    84,
    'START',
    state.apuAvail ? 'AVAIL' : state.apuStartSwitch ? 'ON' : 'OFF',
    state.apuAvail ? '#22c55e' : state.apuStartSwitch ? '#f59e0b' : '#94a3b8',
  );
  ctx.textAlign = 'center';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillStyle = pwr ? (state.apuAvail ? '#22c55e' : state.apuN1 > 1 ? '#f59e0b' : '#94a3b8') : '#475569';
  ctx.fillText(`N1 ${Math.round(state.apuN1)}%  ·  EGT ${Math.round(state.apuEgt)}°`, 257, 138);

  drawSection(348, 16, 152, 132, 'FUEL PUMPS');
  drawSwitchSlot(
    424,
    84,
    'L / C / R PUMPS',
    state.fuelPumpsOn ? 'ON' : 'OFF',
    state.fuelPumpsOn ? '#22c55e' : '#f59e0b',
  );
  ctx.textAlign = 'center';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillStyle = pwr ? '#38bdf8' : '#475569';
  ctx.fillText(`FOB ${(state.fuelKg / 1000).toFixed(1)} T`, 424, 138);

  // --- ROW 2 (cy: 162..338): BLEED / AIR COND | ENG START ---
  drawSection(12, 162, 240, 176, 'AIR / BLEED PNEU');
  ctx.fillStyle = '#090d16';
  ctx.fillRect(24, 180, 216, 24);
  ctx.strokeStyle = pwr && state.ductPressurePsi >= 24 ? '#22c55e' : '#475569';
  ctx.strokeRect(24, 180, 216, 24);
  ctx.fillStyle = pwr
    ? state.ductPressurePsi >= 24
      ? '#22c55e'
      : state.ductPressurePsi > 0
        ? '#f59e0b'
        : '#94a3b8'
    : '#475569';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(
    `DUCT ${Math.round(state.ductPressurePsi)} PSI  ${state.ductPressurePsi >= 24 ? '(START OK)' : '(NEED ≥24)'}`,
    132,
    196,
  );

  drawSwitchSlot(
    56,
    266,
    'APU BLD',
    state.apuBleedOn ? (state.apuAvail ? 'OPEN' : 'WAIT') : 'SHUT',
    state.apuBleedOn ? (state.apuAvail ? '#22c55e' : '#f59e0b') : '#94a3b8',
  );
  drawSwitchSlot(
    132,
    266,
    'X-BLEED',
    state.crossBleedOpen ? 'OPEN' : 'SHUT',
    state.crossBleedOpen ? '#38bdf8' : '#94a3b8',
  );
  drawSwitchSlot(
    208,
    266,
    'PACKS',
    state.packsOn ? 'ON' : 'OFF',
    state.packsOn ? '#22c55e' : '#f59e0b',
  );

  ctx.textAlign = 'center';
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.fillStyle = !state.packsOn ? '#22c55e' : '#f59e0b';
  ctx.fillText(
    !state.packsOn ? 'PACKS OFF FOR ENGINE START' : 'TURN PACKS OFF TO BOOST BLEED PSI',
    132,
    326,
  );

  drawSection(260, 162, 240, 176, 'ENGINES / STARTER');
  ctx.fillStyle = '#090d16';
  ctx.fillRect(272, 180, 216, 24);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(272, 180, 216, 24);
  ctx.fillStyle = pwr ? '#e2e8f0' : '#475569';
  ctx.font = '700 11px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`N2: ${Math.round(state.eng1N2)}%  |  N2: ${Math.round(state.eng2N2)}%`, 380, 196);

  drawSwitchSlot(
    324,
    266,
    'ENG 1 STRT',
    state.eng1Running ? 'RUN' : state.eng1StarterOn ? 'CRANK' : 'NORM',
    state.eng1Running ? '#22c55e' : state.eng1StarterOn ? '#38bdf8' : '#94a3b8',
  );
  drawSwitchSlot(
    436,
    266,
    'ENG 2 STRT',
    state.eng2Running ? 'RUN' : state.eng2StarterOn ? 'CRANK' : 'NORM',
    state.eng2Running ? '#22c55e' : state.eng2StarterOn ? '#38bdf8' : '#94a3b8',
  );
  ctx.textAlign = 'center';
  ctx.font = '600 9px "JetBrains Mono", monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('PEDESTAL FUEL ON AT N2 ≥ 18%', 380, 326);

  // --- ROW 3 (cy: 352..498): CHECKLIST SUMMARY | EXTERIOR LIGHTS ---
  drawSection(12, 352, 224, 144, 'START SEQUENCE');
  const checks = [
    { ok: state.batteryOn && state.avionicsOn && state.fuelPumpsOn, txt: '1. BAT + BUS + FUEL PUMPS' },
    { ok: state.apuAvail, txt: `2. APU MSTR + START (${Math.round(state.apuN1)}%)` },
    { ok: state.apuBleedOn && state.crossBleedOpen && !state.packsOn, txt: '3. APU BLD + X-BLD + PACK OFF' },
    { ok: state.eng1Running && state.eng2Running, txt: '4. STRT ENG (≥18%) -> FUEL' },
  ];
  ctx.textAlign = 'left';
  ctx.font = '700 10px "JetBrains Mono", monospace';
  checks.forEach((c, idx) => {
    ctx.fillStyle = c.ok ? '#22c55e' : '#94a3b8';
    ctx.fillText(`${c.ok ? '[✓]' : '[ ]'} ${c.txt}`, 22, 392 + idx * 24);
  });

  drawSection(244, 352, 256, 144, 'EXTERIOR LIGHTS');
  drawSwitchSlot(
    292,
    422,
    'LANDING',
    state.landingLights ? 'ON' : 'OFF',
    state.landingLights ? '#fef08a' : '#94a3b8',
  );
  drawSwitchSlot(
    372,
    422,
    'STROBE',
    state.strobeLights ? 'ON' : 'OFF',
    state.strobeLights ? '#fef08a' : '#94a3b8',
  );
  drawSwitchSlot(
    452,
    422,
    'TAXI',
    state.taxiLights ? 'ON' : 'OFF',
    state.taxiLights ? '#fef08a' : '#94a3b8',
  );
}

export function renderTcpPanel(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  arrAirport: Airport,
): void {
  const W = 256;
  const H = 128;
  ctx.fillStyle = '#04080f';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, W - 4, H - 4);

  if (!state.batteryOn || !state.avionicsOn) {
    ctx.fillStyle = '#334155';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('TCP STANDBY', W / 2, H / 2 + 4);
    return;
  }

  const effectiveArr = resolveAirportWithRunway(
    (state.fms?.arrivalIcao && AIRPORT_MAP[state.fms.arrivalIcao]) || arrAirport,
    state.fms?.arrivalRunway,
  );
  const ilsFreq = state.fms?.ilsFreq || effectiveArr.ilsFreq || '110.30';
  const ilsCrs = Math.round(state.fms?.ilsCourseDeg ?? effectiveArr.runwayHeadingDeg);

  ctx.textAlign = 'left';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText('VHF L', 14, 28);
  ctx.fillText('VHF R', 14, 60);
  ctx.fillText('ILS', 14, 92);
  ctx.fillText('XPDR', 14, 116);

  ctx.textAlign = 'right';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillStyle = '#38bdf8';
  ctx.fillText('118.100  121.500', W - 14, 28);
  ctx.fillStyle = '#22c55e';
  ctx.fillText('124.850  132.400', W - 14, 60);
  ctx.fillStyle = '#e879f9';
  ctx.fillText(`${ilsFreq} / ${String(ilsCrs).padStart(3, '0')}°`, W - 14, 92);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillText('2000 TA/RA', W - 14, 116);
}
