import { useEffect, useRef, useState } from "react";
import { messageOf } from "./ui";

type CropState = { zoom: number; panX: number; panY: number };
type Loaded = { source: CanvasImageSource; width: number; height: number; close: () => void };

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;

function coverScale(imgW: number, imgH: number, view: number) {
  return view / Math.min(imgW, imgH);
}

function clampCrop(state: CropState, imgW: number, imgH: number, view: number): CropState {
  const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, state.zoom));
  const scale = coverScale(imgW, imgH, view) * zoom;
  const maxX = Math.max(0, (imgW * scale - view) / 2);
  const maxY = Math.max(0, (imgH * scale - view) / 2);
  return {
    zoom,
    panX: Math.min(maxX, Math.max(-maxX, state.panX)),
    panY: Math.min(maxY, Math.max(-maxY, state.panY)),
  };
}

function imageRect(imgW: number, imgH: number, view: number, state: CropState) {
  const scale = coverScale(imgW, imgH, view) * state.zoom;
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  return {
    scale,
    left: view / 2 + state.panX - drawW / 2,
    top: view / 2 + state.panY - drawH / 2,
    drawW,
    drawH,
  };
}

function paintPreview(ctx: CanvasRenderingContext2D, image: Loaded, view: number, state: CropState, dpr: number) {
  const { left, top, drawW, drawH } = imageRect(image.width, image.height, view, state);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, view, view);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image.source, left, top, drawW, drawH);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, view, view);
  ctx.arc(view / 2, view / 2, view / 2 - 1.5, 0, Math.PI * 2, true);
  ctx.fillStyle = "rgba(15, 32, 38, 0.62)";
  ctx.fill("evenodd");
  ctx.restore();
  ctx.beginPath();
  ctx.arc(view / 2, view / 2, view / 2 - 2.5, 0, Math.PI * 2);
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(view / 2, view / 2, view / 2 - 6, 0, Math.PI * 2);
  ctx.strokeStyle = "#34D399";
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function renderCircleCrop(image: Loaded, view: number, state: CropState) {
  const { left, top, scale } = imageRect(image.width, image.height, view, state);
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not read that photo.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const sx = (0 - left) / scale;
  const sy = (0 - top) / scale;
  const sw = view / scale;
  ctx.drawImage(image.source, sx, sy, sw, sw, 0, 0, size, size);
  return canvas.toDataURL("image/jpeg", 0.88);
}

async function loadPhoto(file: File): Promise<Loaded> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (bitmap.width < 1 || bitmap.height < 1) {
      bitmap.close();
      throw new Error("Could not read that photo.");
    }
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch (error) {
    if (error instanceof Error && error.message === "Could not read that photo.") throw error;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error("Could not read that photo."));
        image.src = url;
      });
      if (img.naturalWidth < 1 || img.naturalHeight < 1) throw new Error("Could not read that photo.");
      return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function CircleCrop({
  file,
  onCancel,
  onUse,
}: {
  file: File;
  onCancel: () => void;
  onUse: (dataUrl: string) => Promise<void> | void;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<Loaded | null>(null);
  const viewRef = useRef(0);
  const stateRef = useRef<CropState>({ zoom: 1, panX: 0, panY: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number; panX: number; panY: number; fx: number; fy: number } | null>(null);
  const [image, setImage] = useState<Loaded | null>(null);
  const [view, setView] = useState(0);
  const [state, setState] = useState<CropState>({ zoom: 1, panX: 0, panY: 0 });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function commit(next: CropState) {
    const current = imageRef.current;
    const size = viewRef.current;
    const clamped = current && size >= 2 ? clampCrop(next, current.width, current.height, size) : { ...next, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next.zoom)) };
    stateRef.current = clamped;
    setState(clamped);
  }

  useEffect(() => {
    let alive = true;
    let loaded: Loaded | null = null;
    loadPhoto(file)
      .then((photo) => {
        if (!alive) {
          photo.close();
          return;
        }
        loaded = photo;
        imageRef.current = photo;
        const fresh = { zoom: 1, panX: 0, panY: 0 };
        stateRef.current = fresh;
        setState(fresh);
        setImage(photo);
        setError(null);
      })
      .catch((err) => {
        if (alive) setError(messageOf(err));
      });
    return () => {
      alive = false;
      loaded?.close();
      imageRef.current = null;
    };
  }, [file]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const measure = () => {
      const next = Math.round(frame.clientWidth);
      viewRef.current = next;
      setView(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!image || view < 2) return;
    const clamped = clampCrop(stateRef.current, image.width, image.height, view);
    stateRef.current = clamped;
    setState(clamped);
  }, [image, view]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image || view < 2) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(view * dpr);
    canvas.height = Math.round(view * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    paintPreview(ctx, image, view, state, dpr);
  }, [image, view, state]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [onCancel]);

  function stagePoint(clientX: number, clientY: number) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: viewRef.current / 2, y: viewRef.current / 2 };
    return { x: clientX - rect.left, y: clientY - rect.top };
  }

  function rememberPinch() {
    if (pointers.current.size < 2) {
      pinch.current = null;
      return;
    }
    const [a, b] = [...pointers.current.values()];
    const mid = stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2);
    pinch.current = {
      dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      zoom: stateRef.current.zoom,
      panX: stateRef.current.panX,
      panY: stateRef.current.panY,
      fx: mid.x,
      fy: mid.y,
    };
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic events have no active pointer. Move events still update the crop.
    }
    rememberPinch();
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const previous = pointers.current.get(event.pointerId)!;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
      const focal = stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2);
      const start = pinch.current;
      const ratio = dist / start.dist;
      const size = viewRef.current;
      commit({
        zoom: start.zoom * ratio,
        panX: (start.fx - size / 2) * (1 - ratio) + start.panX * ratio + (focal.x - start.fx),
        panY: (start.fy - size / 2) * (1 - ratio) + start.panY * ratio + (focal.y - start.fy),
      });
      return;
    }
    commit({
      ...stateRef.current,
      panX: stateRef.current.panX + (event.clientX - previous.x),
      panY: stateRef.current.panY + (event.clientY - previous.y),
    });
  }

  function onPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    rememberPinch();
  }

  async function confirm() {
    if (!image || view < 2 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const dataUrl = renderCircleCrop(image, view, stateRef.current);
      await onUse(dataUrl);
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <div className="crop-back" role="presentation">
      <div
        className="crop-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="crop-title"
        data-testid="crop-modal"
      >
        <div className="spread">
          <h2 id="crop-title">Crop photo</h2>
          <button className="btn btn-ghost" type="button" onClick={onCancel} data-testid="crop-cancel">Cancel</button>
        </div>
        <p className="muted small" style={{ margin: 0 }}>Drag to move. Pinch or slide to zoom. The circle is what people see.</p>
        <div
          className="crop-frame"
          ref={frameRef}
          data-testid="crop-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <canvas ref={canvasRef} />
          {!image && !error && <p className="crop-wait">Reading photo…</p>}
        </div>
        <label className="field">
          <span>Zoom · {state.zoom.toFixed(1)}×</span>
          <input
            className="crop-zoom"
            data-testid="crop-zoom"
            type="range"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={state.zoom}
            aria-label="Zoom"
            onChange={(event) => commit({ ...stateRef.current, zoom: Number(event.target.value) })}
          />
        </label>
        <button className="btn btn-ghost" type="button" data-testid="crop-reset" onClick={() => commit({ zoom: 1, panX: 0, panY: 0 })}>Reset</button>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="crop-actions">
          <button className="btn btn-ghost" type="button" onClick={onCancel}>Cancel</button>
          <button className="btn btn-primary" type="button" data-testid="crop-use" disabled={busy || !image} onClick={() => void confirm()}>
            {busy ? "Saving…" : "Use photo"}
          </button>
        </div>
      </div>
    </div>
  );
}
