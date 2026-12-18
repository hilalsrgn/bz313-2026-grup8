import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Eraser, Undo2 } from 'lucide-react';
import { Button, cx } from './ui';

const COLORS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6'];

/**
 * Fotoğraf üzerinde serbest çizim. Çizim, fotoğrafın gerçek çözünürlüğünde şeffaf bir katmanda tutulur;
 * kaydederken yalnızca bu katman (PNG) sunucuya gider, sunucu orijinalin kopyasıyla birleştirir.
 */
const MarkupCanvas = forwardRef(function MarkupCanvas({ src }, ref) {
  const imgRef = useRef(null);
  const canvasRef = useRef(null);
  const strokes = useRef([]);
  const current = useRef(null);
  const [count, setCount] = useState(0);
  const [color, setColor] = useState(COLORS[0]);

  useImperativeHandle(ref, () => ({
    getDataUrl: () => (strokes.current.length ? canvasRef.current.toDataURL('image/png') : null),
  }));

  const redraw = () => {
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, c.width, c.height);
    for (const s of strokes.current) {
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      if (s.points.length === 1) ctx.lineTo(s.points[0][0] + 0.1, s.points[0][1]);
      ctx.stroke();
    }
  };

  const onLoad = () => {
    const img = imgRef.current;
    const c = canvasRef.current;
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    redraw();
  };

  const pos = (e) => {
    const c = canvasRef.current;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) * c.width) / r.width, ((e.clientY - r.top) * c.height) / r.height];
  };

  const down = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    current.current = { color, width: Math.max(4, canvasRef.current.width / 160), points: [pos(e)] };
    strokes.current.push(current.current);
    redraw();
  };
  const move = (e) => {
    if (!current.current) return;
    current.current.points.push(pos(e));
    redraw();
  };
  const up = () => {
    current.current = null;
    setCount(strokes.current.length);
  };

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-600">Hatalı yeri işaretle:</span>
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label="Renk"
            onClick={() => setColor(c)}
            className={cx('size-7 rounded-full ring-2 ring-offset-2', color === c ? 'ring-slate-700' : 'ring-transparent')}
            style={{ background: c }}
          />
        ))}
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="secondary" disabled={!count} onClick={() => { strokes.current.pop(); setCount(strokes.current.length); redraw(); }}>
            <Undo2 className="size-4" /> Geri al
          </Button>
          <Button size="sm" variant="secondary" disabled={!count} onClick={() => { strokes.current = []; setCount(0); redraw(); }}>
            <Eraser className="size-4" /> Temizle
          </Button>
        </div>
      </div>
      <div className="flex justify-center rounded-lg bg-slate-900">
        <div className="relative">
          <img ref={imgRef} src={src} alt="Teslim fotoğrafı" onLoad={onLoad} className="block max-h-[60dvh] max-w-full select-none" draggable={false} />
          <canvas
            ref={canvasRef}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            className="absolute inset-0 h-full w-full cursor-crosshair"
            style={{ touchAction: 'none' }}
          />
        </div>
      </div>
    </div>
  );
});

export default MarkupCanvas;
