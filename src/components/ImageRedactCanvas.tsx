import { Crop, Eraser, RotateCcw, Shield, Undo2 } from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export interface ImageRedactCanvasHandle {
  exportCanvas: () => HTMLCanvasElement | null;
}

interface ImageRedactCanvasProps {
  imageSrc: string;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

type ToolMode = 'crop' | 'mask';

export const ImageRedactCanvas = forwardRef<ImageRedactCanvasHandle, ImageRedactCanvasProps>(
  function ImageRedactCanvas({ imageSrc }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);

    const [tool, setTool] = useState<ToolMode>('crop');
    const [cropRect, setCropRect] = useState<Rect | null>(null);
    const [masks, setMasks] = useState<Rect[]>([]);
    const [draftRect, setDraftRect] = useState<Rect | null>(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const startPtRef = useRef<{ x: number; y: number } | null>(null);
    const [imgLoaded, setImgLoaded] = useState(false);

    // Load image into memory only
    useEffect(() => {
      setImgLoaded(false);
      setCropRect(null);
      setMasks([]);
      setDraftRect(null);

      const img = new Image();
      img.onload = () => {
        imgRef.current = img;
        setImgLoaded(true);
      };
      img.src = imageSrc;

      return () => {
        imgRef.current = null;
      };
    }, [imageSrc]);

    const redraw = useCallback(() => {
      const canvas = canvasRef.current;
      const img = imgRef.current;
      if (!canvas || !img) return;

      // Fit display canvas to natural aspect ratio up to max 900px width
      const maxDisplayW = 900;
      const scale = img.naturalWidth > maxDisplayW ? maxDisplayW / img.naturalWidth : 1;
      const displayW = Math.round(img.naturalWidth * scale);
      const displayH = Math.round(img.naturalHeight * scale);

      if (canvas.width !== displayW || canvas.height !== displayH) {
        canvas.width = displayW;
        canvas.height = displayH;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, displayW, displayH);
      ctx.drawImage(img, 0, 0, displayW, displayH);

      // Draw black redaction masks (stored in normalized 0..1 coords)
      ctx.fillStyle = '#0f172a';
      for (const m of masks) {
        ctx.fillRect(m.x * displayW, m.y * displayH, m.w * displayW, m.h * displayH);
      }

      // Draw active crop overlay (dim outside)
      const activeCrop = tool === 'crop' && draftRect ? draftRect : cropRect;
      if (activeCrop && activeCrop.w > 0.01 && activeCrop.h > 0.01) {
        const cx = activeCrop.x * displayW;
        const cy = activeCrop.y * displayH;
        const cw = activeCrop.w * displayW;
        const ch = activeCrop.h * displayH;

        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.fillRect(0, 0, displayW, cy);
        ctx.fillRect(0, cy + ch, displayW, displayH - (cy + ch));
        ctx.fillRect(0, cy, cx, ch);
        ctx.fillRect(cx + cw, cy, displayW - (cx + cw), ch);

        ctx.strokeStyle = '#0d9488';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(cx, cy, cw, ch);
        ctx.restore();
      }

      // Draw live mask rectangle while dragging
      if (tool === 'mask' && draftRect) {
        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(
          draftRect.x * displayW,
          draftRect.y * displayH,
          draftRect.w * displayW,
          draftRect.h * displayH
        );
        ctx.restore();
      }
    }, [cropRect, draftRect, masks, tool]);

    useEffect(() => {
      if (imgLoaded) redraw();
    }, [imgLoaded, redraw]);

    const getNormalizedPoint = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      return {
        x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      startPtRef.current = pt;
      setIsDrawing(true);
      setDraftRect({ x: pt.x, y: pt.y, w: 0, h: 0 });
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawing || !startPtRef.current) return;
      const pt = getNormalizedPoint(e.clientX, e.clientY);
      if (!pt) return;

      const sx = startPtRef.current.x;
      const sy = startPtRef.current.y;
      setDraftRect({
        x: Math.min(sx, pt.x),
        y: Math.min(sy, pt.y),
        w: Math.abs(pt.x - sx),
        h: Math.abs(pt.y - sy),
      });
    };

    const handlePointerUp = () => {
      if (!isDrawing) return;
      setIsDrawing(false);
      startPtRef.current = null;

      if (draftRect && draftRect.w > 0.015 && draftRect.h > 0.015) {
        if (tool === 'crop') {
          setCropRect(draftRect);
        } else {
          setMasks((prev) => [...prev, draftRect]);
        }
      }
      setDraftRect(null);
    };

    useImperativeHandle(ref, () => ({
      exportCanvas() {
        const img = imgRef.current;
        if (!img) return null;

        // First render full-resolution image with masks applied
        const full = document.createElement('canvas');
        full.width = img.naturalWidth;
        full.height = img.naturalHeight;
        const fctx = full.getContext('2d');
        if (!fctx) return null;

        fctx.drawImage(img, 0, 0);
        fctx.fillStyle = '#000000';
        for (const m of masks) {
          fctx.fillRect(
            m.x * full.width,
            m.y * full.height,
            m.w * full.width,
            m.h * full.height
          );
        }

        if (!cropRect || cropRect.w <= 0.01 || cropRect.h <= 0.01) {
          return full;
        }

        const sx = Math.round(cropRect.x * full.width);
        const sy = Math.round(cropRect.y * full.height);
        const sw = Math.max(1, Math.round(cropRect.w * full.width));
        const sh = Math.max(1, Math.round(cropRect.h * full.height));

        const cropped = document.createElement('canvas');
        cropped.width = sw;
        cropped.height = sh;
        const cctx = cropped.getContext('2d');
        if (!cctx) return full;

        cctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
        return cropped;
      },
    }));

    return (
      <div className="space-y-3">
        {/* Prominent PDPA Instruction Banner */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-950">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>
              <strong>ป้องกันข้อมูลส่วนตัว (PDPA):</strong>{' '}
              {tool === 'crop'
                ? 'คลิกค้างแล้วลากบนรูปด้านล่าง เพื่อครอบเฉพาะโซนตารางรายการ'
                : 'คลิกค้างแล้วลากบนรูปด้านล่าง เพื่อคาดแถบดำปิดชื่อ-นามสกุล หรือ HN'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            {cropRect && (
              <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                ครอบภาพแล้ว
              </span>
            )}
            {masks.length > 0 && (
              <span className="rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
                คาดดำแล้ว {masks.length} จุด
              </span>
            )}
          </div>
        </div>

        {/* Prominent Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-slate-300 bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTool('crop')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tool === 'crop'
                  ? 'bg-teal-600 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Crop className="h-4 w-4" />
              1. ลากกรอบครอบเฉพาะตาราง
            </button>
            <button
              type="button"
              onClick={() => setTool('mask')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                tool === 'mask'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Eraser className="h-4 w-4" />
              2. คาดแถบดำปิดชื่อ / HN
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setMasks((prev) => prev.slice(0, -1))}
              disabled={masks.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" />
              ย้อนกลับคาดดำ
            </button>
            <button
              type="button"
              onClick={() => {
                setCropRect(null);
                setMasks([]);
              }}
              disabled={!cropRect && masks.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              รีเซ็ต
            </button>
          </div>
        </div>

        {/* Interactive Canvas */}
        <div className="flex max-h-[50vh] items-center justify-center overflow-auto rounded-xl border-2 border-dashed border-slate-300 bg-slate-100 p-2">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="max-h-[46vh] max-w-full cursor-crosshair touch-none rounded shadow-sm"
          />
        </div>
      </div>
    );
  }
);
