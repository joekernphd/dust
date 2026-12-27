import React, { useEffect, useRef, useState } from 'react';
import {
  DRAIN_SIZE_TIERS,
  DrainNode,
  HardwareEraseFilter,
  SpoutNode,
} from '../engine/hardware';
import { MATERIALS, MaterialId } from '../engine/materials';
import { DustSimulation, EraserFilter } from '../engine/simulation';

export type BrushTool =
  | MaterialId
  | 'eraser'
  | 'hw-select'
  | 'hw-drain'
  | 'hw-spout'
  | 'hw-wall';

export type SelectedHardware = { kind: 'drain' | 'spout'; id: number } | null;

interface SandboxCanvasProps {
  simRef: React.MutableRefObject<DustSimulation>;
  selectedTool: BrushTool;
  brushRadius: number;
  eraserFilter: EraserFilter;
  hardwareEraseFilter: HardwareEraseFilter;
  paused: boolean;
  workspaceSize: number;
  moneyRef: React.MutableRefObject<number>;
  drains: DrainNode[];
  spouts: SpoutNode[];
  selectedHardware: SelectedHardware;
  onSpend: (amount: number) => void;
  onRefund: (amount: number) => void;
  onAutoEconomy: (
    soldValue: number,
    soldParticles: number,
    spentValue: number
  ) => void;
  onPlaceDrain: (x: number, y: number) => void;
  onPlaceSpout: (x: number, y: number) => void;
  onSelectHardware: (target: SelectedHardware) => void;
  onHardwareChanged: () => void;
  onSimTick: (formedMaterials: MaterialId[], triggeredRecipes: string[]) => void;
}

export const SandboxCanvas: React.FC<SandboxCanvasProps> = ({
  simRef,
  selectedTool,
  brushRadius,
  eraserFilter,
  hardwareEraseFilter,
  paused,
  workspaceSize,
  moneyRef,
  drains,
  spouts,
  selectedHardware,
  onSpend,
  onRefund,
  onAutoEconomy,
  onPlaceDrain,
  onPlaceSpout,
  onSelectHardware,
  onHardwareChanged,
  onSimTick,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  // Refs so the rAF loop always sees latest props without tearing down
  const toolRef = useRef<BrushTool>(selectedTool);
  const radiusRef = useRef<number>(brushRadius);
  const eraserFilterRef = useRef<EraserFilter>(eraserFilter);
  const hwEraseFilterRef = useRef<HardwareEraseFilter>(hardwareEraseFilter);
  const pausedRef = useRef<boolean>(paused);
  const onSpendRef = useRef(onSpend);
  const onRefundRef = useRef(onRefund);
  const onAutoEconomyRef = useRef(onAutoEconomy);
  const onPlaceDrainRef = useRef(onPlaceDrain);
  const onPlaceSpoutRef = useRef(onPlaceSpout);
  const onSelectHardwareRef = useRef(onSelectHardware);
  const onHardwareChangedRef = useRef(onHardwareChanged);
  const onSimTickRef = useRef(onSimTick);

  toolRef.current = selectedTool;
  radiusRef.current = brushRadius;
  eraserFilterRef.current = eraserFilter;
  hwEraseFilterRef.current = hardwareEraseFilter;
  pausedRef.current = paused;
  onSpendRef.current = onSpend;
  onRefundRef.current = onRefund;
  onAutoEconomyRef.current = onAutoEconomy;
  onPlaceDrainRef.current = onPlaceDrain;
  onPlaceSpoutRef.current = onPlaceSpout;
  onSelectHardwareRef.current = onSelectHardware;
  onHardwareChangedRef.current = onHardwareChanged;
  onSimTickRef.current = onSimTick;

  // Pointer painting / dragging state
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const lastGridPosRef = useRef<{ x: number; y: number } | null>(null);
  const draggingHwRef = useRef<SelectedHardware>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  const clientToGrid = (
    clientX: number,
    clientY: number
  ): { x: number; y: number } | null => {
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

  const isContinuousStrokeTool = (tool: BrushTool): boolean =>
    tool !== 'hw-select' && tool !== 'hw-drain' && tool !== 'hw-spout';

  const applyStroke = (x0: number, y0: number, x1: number, y1: number) => {
    const sim = simRef.current;
    const tool = toolRef.current;
    const r = radiusRef.current;

    if (tool === 'eraser') {
      const matRes = sim.eraseLine(x0, y0, x1, y1, r, eraserFilterRef.current);
      const hwRes = sim.eraseHardwareLine(x0, y0, x1, y1, r, hwEraseFilterRef.current);
      const totalRefund = matRes.refunded + hwRes.refunded;
      if (totalRefund > 0) {
        onRefundRef.current(totalRefund);
      }
      if (hwRes.removedWalls > 0 || hwRes.removedDrains > 0 || hwRes.removedSpouts > 0) {
        onHardwareChangedRef.current();
      }
      return;
    }

    if (tool === 'hw-wall') {
      const res = sim.paintWallLine(x0, y0, x1, y1, r, moneyRef.current);
      if (res.refunded > 0) {
        onRefundRef.current(res.refunded);
      }
      if (res.spent > 0) {
        onSpendRef.current(res.spent);
      }
      if (res.placed > 0) {
        onHardwareChangedRef.current();
      }
      return;
    }

    if (typeof tool === 'number') {
      const res = sim.paintLine(x0, y0, x1, y1, r, tool, moneyRef.current);
      if (res.spent > 0) {
        onSpendRef.current(res.spent);
      }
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
    let pendingAutoSoldVal = 0;
    let pendingAutoSoldCount = 0;
    let pendingAutoSpentVal = 0;

    const loop = () => {
      const sim = simRef.current;
      const canvas = canvasRef.current;

      // Continuous pour while pointer is held down (only for paint/wall/erase tools)
      if (
        pointerDownRef.current &&
        lastGridPosRef.current &&
        isContinuousStrokeTool(toolRef.current)
      ) {
        const { x, y } = lastGridPosRef.current;
        applyStroke(x, y, x, y);
      }

      if (!pausedRef.current) {
        const res = sim.step(moneyRef.current);
        if (res.autoSoldValue > 0 || res.autoSpentValue > 0) {
          moneyRef.current = Math.max(
            0,
            moneyRef.current + res.autoSoldValue - res.autoSpentValue
          );
          pendingAutoSoldVal += res.autoSoldValue;
          pendingAutoSoldCount += res.autoSoldParticles;
          pendingAutoSpentVal += res.autoSpentValue;
        }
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
        if (
          pendingAutoSoldVal > 0 ||
          pendingAutoSoldCount > 0 ||
          pendingAutoSpentVal > 0
        ) {
          onAutoEconomyRef.current(
            pendingAutoSoldVal,
            pendingAutoSoldCount,
            pendingAutoSpentVal
          );
          pendingAutoSoldVal = 0;
          pendingAutoSoldCount = 0;
          pendingAutoSpentVal = 0;
        }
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
    if (!pos) return;
    lastGridPosRef.current = pos;
    setHoverPos(pos);

    const tool = toolRef.current;
    const sim = simRef.current;
    const pickDist = Math.max(4, Math.round(sim.width * 0.045));

    if (tool === 'hw-select') {
      const hit = sim.findHardwareAt(pos.x, pos.y, pickDist);
      draggingHwRef.current = hit;
      onSelectHardwareRef.current(hit);
      return;
    }

    if (tool === 'hw-drain') {
      const hit = sim.findHardwareAt(pos.x, pos.y, Math.min(3, pickDist));
      if (hit) {
        onSelectHardwareRef.current(hit);
      } else {
        onPlaceDrainRef.current(pos.x, pos.y);
      }
      return;
    }

    if (tool === 'hw-spout') {
      const hit = sim.findHardwareAt(pos.x, pos.y, Math.min(3, pickDist));
      if (hit) {
        onSelectHardwareRef.current(hit);
      } else {
        onPlaceSpoutRef.current(pos.x, pos.y);
      }
      return;
    }

    applyStroke(pos.x, pos.y, pos.x, pos.y);
    onSimTickRef.current([], []);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pos = clientToGrid(e.clientX, e.clientY);
    setHoverPos(pos);

    if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId || !pos) {
      return;
    }

    if (toolRef.current === 'hw-select' && draggingHwRef.current) {
      const target = draggingHwRef.current;
      const moved =
        target.kind === 'drain'
          ? simRef.current.moveDrain(target.id, pos.x, pos.y)
          : simRef.current.moveSpout(target.id, pos.x, pos.y);
      if (moved) {
        onHardwareChangedRef.current();
      }
      lastGridPosRef.current = pos;
      return;
    }

    if (!isContinuousStrokeTool(toolRef.current)) {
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
      draggingHwRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
  };

  let previewColor = '#38bdf8';
  let previewRadius = brushRadius;
  if (selectedTool === 'eraser') {
    previewColor = '#f87171';
  } else if (selectedTool === 'hw-wall') {
    previewColor = '#94a3b8';
  } else if (selectedTool === 'hw-drain') {
    previewColor = '#34d399';
    previewRadius = DRAIN_SIZE_TIERS[0].radius;
  } else if (selectedTool === 'hw-spout') {
    previewColor = '#c084fc';
    previewRadius = 1;
  } else if (selectedTool === 'hw-select') {
    previewColor = '#facc15';
    previewRadius = 2;
  } else {
    previewColor = MATERIALS[selectedTool].hex;
  }

  const diameterPct = ((previewRadius * 2 + 1) / workspaceSize) * 100;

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

        {/* Placed Hardware Overlays */}
        <div className="hw-overlay-layer" aria-hidden="true">
          {drains.map((d) => {
            const tier = DRAIN_SIZE_TIERS[d.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
            const ringPct = ((tier.radius * 2 + 1) / workspaceSize) * 100;
            const isSelected =
              selectedHardware?.kind === 'drain' && selectedHardware.id === d.id;
            return (
              <React.Fragment key={`drain-${d.id}`}>
                <div
                  className={`hw-drain-ring ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${((d.x + 0.5) / workspaceSize) * 100}%`,
                    top: `${((d.y + 0.5) / workspaceSize) * 100}%`,
                    width: `${ringPct}%`,
                    height: `${ringPct}%`,
                  }}
                />
                <div
                  className={`hw-node-marker drain-marker ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${((d.x + 0.5) / workspaceSize) * 100}%`,
                    top: `${((d.y + 0.5) / workspaceSize) * 100}%`,
                  }}
                >
                  D
                </div>
              </React.Fragment>
            );
          })}

          {spouts.map((s) => {
            const mat = MATERIALS[s.materialId];
            const isSelected =
              selectedHardware?.kind === 'spout' && selectedHardware.id === s.id;
            return (
              <div
                key={`spout-${s.id}`}
                className={`hw-node-marker spout-marker ${isSelected ? 'selected' : ''}`}
                style={{
                  left: `${((s.x + 0.5) / workspaceSize) * 100}%`,
                  top: `${((s.y + 0.5) / workspaceSize) * 100}%`,
                  backgroundColor: mat.hex,
                }}
              >
                ▾
              </div>
            );
          })}
        </div>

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
