import * as THREE from 'three';
import {
  AircraftSpec,
  EcamPageId,
  FlightState,
  WeatherData,
} from '../../types/aviation';

export type ActiveEcamPage = Exclude<EcamPageId, 'AUTO'>;

const ALL_CYCLE_ORDER: ActiveEcamPage[] = [
  'ENG',
  'BLEED',
  'PRESS',
  'ELEC',
  'HYD',
  'FUEL',
  'APU',
  'COND',
  'DOOR',
  'WHEEL',
  'F_CTL',
  'STS',
];

export function resolveActiveEcamPage(state: FlightState): ActiveEcamPage {
  if (state.ecamPage !== 'AUTO') {
    return state.ecamPage;
  }
  if (!state.eng1Running && !state.eng2Running) {
    if (state.eng1StarterOn || state.eng2StarterOn) return 'ENG';
    if (state.apuMasterOn || state.apuStartSwitch || state.apuN1 > 1) return 'APU';
    return 'DOOR';
  }
  if (state.onGround) {
    if (state.throttle > 0.65) return 'ENG';
    if (state.groundSpeedKts > 2) return 'WHEEL';
    return 'ENG';
  }
  if (state.gearDown && state.altitudeFt < 6000) return 'WHEEL';
  if (state.altitudeFt >= 9500) return 'CRUISE';
  return 'F_CTL';
}

export function triggerEcamButton(
  state: FlightState,
  button:
    | 'TO_CONFIG'
    | 'EMER_CANC'
    | 'ENG'
    | 'BLEED'
    | 'PRESS'
    | 'ELEC'
    | 'HYD'
    | 'FUEL'
    | 'APU'
    | 'COND'
    | 'DOOR'
    | 'WHEEL'
    | 'F_CTL'
    | 'CRUISE'
    | 'ALL'
    | 'STS'
    | 'RCL'
    | 'CLR'
    | 'UPPER_BRT'
    | 'LOWER_BRT',
): void {
  if (button === 'TO_CONFIG') {
    state.ecamToConfigTested = true;
    state.ecamToConfigTimerSec = 5.0;
    return;
  }
  if (button === 'EMER_CANC') {
    state.ecamEmerCancel = !state.ecamEmerCancel;
    return;
  }
  if (button === 'ALL') {
    state.ecamAllCycling = !state.ecamAllCycling;
    state.ecamAllTimerSec = 0;
    if (state.ecamAllCycling) {
      const curIdx = ALL_CYCLE_ORDER.indexOf(resolveActiveEcamPage(state));
      state.ecamPage = ALL_CYCLE_ORDER[(curIdx + 1) % ALL_CYCLE_ORDER.length];
    }
    return;
  }
  if (button === 'CLR') {
    state.ecamAllCycling = false;
    const msgs = collectEcamWarnings(state);
    const nextUnclear = msgs.find((m) => !state.ecamClearedMsgs.includes(m.id));
    if (nextUnclear) {
      state.ecamClearedMsgs = [...state.ecamClearedMsgs, nextUnclear.id];
    } else if (state.ecamPage !== 'AUTO') {
      state.ecamPage = 'AUTO';
    }
    return;
  }
  if (button === 'RCL') {
    state.ecamClearedMsgs = [];
    state.ecamEmerCancel = false;
    return;
  }
  if (button === 'UPPER_BRT') {
    state.ecamUpperBrightness =
      state.ecamUpperBrightness > 0.8 ? 0.6 : state.ecamUpperBrightness > 0.45 ? 0.3 : state.ecamUpperBrightness > 0.1 ? 0 : 1.0;
    return;
  }
  if (button === 'LOWER_BRT') {
    state.ecamLowerBrightness =
      state.ecamLowerBrightness > 0.8 ? 0.6 : state.ecamLowerBrightness > 0.45 ? 0.3 : state.ecamLowerBrightness > 0.1 ? 0 : 1.0;
    return;
  }

  state.ecamAllCycling = false;
  state.ecamPage = state.ecamPage === button ? 'AUTO' : button;
}

export interface EcamWarningItem {
  id: string;
  text: string;
  color: string;
}

export function collectEcamWarnings(state: FlightState): EcamWarningItem[] {
  const items: EcamWarningItem[] = [];
  if (state.stallWarning) {
    items.push({ id: 'STALL', text: 'STALL · MAX THR / NOSE DN', color: '#ef4444' });
  }
  if (state.overspeedWarning) {
    items.push({ id: 'OVSPD', text: 'OVERSPEED · SPD BRK', color: '#ef4444' });
  }
  if (state.ecamToConfigTested) {
    const flpOk = state.flapsDetent >= 1 && state.flapsDetent <= 3;
    const brkOk = !state.parkingBrake;
    const splOk = true;
    const configOk = flpOk && brkOk && splOk;
    items.push({
      id: 'TO_CFG',
      text: configOk ? 'T.O CONFIG ..... NORMAL' : !flpOk ? 'CONFIG FLAPS NOT IN T.O' : 'CONFIG PARK BRK SET',
      color: configOk ? '#22c55e' : '#f59e0b',
    });
  }
  if (state.eng1StarterOn || state.eng2StarterOn) {
    items.push({
      id: 'IGN',
      text: `ENG START ${state.eng1StarterOn ? '1 ' : ''}${state.eng2StarterOn ? '2' : ''}`,
      color: '#38bdf8',
    });
  }
  if (!state.packsOn) {
    items.push({ id: 'PACKS_OFF', text: 'AIR PACK 1+2 OFF', color: '#f59e0b' });
  }
  if (state.apuBleedOn && state.apuAvail) {
    items.push({ id: 'APU_BLD', text: 'APU BLEED ON', color: '#22c55e' });
  }
  if (state.apuAvail) {
    items.push({ id: 'APU_AVAIL', text: 'APU AVAIL', color: '#22c55e' });
  }
  if (!state.fuelPumpsOn) {
    items.push({ id: 'FUEL_PUMPS', text: 'FUEL PUMPS OFF', color: '#f59e0b' });
  }
  if (state.parkingBrake) {
    items.push({ id: 'PARK_BRK', text: 'PARK BRK ON', color: '#22c55e' });
  }
  if (state.spoilersDetent > 0.05) {
    items.push({ id: 'SPD_BRK', text: 'SPEED BRK EXTENDED', color: '#f59e0b' });
  }
  if (state.reverseThrust) {
    items.push({ id: 'REV', text: 'ENG REV UNLOCKED', color: '#f59e0b' });
  }
  if (state.landingLights && state.altitudeFt > 12000) {
    items.push({ id: 'LDG_LT', text: 'LDG LT ON', color: '#22c55e' });
  }
  return items;
}

// =========================================================================
// AIRBUS ECAM SYSTEM DISPLAY (LOWER ECAM) — 13 AUTHENTIC SYNOPTIC PAGES
// =========================================================================

const GREEN = '#22e55e';
const CYAN = '#22d3ee';
const AMBER = '#f59e0b';
const RED = '#ef4444';
const WHITE = '#f1f5f9';
const GREY = '#94a3b8';
const BUS_GREY = '#64748b';

function drawUnderlinedTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  x: number,
  y: number,
  align: CanvasTextAlign = 'left',
  font = '700 20px "JetBrains Mono", monospace',
) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.fillStyle = WHITE;
  ctx.fillText(title, x, y);
  const w = ctx.measureText(title).width;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y + 4);
  ctx.lineTo(x0 + w, y + 4);
  ctx.stroke();
  ctx.restore();
}

function drawValveCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  verticalOpen: boolean,
  color = GREEN,
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  if (verticalOpen) {
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy + r);
  } else {
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx + r, cy);
  }
  ctx.stroke();
  ctx.restore();
}

function drawTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT',
  color = GREEN,
  filled = false,
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (dir === 'RIGHT') ctx.rotate(Math.PI / 2);
  else if (dir === 'DOWN') ctx.rotate(Math.PI);
  else if (dir === 'LEFT') ctx.rotate(-Math.PI / 2);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.85, size * 0.75);
  ctx.lineTo(-size * 0.85, size * 0.75);
  ctx.closePath();
  if (filled) {
    ctx.fillStyle = color;
    ctx.fill();
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}

function drawPermanentFooter(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
  weather?: WeatherData,
  showIsa = false,
) {
  const W = 512;
  const H = 512;
  const topY = 446;

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, topY);
  ctx.lineTo(W - 16, topY);
  ctx.moveTo(176, topY);
  ctx.lineTo(176, H - 10);
  ctx.moveTo(336, topY);
  ctx.lineTo(336, H - 10);
  ctx.stroke();

  const satC = Math.round((weather?.temperatureC ?? 12) - (state.altitudeFt / 1000) * 1.98);
  const tatC = Math.round(satC + (state.tasKts * state.tasKts) / 7500);
  const satStr = `${satC >= 0 ? '+' : ''}${satC}`;
  const tatStr = `${tatC >= 0 ? '+' : ''}${tatC}`;
  const isaC = Math.round(satC - (15 - (state.altitudeFt / 1000) * 1.98));

  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = WHITE;
  ctx.fillText('TAT', 36, 470);
  ctx.fillText('SAT', 36, 492);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText(tatStr, 122, 470);
  ctx.fillText(satStr, 122, 492);
  ctx.fillStyle = CYAN;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('°C', 132, 470);
  ctx.fillText('°C', 132, 492);

  if (showIsa) {
    ctx.fillStyle = WHITE;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText('ISA', 36, 509);
    ctx.fillStyle = GREEN;
    ctx.textAlign = 'right';
    ctx.fillText(String(isaC), 122, 509);
    ctx.fillStyle = CYAN;
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('°C', 132, 509);
  }

  // UTC clock (HH H MM)
  const now = new Date();
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  ctx.fillStyle = GREEN;
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(hh, 244, 488);
  ctx.fillStyle = CYAN;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('H', 256, 488);
  ctx.fillStyle = GREEN;
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText(mm, 268, 488);

  // Gross Weight
  const payload = state.fms?.payloadKg ?? Math.round(aircraft.emptyMassKg * 0.24);
  const gwKg = Math.round(aircraft.emptyMassKg + payload + state.fuelKg);
  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('GW', 350, 472);
  ctx.fillStyle = GREEN;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(gwKg), 458, 472);
  ctx.fillStyle = CYAN;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KG', 466, 472);
}

// =========================================================================
// PAGE 1: BLEED
// =========================================================================
function renderBleedPage(ctx: CanvasRenderingContext2D, state: FlightState, weather: WeatherData) {
  drawUnderlinedTitle(ctx, 'BLEED', 24, 34);

  const bleedColor = state.ductPressurePsi >= 18 ? GREEN : AMBER;

  // Top anti-ice manifold
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(116, 78);
  ctx.lineTo(116, 56);
  ctx.lineTo(396, 56);
  ctx.lineTo(396, 78);
  ctx.stroke();

  drawTriangle(ctx, 152, 46, 8, 'UP', GREEN, false);
  drawTriangle(ctx, 256, 46, 8, 'UP', GREEN, false);
  drawTriangle(ctx, 360, 46, 8, 'UP', GREEN, false);

  // RAM AIR
  drawValveCircle(ctx, 256, 94, 14, false, GREEN);
  ctx.strokeStyle = GREEN;
  ctx.beginPath();
  ctx.moveTo(256, 108);
  ctx.lineTo(256, 124);
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RAM', 256, 145);
  ctx.fillText('AIR', 256, 162);

  // Pack condenser boxes (Left & Right)
  const packOutTemp = state.packsOn ? Math.round(10 + Math.max(0, weather.temperatureC * 0.08)) : Math.round(weather.temperatureC);
  const compOutTemp = state.packsOn ? 179 : 24;
  for (const px of [116, 396]) {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px - 38, 134);
    ctx.lineTo(px - 38, 86);
    ctx.lineTo(px, 78);
    ctx.lineTo(px + 38, 86);
    ctx.lineTo(px + 38, 134);
    ctx.moveTo(px - 38, 198);
    ctx.lineTo(px - 38, 136);
    ctx.moveTo(px + 38, 198);
    ctx.lineTo(px + 38, 136);
    ctx.stroke();

    // Two arcs (C-H and LO-HI)
    for (const [ay, lLbl, rLbl] of [
      [134, 'C', 'H'],
      [198, 'LO', 'HI'],
    ] as const) {
      ctx.strokeStyle = WHITE;
      ctx.beginPath();
      ctx.arc(px, ay + 4, 24, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(lLbl, px - 44, ay + 2);
      ctx.textAlign = 'left';
      ctx.fillText(rLbl, px + 44, ay + 2);
    }

    // Readouts inside pack box
    ctx.fillStyle = state.packsOn ? GREEN : AMBER;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(packOutTemp), px + 8, 108);
    ctx.fillText(String(compOutTemp), px + 8, 168);
    ctx.fillStyle = CYAN;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('°C', px + 11, 108);
    ctx.fillText('°C', px + 11, 168);

    // Pack flow line & valve
    ctx.strokeStyle = state.packsOn ? GREEN : AMBER;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(px, 112);
    ctx.lineTo(px, 148);
    ctx.moveTo(px, 174);
    ctx.lineTo(px, 214);
    ctx.moveTo(px, 242);
    ctx.lineTo(px, 294);
    ctx.stroke();

    drawValveCircle(ctx, px, 228, 14, state.packsOn, state.packsOn ? GREEN : AMBER);
  }

  // Crossbleed manifold
  ctx.strokeStyle = bleedColor;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(116, 266);
  ctx.lineTo(286, 266);
  ctx.moveTo(314, 266);
  ctx.lineTo(396, 266);
  ctx.stroke();

  // X-BLEED Valve
  drawValveCircle(ctx, 300, 266, 14, state.crossBleedOpen, state.crossBleedOpen ? GREEN : AMBER);

  // APU Bleed vertical feed
  const apuValveColor = state.apuAvail ? (state.apuBleedOn ? GREEN : WHITE) : GREY;
  ctx.strokeStyle = state.apuAvail && state.apuBleedOn ? GREEN : GREY;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(256, 266);
  ctx.lineTo(256, 306);
  ctx.moveTo(256, 334);
  ctx.lineTo(256, 356);
  ctx.stroke();
  drawValveCircle(ctx, 256, 320, 14, state.apuBleedOn && state.apuAvail, apuValveColor);
  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('APU', 256, 376);

  // Engine 1 & 2 Bleed Boxes, Valves & IP/HP
  const engines = [
    { side: 1, x: 116, hpX: 152, running: state.eng1Running, bleedOn: state.engBleed1On },
    { side: 2, x: 396, hpX: 360, running: state.eng2Running, bleedOn: state.engBleed2On },
  ];
  for (const e of engines) {
    const psi = e.running || (state.apuBleedOn && state.apuAvail && (e.side === 1 || state.crossBleedOpen))
      ? Math.round(state.ductPressurePsi)
      : 0;
    const temp = e.running ? 199 : psi > 0 ? 155 : Math.round(weather.temperatureC);

    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(e.x - 22, 294, 44, 46);
    ctx.fillStyle = psi >= 20 ? GREEN : AMBER;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(psi), e.x, 314);
    ctx.fillText(String(temp), e.x, 334);

    ctx.fillStyle = CYAN;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    if (e.side === 1) {
      ctx.textAlign = 'left';
      ctx.fillText('PSI', e.x + 28, 314);
      ctx.fillText('°C', e.x + 28, 334);
    } else {
      ctx.textAlign = 'right';
      ctx.fillText('PSI', e.x - 28, 314);
      ctx.fillText('°C', e.x - 28, 334);
    }

    const vOpen = e.running && e.bleedOn;
    const vCol = vOpen ? GREEN : AMBER;
    ctx.strokeStyle = vCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(e.x, 340);
    ctx.lineTo(e.x, 354);
    ctx.moveTo(e.x, 382);
    ctx.lineTo(e.x, 412);
    ctx.stroke();
    drawValveCircle(ctx, e.x, 368, 14, vOpen, vCol);

    // HP branch
    drawValveCircle(ctx, e.hpX, 396, 14, false, GREEN);
    ctx.strokeStyle = GREEN;
    ctx.beginPath();
    ctx.moveTo(e.side === 1 ? e.hpX + 14 : e.hpX - 14, 396);
    ctx.lineTo(e.side === 1 ? e.hpX + 26 : e.hpX - 26, 396);
    ctx.lineTo(e.side === 1 ? e.hpX + 26 : e.hpX - 26, 412);
    ctx.stroke();

    ctx.fillStyle = WHITE;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(e.side), e.side === 1 ? e.x - 48 : e.x + 48, 375);
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.fillText('IP', e.x, 430);
    ctx.fillText('HP', e.side === 1 ? e.hpX + 26 : e.hpX - 26, 430);
  }
}

// =========================================================================
// PAGE 2: ELEC
// =========================================================================
function renderElecPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'ELEC', 24, 34);

  const batPowered = state.batteryOn;
  const anyGen = state.eng1Running || state.eng2Running || state.apuAvail || state.avionicsOn;

  const drawBox = (
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    rows: Array<[string, string, string?]>,
    titleColor = WHITE,
  ) => {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = titleColor;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + 18);
    rows.forEach(([val, unit, col], i) => {
      const ry = y + 37 + i * 19;
      ctx.fillStyle = col ?? GREEN;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(val, x + w - 28, ry);
      ctx.fillStyle = CYAN;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(unit, x + w - 24, ry);
    });
  };

  const drawBus = (x: number, y: number, w: number, h: number, label: string, energized: boolean) => {
    ctx.fillStyle = BUS_GREY;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = energized ? GREEN : AMBER;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h - 5);
  };

  // BAT 1 & BAT 2 + DC BAT
  drawBox(
    102,
    30,
    84,
    58,
    'BAT 1',
    [
      [batPowered ? '28' : '0', 'V', batPowered ? GREEN : AMBER],
      [batPowered ? (anyGen ? '2' : '18') : '0', 'A', batPowered ? GREEN : AMBER],
    ],
  );
  drawBox(
    330,
    30,
    84,
    58,
    'BAT 2',
    [
      [batPowered ? '28' : '0', 'V', batPowered ? GREEN : AMBER],
      [batPowered ? (anyGen ? '1' : '16') : '0', 'A', batPowered ? GREEN : AMBER],
    ],
  );
  drawBus(208, 46, 100, 22, 'DC BAT', batPowered);

  ctx.strokeStyle = batPowered ? GREEN : GREY;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(186, 57);
  ctx.lineTo(208, 57);
  ctx.moveTo(308, 57);
  ctx.lineTo(330, 57);
  ctx.moveTo(228, 68);
  ctx.lineTo(228, 128);
  ctx.moveTo(228, 102);
  ctx.lineTo(94, 102);
  ctx.stroke();
  drawTriangle(ctx, 194, 57, 6, 'LEFT', batPowered ? GREEN : GREY, true);

  // DC 1, DC ESS, DC 2
  drawBus(28, 90, 66, 22, 'DC 1', anyGen);
  drawBus(206, 128, 104, 22, 'DC ESS', batPowered || anyGen);
  drawBus(418, 90, 66, 22, 'DC 2', anyGen);

  // TR 1 & TR 2
  drawBox(30, 146, 72, 62, 'TR 1', [
    [anyGen ? '28' : '0', 'V', anyGen ? GREEN : AMBER],
    [anyGen ? '31' : '0', 'A', anyGen ? GREEN : AMBER],
  ]);
  drawBox(410, 146, 72, 62, 'TR 2', [
    [anyGen ? '28' : '0', 'V', anyGen ? GREEN : AMBER],
    [anyGen ? '20' : '0', 'A', anyGen ? GREEN : AMBER],
  ]);

  ctx.strokeStyle = anyGen ? GREEN : GREY;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(66, 112);
  ctx.lineTo(66, 146);
  ctx.moveTo(66, 208);
  ctx.lineTo(66, 244);
  ctx.moveTo(446, 112);
  ctx.lineTo(446, 146);
  ctx.moveTo(446, 208);
  ctx.lineTo(446, 244);
  ctx.stroke();

  // ESS TR & EMER GEN labels
  drawTriangle(ctx, 226, 158, 6, 'UP', WHITE, false);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ESS TR', 226, 180);
  drawTriangle(ctx, 276, 196, 6, 'LEFT', WHITE, false);
  ctx.textAlign = 'left';
  ctx.fillText('EMER GEN', 286, 202);

  // AC 1, AC ESS, AC 2
  drawBus(28, 244, 104, 22, 'AC 1', anyGen);
  drawBus(204, 244, 104, 22, 'AC ESS', anyGen);
  drawBus(380, 244, 104, 22, 'AC 2', anyGen);
  ctx.strokeStyle = anyGen ? GREEN : GREY;
  ctx.beginPath();
  ctx.moveTo(132, 255);
  ctx.lineTo(204, 255);
  ctx.stroke();

  // GEN 1 & GEN 2
  drawBox(
    30,
    304,
    76,
    76,
    'GEN 1',
    state.eng1Running
      ? [
          ['28', '%'],
          ['115', 'V'],
          ['400', 'HZ'],
        ]
      : [['OFF', '', AMBER]],
    state.eng1Running ? WHITE : AMBER,
  );
  drawBox(
    406,
    304,
    76,
    76,
    'GEN 2',
    state.eng2Running
      ? [
          ['25', '%'],
          ['115', 'V'],
          ['400', 'HZ'],
        ]
      : [['OFF', '', AMBER]],
    state.eng2Running ? WHITE : AMBER,
  );

  for (const [gx, running] of [
    [68, state.eng1Running],
    [444, state.eng2Running],
  ] as const) {
    ctx.strokeStyle = running ? GREEN : GREY;
    ctx.beginPath();
    ctx.moveTo(gx, 304);
    ctx.lineTo(gx, 266);
    ctx.stroke();
    if (running) drawTriangle(ctx, gx, 276, 6, 'UP', GREEN, true);
  }

  // APU GEN & EXT PWR
  if (state.apuAvail) {
    drawBox(146, 326, 78, 66, 'APU GEN', [
      ['32', '%'],
      ['115', 'V'],
      ['400', 'HZ'],
    ]);
  } else {
    ctx.fillStyle = WHITE;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('APU GEN', 186, 348);
  }

  if (state.avionicsOn && state.onGround && !state.eng1Running && !state.eng2Running) {
    drawBox(268, 338, 78, 56, 'EXT PWR', [
      ['115', 'V'],
      ['400', 'HZ'],
    ]);
  } else {
    drawBox(268, 338, 78, 56, 'EXT PWR', [
      ['115', 'V'],
      ['400', 'HZ'],
    ]);
  }

  // IDG 1 & IDG 2
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'left';
  ctx.fillText('IDG 1', 42, 412);
  ctx.fillStyle = state.eng1Running ? GREEN : GREY;
  ctx.fillText(state.eng1Running ? '136' : '24', 100, 412);
  ctx.fillStyle = CYAN;
  ctx.fillText('°C', 132, 412);

  ctx.fillStyle = state.eng2Running ? GREEN : GREY;
  ctx.textAlign = 'right';
  ctx.fillText(state.eng2Running ? '136' : '24', 392, 412);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('°C', 396, 412);
  ctx.fillStyle = WHITE;
  ctx.fillText('IDG 2', 424, 412);
}

// =========================================================================
// PAGE 3: HYD
// =========================================================================
function renderHydPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'HYD', 256, 34, 'center');

  const gOk = state.eng1Running || state.avionicsOn;
  const bOk = state.avionicsOn;
  const yOk = state.eng2Running || state.avionicsOn;

  const cols = [
    { name: 'GREEN', x: 108, ok: gOk, num: '1' },
    { name: 'BLUE', x: 256, ok: bOk, num: '' },
    { name: 'YELLOW', x: 404, ok: yOk, num: '2' },
  ];

  // PTU arrows between GREEN and YELLOW
  const ptuCol = gOk && yOk ? GREEN : AMBER;
  ctx.strokeStyle = ptuCol;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(192, 168);
  ctx.lineTo(244, 168);
  ctx.arc(256, 168, 12, Math.PI, 0, true);
  ctx.lineTo(298, 168);
  ctx.stroke();
  drawTriangle(ctx, 184, 168, 8, 'LEFT', ptuCol, false);
  drawTriangle(ctx, 304, 168, 8, 'LEFT', ptuCol, false);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PTU', 328, 173);
  drawTriangle(ctx, 354, 168, 8, 'RIGHT', ptuCol, false);

  // RAT on BLUE, ELEC on YELLOW
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'right';
  ctx.fillText('RAT', 236, 212);
  drawTriangle(ctx, 246, 207, 7, 'RIGHT', WHITE, false);

  drawTriangle(ctx, 414, 212, 7, 'LEFT', WHITE, false);
  ctx.textAlign = 'left';
  ctx.fillText('ELEC', 426, 217);

  ctx.fillStyle = CYAN;
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PSI', 182, 122);
  ctx.fillText('PSI', 330, 122);

  for (const col of cols) {
    const c = col.ok ? GREEN : AMBER;
    drawTriangle(ctx, col.x, 66, 9, 'UP', c, false);
    ctx.fillStyle = WHITE;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(col.name, col.x, 96);
    ctx.fillStyle = c;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(col.ok ? '3000' : '0', col.x, 122);

    ctx.strokeStyle = c;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(col.x, 130);
    ctx.lineTo(col.x, 362);
    ctx.stroke();

    // Pump / Fire Valve boxes
    if (col.name === 'BLUE') {
      ctx.strokeStyle = c;
      ctx.strokeRect(col.x - 13, 276, 26, 26);
      ctx.fillStyle = WHITE;
      ctx.font = '700 15px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText('ELEC', col.x + 22, 274);
    } else {
      ctx.strokeStyle = c;
      ctx.strokeRect(col.x - 13, 236, 26, 26);
      ctx.beginPath();
      ctx.arc(col.x, 316, 13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = WHITE;
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(col.num, col.name === 'GREEN' ? col.x + 42 : col.x - 42, 282);
    }

    // Reservoir vertical tube
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(col.x - 8, 368, 8, 56);
    ctx.strokeStyle = AMBER;
    ctx.strokeRect(col.x + 1, 396, 4, 28);
    ctx.strokeStyle = WHITE;
    ctx.beginPath();
    ctx.moveTo(col.x + 2, 364);
    ctx.lineTo(col.x + 2, 424);
    ctx.stroke();
  }
}

// =========================================================================
// PAGE 4: FUEL
// =========================================================================
function renderFuelPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'FUEL', 24, 34);

  const pumpCol = state.fuelPumpsOn ? GREEN : AMBER;
  const engFeedCol = state.fuelPumpsOn ? GREEN : AMBER;

  // Top Engine 1, F.USED 1+2, Engine 2
  ctx.fillStyle = WHITE;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('1', 150, 42);
  ctx.fillText('2', 362, 42);
  ctx.fillText('F.USED', 256, 36);
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.fillText('1+2', 256, 52);

  const fUsed1 = Math.round(state.flightTimeSec * (state.fuelFlowKgH / 7200));
  const fUsed2 = fUsed1;
  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText(String(fUsed1), 150, 64);
  ctx.fillText(String(fUsed2), 362, 64);
  ctx.fillText(String(fUsed1 + fUsed2), 256, 72);
  ctx.fillStyle = CYAN;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('KG', 256, 90);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(174, 34);
  ctx.lineTo(212, 40);
  ctx.moveTo(338, 34);
  ctx.lineTo(300, 40);
  ctx.stroke();

  // Engine LP valves + X-FEED valve
  drawValveCircle(ctx, 150, 98, 14, state.eng1FuelOpen, state.eng1FuelOpen ? GREEN : AMBER);
  drawValveCircle(ctx, 362, 98, 14, state.eng2FuelOpen, state.eng2FuelOpen ? GREEN : AMBER);
  drawValveCircle(ctx, 256, 138, 15, false, GREEN);

  // Feed lines & APU label
  ctx.strokeStyle = engFeedCol;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(150, 112);
  ctx.lineTo(150, 206);
  ctx.moveTo(132, 206);
  ctx.lineTo(168, 206);
  ctx.moveTo(362, 112);
  ctx.lineTo(362, 206);
  ctx.moveTo(344, 206);
  ctx.lineTo(380, 206);
  ctx.stroke();

  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('APU', 124, 152);
  drawTriangle(ctx, 136, 147, 7, 'LEFT', WHITE, false);

  // Wing & Center Tank Schematic
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(34, 224);
  ctx.lineTo(206, 202);
  ctx.lineTo(306, 202);
  ctx.lineTo(478, 224);
  ctx.lineTo(478, 286);
  ctx.lineTo(34, 286);
  ctx.closePath();
  ctx.moveTo(86, 218);
  ctx.lineTo(86, 286);
  ctx.moveTo(206, 202);
  ctx.lineTo(198, 286);
  ctx.moveTo(306, 202);
  ctx.lineTo(314, 286);
  ctx.moveTo(426, 218);
  ctx.lineTo(426, 286);
  ctx.stroke();

  // 6 Pump Square Boxes (Left x2, Center x2, Right x2)
  const pumpXs = [132, 168, 236, 274, 344, 380];
  for (const px of pumpXs) {
    ctx.strokeStyle = pumpCol;
    ctx.lineWidth = 2;
    ctx.strokeRect(px - 12, 208, 24, 22);
    ctx.beginPath();
    if (state.fuelPumpsOn) {
      ctx.moveTo(px, 212);
      ctx.lineTo(px, 226);
    } else {
      ctx.moveTo(px - 7, 219);
      ctx.lineTo(px + 7, 219);
    }
    ctx.stroke();
  }

  // Fuel tank quantities
  const totalKg = Math.max(0, Math.round(state.fuelKg));
  const outer = Math.min(680, Math.round(totalKg * 0.072));
  const center = Math.max(0, totalKg - 9520);
  const inner = Math.round((totalKg - outer * 2 - center) / 2);

  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(outer), 60, 260);
  ctx.fillText(String(inner), 148, 260);
  ctx.fillText(String(center), 278, 272);
  ctx.fillText(String(inner), 368, 260);
  ctx.fillText(String(outer), 452, 260);

  // Bottom F.FLOW & FOB Box
  const ffKgMin = Math.round(state.fuelFlowKgH / 60);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('F.FLOW', 40, 382);
  ctx.fillText('1+2 :', 52, 400);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText(String(ffKgMin), 182, 400);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('KG/MIN', 190, 400);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(32, 410, 188, 28);
  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('FOB   :', 40, 430);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText(String(totalKg), 182, 430);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('KG', 190, 430);
}

// =========================================================================
// PAGE 5: ENGINE
// =========================================================================
function renderEngPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'ENGINE', 24, 34);

  const fUsed1 = Math.max(4, Math.round(state.flightTimeSec * (state.fuelFlowKgH / 7200) + 4));
  const fUsed2 = Math.max(4, Math.round(state.flightTimeSec * (state.fuelFlowKgH / 7200) + (state.eng2Running ? 9 : 4)));

  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('F.USED', 256, 56);
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('KG', 256, 76);

  ctx.fillStyle = GREEN;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText(String(fUsed1), 174, 60);
  ctx.fillText(String(fUsed2), 338, 60);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(194, 54);
  ctx.lineTo(216, 52);
  ctx.moveTo(296, 52);
  ctx.lineTo(318, 54);
  ctx.stroke();

  // Semicircular dial helper matching Airbus ENGINE page proportions
  const drawSemiDial = (
    cx: number,
    cy: number,
    val: number,
    maxVal: number,
    leftLbl: string,
    rightLbl: string,
    redStart: boolean,
    color: string,
  ) => {
    const r = 40;
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI, 0);
    ctx.stroke();

    // Left, Top, Right inward scale ticks
    ctx.beginPath();
    ctx.moveTo(cx - r, cy);
    ctx.lineTo(cx - r + 5, cy);
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy - r + 6);
    ctx.moveTo(cx + r - 5, cy);
    ctx.lineTo(cx + r, cy);
    ctx.stroke();

    // Red lower-left arc for low oil pressure
    if (redStart) {
      ctx.strokeStyle = RED;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, Math.PI, Math.PI * 1.18);
      ctx.stroke();
    }

    if (leftLbl) {
      ctx.fillStyle = WHITE;
      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(leftLbl, cx - r + 10, cy - 3);
      ctx.textAlign = 'right';
      ctx.fillText(rightLbl, cx + r - 9, cy - 3);
    }

    const ratio = THREE.MathUtils.clamp(val / maxVal, 0, 1);
    const angle = Math.PI + ratio * Math.PI;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * (r + 5), cy + Math.sin(angle) * (r + 5));
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(val)), cx, cy + 20);
  };

  // OIL QT
  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('OIL', 256, 114);
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('QT', 256, 144);
  drawSemiDial(166, 142, state.eng1Running ? 25 : 22, 25, '0', '25', false, GREEN);
  drawSemiDial(346, 142, state.eng2Running ? 25 : 22, 25, '0', '25', false, GREEN);

  // OIL PSI
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PSI', 256, 222);
  const oil1 = state.eng1Running ? 280 : Math.round(state.eng1N2 * 2.5);
  const oil2 = state.eng2Running ? 280 : Math.round(state.eng2N2 * 2.5);
  drawSemiDial(166, 222, oil1, 280, '', '', true, oil1 > 40 ? GREEN : AMBER);
  drawSemiDial(346, 222, oil2, 280, '', '', true, oil2 > 40 ? GREEN : AMBER);

  // OIL °C with connecting indicator lines
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('°C', 256, 266);
  ctx.fillStyle = state.eng1Running ? GREEN : GREY;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillText(state.eng1Running ? '91' : '24', 166, 268);
  ctx.fillStyle = state.eng2Running ? GREEN : GREY;
  ctx.fillText(state.eng2Running ? '107' : '24', 346, 268);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(196, 262);
  ctx.lineTo(222, 260);
  ctx.moveTo(290, 260);
  ctx.lineTo(316, 262);
  ctx.stroke();

  // VIB N1 / N2 with connecting indicator lines
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('VIB N1', 256, 304);
  ctx.fillText('N2', 269, 329);

  ctx.fillStyle = GREEN;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  const vib1 = state.eng1Running ? (1.9 + (state.eng1N1 / 100) * 0.4).toFixed(1) : '0.0';
  const vib2 = state.eng2Running ? (1.9 + (state.eng2N1 / 100) * 0.4).toFixed(1) : '0.0';
  ctx.fillText(vib1, 166, 305);
  ctx.fillText(vib1, 166, 330);
  ctx.fillText(vib2, 346, 305);
  ctx.fillText(vib2, 346, 330);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(196, 299);
  ctx.lineTo(216, 299);
  ctx.moveTo(296, 299);
  ctx.lineTo(316, 299);
  ctx.moveTo(196, 324);
  ctx.lineTo(216, 324);
  ctx.moveTo(296, 324);
  ctx.lineTo(316, 324);
  ctx.stroke();

  // Start valves with lower vertical stem & Nacelle bleed PSI
  drawValveCircle(ctx, 166, 376, 13, state.eng1StarterOn, GREEN);
  drawValveCircle(ctx, 346, 376, 13, state.eng2StarterOn, GREEN);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(166, 389);
  ctx.lineTo(166, 397);
  ctx.moveTo(346, 389);
  ctx.lineTo(346, 397);
  ctx.stroke();

  const p1 = state.eng1Running || state.eng1StarterOn ? Math.max(35, Math.round(state.ductPressurePsi)) : 0;
  const p2 = state.eng2Running || state.eng2StarterOn ? Math.max(35, Math.round(state.ductPressurePsi)) : 0;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.fillStyle = p1 > 0 ? GREEN : AMBER;
  ctx.fillText(String(p1), 166, 421);
  ctx.fillStyle = p2 > 0 ? GREEN : AMBER;
  ctx.fillText(String(p2), 346, 421);
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('PSI', 256, 421);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(196, 415);
  ctx.lineTo(222, 415);
  ctx.moveTo(290, 415);
  ctx.lineTo(316, 415);
  ctx.stroke();
}

// =========================================================================
// PAGE 6: F/CTL
// =========================================================================
function renderFCtlPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'F/CTL', 24, 34);

  const drawHydTag = (x: number, y: number, letters: string[]) => {
    letters.forEach((lt, i) => {
      const bx = x + i * 20;
      ctx.fillStyle = BUS_GREY;
      ctx.fillRect(bx, y, 16, 18);
      ctx.fillStyle = GREEN;
      ctx.font = '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lt, bx + 8, y + 14);
    });
  };

  drawHydTag(228, 36, ['G', 'B', 'Y']);

  // Wing brackets & SPD BRK dashes
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(96, 70);
  ctx.lineTo(96, 62);
  ctx.lineTo(208, 48);
  ctx.lineTo(208, 56);
  ctx.moveTo(304, 56);
  ctx.lineTo(304, 48);
  ctx.lineTo(416, 62);
  ctx.lineTo(416, 70);
  ctx.stroke();

  const spPos = [108, 138, 168, 198, 228, 284, 314, 344, 374, 404];
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  for (const sx of spPos) {
    ctx.beginPath();
    ctx.moveTo(sx - 6, 98);
    ctx.lineTo(sx + 6, 98);
    if (state.spoilersDetent > 0.1) {
      ctx.moveTo(sx, 98);
      ctx.lineTo(sx, 98 - Math.round(14 * state.spoilersDetent));
    }
    ctx.stroke();
  }
  ctx.fillStyle = WHITE;
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SPD BRK', 256, 108);

  // L AIL & R AIL vertical scales
  const drawVertScale = (x: number, y: number, h: number, val: number, label: string, alignLeft: boolean) => {
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y + h);
    ctx.stroke();
    ctx.strokeRect(x - 4, y, 8, 8);
    ctx.strokeRect(x - 4, y + h - 8, 8, 8);

    const ptrY = y + h * 0.5 + THREE.MathUtils.clamp(val, -1, 1) * (h * 0.36);
    drawTriangle(ctx, alignLeft ? x + 10 : x - 10, ptrY, 7, alignLeft ? 'LEFT' : 'RIGHT', GREEN, false);

    ctx.fillStyle = WHITE;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = alignLeft ? 'right' : 'left';
    ctx.fillText(label.split(' ')[0], alignLeft ? x - 14 : x + 14, y + 18);
    ctx.fillText(label.split(' ')[1] || '', alignLeft ? x - 14 : x + 14, y + 36);
  };

  drawVertScale(74, 134, 88, -state.aileronInput, 'L AIL', true);
  drawVertScale(438, 134, 88, state.aileronInput, 'R AIL', false);
  drawHydTag(102, 206, ['B', 'G']);
  drawHydTag(368, 206, ['G', 'B']);

  // ELAC 1 2 & SEC 1 2 3 brackets
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('ELAC', 162, 160);
  ctx.fillStyle = GREEN;
  ctx.fillText('1', 206, 160);
  ctx.fillText('2', 224, 174);
  ctx.strokeStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(156, 166);
  ctx.lineTo(220, 166);
  ctx.lineTo(220, 146);
  ctx.moveTo(174, 180);
  ctx.lineTo(238, 180);
  ctx.lineTo(238, 160);
  ctx.stroke();

  ctx.fillStyle = WHITE;
  ctx.fillText('SEC', 280, 160);
  ctx.fillStyle = GREEN;
  ctx.fillText('1', 316, 160);
  ctx.fillText('2', 332, 174);
  ctx.fillText('3', 350, 188);
  ctx.strokeStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(274, 166);
  ctx.lineTo(328, 166);
  ctx.lineTo(328, 146);
  ctx.moveTo(292, 180);
  ctx.lineTo(346, 180);
  ctx.lineTo(346, 160);
  ctx.moveTo(310, 194);
  ctx.lineTo(364, 194);
  ctx.lineTo(364, 174);
  ctx.stroke();

  // PITCH TRIM
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PITCH TRIM', 240, 250);
  drawHydTag(302, 236, ['G', 'Y']);
  ctx.fillStyle = GREEN;
  ctx.fillText(`${state.pitchTrim.toFixed(1)}°`, 246, 272);

  // L ELEV & R ELEV
  drawVertScale(150, 276, 84, state.elevatorInput, 'L ELEV', true);
  drawVertScale(362, 276, 84, state.elevatorInput, 'R ELEV', false);
  drawHydTag(104, 338, ['B', 'G']);
  drawHydTag(372, 338, ['Y', 'B']);

  // RUDDER
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('RUD', 256, 300);
  drawHydTag(228, 310, ['G', 'B', 'Y']);

  const rCx = 256;
  const rCy = 352;
  ctx.save();
  ctx.translate(rCx, rCy);
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, 56, Math.PI * 0.25, Math.PI * 0.75);
  ctx.stroke();
  ctx.rotate(-state.rudderInput * 0.42);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, 6);
  ctx.lineTo(-8, 42);
  ctx.arc(0, 42, 8, Math.PI, 0, true);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

// =========================================================================
// PAGE 7: APU
// =========================================================================
function renderApuPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'APU', 256, 36, 'center');

  if (state.apuAvail) {
    ctx.fillStyle = GREEN;
    ctx.font = '700 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AVAIL', 256, 86);
  } else if (state.apuStartSwitch || state.apuN1 > 1) {
    ctx.fillStyle = AMBER;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('STARTING', 256, 86);
  }

  // APU GEN box
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(114, 108, 78, 72);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('APU GEN', 153, 126);
  const genCol = state.apuAvail ? GREEN : AMBER;
  ctx.fillStyle = genCol;
  ctx.textAlign = 'right';
  ctx.fillText(state.apuAvail ? '18' : '0', 160, 144);
  ctx.fillText(state.apuAvail ? '115' : '0', 160, 160);
  ctx.fillText(state.apuAvail ? '400' : '0', 160, 176);
  ctx.fillStyle = CYAN;
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('%', 164, 144);
  ctx.fillText('V', 164, 160);
  ctx.fillText('HZ', 164, 176);

  // BLEED box & valve
  const bldOpen = state.apuBleedOn && state.apuAvail;
  const bldCol = bldOpen ? GREEN : state.apuAvail ? AMBER : GREY;
  ctx.strokeStyle = bldCol;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(372, 134);
  ctx.lineTo(372, 86);
  ctx.stroke();
  drawTriangle(ctx, 372, 76, 9, 'UP', bldCol, false);
  drawValveCircle(ctx, 372, 108, 14, bldOpen, bldCol);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(330, 134, 84, 46);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BLEED', 372, 152);
  ctx.fillStyle = bldOpen ? GREEN : AMBER;
  ctx.textAlign = 'right';
  ctx.fillText(bldOpen ? String(Math.round(state.ductPressurePsi)) : '0', 372, 172);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('PSI', 376, 172);

  // Divider bracket
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(86, 224);
  ctx.lineTo(86, 206);
  ctx.lineTo(426, 206);
  ctx.lineTo(426, 224);
  ctx.stroke();

  // N % dial & EGT °C dial
  const drawApuDial = (cx: number, cy: number, ratio: number, label: string, unit: string, valStr: string, col: string) => {
    const r = 36;
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.75, Math.PI * 2.15);
    ctx.stroke();
    ctx.strokeStyle = RED;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 1.9, Math.PI * 2.15);
    ctx.stroke();

    const a = Math.PI * 0.75 + THREE.MathUtils.clamp(ratio, 0, 1) * Math.PI * 1.4;
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * (r + 3), cy + Math.sin(a) * (r + 3));
    ctx.stroke();

    ctx.fillStyle = WHITE;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(label, cx + 62, cy - 6);
    ctx.fillStyle = CYAN;
    ctx.fillText(unit, cx + 62, cy + 16);
    ctx.fillStyle = col;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(valStr, cx + 12, cy + 44);
  };

  drawApuDial(148, 282, state.apuN1 / 105, 'N', '%', String(Math.round(state.apuN1)), state.apuN1 > 1 ? GREEN : GREY);
  drawApuDial(148, 374, state.apuEgt / 1000, 'EGT', '°C', String(Math.round(state.apuEgt)), state.apuEgt > 750 ? AMBER : GREEN);

  if (state.apuMasterOn || state.apuN1 > 1) {
    ctx.fillStyle = GREEN;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('FLAP OPEN', 354, 344);
  }
}

// =========================================================================
// PAGE 8: CAB PRESS
// =========================================================================
function renderPressPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'CAB PRESS', 24, 34);

  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LDG ELEV', 206, 36);
  ctx.fillStyle = GREEN;
  ctx.fillText('AUTO', 298, 36);
  ctx.textAlign = 'right';
  ctx.fillText('0', 416, 36);
  ctx.fillStyle = WHITE;
  ctx.textAlign = 'left';
  ctx.fillText('FT', 424, 36);

  const deltaP = state.onGround ? 0.0 : THREE.MathUtils.clamp((state.altitudeFt / 38000) * 8.1, 0, 8.6);
  const cabAlt = state.onGround ? Math.round(state.altitudeFt) : Math.round(Math.min(7800, state.altitudeFt * 0.22));
  const cabVs = state.onGround ? 0 : Math.round(state.verticalSpeedFpm * 0.18);

  const drawPressDial = (cx: number, cy: number, title: string, unit: string, valStr: string, ratio: number) => {
    ctx.fillStyle = WHITE;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(title, cx, cy - 64);
    ctx.fillStyle = CYAN;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText(unit, cx, cy - 44);

    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, Math.PI * 0.68, Math.PI * 1.92);
    ctx.stroke();

    const a = Math.PI * 0.68 + THREE.MathUtils.clamp(ratio, 0, 1) * Math.PI * 1.24;
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
    ctx.stroke();

    ctx.fillStyle = GREEN;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText(valStr, cx + 18, cy + 32);
  };

  drawPressDial(96, 152, 'ΔP', 'PSI', deltaP.toFixed(1), deltaP / 9);
  drawPressDial(250, 152, 'V/S', 'FT/MIN', String(cabVs), (cabVs + 2000) / 4000);
  drawPressDial(406, 152, 'CAB ALT', 'FT', String(cabAlt), cabAlt / 10000);

  // Cabin schematic outline
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(76, 378);
  ctx.lineTo(76, 238);
  ctx.lineTo(436, 238);
  ctx.lineTo(436, 256);
  ctx.moveTo(436, 316);
  ctx.lineTo(436, 378);
  ctx.lineTo(366, 378);
  ctx.moveTo(312, 378);
  ctx.lineTo(256, 378);
  ctx.moveTo(212, 378);
  ctx.lineTo(156, 378);
  ctx.moveTo(122, 378);
  ctx.lineTo(76, 378);
  ctx.stroke();

  ctx.fillStyle = GREEN;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('SYS 1', 186, 266);

  ctx.fillStyle = WHITE;
  ctx.fillText('VENT', 194, 330);
  ctx.fillText('SAFETY', 432, 268);
  ctx.fillText('INLET', 138, 360);
  ctx.fillText('OUTLET', 234, 360);

  // Safety, inlet, outlet & outflow valves
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(442, 276);
  ctx.lineTo(442, 316);
  ctx.moveTo(124, 384);
  ctx.lineTo(154, 384);
  ctx.moveTo(214, 384);
  ctx.lineTo(254, 384);
  ctx.stroke();

  // Outflow flap with arc
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(366, 378, 54, Math.PI, Math.PI * 1.48);
  ctx.stroke();
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(366, 378);
  ctx.lineTo(366, 326);
  ctx.stroke();

  // Pack 1 & Pack 2 triangles
  const packCol = state.packsOn ? GREEN : AMBER;
  drawTriangle(ctx, 88, 396, 8, 'UP', packCol, false);
  drawTriangle(ctx, 418, 396, 8, 'UP', packCol, false);
  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('PACK 1', 88, 424);
  ctx.fillText('PACK 2', 418, 424);
}

// =========================================================================
// PAGE 9: DOOR / OXY
// =========================================================================
function renderDoorPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'DOOR/OXY', 256, 34, 'center');

  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('CKPT OXY', 466, 36);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText('1700', 376, 58);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'center';
  ctx.fillText('PSI', 398, 58);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'left';
  ctx.fillText('1700', 420, 58);

  // Fuselage silhouette
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 52);
  ctx.quadraticCurveTo(226, 78, 226, 126);
  ctx.lineTo(226, 368);
  ctx.lineTo(232, 396);
  ctx.moveTo(256, 52);
  ctx.quadraticCurveTo(286, 78, 286, 126);
  ctx.lineTo(286, 368);
  ctx.lineTo(280, 396);
  // Wings
  ctx.moveTo(226, 226);
  ctx.lineTo(148, 260);
  ctx.moveTo(286, 226);
  ctx.lineTo(364, 260);
  ctx.stroke();

  // Doors (green closed when airborne or ready)
  const doorCol = state.onGround && !state.eng1Running && !state.eng2Running && !state.parkingBrake ? AMBER : GREEN;
  const doors: Array<[number, number, number, number]> = [
    [248, 72, 16, 8], // Cockpit hatch
    [242, 88, 10, 14], // Avionics L
    [260, 88, 10, 14], // Avionics R
    [228, 118, 10, 18], // L1
    [274, 118, 10, 18], // R1
    [254, 162, 14, 10], // Fwd cargo top
    [270, 180, 14, 16], // Fwd cargo
    [228, 240, 10, 18], // Wing exit L1
    [228, 266, 10, 18], // Wing exit L2
    [274, 240, 10, 18], // Wing exit R1
    [274, 266, 10, 18], // Wing exit R2
    [270, 302, 14, 16], // Aft cargo
    [270, 326, 8, 16], // Bulk cargo
    [228, 352, 10, 18], // L4
    [274, 352, 10, 18], // R4
  ];

  ctx.strokeStyle = doorCol;
  ctx.lineWidth = 2;
  for (const [dx, dy, dw, dh] of doors) {
    ctx.strokeRect(dx, dy, dw, dh);
  }

  ctx.fillStyle = WHITE;
  ctx.font = '700 14px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('SLIDE', 220, 278);
  ctx.textAlign = 'left';
  ctx.fillText('SLIDE', 292, 278);
}

// =========================================================================
// PAGE 10: CRUISE
// =========================================================================
function renderCruisePage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'CRUISE', 256, 34, 'center');
  drawUnderlinedTitle(ctx, 'ENG', 48, 72, 'left', '700 17px "JetBrains Mono", monospace');
  drawUnderlinedTitle(ctx, 'AIR', 48, 268, 'left', '700 17px "JetBrains Mono", monospace');

  const fUsed = Math.round(state.flightTimeSec * (state.fuelFlowKgH / 7200));
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('F.USED', 256, 72);
  ctx.fillText('1+2', 256, 90);
  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText(String(fUsed * 2), 256, 108);
  ctx.fillStyle = CYAN;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.fillText('KG', 256, 124);

  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText(String(fUsed), 174, 96);
  ctx.fillText(String(fUsed), 338, 96);

  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('OIL', 256, 146);
  ctx.fillStyle = CYAN;
  ctx.fillText('QT', 256, 166);
  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText('25.0', 164, 158);
  ctx.fillText('25.0', 348, 158);

  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('VIB N1', 256, 194);
  ctx.fillText('N2', 268, 218);
  ctx.fillStyle = GREEN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText(state.eng1Running ? '1.8' : '0.0', 168, 198);
  ctx.fillText(state.eng1Running ? '1.6' : '0.0', 168, 222);
  ctx.fillText(state.eng2Running ? '1.8' : '0.0', 344, 198);
  ctx.fillText(state.eng2Running ? '1.6' : '0.0', 344, 222);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.4;
  for (const ty of [78, 150, 194, 218]) {
    ctx.beginPath();
    ctx.moveTo(202, ty);
    ctx.lineTo(218, ty);
    ctx.moveTo(294, ty);
    ctx.lineTo(310, ty);
    ctx.stroke();
  }

  // AIR section
  const deltaP = state.onGround ? 0.0 : THREE.MathUtils.clamp((state.altitudeFt / 38000) * 8.1, 0, 8.6);
  const cabAlt = state.onGround ? Math.round(state.altitudeFt) : Math.round(Math.min(7800, state.altitudeFt * 0.22));
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('LDG ELEV', 240, 268);
  ctx.fillStyle = GREEN;
  ctx.fillText('AUTO', 324, 268);
  ctx.textAlign = 'right';
  ctx.fillText('0', 432, 268);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('FT', 438, 268);

  ctx.fillStyle = WHITE;
  ctx.fillText('ΔP', 194, 300);
  ctx.fillStyle = GREEN;
  ctx.fillText(deltaP.toFixed(1), 228, 300);
  ctx.fillStyle = CYAN;
  ctx.fillText('PSI', 268, 300);

  ctx.fillStyle = WHITE;
  ctx.fillText('CAB V/S', 378, 316);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText('0', 416, 336);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('FT/MIN', 424, 336);

  ctx.fillStyle = WHITE;
  ctx.fillText('CAB ALT', 378, 368);
  ctx.fillStyle = GREEN;
  ctx.textAlign = 'right';
  ctx.fillText(String(cabAlt), 426, 388);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('FT', 434, 388);

  // Cabin temps outline
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(72, 356, 20, Math.PI * 0.5, Math.PI * 1.5);
  ctx.moveTo(72, 336);
  ctx.lineTo(248, 336);
  ctx.moveTo(72, 376);
  ctx.lineTo(248, 376);
  ctx.moveTo(118, 336);
  ctx.lineTo(118, 376);
  ctx.moveTo(182, 356);
  ctx.lineTo(182, 376);
  ctx.stroke();

  ctx.fillStyle = WHITE;
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('CKPT', 88, 352);
  ctx.fillText('FWD', 148, 352);
  ctx.fillText('AFT', 216, 352);
  ctx.fillStyle = GREEN;
  ctx.fillText('24', 88, 370);
  ctx.fillText('24', 148, 370);
  ctx.fillText('24', 216, 370);
  ctx.fillStyle = CYAN;
  ctx.fillText('°C', 268, 376);
}

// =========================================================================
// PAGE 11: COND
// =========================================================================
function renderCondPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'COND', 24, 34);

  ctx.fillStyle = WHITE;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText('TEMP:', 452, 68);
  ctx.fillStyle = CYAN;
  ctx.textAlign = 'left';
  ctx.fillText('°C', 456, 68);

  // Cabin zone outline
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(78, 108);
  ctx.lineTo(112, 96);
  ctx.lineTo(392, 96);
  ctx.lineTo(404, 106);
  ctx.moveTo(78, 158);
  ctx.lineTo(112, 168);
  ctx.lineTo(130, 168);
  ctx.moveTo(154, 168);
  ctx.lineTo(234, 168);
  ctx.moveTo(258, 168);
  ctx.lineTo(338, 168);
  ctx.moveTo(362, 168);
  ctx.lineTo(392, 168);
  ctx.lineTo(404, 158);
  ctx.moveTo(192, 96);
  ctx.lineTo(192, 168);
  ctx.moveTo(298, 134);
  ctx.lineTo(298, 168);
  ctx.stroke();

  const zones = [
    { name: 'CKPT', x: 142 },
    { name: 'FWD', x: 246 },
    { name: 'AFT', x: 350 },
  ];
  const lineCol = state.packsOn ? GREEN : AMBER;
  ctx.strokeStyle = lineCol;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(142, 286);
  ctx.lineTo(444, 286);
  ctx.stroke();
  drawValveCircle(ctx, 418, 286, 14, state.packsOn, lineCol);
  ctx.fillStyle = WHITE;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('HOT', 448, 282);
  ctx.fillText('AIR', 448, 300);

  for (const z of zones) {
    ctx.fillStyle = WHITE;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(z.name, z.x, 128);
    ctx.fillStyle = GREEN;
    ctx.fillText('24', z.x, 154);
    ctx.fillText('24', z.x, 198);

    // Trim valve arc
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(z.x, 240, 24, -Math.PI * 0.85, -Math.PI * 0.15);
    ctx.stroke();
    ctx.fillStyle = WHITE;
    ctx.font = '700 14px "JetBrains Mono", monospace';
    ctx.fillText('C', z.x - 32, 238);
    ctx.fillText('H', z.x + 32, 238);

    ctx.strokeStyle = lineCol;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(z.x, 286);
    ctx.lineTo(z.x, 224);
    ctx.stroke();
    drawTriangle(ctx, z.x, 220, 5, 'UP', lineCol, false);
  }
}

// =========================================================================
// PAGE 12: WHEEL
// =========================================================================
function renderWheelPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  // Spoiler dashes along top
  const spPos = [108, 138, 168, 198, 228, 284, 314, 344, 374, 404];
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  for (const sx of spPos) {
    ctx.beginPath();
    ctx.moveTo(sx - 6, 56);
    ctx.lineTo(sx + 6, 56);
    ctx.stroke();
  }

  drawUnderlinedTitle(ctx, 'WHEEL', 24, 118);

  const legs = [
    { cx: 256, doorY: 120 },
    { cx: 98, doorY: 184 },
    { cx: 414, doorY: 184 },
  ];
  const gearCol = state.gearPosition > 0.96 ? GREEN : state.gearPosition < 0.04 ? GREY : RED;

  for (const leg of legs) {
    // Gear door indicator
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(leg.cx - 50, leg.doorY);
    ctx.lineTo(leg.cx - 32, leg.doorY);
    ctx.moveTo(leg.cx + 32, leg.doorY);
    ctx.lineTo(leg.cx + 50, leg.doorY);
    ctx.stroke();

    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(leg.cx - 32, leg.doorY);
    ctx.lineTo(leg.cx - 4, leg.doorY);
    ctx.moveTo(leg.cx + 4, leg.doorY);
    ctx.lineTo(leg.cx + 32, leg.doorY);
    ctx.stroke();

    // Two inverted gear triangles (green when locked down)
    if (state.gearPosition > 0.06) {
      for (const tx of [leg.cx - 13, leg.cx + 13]) {
        ctx.strokeStyle = gearCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tx - 10, leg.doorY + 12);
        ctx.lineTo(tx + 10, leg.doorY + 12);
        ctx.lineTo(tx, leg.doorY + 34);
        ctx.closePath();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(tx, leg.doorY + 12);
        ctx.lineTo(tx, leg.doorY + 34);
        ctx.stroke();
      }
    }
  }

  // Brake Temp clusters (1 REL 2, 3 REL 4)
  const brakeTemp = state.onGround && state.wheelBrake > 0.2 ? 45 : 10;
  for (const [bx, nL, nR] of [
    [98, '1', '2'],
    [414, '3', '4'],
  ] as const) {
    ctx.fillStyle = brakeTemp > 100 ? AMBER : GREEN;
    ctx.font = '700 17px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(brakeTemp), bx - 30, 326);
    ctx.fillText(String(brakeTemp), bx + 30, 326);
    ctx.fillStyle = CYAN;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.fillText('°C', bx, 326);
    ctx.fillStyle = WHITE;
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillText(nL, bx - 30, 348);
    ctx.fillText('REL', bx, 348);
    ctx.fillText(nR, bx + 30, 348);

    // Wheel curved brackets
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    for (const wx of [bx - 30, bx + 30]) {
      ctx.beginPath();
      ctx.moveTo(wx - 16, 304);
      ctx.quadraticCurveTo(wx, 298, wx + 16, 304);
      ctx.moveTo(wx - 16, 366);
      ctx.quadraticCurveTo(wx, 372, wx + 16, 366);
      ctx.stroke();
    }
  }
}

// =========================================================================
// PAGE 13: STATUS
// =========================================================================
function renderStatusPage(ctx: CanvasRenderingContext2D, state: FlightState) {
  drawUnderlinedTitle(ctx, 'STATUS', 256, 34, 'center');

  // Center vertical divider
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(312, 66);
  ctx.lineTo(312, 404);
  ctx.stroke();

  // Right column: INOP SYS
  drawUnderlinedTitle(ctx, 'INOP SYS', 402, 82, 'center', '700 17px "JetBrains Mono", monospace');
  const inop: string[] = [];
  if (!state.eng1Running) inop.push('ENG 1 GEN');
  if (!state.eng2Running) inop.push('ENG 2 GEN');
  if (!state.packsOn) inop.push('PACK 1+2');
  if (!state.fuelPumpsOn) inop.push('FUEL PUMPS');
  if (!state.apuAvail && (!state.eng1Running || !state.eng2Running)) inop.push('BLEED AIR');

  ctx.textAlign = 'left';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  if (inop.length === 0) {
    ctx.fillStyle = GREEN;
    ctx.fillText('NONE', 356, 114);
  } else {
    ctx.fillStyle = AMBER;
    inop.slice(0, 12).forEach((lbl, idx) => {
      ctx.fillText(lbl, 336, 114 + idx * 22);
    });
  }

  // Left column: Operational Status / Procedures
  ctx.textAlign = 'left';
  ctx.font = '700 15px "JetBrains Mono", monospace';
  if (inop.length === 0 && !state.stallWarning && !state.overspeedWarning) {
    ctx.fillStyle = GREEN;
    ctx.fillText('NORMAL', 120, 210);
  } else {
    const notes: Array<{ txt: string; col: string }> = [];
    if (state.stallWarning) notes.push({ txt: 'STALL RECOVERY.....APPLY', col: RED });
    if (state.overspeedWarning) notes.push({ txt: 'MAX SPD.......VMO / MMO', col: RED });
    if (!state.packsOn) notes.push({ txt: 'PACKS 1+2..........OFF', col: WHITE });
    if (!state.fuelPumpsOn) notes.push({ txt: 'FUEL PUMPS.........OFF', col: WHITE });
    if (!state.eng1Running || !state.eng2Running) {
      notes.push({ txt: 'ENG START PROC...APPLY', col: WHITE });
    }
    if (state.ecamToConfigTested) {
      notes.push({ txt: 'T.O CONFIG......TESTED', col: CYAN });
    }
    notes.push({ txt: 'CAT 3 SINGLE ONLY', col: GREEN });
    notes.slice(0, 8).forEach((n, idx) => {
      ctx.fillStyle = n.col;
      ctx.fillText(n.txt, 30, 114 + idx * 28);
    });
  }
}

export function renderLowerECAM(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  aircraft: AircraftSpec,
  weather: WeatherData,
): ActiveEcamPage {
  const W = 512;
  const H = 512;
  const activePage = resolveActiveEcamPage(state);

  if (!state.batteryOn || !state.avionicsOn || state.ecamLowerBrightness <= 0.02) {
    ctx.fillStyle = '#030508';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(8, 8, W - 16, H - 16);
    if (!state.batteryOn || !state.avionicsOn) {
      ctx.fillStyle = '#334155';
      ctx.font = '600 17px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('LOWER ECAM · NO POWER', 256, 256);
    }
    return activePage;
  }

  ctx.fillStyle = '#030508';
  ctx.fillRect(0, 0, W, H);

  switch (activePage) {
    case 'BLEED':
      renderBleedPage(ctx, state, weather);
      break;
    case 'ELEC':
      renderElecPage(ctx, state);
      break;
    case 'HYD':
      renderHydPage(ctx, state);
      break;
    case 'FUEL':
      renderFuelPage(ctx, state);
      break;
    case 'ENG':
      renderEngPage(ctx, state);
      break;
    case 'F_CTL':
      renderFCtlPage(ctx, state);
      break;
    case 'APU':
      renderApuPage(ctx, state);
      break;
    case 'PRESS':
      renderPressPage(ctx, state);
      break;
    case 'DOOR':
      renderDoorPage(ctx, state);
      break;
    case 'CRUISE':
      renderCruisePage(ctx, state);
      break;
    case 'COND':
      renderCondPage(ctx, state);
      break;
    case 'WHEEL':
      renderWheelPage(ctx, state);
      break;
    case 'STS':
      renderStatusPage(ctx, state);
      break;
  }

  drawPermanentFooter(ctx, state, aircraft, weather, activePage === 'STS');

  // Brightness dimming controlled by LOWER DISPLAY OFF/BRT knob
  const brt = THREE.MathUtils.clamp(state.ecamLowerBrightness, 0, 1);
  if (brt < 0.99) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - brt).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }

  return activePage;
}

export function renderUpperEcamEngine(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
  _aircraft: AircraftSpec,
  _weather?: WeatherData,
): void {
  const W = 512;
  const H = 512;

  ctx.fillStyle = '#030508';
  ctx.fillRect(0, 0, W, H);

  // =========================================================================
  // 1. TOP-RIGHT THRUST LIMIT MODE & RATED N1 % (e.g., TOGA 84.1%)
  // =========================================================================
  let thrustLabel = 'TOGA';
  let ratedN1 = 84.1;
  if (state.reverseThrust) {
    thrustLabel = 'REV';
    ratedN1 = 72.0;
  } else if (!state.onGround) {
    if (state.throttle >= 0.92) {
      thrustLabel = 'TOGA';
      ratedN1 = 96.4;
    } else if (state.throttle >= 0.78) {
      thrustLabel = 'MCT';
      ratedN1 = 91.2;
    } else {
      thrustLabel = 'CL';
      ratedN1 = 84.1;
    }
  } else if (state.fms?.flexTempC != null && state.throttle > 0.7 && state.throttle < 0.92) {
    thrustLabel = `FLX${state.fms.flexTempC}`;
    ratedN1 = 88.6;
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = state.reverseThrust ? AMBER : CYAN;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(thrustLabel, 412, 34);

  ctx.fillStyle = GREEN;
  ctx.font = '700 21px "JetBrains Mono", monospace';
  const ratedStr = ratedN1.toFixed(1);
  ctx.fillText(ratedStr, 412, 60);
  const ratedWidth = ctx.measureText(ratedStr).width;
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('%', 415 + ratedWidth, 60);

  // =========================================================================
  // 2. N1 GAUGES (ENG 1 & ENG 2)
  // =========================================================================
  const drawN1Dial = (
    cx: number,
    cy: number,
    n1: number,
    running: boolean,
    starterOn: boolean,
    tlaThrottle: number,
    limitN1: number,
  ) => {
    const r = 42;
    const startA = Math.PI * 0.78;
    const sweepA = Math.PI * 1.24; // 0% -> 110%
    const ratioFor = (pct: number) => THREE.MathUtils.clamp(pct / 110, 0, 1);
    const angleFor = (pct: number) => startA + ratioFor(pct) * sweepA;

    const a100 = angleFor(100);
    const aEnd = angleFor(110);

    // White scale arc (0..100%) & Red overspeed arc (100..110%)
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, a100);
    ctx.stroke();

    ctx.strokeStyle = RED;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a100, aEnd);
    ctx.stroke();

    // Scale tick marks every 10%
    for (let pct = 10; pct <= 110; pct += 10) {
      const a = angleFor(pct);
      const isMajor = pct === 20 || pct === 50 || pct === 100;
      const innerR = r - (isMajor ? 6 : 3.5);
      const outerR = r + (isMajor ? 2 : 0);
      ctx.strokeStyle = pct > 100 ? RED : WHITE;
      ctx.lineWidth = isMajor ? 2 : 1.4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * innerR, cy + Math.sin(a) * innerR);
      ctx.lineTo(cx + Math.cos(a) * outerR, cy + Math.sin(a) * outerR);
      ctx.stroke();
    }

    // Inner scale digits "5" and "10"
    ctx.fillStyle = WHITE;
    ctx.font = '700 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    const a5 = angleFor(50);
    ctx.fillText('5', cx + Math.cos(a5) * (r - 14), cy + Math.sin(a5) * (r - 14) + 4);
    const a10 = angleFor(100);
    ctx.fillText('10', cx + Math.cos(a10) * (r - 15), cy + Math.sin(a10) * (r - 15) + 4);

    // Amber thrust rating limit tick on outer rim
    const aLim = angleFor(limitN1);
    ctx.strokeStyle = AMBER;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(aLim) * (r - 4), cy + Math.sin(aLim) * (r - 4));
    ctx.lineTo(cx + Math.cos(aLim) * (r + 7), cy + Math.sin(aLim) * (r + 7));
    ctx.stroke();

    // Cyan TLA command circle on outer edge
    const cmdN1 = THREE.MathUtils.clamp(19.7 + tlaThrottle * 78.8, 19.7, 102);
    const aCmd = angleFor(cmdN1);
    ctx.strokeStyle = CYAN;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(aCmd) * (r + 5), cy + Math.sin(aCmd) * (r + 5), 3.6, 0, Math.PI * 2);
    ctx.stroke();

    // Green rotating needle
    const needleCol = n1 > 100 ? RED : running || starterOn || n1 > 0.5 ? GREEN : AMBER;
    const aVal = angleFor(n1);
    ctx.strokeStyle = needleCol;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(aVal) * (r + 4), cy + Math.sin(aVal) * (r + 4));
    ctx.stroke();

    // Digital readout box overlapping lower-right arc cleanly
    const bx = cx - 8;
    const by = cy + 6;
    const bw = 56;
    const bh = 24;
    ctx.fillStyle = '#030508';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = needleCol;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(n1.toFixed(1), bx + bw - 4, by + 18);
  };

  drawN1Dial(154, 72, state.eng1N1, state.eng1Running, state.eng1StarterOn, state.throttle, ratedN1);
  drawN1Dial(344, 72, state.eng2N1, state.eng2Running, state.eng2StarterOn, state.throttle, ratedN1);

  ctx.textAlign = 'center';
  ctx.fillStyle = WHITE;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('N1', 249, 82);
  ctx.fillStyle = CYAN;
  ctx.font = '700 17px "JetBrains Mono", monospace';
  ctx.fillText('%', 249, 105);

  // =========================================================================
  // 3. EGT GAUGES (ENG 1 & ENG 2)
  // =========================================================================
  const drawEgtDial = (cx: number, cy: number, egt: number, running: boolean, starterOn: boolean) => {
    const r = 40;
    const startA = Math.PI * 0.96;
    const sweepA = Math.PI * 1.08;
    const angleFor = (c: number) => startA + THREE.MathUtils.clamp(c / 950, 0, 1) * sweepA;
    const aWarn = angleFor(820);
    const aEnd = angleFor(950);

    // White base arc + red upper limit band
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, startA, aWarn);
    ctx.stroke();

    ctx.strokeStyle = RED;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, aWarn, aEnd);
    ctx.stroke();

    // Small center & end ticks
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, cy - r);
    ctx.lineTo(cx, cy - r + 6);
    ctx.moveTo(cx + Math.cos(startA) * (r - 4), cy + Math.sin(startA) * (r - 4));
    ctx.lineTo(cx + Math.cos(startA) * (r + 1), cy + Math.sin(startA) * (r + 1));
    ctx.stroke();

    // EGT green needle (pivots at center; digital box masks bottom pivot cleanly)
    const egtCol = egt > 910 ? RED : egt > 820 ? AMBER : GREEN;
    const aVal = angleFor(egt);
    ctx.strokeStyle = egtCol;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(aVal) * (r + 5), cy + Math.sin(aVal) * (r + 5));
    ctx.stroke();

    // Digital readout box centered below needle arc
    const bx = cx - 27;
    const by = cy - 7;
    const bw = 54;
    const bh = 24;
    ctx.fillStyle = '#030508';
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(bx, by, bw, bh);

    ctx.fillStyle = egtCol;
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(String(Math.round(egt)), cx, by + 18);
  };

  drawEgtDial(154, 174, state.eng1Egt, state.eng1Running, state.eng1StarterOn);
  drawEgtDial(344, 174, state.eng2Egt, state.eng2Running, state.eng2StarterOn);

  ctx.textAlign = 'center';
  ctx.fillStyle = WHITE;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText('EGT', 249, 162);
  ctx.fillStyle = CYAN;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('°C', 249, 184);

  // =========================================================================
  // 4. N2 % ROW & FUEL FLOW (FF KG/H) ROW
  // =========================================================================
  ctx.textAlign = 'center';
  ctx.fillStyle = WHITE;
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillText('N2', 249, 240);
  ctx.fillStyle = CYAN;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.fillText('%', 249, 260);

  if (state.eng1StarterOn) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(122, 232, 66, 24);
  }
  if (state.eng2StarterOn) {
    ctx.fillStyle = '#334155';
    ctx.fillRect(312, 232, 66, 24);
  }

  ctx.fillStyle = state.eng1Running || state.eng1StarterOn || state.eng1N2 > 1 ? GREEN : AMBER;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(state.eng1N2.toFixed(1), 154, 251);
  ctx.fillStyle = state.eng2Running || state.eng2StarterOn || state.eng2N2 > 1 ? GREEN : AMBER;
  ctx.fillText(state.eng2N2.toFixed(1), 344, 251);

  // Angled white pointer bars flanking N2
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(198, 248);
  ctx.lineTo(224, 238);
  ctx.moveTo(274, 238);
  ctx.lineTo(300, 248);
  ctx.stroke();

  // FF KG/H row
  ctx.fillStyle = WHITE;
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillText('FF', 249, 294);
  ctx.fillStyle = CYAN;
  ctx.font = '700 15px "JetBrains Mono", monospace';
  ctx.fillText('KG/H', 249, 314);

  const n1Sum = Math.max(1, state.eng1N1 + state.eng2N1);
  const rawFf1 = state.eng1Running
    ? state.eng2Running
      ? state.fuelFlowKgH * (state.eng1N1 / n1Sum)
      : state.fuelFlowKgH
    : 0;
  const rawFf2 = state.eng2Running
    ? state.eng1Running
      ? state.fuelFlowKgH * (state.eng2N1 / n1Sum)
      : state.fuelFlowKgH
    : 0;
  const ff1 = Math.round(rawFf1 / 10) * 10;
  const ff2 = Math.round(rawFf2 / 10) * 10;

  ctx.fillStyle = state.eng1Running ? GREEN : AMBER;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.fillText(String(ff1), 154, 305);
  ctx.fillStyle = state.eng2Running ? GREEN : AMBER;
  ctx.fillText(String(ff2), 344, 305);

  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(198, 302);
  ctx.lineTo(224, 292);
  ctx.moveTo(274, 292);
  ctx.lineTo(300, 302);
  ctx.stroke();

  // =========================================================================
  // 5. FOB & SLAT/FLAP WING INDICATOR
  // =========================================================================
  ctx.textAlign = 'left';
  ctx.fillStyle = WHITE;
  ctx.font = '700 19px "JetBrains Mono", monospace';
  ctx.fillText('FOB :', 24, 358);
  ctx.fillStyle = GREEN;
  ctx.font = '700 20px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.max(0, Math.round(state.fuelKg))), 156, 358);
  ctx.fillStyle = CYAN;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.fillText('KG', 168, 358);

  // Slat / Flap Position Graphic (Right side above horizontal bar)
  const fx = 382;
  const fy = 338;
  const flpExt = THREE.MathUtils.clamp(state.flapsActual, 0, 1);
  // White center wing box
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(fx - 12, fy + 4);
  ctx.lineTo(fx - 10, fy - 4);
  ctx.lineTo(fx + 10, fy - 4);
  ctx.lineTo(fx + 12, fy + 4);
  ctx.closePath();
  ctx.stroke();

  // Green slat (left wing tip) & flap (right wing tip) panels
  const dropY = Math.round(flpExt * 10);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.2;
  // Left slat panel
  ctx.beginPath();
  ctx.moveTo(fx - 12, fy - 3);
  ctx.lineTo(fx - 34, fy + 3 + dropY * 0.6);
  ctx.lineTo(fx - 32, fy + 10 + dropY * 0.6);
  ctx.lineTo(fx - 12, fy + 4);
  ctx.closePath();
  ctx.stroke();
  // Right flap panel
  ctx.beginPath();
  ctx.moveTo(fx + 12, fy - 3);
  ctx.lineTo(fx + 34, fy + 3 + dropY);
  ctx.lineTo(fx + 32, fy + 10 + dropY);
  ctx.lineTo(fx + 12, fy + 4);
  ctx.closePath();
  ctx.stroke();

  if (state.flapsDetent > 0) {
    const flpLabels = ['0', '1+F', '2', '3', 'FULL'];
    ctx.fillStyle = GREEN;
    ctx.font = '700 15px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(flpLabels[state.flapsDetent] || String(state.flapsDetent), fx, fy + 24);
  }

  // =========================================================================
  // 6. BOTTOM WARNING / MEMO SPLIT LINES & DUAL COLUMNS
  // =========================================================================
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(16, 370);
  ctx.lineTo(298, 370);
  ctx.moveTo(324, 370);
  ctx.lineTo(496, 370);
  ctx.moveTo(311, 382);
  ctx.lineTo(311, 496);
  ctx.stroke();

  // Left Column: Critical alerts -> T.O Memo (ground) or LDG Memo / Active Warnings
  const activeWarnings = collectEcamWarnings(state).filter(
    (item) => !state.ecamClearedMsgs.includes(item.id),
  );
  const redOrAmberAlerts = activeWarnings.filter(
    (w) => w.id === 'STALL' || w.id === 'OVSPD' || w.id === 'FUEL_PUMPS',
  );

  if (redOrAmberAlerts.length > 0 && !state.onGround) {
    ctx.textAlign = 'left';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    activeWarnings.slice(0, 6).forEach((w, idx) => {
      ctx.fillStyle = w.color;
      ctx.fillText(w.text, 24, 396 + idx * 19);
    });
  } else if (state.onGround && state.throttle < 0.72) {
    // Authentic Airbus T.O MEMO block
    ctx.textAlign = 'left';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = GREEN;
    ctx.fillText('T.O', 24, 396);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(24, 400);
    ctx.lineTo(54, 400);
    ctx.stroke();

    const drawMemoRow = (rowY: number, leftTxt: string, rightTxt: string, leftCol: string, rightCol: string) => {
      ctx.fillStyle = leftCol;
      ctx.fillText(leftTxt, 66, rowY);
      if (rightTxt) {
        const lw = ctx.measureText(leftTxt).width;
        ctx.fillStyle = rightCol;
        ctx.fillText(rightTxt, 66 + lw, rowY);
      }
    };

    const abrkVal = state.autobrakeMode === 'OFF' ? 'MAX' : state.autobrakeMode;
    drawMemoRow(396, 'AUTO BRK....', abrkVal, GREEN, state.autobrakeMode !== 'OFF' ? GREEN : CYAN);
    drawMemoRow(415, 'SIGNS ON', '', GREEN, GREEN);
    drawMemoRow(434, 'CABIN......', 'CHECK', GREEN, CYAN);
    drawMemoRow(453, 'SPLRS......', 'ARM', GREEN, state.spoilersArmed ? GREEN : CYAN);
    drawMemoRow(472, 'FLAPS......', 'T.O', GREEN, state.flapsDetent >= 1 ? GREEN : CYAN);
    const toTestedOk = state.ecamToConfigTested && state.flapsDetent >= 1 && !state.parkingBrake;
    drawMemoRow(
      491,
      'T.O CONFIG...',
      toTestedOk ? 'NORMAL' : 'TEST',
      GREEN,
      toTestedOk ? GREEN : CYAN,
    );
  } else if (!state.onGround && (state.gearDown || (state.radioAltFt < 2000 && state.verticalSpeedFpm < -150))) {
    // Authentic Airbus LDG MEMO block
    ctx.textAlign = 'left';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    ctx.fillStyle = GREEN;
    ctx.fillText('LDG', 24, 396);
    ctx.strokeStyle = GREEN;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(24, 400);
    ctx.lineTo(54, 400);
    ctx.stroke();

    const drawLdgRow = (rowY: number, leftTxt: string, rightTxt: string, rCol: string) => {
      ctx.fillStyle = GREEN;
      ctx.fillText(leftTxt, 66, rowY);
      const lw = ctx.measureText(leftTxt).width;
      ctx.fillStyle = rCol;
      ctx.fillText(rightTxt, 66 + lw, rowY);
    };
    drawLdgRow(396, 'LDG GEAR....', state.gearPosition > 0.96 ? 'DN' : 'UP', state.gearPosition > 0.96 ? GREEN : AMBER);
    drawLdgRow(415, 'SIGNS.......', 'ON', GREEN);
    drawLdgRow(434, 'CABIN.......', 'CHECK', CYAN);
    drawLdgRow(453, 'SPLRS.......', state.spoilersArmed ? 'ARM' : '---', state.spoilersArmed ? GREEN : CYAN);
    drawLdgRow(472, 'FLAPS.......', state.flapsDetent >= 3 ? 'FULL' : 'CONF', state.flapsDetent >= 3 ? GREEN : CYAN);
  } else {
    ctx.textAlign = 'left';
    ctx.font = '700 16px "JetBrains Mono", monospace';
    const items = activeWarnings.length > 0
      ? activeWarnings
      : [{ id: 'NORM', text: 'ALL SYSTEMS NORMAL', color: GREEN }];
    items.slice(0, 6).forEach((item, idx) => {
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, 24, 396 + idx * 19);
    });
  }

  // Right Column: Secondary Status Memos (PARK BRK, PRED W/S OFF, TCAS STBY, etc.)
  const rightMemos: Array<{ text: string; color: string }> = [];
  if (state.ecamEmerCancel) rightMemos.push({ text: 'EMER CANC', color: '#fb7185' });
  if (state.parkingBrake) rightMemos.push({ text: 'PARK BRK', color: GREEN });
  if (state.eng1StarterOn || state.eng2StarterOn) {
    rightMemos.push({
      text: `IGN ${state.eng1StarterOn ? '1' : ''}${state.eng2StarterOn ? '2' : ''}`,
      color: CYAN,
    });
  }
  if (state.apuAvail) rightMemos.push({ text: 'APU AVAIL', color: GREEN });
  if (state.apuBleedOn && state.apuAvail) rightMemos.push({ text: 'APU BLEED', color: GREEN });
  if (state.onGround) {
    rightMemos.push({ text: 'PRED W/S OFF', color: GREEN });
    rightMemos.push({ text: 'TCAS STBY', color: GREEN });
  } else {
    rightMemos.push({ text: 'TCAS TA/RA', color: GREEN });
    if (state.landingLights) rightMemos.push({ text: 'LDG LT', color: GREEN });
  }
  if (state.spoilersDetent > 0.08) rightMemos.push({ text: 'SPEED BRK', color: AMBER });
  if (state.reverseThrust) rightMemos.push({ text: 'ENG REV', color: AMBER });

  ctx.textAlign = 'left';
  ctx.font = '700 16px "JetBrains Mono", monospace';
  rightMemos.slice(0, 6).forEach((m, idx) => {
    ctx.fillStyle = m.color;
    ctx.fillText(m.text, 326, 396 + idx * 19);
  });

  const upperBrt = THREE.MathUtils.clamp(state.ecamUpperBrightness, 0, 1);
  if (upperBrt < 0.99) {
    ctx.fillStyle = `rgba(0, 0, 0, ${(1 - upperBrt).toFixed(2)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export function renderEcamControlPanelTexture(
  ctx: CanvasRenderingContext2D,
  state: FlightState,
): void {
  const W = 512;
  const H = 256;
  ctx.fillStyle = '#6c92aa';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, W - 4, H - 4);

  // Left section divider & label
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(118, 12);
  ctx.lineTo(118, H - 12);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 13px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.fillText('ECAM', 60, 28);
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillText('UPPER', 60, 48);
  ctx.fillText('LOWER', 60, 148);

  const drawKnob = (cx: number, cy: number, val: number) => {
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.arc(cx, cy, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.stroke();
    const ang = -Math.PI * 0.75 + val * Math.PI * 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * 18, cy + Math.sin(ang) * 18);
    ctx.stroke();
  };
  drawKnob(60, 84, state.ecamUpperBrightness);
  drawKnob(60, 184, state.ecamLowerBrightness);

  const active = resolveActiveEcamPage(state);
  const drawBtn = (x: number, y: number, w: number, h: number, label: string, lit: boolean, bg = '#1e293b', ledColor = '#22c55e') => {
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    if (ledColor) {
      ctx.fillStyle = lit ? ledColor : '#334155';
      ctx.fillRect(x + 8, y + 6, w - 16, 6);
    }
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h - 9);
  };

  drawBtn(198, 16, 60, 42, 'T.O CFG', state.ecamToConfigTested, '#1e293b', '#22c55e');
  drawBtn(322, 16, 60, 42, 'EMER', state.ecamEmerCancel, '#9f1239', '#fda4af');

  const row1: Array<[string, ActiveEcamPage]> = [
    ['ENG', 'ENG'],
    ['BLEED', 'BLEED'],
    ['PRESS', 'PRESS'],
    ['ELEC', 'ELEC'],
    ['HYD', 'HYD'],
    ['FUEL', 'FUEL'],
  ];
  row1.forEach(([lbl, id], i) => {
    drawBtn(134 + i * 60, 74, 54, 46, lbl, state.ecamPage === id || active === id);
  });

  const row2: Array<[string, ActiveEcamPage | 'ALL']> = [
    ['APU', 'APU'],
    ['COND', 'COND'],
    ['DOOR', 'DOOR'],
    ['WHEEL', 'WHEEL'],
    ['F/CTL', 'F_CTL'],
    ['ALL', 'ALL'],
  ];
  row2.forEach(([lbl, id], i) => {
    const lit = id === 'ALL' ? state.ecamAllCycling : state.ecamPage === id || active === id;
    drawBtn(134 + i * 60, 130, 54, 46, lbl, lit);
  });

  drawBtn(134, 188, 54, 46, 'CLR', false);
  drawBtn(254, 188, 54, 46, 'STS', active === 'STS');
  drawBtn(314, 188, 54, 46, 'RCL', false, '#1e293b', '');
  drawBtn(434, 188, 54, 46, 'CLR', false);
}
