import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FlipHorizontal2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Stamp,
  Crop,
  X,
} from 'lucide-react';
import { getTranslations } from '../i18n/translations';
import { AppLanguage } from '../types/aviation';

export type AspectRatioOption = 'original' | '16:9' | '4:3' | '1:1' | '9:16' | '21:9';

export type WatermarkPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export type FilterPresetId = 'original' | 'cinema' | 'vivid' | 'sunset' | 'bw' | 'cool';

export interface ScreenshotSnapshot {
  dataUrl: string;
  width: number;
  height: number;
  flightNumber: string;
  aircraftLabel: string;
  aircraftId: string;
  depIcao: string;
  arrIcao: string;
  altitudeFt: number;
  iasKts: number;
  headingDeg?: number;
  capturedAt: string;
}

interface EditorState {
  aspect: AspectRatioOption;
  preset: FilterPresetId;
  brightness: number; // 50..150
  contrast: number; // 50..160
  saturation: number; // 0..180
  warmth: number; // -40..40
  vignette: number; // 0..80
  zoom: number; // 1..2.5
  panX: number; // -1..1
  panY: number; // -1..1
  rotateQuarter: 0 | 1 | 2 | 3;
  flipX: boolean;
  watermarkEnabled: boolean;
  watermarkPos: WatermarkPosition;
  watermarkText: string;
  watermarkOpacity: number; // 0.25..1
  watermarkSize: 'sm' | 'md' | 'lg';
  watermarkShowBg: boolean;
  watermarkShowIcon: boolean;
  watermarkShowTitle: boolean;
  watermarkShowFlight: boolean;
  watermarkShowAlt: boolean;
  watermarkShowSpeed: boolean;
  watermarkShowHeading: boolean;
  watermarkShowTime: boolean;
}

interface ScreenshotEditorModalProps {
  snapshot: ScreenshotSnapshot;
  language: AppLanguage;
  onRetake: () => void;
  onClose: () => void;
}

const PRESET_VALUES: Record<
  FilterPresetId,
  Pick<EditorState, 'brightness' | 'contrast' | 'saturation' | 'warmth' | 'vignette'>
> = {
  original: { brightness: 100, contrast: 100, saturation: 100, warmth: 0, vignette: 0 },
  cinema: { brightness: 98, contrast: 122, saturation: 92, warmth: 8, vignette: 36 },
  vivid: { brightness: 104, contrast: 116, saturation: 138, warmth: 4, vignette: 12 },
  sunset: { brightness: 102, contrast: 112, saturation: 124, warmth: 30, vignette: 26 },
  bw: { brightness: 103, contrast: 128, saturation: 0, warmth: 0, vignette: 30 },
  cool: { brightness: 103, contrast: 110, saturation: 112, warmth: -22, vignette: 14 },
};

const ASPECT_RATIO_NUMERIC: Record<Exclude<AspectRatioOption, 'original'>, number> = {
  '16:9': 16 / 9,
  '4:3': 4 / 3,
  '1:1': 1,
  '9:16': 9 / 16,
  '21:9': 21 / 9,
};

function computeOutputDimensions(
  srcW: number,
  srcH: number,
  aspect: AspectRatioOption,
  rotateQuarter: 0 | 1 | 2 | 3,
  maxLongEdge: number,
): { outW: number; outH: number } {
  const rotW = rotateQuarter % 2 === 1 ? srcH : srcW;
  const rotH = rotateQuarter % 2 === 1 ? srcW : srcH;
  const ratio =
    aspect === 'original' ? Math.max(0.25, rotW / Math.max(1, rotH)) : ASPECT_RATIO_NUMERIC[aspect];

  if (ratio >= 1) {
    const outW = Math.round(maxLongEdge);
    const outH = Math.max(64, Math.round(outW / ratio));
    return { outW, outH };
  }
  const outH = Math.round(maxLongEdge);
  const outW = Math.max(64, Math.round(outH * ratio));
  return { outW, outH };
}

function renderEditedComposite(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  ed: EditorState,
  snapshot: ScreenshotSnapshot,
  maxLongEdge: number,
): { outW: number; outH: number } {
  const { outW, outH } = computeOutputDimensions(
    img.naturalWidth || snapshot.width,
    img.naturalHeight || snapshot.height,
    ed.aspect,
    ed.rotateQuarter,
    maxLongEdge,
  );
  if (canvas.width !== outW) canvas.width = outW;
  if (canvas.height !== outH) canvas.height = outH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return { outW, outH };

  ctx.clearRect(0, 0, outW, outH);
  ctx.fillStyle = '#05070c';
  ctx.fillRect(0, 0, outW, outH);

  const srcW = img.naturalWidth || snapshot.width;
  const srcH = img.naturalHeight || snapshot.height;
  const rotW = ed.rotateQuarter % 2 === 1 ? srcH : srcW;
  const rotH = ed.rotateQuarter % 2 === 1 ? srcW : srcH;

  // Scale rotated source to cover the target aspect frame, then apply crop zoom
  const coverScale = Math.max(outW / Math.max(1, rotW), outH / Math.max(1, rotH));
  const totalScale = coverScale * ed.zoom;

  const drawnW = rotW * totalScale;
  const drawnH = rotH * totalScale;
  const maxPanPxX = Math.max(0, (drawnW - outW) * 0.5);
  const maxPanPxY = Math.max(0, (drawnH - outH) * 0.5);
  const offsetX = ed.panX * maxPanPxX;
  const offsetY = ed.panY * maxPanPxY;

  ctx.save();
  ctx.translate(outW / 2 + offsetX, outH / 2 + offsetY);
  ctx.rotate((ed.rotateQuarter * Math.PI) / 2);
  if (ed.flipX) ctx.scale(-1, 1);

  if ('filter' in ctx) {
    ctx.filter = `brightness(${ed.brightness}%) contrast(${ed.contrast}%) saturate(${ed.saturation}%)`;
  }
  ctx.drawImage(
    img,
    (-srcW * totalScale) / 2,
    (-srcH * totalScale) / 2,
    srcW * totalScale,
    srcH * totalScale,
  );
  ctx.restore();
  ctx.filter = 'none';

  // Color Temperature / Warmth overlay
  if (ed.warmth !== 0) {
    ctx.save();
    const alpha = Math.min(0.28, Math.abs(ed.warmth) / 150);
    ctx.fillStyle =
      ed.warmth > 0
        ? `rgba(245, 158, 11, ${alpha.toFixed(3)})`
        : `rgba(56, 189, 248, ${alpha.toFixed(3)})`;
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Vignette radial gradient
  if (ed.vignette > 0) {
    ctx.save();
    const minSide = Math.min(outW, outH);
    const maxR = Math.hypot(outW, outH) * 0.55;
    const grad = ctx.createRadialGradient(
      outW / 2,
      outH / 2,
      minSide * 0.25,
      outW / 2,
      outH / 2,
      maxR,
    );
    const edgeAlpha = (ed.vignette / 100) * 0.92;
    grad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    grad.addColorStop(0.58, `rgba(0, 0, 0, ${(edgeAlpha * 0.22).toFixed(3)})`);
    grad.addColorStop(1, `rgba(0, 0, 0, ${edgeAlpha.toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, outW, outH);
    ctx.restore();
  }

  // Watermark Overlay
  if (ed.watermarkEnabled) {
    drawWatermark(ctx, outW, outH, ed, snapshot);
  }

  return { outW, outH };
}

function drawWatermark(
  ctx: CanvasRenderingContext2D,
  outW: number,
  outH: number,
  ed: EditorState,
  snapshot: ScreenshotSnapshot,
) {
  const minDim = Math.min(outW, outH);
  const sizeMul = ed.watermarkSize === 'sm' ? 0.8 : ed.watermarkSize === 'lg' ? 1.24 : 1.0;
  const primaryPx = Math.max(13, Math.round(minDim * 0.025 * sizeMul));
  const subPx = Math.max(10, Math.round(primaryPx * 0.72));
  const marginX = Math.max(18, Math.round(outW * 0.028));
  const marginY = Math.max(18, Math.round(outH * 0.03));

  const titleText =
    ed.watermarkText.trim() ||
    `AEROHORIZON · ${snapshot.aircraftId} · ${snapshot.depIcao} → ${snapshot.arrIcao}`;

  const subParts: string[] = [];
  if (ed.watermarkShowFlight && snapshot.flightNumber) {
    subParts.push(snapshot.flightNumber);
  }
  if (ed.watermarkShowAlt) {
    subParts.push(`ALT ${Math.round(snapshot.altitudeFt)} FT`);
  }
  if (ed.watermarkShowSpeed) {
    subParts.push(`IAS ${Math.round(snapshot.iasKts)} KTS`);
  }
  if (ed.watermarkShowHeading && typeof snapshot.headingDeg === 'number') {
    const hdg = Math.round(((snapshot.headingDeg % 360) + 360) % 360);
    subParts.push(`HDG ${String(hdg).padStart(3, '0')}°`);
  }
  if (ed.watermarkShowTime && snapshot.capturedAt) {
    subParts.push(snapshot.capturedAt);
  }

  const subText = subParts.join(' · ');
  const showTitle = ed.watermarkShowTitle && titleText.length > 0;
  const showSub = subText.length > 0;
  const showIcon = ed.watermarkShowIcon;

  if (!showIcon && !showTitle && !showSub) {
    return;
  }

  ctx.save();
  ctx.globalAlpha = ed.watermarkOpacity;

  const padX = ed.watermarkShowBg ? Math.round(primaryPx * 0.85) : 0;
  const padY = ed.watermarkShowBg ? Math.round(primaryPx * 0.55) : 0;
  const gap = showTitle && showSub ? Math.round(primaryPx * 0.34) : 0;

  ctx.font = `700 ${primaryPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
  const titleW = showTitle ? ctx.measureText(titleText).width : 0;
  ctx.font = `600 ${subPx}px "JetBrains Mono", monospace`;
  const subW = showSub ? ctx.measureText(subText).width : 0;

  const hasText = showTitle || showSub;
  const badgeSize = showIcon ? Math.round(primaryPx * 1.1) : 0;
  const badgeGap = showIcon && hasText ? Math.round(primaryPx * 0.55) : 0;
  const textBlockW = Math.max(titleW, subW);
  const textBlockH = (showTitle ? primaryPx : 0) + gap + (showSub ? subPx : 0);

  const contentW = badgeSize + badgeGap + textBlockW;
  const contentH = Math.max(badgeSize, textBlockH);
  const boxW = contentW + padX * 2;
  const boxH = contentH + padY * 2;

  let boxX = marginX;
  let boxY = marginY;

  if (ed.watermarkPos === 'top-center') {
    boxX = (outW - boxW) / 2;
    boxY = marginY;
  } else if (ed.watermarkPos === 'top-right') {
    boxX = outW - boxW - marginX;
    boxY = marginY;
  } else if (ed.watermarkPos === 'bottom-left') {
    boxX = marginX;
    boxY = outH - boxH - marginY;
  } else if (ed.watermarkPos === 'bottom-right') {
    boxX = outW - boxW - marginX;
    boxY = outH - boxH - marginY;
  }

  if (ed.watermarkShowBg) {
    // Translucent contrast backing for readability across bright clouds & night cockpits
    const radius = Math.round(primaryPx * 0.45);
    ctx.fillStyle = 'rgba(7, 11, 20, 0.58)';
    ctx.beginPath();
    ctx.roundRect(boxX, boxY, boxW, boxH, radius);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = Math.max(1, primaryPx * 0.08);
    ctx.stroke();
  } else {
    // Crisp drop shadow when background card is disabled
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = Math.max(4, Math.round(primaryPx * 0.36));
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(1, Math.round(primaryPx * 0.1));
  }

  // Minimal horizon + aircraft glyph inside watermark stamp
  if (showIcon) {
    const iconCx = boxX + padX + badgeSize / 2;
    const iconCy = boxY + boxH / 2;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = Math.max(1.5, primaryPx * 0.11);
    ctx.beginPath();
    ctx.arc(iconCx, iconCy, badgeSize * 0.46, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(iconCx - badgeSize * 0.28, iconCy + badgeSize * 0.08);
    ctx.lineTo(iconCx + badgeSize * 0.28, iconCy - badgeSize * 0.1);
    ctx.moveTo(iconCx - badgeSize * 0.05, iconCy - badgeSize * 0.14);
    ctx.lineTo(iconCx + badgeSize * 0.08, iconCy + badgeSize * 0.16);
    ctx.stroke();
  }

  if (hasText) {
    const isRightAligned =
      !ed.watermarkShowBg && !showIcon && (ed.watermarkPos === 'top-right' || ed.watermarkPos === 'bottom-right');
    const isCenterAligned = !ed.watermarkShowBg && !showIcon && ed.watermarkPos === 'top-center';

    let textX = boxX + padX + badgeSize + badgeGap;
    ctx.textAlign = 'left';
    if (isRightAligned) {
      textX = boxX + boxW - padX;
      ctx.textAlign = 'right';
    } else if (isCenterAligned) {
      textX = boxX + boxW / 2;
      ctx.textAlign = 'center';
    }

    ctx.textBaseline = 'top';
    let textY = boxY + padY + Math.max(0, (contentH - textBlockH) / 2);

    if (showTitle) {
      ctx.fillStyle = '#f8fafc';
      ctx.font = `700 ${primaryPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.fillText(titleText, textX, textY);
      textY += primaryPx + gap;
    }

    if (showSub) {
      ctx.fillStyle = '#bae6fd';
      ctx.font = `600 ${subPx}px "JetBrains Mono", monospace`;
      ctx.fillText(subText, textX, textY);
    }
  }

  ctx.restore();
}

export function ScreenshotEditorModal({
  snapshot,
  language,
  onRetake,
  onClose,
}: ScreenshotEditorModalProps) {
  const t = getTranslations(language).screenshot;
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const [imageReady, setImageReady] = useState(false);
  const [copied, setCopied] = useState(false);
  const dragRef = useRef<{ active: boolean; x: number; y: number; panX: number; panY: number }>({
    active: false,
    x: 0,
    y: 0,
    panX: 0,
    panY: 0,
  });

  const defaultWatermarkText = useMemo(
    () => `AEROHORIZON 3D · ${snapshot.aircraftId} · ${snapshot.depIcao} → ${snapshot.arrIcao}`,
    [snapshot.aircraftId, snapshot.depIcao, snapshot.arrIcao],
  );

  const [ed, setEd] = useState<EditorState>(() => ({
    aspect: 'original',
    preset: 'original',
    brightness: 100,
    contrast: 100,
    saturation: 100,
    warmth: 0,
    vignette: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    rotateQuarter: 0,
    flipX: false,
    watermarkEnabled: true,
    watermarkPos: 'bottom-right',
    watermarkText: defaultWatermarkText,
    watermarkOpacity: 0.85,
    watermarkSize: 'md',
    watermarkShowBg: true,
    watermarkShowIcon: true,
    watermarkShowTitle: true,
    watermarkShowFlight: true,
    watermarkShowAlt: true,
    watermarkShowSpeed: true,
    watermarkShowHeading: true,
    watermarkShowTime: true,
  }));

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      loadedImageRef.current = img;
      setImageReady(true);
    };
    img.src = snapshot.dataUrl;
  }, [snapshot.dataUrl]);

  const exportDimensions = useMemo(() => {
    const longEdge = Math.max(1280, Math.min(2560, Math.max(snapshot.width, snapshot.height)));
    return computeOutputDimensions(
      snapshot.width,
      snapshot.height,
      ed.aspect,
      ed.rotateQuarter,
      longEdge,
    );
  }, [snapshot.width, snapshot.height, ed.aspect, ed.rotateQuarter]);

  const redrawPreview = useCallback(() => {
    const img = loadedImageRef.current;
    const canvas = previewCanvasRef.current;
    if (!img || !canvas) return;
    renderEditedComposite(img, canvas, ed, snapshot, 960);
  }, [ed, snapshot]);

  useEffect(() => {
    if (imageReady) redrawPreview();
  }, [imageReady, redrawPreview]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const applyPreset = (presetId: FilterPresetId) => {
    const vals = PRESET_VALUES[presetId];
    setEd((prev) => ({
      ...prev,
      preset: presetId,
      ...vals,
    }));
  };

  const handleReset = () => {
    setEd({
      aspect: 'original',
      preset: 'original',
      brightness: 100,
      contrast: 100,
      saturation: 100,
      warmth: 0,
      vignette: 0,
      zoom: 1,
      panX: 0,
      panY: 0,
      rotateQuarter: 0,
      flipX: false,
      watermarkEnabled: true,
      watermarkPos: 'bottom-right',
      watermarkText: defaultWatermarkText,
      watermarkOpacity: 0.85,
      watermarkSize: 'md',
      watermarkShowBg: true,
      watermarkShowIcon: true,
      watermarkShowTitle: true,
      watermarkShowFlight: true,
      watermarkShowAlt: true,
      watermarkShowSpeed: true,
      watermarkShowHeading: true,
      watermarkShowTime: true,
    });
  };

  const buildFullResCanvas = (): HTMLCanvasElement | null => {
    const img = loadedImageRef.current;
    if (!img) return null;
    const outCanvas = document.createElement('canvas');
    const longEdge = Math.max(1280, Math.min(2560, Math.max(img.naturalWidth, img.naturalHeight)));
    renderEditedComposite(img, outCanvas, ed, snapshot, longEdge);
    return outCanvas;
  };

  const handleDownload = () => {
    const outCanvas = buildFullResCanvas();
    if (!outCanvas) return;
    const dataUrl = outCanvas.toDataURL('image/png');
    const link = document.createElement('a');
    const safeFlight = snapshot.flightNumber.replace(/[^a-zA-Z0-9_-]/g, '');
    link.download = `AeroHorizon_${snapshot.aircraftId}_${safeFlight || 'Flight'}_${Date.now()}.png`;
    link.href = dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopy = async () => {
    const outCanvas = buildFullResCanvas();
    if (!outCanvas || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return;
    try {
      const blob = await new Promise<Blob | null>((resolve) => outCanvas.toBlob(resolve, 'image/png'));
      if (!blob) return;
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard write may be blocked by iframe permissions
    }
  };

  const handlePreviewPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      x: e.clientX,
      y: e.clientY,
      panX: ed.panX,
      panY: ed.panY,
    };
  };

  const handlePreviewPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = (e.clientX - dragRef.current.x) / Math.max(80, rect.width * 0.4);
    const dy = (e.clientY - dragRef.current.y) / Math.max(80, rect.height * 0.4);
    setEd((prev) => ({
      ...prev,
      panX: Math.max(-1, Math.min(1, dragRef.current.panX + dx)),
      panY: Math.max(-1, Math.min(1, dragRef.current.panY + dy)),
    }));
  };

  const handlePreviewPointerUp = () => {
    dragRef.current.active = false;
  };

  const aspectOptions: Array<{ id: AspectRatioOption; label: string }> = [
    { id: 'original', label: t.aspectOriginal },
    { id: '16:9', label: '16:9' },
    { id: '4:3', label: '4:3' },
    { id: '1:1', label: '1:1' },
    { id: '9:16', label: '9:16' },
    { id: '21:9', label: '21:9' },
  ];

  const presets: Array<{ id: FilterPresetId; label: string }> = [
    { id: 'original', label: t.presets.original },
    { id: 'cinema', label: t.presets.cinema },
    { id: 'vivid', label: t.presets.vivid },
    { id: 'sunset', label: t.presets.sunset },
    { id: 'bw', label: t.presets.bw },
    { id: 'cool', label: t.presets.cool },
  ];

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-2 sm:p-4"
    >
      <div className="flex flex-col w-full max-w-6xl h-[94vh] max-h-[860px] rounded-2xl border border-white/15 bg-[#090d16] shadow-2xl overflow-hidden text-slate-100">
        {/* Studio Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 bg-[#0c121e] shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-base sm:text-lg font-bold text-white truncate">
              {t.modalTitle}
            </h2>
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-mono-tabular">
              <span>{snapshot.aircraftId}</span>
              <span aria-hidden="true">·</span>
              <span>
                {exportDimensions.outW} × {exportDimensions.outH}
              </span>
              <span aria-hidden="true">·</span>
              <span>{ed.aspect === 'original' ? t.aspectOriginal : ed.aspect}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.resetBtn}</span>
            </button>

            <button
              onClick={onRetake}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              <span>{t.retakeBtn}</span>
            </button>

            <button
              onClick={() => void handleCopy()}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? t.copiedBtn : t.copyBtn}</span>
            </button>

            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.downloadBtn}</span>
            </button>

            <button
              onClick={onClose}
              aria-label={t.closeAria}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Workspace Split: Live Canvas Stage + Precision Editing Sidebar */}
        <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[1fr_360px]">
          {/* Live Image Preview Stage */}
          <div className="relative flex-1 min-h-[220px] lg:min-h-0 flex flex-col items-center justify-center bg-[#05070c] p-3 sm:p-6 overflow-hidden">
            <canvas
              ref={previewCanvasRef}
              onPointerDown={handlePreviewPointerDown}
              onPointerMove={handlePreviewPointerMove}
              onPointerUp={handlePreviewPointerUp}
              onPointerCancel={handlePreviewPointerUp}
              className="max-w-full max-h-full rounded-md border border-white/10 shadow-2xl touch-none cursor-grab active:cursor-grabbing object-contain"
            />
            <p className="mt-2 text-[11px] text-slate-400 text-center">
              {t.dragToPanHint} · {exportDimensions.outW} × {exportDimensions.outH}
            </p>
          </div>

          {/* Editor Controls Sidebar */}
          <aside className="lg:border-l border-t lg:border-t-0 border-white/10 bg-[#0c121e] overflow-y-auto custom-scroll p-4 space-y-5 max-h-[48vh] lg:max-h-none">
            {/* 1. Aspect Ratio Section */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Crop className="h-3.5 w-3.5 text-sky-400" />
                  <span>{t.aspectSection}</span>
                </div>
                <span className="text-[11px] font-mono-tabular text-sky-400">
                  {ed.aspect === 'original' ? t.aspectOriginal : ed.aspect}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {aspectOptions.map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() =>
                      setEd((prev) => ({ ...prev, aspect: opt.id, panX: 0, panY: 0 }))
                    }
                    className={`rounded-lg px-2 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      ed.aspect === opt.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() =>
                    setEd((prev) => ({
                      ...prev,
                      rotateQuarter: ((prev.rotateQuarter + 1) % 4) as 0 | 1 | 2 | 3,
                      panX: 0,
                      panY: 0,
                    }))
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800/90 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  <span>{t.rotateBtn}</span>
                </button>
                <button
                  onClick={() => setEd((prev) => ({ ...prev, flipX: !prev.flipX }))}
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                    ed.flipX
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-slate-800/90 text-slate-200 hover:bg-slate-700'
                  }`}
                >
                  <FlipHorizontal2 className="h-3.5 w-3.5" />
                  <span>{t.flipBtn}</span>
                </button>
              </div>
            </section>

            <hr className="border-white/10" />

            {/* 2. Watermark Section (Toggle + 5 Explicit Positions) */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                  <Stamp className="h-3.5 w-3.5 text-sky-400" />
                  <span>{t.watermarkSection}</span>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={ed.watermarkEnabled}
                  onClick={() =>
                    setEd((prev) => ({ ...prev, watermarkEnabled: !prev.watermarkEnabled }))
                  }
                  className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
                    ed.watermarkEnabled
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 border border-slate-700 hover:text-white'
                  }`}
                >
                  <span>{ed.watermarkEnabled ? t.watermarkOn : t.watermarkOff}</span>
                </button>
              </div>

              {ed.watermarkEnabled && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-slate-400">
                      {t.watermarkPosition}
                    </span>
                    {/* 3x2 Spatial Frame Selector covering Top-Left, Top-Center, Top-Right, Bottom-Left, Bottom-Right */}
                    <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#070b14] border border-white/10 p-2">
                      {(
                        [
                          'top-left',
                          'top-center',
                          'top-right',
                        ] as WatermarkPosition[]
                      ).map((pos) => (
                        <button
                          key={pos}
                          onClick={() => setEd((prev) => ({ ...prev, watermarkPos: pos }))}
                          className={`rounded-md px-1.5 py-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                            ed.watermarkPos === pos
                              ? 'bg-sky-500 text-slate-950'
                              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {t.positions[pos]}
                        </button>
                      ))}

                      <button
                        onClick={() => setEd((prev) => ({ ...prev, watermarkPos: 'bottom-left' }))}
                        className={`rounded-md px-1.5 py-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          ed.watermarkPos === 'bottom-left'
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {t.positions['bottom-left']}
                      </button>

                      <div className="flex items-center justify-center text-[10px] text-slate-600 font-mono-tabular select-none">
                        {ed.aspect === 'original' ? 'RAW' : ed.aspect}
                      </div>

                      <button
                        onClick={() => setEd((prev) => ({ ...prev, watermarkPos: 'bottom-right' }))}
                        className={`rounded-md px-1.5 py-2 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                          ed.watermarkPos === 'bottom-right'
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {t.positions['bottom-right']}
                      </button>
                    </div>
                  </div>

                  {ed.watermarkShowTitle && (
                    <div className="space-y-1">
                      <label
                        htmlFor="watermark-text-input"
                        className="block text-[11px] font-medium text-slate-400"
                      >
                        {t.watermarkTextLabel}
                      </label>
                      <input
                        id="watermark-text-input"
                        type="text"
                        value={ed.watermarkText}
                        onChange={(e) =>
                          setEd((prev) => ({ ...prev, watermarkText: e.target.value }))
                        }
                        maxLength={64}
                        className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:border-sky-500 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Watermark Background & Flight Telemetry Field Toggles */}
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-medium text-slate-400">
                      {t.watermarkElements}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          { key: 'watermarkShowBg', label: t.watermarkBg },
                          { key: 'watermarkShowIcon', label: t.watermarkIcon },
                          { key: 'watermarkShowTitle', label: t.watermarkTitleItem },
                          { key: 'watermarkShowFlight', label: t.watermarkFlight },
                          { key: 'watermarkShowAlt', label: t.watermarkAlt },
                          { key: 'watermarkShowSpeed', label: t.watermarkSpeed },
                          { key: 'watermarkShowHeading', label: t.watermarkHeading },
                          { key: 'watermarkShowTime', label: t.watermarkTime },
                        ] as const
                      ).map((item) => {
                        const active = ed[item.key];
                        return (
                          <button
                            key={item.key}
                            type="button"
                            role="switch"
                            aria-checked={active}
                            onClick={() =>
                              setEd((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                            }
                            className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                              active
                                ? 'bg-sky-500/20 text-sky-200 border border-sky-500/45'
                                : 'bg-slate-800/80 text-slate-400 border border-slate-700/70 hover:text-slate-200'
                            }`}
                          >
                            <span className="truncate">{item.label}</span>
                            <span
                              className={`text-[10px] font-bold uppercase ${
                                active ? 'text-sky-400' : 'text-slate-500'
                              }`}
                            >
                              {active ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">{t.watermarkOpacity}</span>
                        <span className="font-mono-tabular text-sky-400">
                          {Math.round(ed.watermarkOpacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.25}
                        max={1}
                        step={0.05}
                        value={ed.watermarkOpacity}
                        onChange={(e) =>
                          setEd((prev) => ({
                            ...prev,
                            watermarkOpacity: Number(e.target.value),
                          }))
                        }
                        className="w-full accent-sky-500 cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1">
                      <span className="block text-[11px] text-slate-400">{t.watermarkSize}</span>
                      <div className="grid grid-cols-3 gap-1">
                        {(['sm', 'md', 'lg'] as const).map((sz) => (
                          <button
                            key={sz}
                            onClick={() => setEd((prev) => ({ ...prev, watermarkSize: sz }))}
                            className={`rounded py-1 text-[11px] font-semibold cursor-pointer ${
                              ed.watermarkSize === sz
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                            }`}
                          >
                            {t.sizes[sz]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <hr className="border-white/10" />

            {/* 3. Filter Presets & Manual Tone Adjustments */}
            <section className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
                <span>{t.adjustSection}</span>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-medium text-slate-400">
                  {t.presetSection}
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {presets.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => applyPreset(p.id)}
                      className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap cursor-pointer ${
                        ed.preset === p.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2.5 pt-1">
                {(
                  [
                    { key: 'zoom', label: t.zoom, min: 1, max: 2.5, step: 0.05, fmt: (v: number) => `${v.toFixed(2)}x` },
                    { key: 'brightness', label: t.brightness, min: 50, max: 150, step: 1, fmt: (v: number) => `${v}%` },
                    { key: 'contrast', label: t.contrast, min: 50, max: 160, step: 1, fmt: (v: number) => `${v}%` },
                    { key: 'saturation', label: t.saturation, min: 0, max: 180, step: 1, fmt: (v: number) => `${v}%` },
                    { key: 'warmth', label: t.warmth, min: -40, max: 40, step: 1, fmt: (v: number) => `${v > 0 ? '+' : ''}${v}` },
                    { key: 'vignette', label: t.vignette, min: 0, max: 80, step: 1, fmt: (v: number) => `${v}%` },
                  ] as const
                ).map((slider) => {
                  const val = ed[slider.key];
                  return (
                    <div key={slider.key} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-300">{slider.label}</span>
                        <span className="font-mono-tabular text-sky-400">
                          {slider.fmt(val)}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={slider.min}
                        max={slider.max}
                        step={slider.step}
                        value={val}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          setEd((prev) => ({
                            ...prev,
                            [slider.key]: num,
                          }));
                        }}
                        className="w-full accent-sky-500 cursor-pointer"
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
