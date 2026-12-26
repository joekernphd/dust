import React, { useEffect, useRef, useState } from 'react';
import { MATERIALS, MaterialId } from '../engine/materials';
import { DustSimulation, EraserFilter } from '../engine/simulation';

export type BrushTool = MaterialId | 'eraser';

interface SandboxCanvasProps {
  simRef: React.MutableRefObject<DustSimulation>;
  selectedTool: BrushTool;
  brushRadius: number;
  eraserFilter: EraserFilter;
  paused: boolean;
  workspaceSize: number;
  moneyRef: React.MutableRefObject<number>;
  onSpend: (amount: number) => void;
  onRefund: (amount: number) => void;
  onSimTick: (formedMaterials: MaterialId[], triggeredRecipes: string[]) => void;
}

export const SandboxCanvas: React.FC<SandboxCanvasProps> = ({
  simRef,
  selectedTool,
  brushRadius,
  eraserFilter,
  paused,
  workspaceSize,
  moneyRef,
  onSpend,
  onRefund,
  onSimTick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  // Refs so the rAF loop always sees latest props without tearing down
  const toolRef = useRef<BrushTool>(selectedTool);
  const radiusRef = useRef<number>(brushRadius);
  const eraserFilterRef = useRef<EraserFilter>(eraserFilter);
  const pausedRef = useRef<boolean>(paused);
  const onSpendRef = useRef(onSpend);
  const onRefundRef = useRef(onRefund);
  const onSimTickRef = useRef(onSimTick);

  toolRef.current = selectedTool;
  radiusRef.current = brushRadius;
  eraserFilterRef.current = eraserFilter;
  pausedRef.current = paused;
  onSpendRef.current = onSpend;
  onRefundRef.current = onRefund;
  onSimTickRef.current = onSimTick;

  // Pointer painting state
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const lastGridPosRef = useRef<{ x: number; y: number } | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  const clientToGrid = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    const sim = simRef.current;
    const gx = Math.floor(((clientX - rect.left) / rect.width) * sim.width);
    const gy = Math.floor(((clientY - rect.top) / rect.height) * sim.height);
    return {
      x: Math.max(0, Math.min(sim.width - 1, gx)),
      y: Math.max(0, Math.min(sim.height - 1, gy)),
    };
  };

  const applyStroke = (x0: number, y0: number, x1: number, y1: number) => {
    const sim = simRef.current;
    const tool = toolRef.current;
    const r = radiusRef.current;

    if (tool === 'eraser') {
      const res = sim.eraseLine(x0, y0, x1, y1, r, eraserFilterRef.current);
      if (res.refunded > 0) {
        onRefundRef.current(res.refunded);
      }
      return;
    }

    const res = sim.paintLine(x0, y0, x1, y1, r, tool, moneyRef.current);
    if (res.spent > 0) {
      onSpendRef.current(res.spent);
    }
  };

  // Reinitialize canvas backing size when workspace upgrades
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = workspaceSize;
    canvas.height = workspaceSize;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      imageDataRef.current = ctx.createImageData(workspaceSize, workspaceSize);
    }
  }, [workspaceSize]);

  // Main 60 FPS simulation + render loop
  useEffect(() => {
    let rafId = 0;
    let frameCounter = 0;
    let pendingFormed = new Set<MaterialId>();
    let pendingRecipes = new Set<string>();

    const loop = () => {
      const sim = simRef.current;
      const canvas = canvasRef.current;

      // Continuous pour while pointer is held down
      if (pointerDownRef.current && lastGridPosRef.current) {
        const { x, y } = lastGridPosRef.current;
        applyStroke(x, y, x, y);
      }

      if (!pausedRef.current) {
        const res = sim.step();
        if (res.formedMaterials.length > 0) {
          for (const m of res.formedMaterials) {
            pendingFormed.add(m);
          }
        }
        if (res.triggeredRecipes.length > 0) {
          for (const id of res.triggeredRecipes) {
            pendingRecipes.add(id);
          }
        }
      }

      if (canvas) {
        if (canvas.width !== sim.width || canvas.height !== sim.height) {
          canvas.width = sim.width;
          canvas.height = sim.height;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            imageDataRef.current = ctx.createImageData(sim.width, sim.height);
          }
        }
        const ctx = canvas.getContext('2d', { alpha: false });
        if (ctx) {
          if (!imageDataRef.current) {
            imageDataRef.current = ctx.createImageData(sim.width, sim.height);
          }
          sim.renderToImageData(imageDataRef.current);
          ctx.putImageData(imageDataRef.current, 0, 0);
        }
      }

      // Sync React HUD summary ~10 times per second (or immediately when new material/recipe forms)
      frameCounter++;
      if (frameCounter >= 6 || pendingFormed.size > 0 || pendingRecipes.size > 0) {
        frameCounter = 0;
        const formed = pendingFormed.size > 0 ? Array.from(pendingFormed) : [];
        const recipes = pendingRecipes.size > 0 ? Array.from(pendingRecipes) : [];
        pendingFormed = new Set<MaterialId>();
        pendingRecipes = new Set<string>();
        onSimTickRef.current(formed, recipes);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [simRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDownRef.current = true;
    pointerIdRef.current = e.pointerId;

    const pos = clientToGrid(e.clientX, e.clientY);
    if (pos) {
      lastGridPosRef.current = pos;
      setHoverPos(pos);
      applyStroke(pos.x, pos.y, pos.x, pos.y);
      onSimTickRef.current([], []);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = clientToGrid(e.clientX, e.clientY);
    setHoverPos(pos);

    if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId || !pos) {
      return;
    }

    const prev = lastGridPosRef.current ?? pos;
    applyStroke(prev.x, prev.y, pos.x, pos.y);
    lastGridPosRef.current = pos;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointerIdRef.current === e.pointerId) {
      pointerDownRef.current = false;
      pointerIdRef.current = null;
      lastGridPosRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
  };

  const previewColor =
    selectedTool === 'eraser' ? '#f87171' : MATERIALS[selectedTool].hex;

  const diameterPct = ((brushRadius * 2 + 1) / workspaceSize) * 100;

  return (
    <div className="canvas-frame">
      <div className="canvas-aspect">
        <canvas
          ref={canvasRef}
          className="sim-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
        />
        {hoverPos && (
          <div
            className="brush-cursor"
            style={{
              left: `${((hoverPos.x + 0.5) / workspaceSize) * 100}%`,
              top: `${((hoverPos.y + 0.5) / workspaceSize) * 100}%`,
              width: `${diameterPct}%`,
              height: `${diameterPct}%`,
              borderColor: previewColor,
            }}
          />
        )}
        {paused && <div className="paused-badge">PAUSED — Staging Mode</div>}
      </div>
    </div>
  );
};
