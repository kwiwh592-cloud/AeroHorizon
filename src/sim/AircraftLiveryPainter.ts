import * as THREE from 'three';
import { AircraftId, AircraftLivery, AircraftSpec, LiveryPattern } from '../types/aviation';

const FUSE_W = 1024;
const FUSE_H = 2048;

function drawGoldenLotus(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  color: string | CanvasGradient,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;

  const petals: Array<{ angle: number; len: number; wid: number; yOff: number }> = [
    { angle: 0, len: 52, wid: 14, yOff: -4 },
    { angle: -0.38, len: 48, wid: 13, yOff: -2 },
    { angle: 0.38, len: 48, wid: 13, yOff: -2 },
    { angle: -0.78, len: 42, wid: 12, yOff: 2 },
    { angle: 0.78, len: 42, wid: 12, yOff: 2 },
    { angle: -1.18, len: 34, wid: 10, yOff: 7 },
    { angle: 1.18, len: 34, wid: 10, yOff: 7 },
  ];

  for (const p of petals) {
    ctx.save();
    ctx.translate(0, p.yOff);
    ctx.rotate(p.angle);
    ctx.beginPath();
    ctx.moveTo(0, 6);
    ctx.quadraticCurveTo(p.wid, -p.len * 0.45, 0, -p.len);
    ctx.quadraticCurveTo(-p.wid, -p.len * 0.45, 0, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle base arc
  ctx.beginPath();
  ctx.ellipse(0, 12, 22, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawKrisBird(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  dir: 1 | -1,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(dir * scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-36, 18);
  ctx.quadraticCurveTo(-6, -4, 38, -28);
  ctx.quadraticCurveTo(14, 2, -2, 16);
  ctx.lineTo(34, 8);
  ctx.quadraticCurveTo(6, 22, -22, 28);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-24, -6);
  ctx.quadraticCurveTo(0, -18, 28, -34);
  ctx.quadraticCurveTo(6, -12, -16, 4);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawEuroCrane(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  dir: 1 | -1,
  color: string,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(dir * scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-26, 6);
  ctx.lineTo(28, -12);
  ctx.lineTo(12, 2);
  ctx.lineTo(22, 10);
  ctx.lineTo(-10, 4);
  ctx.lineTo(-22, 18);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawBambooLeaves(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  dir: 1 | -1,
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(dir * scale, scale);

  const strokes: Array<{ x: number; y: number; rot: number; len: number; color: string }> = [
    { x: -16, y: 24, rot: -0.55, len: 54, color: '#ffffff' },
    { x: 6, y: 12, rot: -0.42, len: 62, color: '#86efac' },
    { x: 24, y: -2, rot: -0.28, len: 48, color: '#ffffff' },
    { x: -24, y: -6, rot: -0.75, len: 38, color: '#bef264' },
  ];

  for (const s of strokes) {
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.fillStyle = s.color;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(9, -s.len * 0.5, 0, -s.len);
    ctx.quadraticCurveTo(-9, -s.len * 0.5, 0, 0);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

function getDisplayAirlineTitle(livery: AircraftLivery): { main: string; sub?: string } {
  switch (livery.pattern) {
    case 'vna_lotus':
      return { main: 'VIETNAM AIRLINES' };
    case 'vj_ribbon':
      return { main: 'VIETJET', sub: 'AIR.COM' };
    case 'sq_kris':
      return { main: 'SINGAPORE AIRLINES' };
    case 'airbus_wave':
      return { main: 'AIRBUS', sub: 'A320neo' };
    case 'boeing_swoosh':
      return { main: 'BOEING', sub: '737-800' };
    case 'b787_house':
      return { main: 'BOEING', sub: '787-9' };
    case 'ana_triton':
      return { main: 'ANA', sub: 'ALL NIPPON AIRWAYS' };
    case 'pacific_globe':
      return { main: 'PACIFIC STAR' };
    case 'bamboo_leaf':
      return { main: 'BAMBOO AIRWAYS' };
    case 'euro_crest':
      return { main: 'EUROEXPRESS' };
    default:
      return { main: livery.name.toUpperCase() };
  }
}

export function createFuselageTexture(
  livery: AircraftLivery,
  spec: AircraftSpec,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = FUSE_W;
  canvas.height = FUSE_H;
  const ctx = canvas.getContext('2d')!;

  const pattern: LiveryPattern = livery.pattern ?? 'vna_lotus';
  const belly = livery.bellyColor;
  const accent = livery.accentColor;
  const secondary = livery.secondaryAccentColor ?? accent;
  const textCol = livery.textColor ?? (livery.fuselageColor === '#005c7a' ? '#f8fafc' : '#0f172a');
  const regText =
    livery.registration ??
    (spec.id === AircraftId.B787 ? 'N7879' : spec.id === AircraftId.B737 ? 'N737NG' : 'VN-A320');

  // 1. Base fuselage color
  ctx.fillStyle = livery.fuselageColor;
  ctx.fillRect(0, 0, FUSE_W, FUSE_H);

  // Helper to paint one side of the fuselage in (lx: 0..2048 nose->tail, ly: 0..512 top->belly)
  const paintSideGeometry = (isPort: boolean) => {
    ctx.save();
    ctx.beginPath();
    if (isPort) {
      ctx.rect(512, 0, 512, FUSE_H);
      ctx.clip();
      ctx.setTransform(0, 1, 1, 0, 512, 0);
    } else {
      ctx.rect(0, 0, 512, FUSE_H);
      ctx.clip();
      ctx.setTransform(0, 1, -1, 0, 512, 0);
    }

    // Belly lower fairing zone (ly: 345..512, gently rising near tailcone)
    ctx.fillStyle = belly;
    ctx.beginPath();
    ctx.moveTo(80, 512);
    ctx.lineTo(80, 355);
    ctx.quadraticCurveTo(1100, 345, 1620, 338);
    ctx.lineTo(1920, 305);
    ctx.lineTo(2048, 305);
    ctx.lineTo(2048, 512);
    ctx.closePath();
    ctx.fill();

    // Livery-specific fuselage stripes, waves & tail wraps
    if (pattern === 'vna_lotus') {
      // Classic Vietnam Airlines dual white + gold lower curve separating teal fuselage from silver belly
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.moveTo(95, 344);
      ctx.quadraticCurveTo(1100, 334, 1620, 326);
      ctx.lineTo(1940, 290);
      ctx.lineTo(1940, 300);
      ctx.lineTo(1620, 336);
      ctx.quadraticCurveTo(1100, 344, 95, 354);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(95, 354);
      ctx.quadraticCurveTo(1100, 344, 1620, 336);
      ctx.lineTo(1940, 300);
      ctx.lineTo(1940, 309);
      ctx.lineTo(1620, 345);
      ctx.quadraticCurveTo(1100, 353, 95, 363);
      ctx.closePath();
      ctx.fill();

      // Subtle forward lotus watermark behind L1 door
      drawGoldenLotus(ctx, 412, 182, 0.42, accent);
    } else if (pattern === 'vj_ribbon') {
      // Diagonal sweeping red & golden-yellow tail fuselage wrap
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(1180, 512);
      ctx.quadraticCurveTo(1480, 290, 1660, 0);
      ctx.lineTo(2048, 0);
      ctx.lineTo(2048, 512);
      ctx.closePath();
      ctx.fill();

      // Golden yellow sweeping speed ribbon along boundary
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(1125, 512);
      ctx.quadraticCurveTo(1430, 285, 1615, 0);
      ctx.lineTo(1662, 0);
      ctx.quadraticCurveTo(1482, 290, 1182, 512);
      ctx.closePath();
      ctx.fill();

      // Forward thin red & yellow cheatline below windows
      ctx.fillStyle = livery.tailColor;
      ctx.fillRect(150, 256, 1150, 7);
      ctx.fillStyle = accent;
      ctx.fillRect(150, 265, 1120, 4);
    } else if (pattern === 'sq_kris') {
      // Singapore Airlines iconic navy & gold cheatline along window belt
      ctx.fillStyle = livery.tailColor;
      ctx.fillRect(130, 210, 1780, 30);
      ctx.fillStyle = accent;
      ctx.fillRect(130, 240, 1780, 8);
      ctx.fillRect(130, 203, 1780, 4);
    } else if (pattern === 'airbus_wave') {
      // Sweeping Airbus neo diagonal geometric blue & cyan waves
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(1320, 512);
      ctx.lineTo(1660, 0);
      ctx.lineTo(2048, 0);
      ctx.lineTo(2048, 512);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(1235, 512);
      ctx.lineTo(1575, 0);
      ctx.lineTo(1640, 0);
      ctx.lineTo(1300, 512);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(1180, 512);
      ctx.lineTo(1520, 0);
      ctx.lineTo(1555, 0);
      ctx.lineTo(1215, 512);
      ctx.closePath();
      ctx.fill();
    } else if (pattern === 'boeing_swoosh' || pattern === 'b787_house') {
      // Boeing Dreamliner royal navy & cyan wave sweeping from mid belly up into vertical tail
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(pattern === 'b787_house' ? 680 : 740, 512);
      ctx.bezierCurveTo(1080, 415, 1460, 220, 1700, 0);
      ctx.lineTo(2048, 0);
      ctx.lineTo(2048, 512);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = pattern === 'b787_house' ? 14 : 10;
      ctx.beginPath();
      ctx.moveTo(pattern === 'b787_house' ? 645 : 710, 505);
      ctx.bezierCurveTo(1055, 402, 1445, 206, 1685, 0);
      ctx.stroke();

      if (pattern === 'b787_house') {
        ctx.strokeStyle = secondary;
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(620, 496);
        ctx.bezierCurveTo(1035, 390, 1425, 195, 1665, 0);
        ctx.stroke();
      }
    } else if (pattern === 'ana_triton') {
      // Classic ANA Triton navy + sky blue window-line band
      ctx.fillStyle = livery.tailColor;
      ctx.fillRect(140, 248, 1760, 16);
      ctx.fillStyle = accent;
      ctx.fillRect(140, 266, 1760, 8);
    } else if (pattern === 'pacific_globe') {
      // Two-tone white top, navy lower belly with cyan & gold wave
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(95, 286);
      ctx.quadraticCurveTo(900, 275, 1580, 240);
      ctx.lineTo(2048, 140);
      ctx.lineTo(2048, 512);
      ctx.lineTo(95, 512);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = accent;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(95, 282);
      ctx.quadraticCurveTo(900, 271, 1580, 236);
      ctx.lineTo(2048, 136);
      ctx.stroke();

      ctx.strokeStyle = secondary;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(95, 291);
      ctx.quadraticCurveTo(900, 280, 1580, 245);
      ctx.lineTo(2048, 145);
      ctx.stroke();
    } else if (pattern === 'bamboo_leaf') {
      // Bamboo Airways green + ocean blue aft wrap and forward swoosh
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(1560, 512);
      ctx.quadraticCurveTo(1660, 240, 1790, 0);
      ctx.lineTo(2048, 0);
      ctx.lineTo(2048, 512);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(1505, 512);
      ctx.quadraticCurveTo(1605, 240, 1735, 0);
      ctx.lineTo(1790, 0);
      ctx.quadraticCurveTo(1660, 240, 1560, 512);
      ctx.closePath();
      ctx.fill();

      // Sleek forward green/blue ribbon under nose/L1
      ctx.fillStyle = accent;
      ctx.fillRect(160, 256, 520, 6);
      ctx.fillStyle = livery.tailColor;
      ctx.fillRect(160, 264, 460, 4);
    } else if (pattern === 'euro_crest') {
      // Clean executive navy aft fuselage tail wrap + golden cheatline accent
      ctx.fillStyle = livery.tailColor;
      ctx.beginPath();
      ctx.moveTo(1560, 512);
      ctx.lineTo(1735, 0);
      ctx.lineTo(2048, 0);
      ctx.lineTo(2048, 512);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(1542, 512);
      ctx.lineTo(1717, 0);
      ctx.lineTo(1735, 0);
      ctx.lineTo(1560, 512);
      ctx.closePath();
      ctx.fill();
    }

    // Nose radome seam line
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(100, 0);
    ctx.lineTo(100, 480);
    ctx.stroke();

    // Airbus neo Raccoon Cockpit Mask (if enabled)
    if (livery.cockpitMask) {
      ctx.fillStyle = '#090f1c';
      ctx.beginPath();
      ctx.moveTo(116, 0);
      ctx.lineTo(212, 0);
      ctx.lineTo(218, 128);
      ctx.quadraticCurveTo(214, 168, 178, 168);
      ctx.lineTo(132, 156);
      ctx.quadraticCurveTo(110, 146, 114, 102);
      ctx.closePath();
      ctx.fill();
    }

    // Realistic 3-Pane-Per-Side Cockpit Windshield (from center pillar ly=0 wrapping down brow)
    const drawCockpitPane = (pts: Array<[number, number]>) => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();

      const grad = ctx.createLinearGradient(125, 0, 195, 145);
      grad.addColorStop(0, '#1e3a5f');
      grad.addColorStop(0.45, '#091322');
      grad.addColorStop(1, '#050b16');
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = livery.cockpitMask ? '#1e293b' : '#475569';
      ctx.lineWidth = 3;
      ctx.stroke();
    };

    // Cockpit Windshield: signature panoramic 4-pane 787 wrap or 3-pane narrowbody wrap
    if (spec.id === AircraftId.B787) {
      drawCockpitPane([
        [130, 5],
        [182, 5],
        [192, 76],
        [136, 72],
      ]);
      drawCockpitPane([
        [140, 84],
        [195, 86],
        [204, 144],
        [150, 140],
      ]);
    } else {
      // Front main windshield pane
      drawCockpitPane([
        [124, 6],
        [172, 6],
        [182, 72],
        [130, 68],
      ]);
      // Direct-vision side pane
      drawCockpitPane([
        [134, 78],
        [186, 82],
        [195, 126],
        [142, 124],
      ]);
      // Aft eyebrow/side quarter pane
      drawCockpitPane([
        [146, 132],
        [198, 134],
        [206, 158],
        [158, 154],
      ]);
    }

    // Passenger Cabin Doors (L1/R1, Overwing exit, L2/R2)
    const doorPositions =
      spec.id === AircraftId.B787
        ? [285, 685, 1215, 1650]
        : spec.id === AircraftId.A321
          ? [315, 770, 1265, 1650]
          : [315, 1640];
    for (const dx of doorPositions) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(dx, 196, 36, 92, 9);
      ctx.fill();
      ctx.stroke();

      // Door viewport window
      ctx.fillStyle = '#091322';
      ctx.beginPath();
      ctx.roundRect(dx + 12, 214, 12, 16, 4);
      ctx.fill();
    }

    // Overwing emergency exit for A320 / B737
    if (spec.id !== AircraftId.A321 && spec.id !== AircraftId.B787) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(965, 206, 26, 56, 6);
      ctx.stroke();
    }

    // Cargo Doors on Starboard lower fuselage
    if (!isPort) {
      for (const cx of [540, 1390]) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(cx, 312, 58, 42, 6);
        ctx.stroke();
      }
    }

    // Passenger Cabin Windows (B787 has larger electrochromic oval windows)
    const isB787Win = spec.id === AircraftId.B787;
    const winCount = isB787Win ? 46 : spec.id === AircraftId.A321 ? 44 : 35;
    const winStartX = isB787Win ? 350 : 380;
    const winSpanX = isB787Win ? 1270 : 1220;
    const winW = isB787Win ? 12 : 10;
    const winH = isB787Win ? 24 : 18;
    const winTopY = isB787Win ? 212 : 216;
    for (let i = 0; i < winCount; i++) {
      const wx = winStartX + (i / (winCount - 1)) * winSpanX;
      // Leave clean spacing around doors/exits
      if (doorPositions.some((dx) => Math.abs(wx - (dx + 18)) < 32)) continue;
      if (spec.id !== AircraftId.A321 && spec.id !== AircraftId.B787 && Math.abs(wx - 978) < 28) continue;

      // Subtle window frame
      ctx.fillStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.beginPath();
      ctx.roundRect(wx - 1.5, winTopY - 1.5, winW + 3, winH + 3, isB787Win ? 6 : 5);
      ctx.fill();

      // Dark cabin window glass
      ctx.fillStyle = isB787Win ? '#071426' : '#091322';
      ctx.beginPath();
      ctx.roundRect(wx, winTopY, winW, winH, isB787Win ? 5 : 4);
      ctx.fill();

      // Upper sky specular glint
      ctx.fillStyle = 'rgba(125, 211, 252, 0.48)';
      ctx.fillRect(wx + 2, winTopY + 2, winW - 4, 3);
    }

    ctx.restore();
  };

  paintSideGeometry(true);
  paintSideGeometry(false);

  // Paint crisp left-to-right Airline Title & Registration on BOTH sides
  const titleInfo = getDisplayAirlineTitle(livery);
  const paintSideText = (isPort: boolean) => {
    ctx.save();
    ctx.beginPath();
    if (isPort) {
      ctx.rect(512, 0, 512, FUSE_H);
      ctx.clip();
      ctx.setTransform(0, 1, 1, 0, 512, 0);
      ctx.textAlign = 'left';
    } else {
      ctx.rect(0, 0, 512, FUSE_H);
      ctx.clip();
      ctx.setTransform(0, -1, -1, 0, 512, FUSE_H);
      ctx.textAlign = 'right';
    }

    const titleAnchorX = isPort ? 445 : FUSE_H - 445;
    const regAnchorX = isPort ? 1455 : FUSE_H - 1455;

    if (pattern === 'vj_ribbon') {
      ctx.font = '800 38px "Outfit", sans-serif';
      ctx.fillStyle = '#dc2626';
      ctx.fillText('VIETJETAIR', titleAnchorX, 196);
    } else if (pattern === 'ana_triton') {
      ctx.font = '800 40px "Outfit", sans-serif';
      ctx.fillStyle = '#0c2340';
      ctx.fillText('ANA', titleAnchorX, 194);
      ctx.font = '600 18px "Outfit", sans-serif';
      ctx.fillStyle = '#0284c7';
      ctx.fillText(
        'Inspiration of JAPAN',
        isPort ? titleAnchorX + 102 : titleAnchorX - 102,
        193,
      );
    } else if (pattern === 'airbus_wave') {
      ctx.font = '800 36px "Outfit", sans-serif';
      ctx.fillStyle = '#0f2d6b';
      ctx.fillText('AIRBUS', titleAnchorX, 195);
      ctx.font = '700 26px "Outfit", sans-serif';
      ctx.fillStyle = '#0ea5e9';
      ctx.fillText(
        'A320neo',
        isPort ? titleAnchorX + 158 : titleAnchorX - 158,
        195,
      );
    } else if (pattern === 'b787_house') {
      ctx.font = '800 36px "Outfit", sans-serif';
      ctx.fillStyle = '#0b2545';
      ctx.fillText('DREAMLINER', titleAnchorX, 195);
      ctx.font = '700 24px "Outfit", sans-serif';
      ctx.fillStyle = '#0284c7';
      ctx.fillText(
        '787-9',
        isPort ? titleAnchorX + 245 : titleAnchorX - 245,
        195,
      );
    } else {
      ctx.font = '700 34px "Outfit", sans-serif';
      ctx.fillStyle = textCol;
      ctx.fillText(
        titleInfo.sub ? `${titleInfo.main} ${titleInfo.sub}` : titleInfo.main,
        titleAnchorX,
        196,
      );
    }

    // Aircraft Tail Registration above/near rear window line
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillStyle =
      pattern === 'vj_ribbon' || pattern === 'airbus_wave' || pattern === 'b787_house'
        ? '#f8fafc'
        : livery.fuselageColor === '#005c7a'
          ? '#f8fafc'
          : '#334155';
    ctx.fillText(regText, regAnchorX, 260);

    ctx.restore();
  };

  paintSideText(true);
  paintSideText(false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTailTexture(livery: AircraftLivery): THREE.CanvasTexture {
  const W = 1024;
  const H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  const pattern: LiveryPattern = livery.pattern ?? 'vna_lotus';
  const accent = livery.accentColor;
  const secondary = livery.secondaryAccentColor ?? accent;

  // Fill entire tail base color
  ctx.fillStyle = livery.tailColor;
  ctx.fillRect(0, 0, W, H);

  // Draw one side of the vertical stabilizer + rudder
  // Port is [0..512] (leading edge u=0 at x=0, trailing edge u=1 at x=512)
  // Starboard is [512..1024] (trailing edge u=1 at x=512, leading edge u=0 at x=1024)
  const paintTailHalf = (isStarboard: boolean) => {
    const sx = (u: number) => (isStarboard ? W - u * 512 : u * 512);
    const sy = (v: number) => v * H;
    const dir: 1 | -1 = isStarboard ? -1 : 1;

    ctx.save();
    ctx.beginPath();
    ctx.rect(isStarboard ? 512 : 0, 0, 512, H);
    ctx.clip();

    if (pattern === 'vna_lotus') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#006a8a');
      grad.addColorStop(1, '#004861');
      ctx.fillStyle = grad;
      ctx.fillRect(isStarboard ? 512 : 0, 0, 512, H);

      const lotusGrad = ctx.createLinearGradient(0, 120, 0, 390);
      lotusGrad.addColorStop(0, '#fde047');
      lotusGrad.addColorStop(0.55, '#eab308');
      lotusGrad.addColorStop(1, '#b45309');
      drawGoldenLotus(ctx, sx(0.56), sy(0.5), 2.35, lotusGrad);
    } else if (pattern === 'vj_ribbon') {
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#ef4444');
      grad.addColorStop(1, '#b91c1c');
      ctx.fillStyle = grad;
      ctx.fillRect(isStarboard ? 512 : 0, 0, 512, H);

      // Sweeping yellow speed arc across tail
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(sx(0.1), sy(1.0));
      ctx.quadraticCurveTo(sx(0.45), sy(0.5), sx(0.95), sy(0.12));
      ctx.lineTo(sx(1.0), sy(0.28));
      ctx.quadraticCurveTo(sx(0.55), sy(0.62), sx(0.26), sy(1.0));
      ctx.closePath();
      ctx.fill();

      // White accent streak
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(sx(0.28), sy(1.0));
      ctx.quadraticCurveTo(sx(0.58), sy(0.65), sx(1.0), sy(0.32));
      ctx.lineTo(sx(1.0), sy(0.42));
      ctx.quadraticCurveTo(sx(0.64), sy(0.72), sx(0.38), sy(1.0));
      ctx.closePath();
      ctx.fill();
    } else if (pattern === 'sq_kris') {
      // Navy fin with golden trailing edge & Golden SilverKris bird
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(sx(0.18), sy(1.0));
      ctx.lineTo(sx(0.55), sy(0.0));
      ctx.lineTo(sx(0.68), sy(0.0));
      ctx.lineTo(sx(0.32), sy(1.0));
      ctx.closePath();
      ctx.fill();

      drawKrisBird(ctx, sx(0.62), sy(0.48), 2.8, dir, '#facc15');
    } else if (pattern === 'airbus_wave') {
      // Deep Airbus navy with sweeping cyan geometric tail stripes
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.85));
      ctx.lineTo(sx(0.75), sy(0.0));
      ctx.lineTo(sx(0.92), sy(0.0));
      ctx.lineTo(sx(0.18), sy(1.0));
      ctx.lineTo(sx(0.0), sy(1.0));
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = secondary;
      ctx.beginPath();
      ctx.moveTo(sx(0.26), sy(1.0));
      ctx.lineTo(sx(0.98), sy(0.08));
      ctx.lineTo(sx(1.0), sy(0.22));
      ctx.lineTo(sx(0.42), sy(1.0));
      ctx.closePath();
      ctx.fill();
    } else if (pattern === 'boeing_swoosh' || pattern === 'b787_house') {
      // Dreamliner sweeping blue & sky-blue wave
      ctx.fillStyle = pattern === 'b787_house' ? '#0284c7' : '#0284c7';
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.75));
      ctx.quadraticCurveTo(sx(0.45), sy(0.35), sx(1.0), sy(0.18));
      ctx.lineTo(sx(1.0), sy(1.0));
      ctx.lineTo(sx(0.0), sy(1.0));
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.74));
      ctx.quadraticCurveTo(sx(0.45), sy(0.34), sx(1.0), sy(0.17));
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.86));
      ctx.quadraticCurveTo(sx(0.5), sy(0.5), sx(1.0), sy(0.36));
      ctx.stroke();

      if (pattern === 'b787_house') {
        ctx.save();
        ctx.translate(sx(0.54), sy(0.32));
        ctx.rotate(isStarboard ? 0.12 : -0.12);
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 92px "Outfit", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('787', 0, 0);
        ctx.restore();
      }
    } else if (pattern === 'ana_triton') {
      // Triton Navy upper-aft + white separator + Sky Blue lower-forward wedge + ANA text
      ctx.fillStyle = '#0c2340';
      ctx.fillRect(isStarboard ? 512 : 0, 0, 512, H);

      ctx.fillStyle = '#0284c7';
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.5));
      ctx.lineTo(sx(0.44), sy(1.0));
      ctx.lineTo(sx(0.0), sy(1.0));
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.42));
      ctx.lineTo(sx(0.52), sy(1.0));
      ctx.lineTo(sx(0.42), sy(1.0));
      ctx.lineTo(sx(0.0), sy(0.53));
      ctx.closePath();
      ctx.fill();

      // Upright left-to-right "ANA" wordmark on both sides
      ctx.save();
      ctx.translate(sx(0.62), sy(0.42));
      ctx.rotate(isStarboard ? 0.2 : -0.2);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 78px "Outfit", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ANA', 0, 0);
      ctx.restore();
    } else if (pattern === 'pacific_globe') {
      // Deep slate navy with golden-cyan globe meridian arcs
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      const gx = sx(0.58);
      const gy = sy(0.52);
      for (const rScale of [0.55, 0.85, 1.15]) {
        ctx.beginPath();
        ctx.ellipse(gx, gy, 88 * rScale, 88, 0.25 * dir, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(gx, gy, 88, 0, Math.PI * 2);
      ctx.stroke();
    } else if (pattern === 'bamboo_leaf') {
      // Bamboo green & ocean blue diagonal dual-tone tail + stylized bamboo leaves
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(isStarboard ? 512 : 0, 0, 512, H);

      ctx.fillStyle = '#15803d';
      ctx.beginPath();
      ctx.moveTo(sx(0.0), sy(0.45));
      ctx.lineTo(sx(0.72), sy(1.0));
      ctx.lineTo(sx(0.0), sy(1.0));
      ctx.closePath();
      ctx.fill();

      drawBambooLeaves(ctx, sx(0.54), sy(0.52), 2.1, dir);
    } else if (pattern === 'euro_crest') {
      // Midnight navy with crisp golden circular crane crest
      drawEuroCrane(ctx, sx(0.58), sy(0.48), 2.1, dir, '#f59e0b');
    }

    ctx.restore();
  };

  paintTailHalf(false);
  paintTailHalf(true);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEngineTexture(livery: AircraftLivery): THREE.CanvasTexture {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Cylinder rotated rotateX(PI/2): v=1 (y=0) is intake front, v=0 (y=H) is exhaust rear
  ctx.fillStyle = livery.engineColor;
  ctx.fillRect(0, 0, W, H);

  // Subtle cowling panel seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 88);
  ctx.lineTo(W, 88);
  ctx.moveTo(0, 185);
  ctx.lineTo(W, 185);
  ctx.stroke();

  // Intake accent band near front lip
  ctx.fillStyle = livery.accentColor;
  ctx.fillRect(0, 26, W, 14);

  // Rear exhaust metallic collar
  ctx.fillStyle = '#334155';
  ctx.fillRect(0, 218, W, 38);

  // Side accent markings on port & starboard sides of nacelle
  ctx.fillStyle = livery.secondaryAccentColor ?? '#f8fafc';
  ctx.fillRect(108, 128, 42, 6);
  ctx.fillRect(364, 128, 42, 6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
