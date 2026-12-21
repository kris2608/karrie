import { useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { StickerBadge } from "../../components/StickerBadge";
import { foilClearedRatio, SCRATCH_BRUSH_RADIUS, shouldRevealFoil } from "../../domain/scratch";
import type { StickerId } from "../../domain/stickers";
import { playStickerSound, unlockAudio } from "../../feedback/sound";

type ScratchCardProps = {
  stickerId: StickerId;
  onRevealed?: () => void;
};

const HINT_COLOR = "rgba(70, 82, 94, 0.72)";
const HINT_HAND_SIZE = 42;
const HINT_TEXT_SIZE = 18;
const HINT_GAP = 4;
const HINT_HAND_PATHS = [
  "M18 28.5V16.2c0-1.8 1.4-3.2 3.2-3.2s3.2 1.4 3.2 3.2V26",
  "M24.4 25.2V14.8c0-1.7 1.3-3 3-3s3 1.3 3 3V26",
  "M30.4 26.2v-8.4c0-1.6 1.2-2.8 2.8-2.8s2.8 1.2 2.8 2.8V29c0 6.2-4.2 10.4-10.2 10.4h-2.2c-4.8 0-8.6-2.6-10.4-6.6l-2.3-5.1c-.7-1.6.1-3.4 1.7-4.1 1.5-.6 3.2.1 3.9 1.6L18 28.5",
] as const;
const HINT_SWIPE_PATH = "M12 18.5c2.4-3.8 6.2-6 10.6-6.4";

function paintHint(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const handSize = Math.min(HINT_HAND_SIZE, width * 0.18);
  const textSize = Math.max(14, Math.round(HINT_TEXT_SIZE * (handSize / HINT_HAND_SIZE)));
  const block = handSize + HINT_GAP + textSize;
  const top = (height - block) / 2;
  const scale = handSize / 48;

  ctx.save();
  ctx.translate((width - handSize) / 2, top);
  ctx.scale(scale, scale);
  ctx.strokeStyle = HINT_COLOR;
  ctx.lineWidth = 2.6;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of HINT_HAND_PATHS) ctx.stroke(new Path2D(path));
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2.2;
  ctx.stroke(new Path2D(HINT_SWIPE_PATH));
  ctx.restore();

  ctx.fillStyle = HINT_COLOR;
  ctx.font = `900 ${textSize}px Nunito, Trebuchet MS, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("Kras mij!", width / 2, top + handSize + HINT_GAP + textSize / 2);
}

function paintFoil(ctx: CanvasRenderingContext2D, width: number, height: number, showHint = true) {
  const foil = ctx.createLinearGradient(0, 0, width, height);
  foil.addColorStop(0, "#cfd6de");
  foil.addColorStop(0.45, "#f7f8fa");
  foil.addColorStop(1, "#b7c0ca");
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = foil;
  ctx.fillRect(0, 0, width, height);
  if (showHint) paintHint(ctx, width, height);
}

function scratchDot(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  ctx.arc(x, y, SCRATCH_BRUSH_RADIUS, 0, Math.PI * 2);
  ctx.fill();
}

function scratchLine(ctx: CanvasRenderingContext2D, fromX: number, fromY: number, toX: number, toY: number) {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(distance / (SCRATCH_BRUSH_RADIUS * 0.45)));
  for (let index = 0; index <= steps; index += 1) {
    const t = index / steps;
    scratchDot(ctx, fromX + dx * t, fromY + dy * t);
  }
}

export function ScratchCard({ stickerId, onRevealed }: ScratchCardProps) {
  const reduced = useReducedMotion() ?? false;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const revealedRef = useRef(false);
  const startedRef = useRef(false);
  const [revealed, setRevealed] = useState(false);

  const reveal = useCallback(() => {
    if (revealedRef.current) return;
    revealedRef.current = true;
    setRevealed(true);
    playStickerSound(stickerId);
    onRevealed?.();
  }, [onRevealed, stickerId]);

  useEffect(() => {
    revealedRef.current = false;
    startedRef.current = false;
    setRevealed(false);
  }, [stickerId]);

  useEffect(() => {
    if (revealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    let lastSize = "";
    const fit = () => {
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const ratio = window.devicePixelRatio || 1;
      const size = `${width}x${height}x${ratio}`;
      if (size === lastSize) return;
      lastSize = size;
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      paintFoil(ctx, width, height, !startedRef.current);
    };

    fit();
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    observer?.observe(canvas);
    window.addEventListener("resize", fit);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [revealed, stickerId]);

  function point(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function maybeReveal() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { willReadFrequently: true });
    if (!canvas || !ctx) return;
    const ratio = foilClearedRatio(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
    if (shouldRevealFoil(ratio)) reveal();
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (revealed) return;
    unlockAudio();
    if (reduced) {
      reveal();
      return;
    }
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drawing.current = true;
    const canvas = canvasRef.current;
    const next = point(event);
    const ctx = canvas?.getContext("2d");
    if (!canvas || !next || !ctx) return;
    if (!startedRef.current) {
      startedRef.current = true;
      const rect = canvas.getBoundingClientRect();
      paintFoil(ctx, Math.max(1, Math.round(rect.width)), Math.max(1, Math.round(rect.height)), false);
    }
    last.current = next;
    scratchDot(ctx, next.x, next.y);
    maybeReveal();
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || revealed) return;
    const next = point(event);
    const ctx = canvasRef.current?.getContext("2d");
    if (!next || !ctx || !last.current) return;
    scratchLine(ctx, last.current.x, last.current.y, next.x, next.y);
    last.current = next;
    maybeReveal();
  }

  function onPointerUp(event: PointerEvent<HTMLCanvasElement>) {
    drawing.current = false;
    last.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
    maybeReveal();
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      unlockAudio();
      reveal();
    }
  }

  return (
    <div className="scratch-card" data-testid="scratch-card" data-revealed={revealed ? "true" : "false"}>
      <div className="scratch-sticker">
        <span className="sticker-slot sticker-scratch">
          <StickerBadge id={stickerId} animated={revealed} />
        </span>
      </div>
      {!revealed && (
        <canvas
          ref={canvasRef}
          className="scratch-foil"
          data-testid="scratch-foil"
          role="button"
          tabIndex={0}
          aria-label="Kras mij"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
        />
      )}
      {!revealed && (
        <button type="button" className="sr-only" data-testid="scratch-reveal" onClick={() => { unlockAudio(); reveal(); }}>
          Onthul het vriendje
        </button>
      )}
    </div>
  );
}
