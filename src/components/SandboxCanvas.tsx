import React, { useEffect, useRef, useState } from 'react';
import {
  DRAIN_SIZE_TIERS,
  DrainNode,
  GLASS_WALL_COST,
  GRATE_COST,
  HardwareEraseFilter,
  HardwareFilter,
  MAGIC_WALL_META,
  RIFT_SIZE_TIERS,
  RiftNode,
  SpoutNode,
  TIMBER_WALL_COST,
  WALL_COST,
  WallType,
} from '../engine/hardware';
import { DustSimulation, EraserFilter, HardwarePickResult } from '../engine/simulation';
import { advanceFixedTimestep, createFixedTimestep } from '../engine/timestep';
import { CellMaterialId, WorldDef } from '../engine/worlds';
import { soundEngine } from '../audio/soundEngine';
import { formatMoney } from '../utils/format';

export type BrushTool =
  | CellMaterialId
  | 'eraser'
  | 'hw-select'
  | 'hw-drain'
  | 'hw-spout'
  | 'hw-rift'
  | 'hw-wall'
  | 'hw-grate'
  | 'hw-timber'
  | 'hw-glass'
  | 'hw-mwall-0'
  | 'hw-mwall-1'
  | 'hw-mwall-2';

export type SelectedHardware = HardwarePickResult | null;

export interface HoverInspectInfo {
  x: number;
  y: number;
  materialId: CellMaterialId;
  wallType: number;
  isWall: boolean;
  sunlit?: boolean;
  roofShaded?: boolean;
  hardware: SelectedHardware;
}

interface SandboxCanvasProps {
  simRef: React.MutableRefObject<DustSimulation>;
  world: WorldDef;
  selectedTool: BrushTool;
  brushRadius: number;
  lineMode: boolean;
  eraserFilter: EraserFilter;
  eraserMaterialFilter?: CellMaterialId[];
  hardwareEraseFilter: HardwareEraseFilter;
  paused: boolean;
  showGrid: boolean;
  snappingEnabled: boolean;
  workspaceSize: number;
  moneyRef: React.MutableRefObject<number>;
  drains: DrainNode[];
  spouts: SpoutNode[];
  rifts: RiftNode[];
  pendingRiftIn: { x: number; y: number } | null;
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
  onPlaceRiftPoint: (x: number, y: number) => void;
  onSelectHardware: (target: SelectedHardware) => void;
  onHardwareChanged: () => void;
  onHoverInspect: (info: HoverInspectInfo | null) => void;
  onSimTick: (formedMaterials: CellMaterialId[], triggeredRecipes: string[]) => void;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;

function clampPan(
  panX: number,
  panY: number,
  zoom: number,
  viewportW: number,
  viewportH: number
): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const maxX = (viewportW * (zoom - 1)) / 2;
  const maxY = (viewportH * (zoom - 1)) / 2;
  return {
    x: Math.max(-maxX, Math.min(maxX, panX)),
    y: Math.max(-maxY, Math.min(maxY, panY)),
  };
}

function getFilterDevicePalette(
  filter: HardwareFilter,
  materialFilter: CellMaterialId[] | undefined,
  world: WorldDef,
  defaultVariant: 'drain' | 'rift' = 'drain'
): {
  stroke: string;
  bg: string;
  badgeBg: string;
  badgeText: string;
} {
  if (materialFilter !== undefined) {
    if (materialFilter.length === 0) {
      return {
        stroke: 'rgba(100, 116, 139, 0.7)',
        bg: 'rgba(100, 116, 139, 0.08)',
        badgeBg: '#475569',
        badgeText: '#e2e8f0',
      };
    }
    if (materialFilter.length === 1) {
      const m = world.materials[materialFilter[0]];
      if (m) {
        const [r, g, b] = m.color;
        return {
          stroke: `rgba(${r}, ${g}, ${b}, 0.9)`,
          bg: `rgba(${r}, ${g}, ${b}, 0.14)`,
          badgeBg: m.hex,
          badgeText: getContrastText(m.color),
        };
      }
    }
    return {
      stroke: 'rgba(34, 211, 238, 0.9)',
      bg: 'rgba(34, 211, 238, 0.11)',
      badgeBg: '#06b6d4',
      badgeText: '#041a1f',
    };
  }

  const { base, intermediate, keystone } = filter;
  if (!base && !intermediate && !keystone) {
    return {
      stroke: 'rgba(100, 116, 139, 0.7)',
      bg: 'rgba(100, 116, 139, 0.08)',
      badgeBg: '#475569',
      badgeText: '#e2e8f0',
    };
  }
  if (keystone && !base && !intermediate) {
    return {
      stroke: 'rgba(192, 132, 252, 0.85)',
      bg: 'rgba(192, 132, 252, 0.11)',
      badgeBg: '#a855f7',
      badgeText: '#faf5ff',
    };
  }
  if (intermediate && !base && !keystone) {
    return {
      stroke: 'rgba(56, 189, 248, 0.85)',
      bg: 'rgba(56, 189, 248, 0.1)',
      badgeBg: '#0ea5e9',
      badgeText: '#f0f9ff',
    };
  }
  if (base && !intermediate && !keystone) {
    return {
      stroke: 'rgba(214, 182, 128, 0.85)',
      bg: 'rgba(214, 182, 128, 0.1)',
      badgeBg: '#c8a165',
      badgeText: '#1c1408',
    };
  }
  if (defaultVariant === 'rift') {
    return {
      stroke: 'rgba(129, 140, 248, 0.88)',
      bg: 'rgba(129, 140, 248, 0.11)',
      badgeBg: '#6366f1',
      badgeText: '#eef2ff',
    };
  }
  return {
    stroke: 'rgba(52, 211, 153, 0.78)',
    bg: 'rgba(52, 211, 153, 0.09)',
    badgeBg: '#10b981',
    badgeText: '#03150e',
  };
}

function getContrastText(rgb: [number, number, number]): string {
  const lum = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
  return lum > 135 ? '#0b0f17' : '#f8fafc';
}

export const SandboxCanvas: React.FC<SandboxCanvasProps> = ({
  simRef,
  world,
  selectedTool,
  brushRadius,
  lineMode,
  eraserFilter,
  eraserMaterialFilter,
  hardwareEraseFilter,
  paused,
  showGrid,
  snappingEnabled,
  workspaceSize,
  moneyRef,
  drains,
  spouts,
  rifts,
  pendingRiftIn,
  selectedHardware,
  onSpend,
  onRefund,
  onAutoEconomy,
  onPlaceDrain,
  onPlaceSpout,
  onPlaceRiftPoint,
  onSelectHardware,
  onHardwareChanged,
  onHoverInspect,
  onSimTick,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageDataRef = useRef<ImageData | null>(null);

  // Refs so the rAF loop always sees latest props without tearing down
  const toolRef = useRef<BrushTool>(selectedTool);
  const radiusRef = useRef<number>(brushRadius);
  const lineModeRef = useRef<boolean>(lineMode);
  const eraserFilterRef = useRef<EraserFilter>(eraserFilter);
  const eraserMaterialFilterRef = useRef<CellMaterialId[] | undefined>(
    eraserMaterialFilter
  );
  const hwEraseFilterRef = useRef<HardwareEraseFilter>(hardwareEraseFilter);
  const pausedRef = useRef<boolean>(paused);
  const showGridRef = useRef<boolean>(showGrid);
  const snappingEnabledRef = useRef<boolean>(snappingEnabled);
  const onSpendRef = useRef(onSpend);
  const onRefundRef = useRef(onRefund);
  const onAutoEconomyRef = useRef(onAutoEconomy);
  const onPlaceDrainRef = useRef(onPlaceDrain);
  const onPlaceSpoutRef = useRef(onPlaceSpout);
  const onPlaceRiftPointRef = useRef(onPlaceRiftPoint);
  const pendingRiftInRef = useRef(pendingRiftIn);
  const onSelectHardwareRef = useRef(onSelectHardware);
  const onHardwareChangedRef = useRef(onHardwareChanged);
  const onHoverInspectRef = useRef(onHoverInspect);
  const onSimTickRef = useRef(onSimTick);

  toolRef.current = selectedTool;
  radiusRef.current = brushRadius;
  lineModeRef.current = lineMode;
  eraserFilterRef.current = eraserFilter;
  eraserMaterialFilterRef.current = eraserMaterialFilter;
  hwEraseFilterRef.current = hardwareEraseFilter;
  pausedRef.current = paused;
  showGridRef.current = showGrid;
  snappingEnabledRef.current = snappingEnabled;
  onSpendRef.current = onSpend;
  onRefundRef.current = onRefund;
  onAutoEconomyRef.current = onAutoEconomy;
  onPlaceDrainRef.current = onPlaceDrain;
  onPlaceSpoutRef.current = onPlaceSpout;
  onPlaceRiftPointRef.current = onPlaceRiftPoint;
  pendingRiftInRef.current = pendingRiftIn;
  onSelectHardwareRef.current = onSelectHardware;
  onHardwareChangedRef.current = onHardwareChanged;
  onHoverInspectRef.current = onHoverInspect;
  onSimTickRef.current = onSimTick;

  // Zoom / Pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  zoomRef.current = zoom;
  panRef.current = pan;

  // Active pointers for painting, Ctrl-drag panning, and 2-finger touch pinch/pan
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{
    dist: number;
    zoom: number;
    panX: number;
    panY: number;
    midX: number;
    midY: number;
  } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    panX: number;
    panY: number;
  } | null>(null);

  // Pointer painting / line-draft / dragging state
  const pointerDownRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const rightClickEraseRef = useRef(false);
  const lastGridPosRef = useRef<{ x: number; y: number } | null>(null);
  const draggingHwRef = useRef<SelectedHardware>(null);
  const wallHistoryPushedRef = useRef(false);
  const lineDraftRef = useRef<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    startSnapped: boolean;
  } | null>(null);
  const [lineDraft, setLineDraft] = useState<{
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    isDiagonal?: boolean;
  } | null>(null);

  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [snapGuide, setSnapGuide] = useState<{
    snapX: number | null;
    snapY: number | null;
  }>({ snapX: null, snapY: null });
  const [lineSnapPoints, setLineSnapPoints] = useState<Array<{ x: number; y: number }>>(
    []
  );
  const [hoveredHardware, setHoveredHardware] = useState<SelectedHardware>(null);
  const [hoveredAura, setHoveredAura] = useState<{
    x: number;
    y: number;
    radius: number;
    color: string;
  } | null>(null);

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Cancel any in-progress line draft or drag when switching tools or world mid-gesture
  useEffect(() => {
    lineDraftRef.current = null;
    setLineDraft(null);
    draggingHwRef.current = null;
    setSnapGuide({ snapX: null, snapY: null });
    setLineSnapPoints([]);
  }, [selectedTool, world.id]);

  // Attach non-passive wheel listener for smooth zoom toward cursor
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;

      const prevZoom = zoomRef.current;
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prevZoom * factor));
      if (Math.abs(nextZoom - prevZoom) < 0.001) return;

      const relX = e.clientX - (rect.left + rect.width / 2);
      const relY = e.clientY - (rect.top + rect.height / 2);
      const ratio = nextZoom / prevZoom;
      const rawPanX = relX - (relX - panRef.current.x) * ratio;
      const rawPanY = relY - (relY - panRef.current.y) * ratio;
      const clamped = clampPan(rawPanX, rawPanY, nextZoom, rect.width, rect.height);

      setZoom(nextZoom);
      setPan(clamped);
    };
    vp.addEventListener('wheel', onWheel, { passive: false });
    return () => vp.removeEventListener('wheel', onWheel);
  }, []);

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
    tool !== 'hw-select' &&
    tool !== 'hw-drain' &&
    tool !== 'hw-spout' &&
    tool !== 'hw-rift';

  const emitHoverInspect = (pos: { x: number; y: number } | null) => {
    if (!pos) {
      setHoveredHardware((prev) => (prev === null ? prev : null));
      setHoveredAura((prev) => (prev === null ? prev : null));
      onHoverInspectRef.current(null);
      return;
    }
    const sim = simRef.current;
    const idx = sim.index(pos.x, pos.y);
    const matId = sim.cells[idx];
    const auraDef = matId !== 0 ? sim.world.materials[matId] : undefined;
    const nextAura =
      auraDef?.auraTransmute
        ? {
            x: pos.x,
            y: pos.y,
            radius: auraDef.auraTransmute.radius,
            color: auraDef.hex,
          }
        : null;
    setHoveredAura((prev) => {
      if (prev === null && nextAura === null) return prev;
      if (
        prev !== null &&
        nextAura !== null &&
        prev.x === nextAura.x &&
        prev.y === nextAura.y &&
        prev.radius === nextAura.radius &&
        prev.color === nextAura.color
      ) {
        return prev;
      }
      return nextAura;
    });
    const hwHit = sim.findHardwareAt(pos.x, pos.y, 3);
    setHoveredHardware((prev) => {
      if (prev === null && hwHit === null) return prev;
      if (
        prev !== null &&
        hwHit !== null &&
        prev.kind === hwHit.kind &&
        prev.id === hwHit.id &&
        (prev.kind !== 'rift' ||
          (hwHit.kind === 'rift' && prev.end === hwHit.end))
      ) {
        return prev;
      }
      return hwHit;
    });
    const wt = sim.walls[idx];
    onHoverInspectRef.current({
      x: pos.x,
      y: pos.y,
      materialId: sim.cells[idx],
      wallType: wt,
      isWall: wt !== 0,
      sunlit: sim.world.supportsSunlight ? sim.isLit(idx) : undefined,
      roofShaded: sim.world.supportsSunlight ? sim.isRoofShaded(idx) : undefined,
      hardware: hwHit,
    });
  };

  const applyStroke = (x0: number, y0: number, x1: number, y1: number) => {
    const sim = simRef.current;
    const tool = rightClickEraseRef.current ? 'eraser' : toolRef.current;
    const r = radiusRef.current;

    if (tool === 'eraser') {
      if (hwEraseFilterRef.current.wall && !wallHistoryPushedRef.current) {
        sim.pushWallHistory();
        wallHistoryPushedRef.current = true;
      }
      const matRes = sim.eraseLine(
        x0,
        y0,
        x1,
        y1,
        r,
        eraserFilterRef.current,
        eraserMaterialFilterRef.current
      );
      const hwRes = sim.eraseHardwareLine(x0, y0, x1, y1, r, hwEraseFilterRef.current);
      const totalRefund = matRes.refunded + hwRes.refunded;
      if (totalRefund > 0) {
        onRefundRef.current(totalRefund);
      }
      if (
        hwRes.removedWalls > 0 ||
        hwRes.removedDrains > 0 ||
        hwRes.removedSpouts > 0 ||
        hwRes.removedRifts > 0
      ) {
        onHardwareChangedRef.current();
      }
      return;
    }

    if (
      tool === 'hw-wall' ||
      tool === 'hw-grate' ||
      tool === 'hw-timber' ||
      tool === 'hw-glass' ||
      tool === 'hw-mwall-0' ||
      tool === 'hw-mwall-1' ||
      tool === 'hw-mwall-2'
    ) {
      if (!wallHistoryPushedRef.current) {
        sim.pushWallHistory();
        wallHistoryPushedRef.current = true;
      }
      const wallType: WallType =
        tool === 'hw-grate'
          ? WallType.GRATE
          : tool === 'hw-timber'
            ? WallType.TIMBER
            : tool === 'hw-glass'
              ? WallType.GLASS
              : tool === 'hw-mwall-0'
                ? WallType.MAGIC_RED
                : tool === 'hw-mwall-1'
                  ? WallType.MAGIC_BLUE
                  : tool === 'hw-mwall-2'
                    ? WallType.MAGIC_GOLD
                    : WallType.STONE;
      const res = sim.paintWallLine(x0, y0, x1, y1, r, moneyRef.current, wallType);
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

  // Main fixed 60 TPS simulation + render loop
  useEffect(() => {
    const HUD_SYNC_INTERVAL_MS = 100;
    const SOUND_SYNC_INTERVAL_MS = 60;
    let rafId = 0;
    const timestep = createFixedTimestep();
    let hudElapsedMs = 0;
    let soundElapsedMs = 0;
    let pendingSoundMask = 0;
    let lastRenderedSim: DustSimulation | null = null;
    let lastRenderedVersion = -1;
    let lastRenderedImageData: ImageData | null = null;
    let lastRenderedShowGrid = showGridRef.current;
    let pendingFormed = new Set<CellMaterialId>();
    let pendingRecipes = new Set<string>();
    let pendingAutoSoldVal = 0;
    let pendingAutoSoldCount = 0;
    let pendingAutoSpentVal = 0;

    const loop = (now: number) => {
      const sim = simRef.current;
      const canvas = canvasRef.current;
      const { steps, dtMs } = advanceFixedTimestep(timestep, now);

      for (let s = 0; s < steps; s++) {
        // Continuous pour while pointer is held down (skip when drafting a straight line)
        if (
          pointerDownRef.current &&
          !panDragRef.current &&
          !pinchStartRef.current &&
          !lineDraftRef.current &&
          lastGridPosRef.current &&
          (rightClickEraseRef.current || isContinuousStrokeTool(toolRef.current))
        ) {
          const { x, y } = lastGridPosRef.current;
          applyStroke(x, y, x, y);
        }

        if (!pausedRef.current) {
          const res = sim.step(moneyRef.current);
          pendingSoundMask |= res.soundMask;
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
      }

      if (canvas) {
        const resized = canvas.width !== sim.width || canvas.height !== sim.height;
        if (resized) {
          canvas.width = sim.width;
          canvas.height = sim.height;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            imageDataRef.current = ctx.createImageData(sim.width, sim.height);
          }
        }
        const needsRender =
          resized ||
          !imageDataRef.current ||
          lastRenderedSim !== sim ||
          lastRenderedVersion !== sim.renderVersion ||
          lastRenderedImageData !== imageDataRef.current ||
          lastRenderedShowGrid !== showGridRef.current;
        if (needsRender) {
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            if (!imageDataRef.current) {
              imageDataRef.current = ctx.createImageData(sim.width, sim.height);
            }
            sim.renderToImageData(imageDataRef.current, showGridRef.current);
            ctx.putImageData(imageDataRef.current, 0, 0);
            lastRenderedSim = sim;
            lastRenderedVersion = sim.renderVersion;
            lastRenderedImageData = imageDataRef.current;
            lastRenderedShowGrid = showGridRef.current;
          }
        }
      }

      // Feed accumulated physics sound flags at ~16 Hz (quantity-independent)
      soundElapsedMs += dtMs;
      if (soundElapsedMs >= SOUND_SYNC_INTERVAL_MS) {
        soundElapsedMs = 0;
        if (!pausedRef.current) {
          soundEngine.updatePhysics(pendingSoundMask);
        }
        pendingSoundMask = 0;
      }

      // Sync React HUD summary ~10 times per second (or immediately when new material/recipe forms)
      hudElapsedMs += dtMs;
      if (
        hudElapsedMs >= HUD_SYNC_INTERVAL_MS ||
        pendingFormed.size > 0 ||
        pendingRecipes.size > 0
      ) {
        hudElapsedMs = 0;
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
        pendingFormed = new Set<CellMaterialId>();
        pendingRecipes = new Set<string>();
        onSimTickRef.current(formed, recipes);
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      soundEngine.silencePhysics();
    };
  }, [simRef]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Allow left, middle (pan), and right (quick-erase) mouse buttons
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1 && e.button !== 2) {
      return;
    }
    soundEngine.unlock();

    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === 'touch') {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger touch gesture: pinch/spread to zoom & swipe to pan
    if (e.pointerType === 'touch' && activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        zoom: zoomRef.current,
        panX: panRef.current.x,
        panY: panRef.current.y,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
      pointerDownRef.current = false;
      pointerIdRef.current = null;
      draggingHwRef.current = null;
      wallHistoryPushedRef.current = false;
      lineDraftRef.current = null;
      setLineDraft(null);
      setSnapGuide({ snapX: null, snapY: null });
      setLineSnapPoints([]);
      return;
    }

    // Desktop pan: Ctrl + click or middle mouse button
    if (e.ctrlKey || e.button === 1) {
      panDragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
      };
      return;
    }

    // Right-click while staging a line cancels the line instead of erasing
    if (e.pointerType === 'mouse' && e.button === 2 && lineDraftRef.current) {
      cancelLineDraft(e.currentTarget);
      return;
    }

    pointerDownRef.current = true;
    pointerIdRef.current = e.pointerId;
    rightClickEraseRef.current = e.pointerType === 'mouse' && e.button === 2;
    wallHistoryPushedRef.current = false;

    const pos = clientToGrid(e.clientX, e.clientY);
    if (!pos) return;
    lastGridPosRef.current = pos;
    setHoverPos(pos);
    emitHoverInspect(pos);

    if (rightClickEraseRef.current) {
      applyStroke(pos.x, pos.y, pos.x, pos.y);
      onSimTickRef.current([], []);
      return;
    }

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
        const snapped = snappingEnabledRef.current
          ? sim.snapHardwarePosition(pos.x, pos.y)
          : { x: pos.x, y: pos.y, snapX: null, snapY: null };
        setSnapGuide({ snapX: null, snapY: null });
        onPlaceDrainRef.current(snapped.x, snapped.y);
      }
      return;
    }

    if (tool === 'hw-spout') {
      const hit = sim.findHardwareAt(pos.x, pos.y, Math.min(3, pickDist));
      if (hit) {
        onSelectHardwareRef.current(hit);
      } else {
        const snapped = snappingEnabledRef.current
          ? sim.snapHardwarePosition(pos.x, pos.y)
          : { x: pos.x, y: pos.y, snapX: null, snapY: null };
        setSnapGuide({ snapX: null, snapY: null });
        onPlaceSpoutRef.current(snapped.x, snapped.y);
      }
      return;
    }

    if (tool === 'hw-rift') {
      if (!pendingRiftInRef.current) {
        const hit = sim.findHardwareAt(pos.x, pos.y, Math.min(3, pickDist));
        if (hit) {
          onSelectHardwareRef.current(hit);
          return;
        }
      }
      const snapped = snappingEnabledRef.current
        ? sim.snapHardwarePosition(pos.x, pos.y)
        : { x: pos.x, y: pos.y, snapX: null, snapY: null };
      setSnapGuide({ snapX: null, snapY: null });
      onPlaceRiftPointRef.current(snapped.x, snapped.y);
      return;
    }

    // Straight-line mode (Line button active OR Shift+drag on desktop)
    if (isContinuousStrokeTool(tool) && (lineModeRef.current || e.shiftKey)) {
      const startSnap = snappingEnabledRef.current
        ? sim.snapLineStart(pos.x, pos.y)
        : { x: pos.x, y: pos.y, snapped: false };
      const draft = {
        x0: startSnap.x,
        y0: startSnap.y,
        x1: startSnap.x,
        y1: startSnap.y,
        startSnapped: startSnap.snapped,
      };
      lineDraftRef.current = draft;
      setLineDraft({ x0: draft.x0, y0: draft.y0, x1: draft.x1, y1: draft.y1 });
      setHoverPos({ x: startSnap.x, y: startSnap.y });
      setLineSnapPoints(startSnap.snapped ? [{ x: startSnap.x, y: startSnap.y }] : []);
      setSnapGuide({ snapX: null, snapY: null });
      return;
    }

    applyStroke(pos.x, pos.y, pos.x, pos.y);
    onSimTickRef.current([], []);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Handle 2-finger pinch/pan
    if (pinchStartRef.current && activePointersRef.current.size >= 2) {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;

      const ps = pinchStartRef.current;
      const nextZoom = Math.max(
        MIN_ZOOM,
        Math.min(MAX_ZOOM, ps.zoom * (dist / ps.dist))
      );
      const ratio = nextZoom / ps.zoom;
      const dx = midX - ps.midX;
      const dy = midY - ps.midY;
      const relMidX = ps.midX - (rect.left + rect.width / 2);
      const relMidY = ps.midY - (rect.top + rect.height / 2);
      const rawPanX = relMidX - (relMidX - ps.panX) * ratio + dx;
      const rawPanY = relMidY - (relMidY - ps.panY) * ratio + dy;
      const clamped = clampPan(rawPanX, rawPanY, nextZoom, rect.width, rect.height);

      setZoom(nextZoom);
      setPan(clamped);
      return;
    }

    // Handle Ctrl+drag / middle-mouse pan
    if (panDragRef.current && panDragRef.current.pointerId === e.pointerId) {
      const vp = viewportRef.current;
      if (!vp) return;
      const rect = vp.getBoundingClientRect();
      const pd = panDragRef.current;
      const clamped = clampPan(
        pd.panX + (e.clientX - pd.startX),
        pd.panY + (e.clientY - pd.startY),
        zoomRef.current,
        rect.width,
        rect.height
      );
      setPan(clamped);
      return;
    }

    const pos = clientToGrid(e.clientX, e.clientY);
    if (!pos) {
      setHoverPos(null);
      setSnapGuide({ snapX: null, snapY: null });
      setLineSnapPoints([]);
      emitHoverInspect(null);
      return;
    }

    emitHoverInspect(pos);

    // Update straight-line draft endpoint with gentle H/V & endpoint snapping
    if (
      pointerDownRef.current &&
      pointerIdRef.current === e.pointerId &&
      lineDraftRef.current
    ) {
      // Chorded right-click while holding left mouse button sets bit 2 in e.buttons
      if (e.pointerType === 'mouse' && (e.buttons & 2) !== 0) {
        cancelLineDraft(e.currentTarget);
        return;
      }
      const curDraft = lineDraftRef.current;
      const endSnap = snappingEnabledRef.current
        ? simRef.current.snapLineEnd(curDraft.x0, curDraft.y0, pos.x, pos.y)
        : { x: pos.x, y: pos.y, axis: null, snappedToEndpoint: false };
      const nextDraft = { ...curDraft, x1: endSnap.x, y1: endSnap.y };
      lineDraftRef.current = nextDraft;
      setLineDraft({
        x0: nextDraft.x0,
        y0: nextDraft.y0,
        x1: nextDraft.x1,
        y1: nextDraft.y1,
        isDiagonal: endSnap.axis === 'diagonal',
      });
      setHoverPos({ x: endSnap.x, y: endSnap.y });
      setSnapGuide({
        snapX: endSnap.axis === 'vertical' ? nextDraft.x0 : null,
        snapY: endSnap.axis === 'horizontal' ? nextDraft.y0 : null,
      });
      const anchors: Array<{ x: number; y: number }> = [];
      if (nextDraft.startSnapped) {
        anchors.push({ x: nextDraft.x0, y: nextDraft.y0 });
      }
      if (endSnap.snappedToEndpoint) {
        anchors.push({ x: endSnap.x, y: endSnap.y });
      }
      setLineSnapPoints(anchors);
      lastGridPosRef.current = { x: endSnap.x, y: endSnap.y };
      return;
    }

    // Show gentle snap preview when placing Drain, Spout, or Rift
    if (
      toolRef.current === 'hw-drain' ||
      toolRef.current === 'hw-spout' ||
      toolRef.current === 'hw-rift'
    ) {
      const snapped = snappingEnabledRef.current
        ? simRef.current.snapHardwarePosition(pos.x, pos.y)
        : { x: pos.x, y: pos.y, snapX: null, snapY: null };
      setHoverPos({ x: snapped.x, y: snapped.y });
      setSnapGuide({ snapX: snapped.snapX, snapY: snapped.snapY });
      if (lineSnapPoints.length > 0) setLineSnapPoints([]);
    } else if (toolRef.current === 'hw-select' && draggingHwRef.current) {
      const target = draggingHwRef.current;
      const snapped = snappingEnabledRef.current
        ? simRef.current.snapHardwarePosition(
            pos.x,
            pos.y,
            target.kind,
            target.id,
            target.kind === 'rift' ? target.end : undefined
          )
        : { x: pos.x, y: pos.y, snapX: null, snapY: null };
      setHoverPos({ x: snapped.x, y: snapped.y });
      setSnapGuide({ snapX: snapped.snapX, snapY: snapped.snapY });
      if (lineSnapPoints.length > 0) setLineSnapPoints([]);
    } else if (
      !pointerDownRef.current &&
      isContinuousStrokeTool(toolRef.current) &&
      (lineModeRef.current || e.shiftKey)
    ) {
      const startSnap = snappingEnabledRef.current
        ? simRef.current.snapLineStart(pos.x, pos.y)
        : { x: pos.x, y: pos.y, snapped: false };
      setHoverPos({ x: startSnap.x, y: startSnap.y });
      setLineSnapPoints(startSnap.snapped ? [{ x: startSnap.x, y: startSnap.y }] : []);
      if (snapGuide.snapX !== null || snapGuide.snapY !== null) {
        setSnapGuide({ snapX: null, snapY: null });
      }
    } else {
      setHoverPos(pos);
      if (snapGuide.snapX !== null || snapGuide.snapY !== null) {
        setSnapGuide({ snapX: null, snapY: null });
      }
      if (lineSnapPoints.length > 0) {
        setLineSnapPoints([]);
      }
    }

    if (!pointerDownRef.current || pointerIdRef.current !== e.pointerId) {
      return;
    }

    if (toolRef.current === 'hw-select' && draggingHwRef.current) {
      const target = draggingHwRef.current;
      const snapped = snappingEnabledRef.current
        ? simRef.current.snapHardwarePosition(
            pos.x,
            pos.y,
            target.kind,
            target.id,
            target.kind === 'rift' ? target.end : undefined
          )
        : { x: pos.x, y: pos.y, snapX: null, snapY: null };
      const moved =
        target.kind === 'drain'
          ? simRef.current.moveDrain(target.id, snapped.x, snapped.y)
          : target.kind === 'spout'
            ? simRef.current.moveSpout(target.id, snapped.x, snapped.y)
            : simRef.current.moveRiftEnd(target.id, target.end, snapped.x, snapped.y);
      if (moved) {
        onHardwareChangedRef.current();
      }
      lastGridPosRef.current = { x: snapped.x, y: snapped.y };
      return;
    }

    if (!rightClickEraseRef.current && !isContinuousStrokeTool(toolRef.current)) {
      return;
    }

    const prev = lastGridPosRef.current ?? pos;
    applyStroke(prev.x, prev.y, pos.x, pos.y);
    lastGridPosRef.current = pos;
  };

  const finishPointer = (pointerId: number, commitLine: boolean) => {
    activePointersRef.current.delete(pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (panDragRef.current && panDragRef.current.pointerId === pointerId) {
      panDragRef.current = null;
    }
    if (pointerIdRef.current === pointerId) {
      if (lineDraftRef.current) {
        const { x0, y0, x1, y1 } = lineDraftRef.current;
        lineDraftRef.current = null;
        setLineDraft(null);
        if (commitLine) {
          applyStroke(x0, y0, x1, y1);
          if (toolRef.current !== 'eraser' && (x0 !== x1 || y0 !== y1)) {
            simRef.current.recordLineEndpoints(x0, y0, x1, y1);
          }
          onSimTickRef.current([], []);
        }
      }
      pointerDownRef.current = false;
      pointerIdRef.current = null;
      rightClickEraseRef.current = false;
      lastGridPosRef.current = null;
      draggingHwRef.current = null;
      wallHistoryPushedRef.current = false;
      setSnapGuide({ snapX: null, snapY: null });
      setLineSnapPoints([]);
    }
  };

  const cancelLineDraft = (target?: HTMLDivElement | null) => {
    if (
      target &&
      pointerIdRef.current !== null &&
      target.hasPointerCapture(pointerIdRef.current)
    ) {
      target.releasePointerCapture(pointerIdRef.current);
    }
    pointerDownRef.current = false;
    pointerIdRef.current = null;
    rightClickEraseRef.current = false;
    lineDraftRef.current = null;
    setLineDraft(null);
    setSnapGuide({ snapX: null, snapY: null });
    setLineSnapPoints([]);
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2 && lineDraftRef.current) {
      e.preventDefault();
      cancelLineDraft(e.currentTarget);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    finishPointer(e.pointerId, true);
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    finishPointer(e.pointerId, false);
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
    setSnapGuide({ snapX: null, snapY: null });
    setLineSnapPoints([]);
    emitHoverInspect(null);
  };

  let previewColor = '#38bdf8';
  let previewRadius = brushRadius;
  if (selectedTool === 'eraser') {
    previewColor = '#f87171';
  } else if (selectedTool === 'hw-wall') {
    previewColor = '#94a3b8';
  } else if (selectedTool === 'hw-grate') {
    previewColor = '#7dd3fc';
  } else if (selectedTool === 'hw-timber') {
    previewColor = '#c08448';
  } else if (selectedTool === 'hw-glass') {
    previewColor = '#67e8f9';
  } else if (selectedTool === 'hw-mwall-0') {
    previewColor = MAGIC_WALL_META[0].hex;
  } else if (selectedTool === 'hw-mwall-1') {
    previewColor = MAGIC_WALL_META[1].hex;
  } else if (selectedTool === 'hw-mwall-2') {
    previewColor = MAGIC_WALL_META[2].hex;
  } else if (selectedTool === 'hw-drain') {
    previewColor = '#34d399';
    previewRadius = DRAIN_SIZE_TIERS[0].radius;
  } else if (selectedTool === 'hw-spout') {
    previewColor = '#c084fc';
    previewRadius = 1;
  } else if (selectedTool === 'hw-rift') {
    previewColor = pendingRiftIn ? '#22d3ee' : '#818cf8';
    previewRadius = RIFT_SIZE_TIERS[0].radius;
  } else if (selectedTool === 'hw-select') {
    previewColor = '#facc15';
    previewRadius = 2;
  } else {
    previewColor = world.materials[selectedTool]?.hex ?? '#38bdf8';
  }

  const diameterPct = ((previewRadius * 2 + 1) / workspaceSize) * 100;

  let lineMeasure: { text: string; leftPct: number; topPct: number } | null = null;
  if (lineDraft) {
    const adx = Math.abs(lineDraft.x1 - lineDraft.x0);
    const ady = Math.abs(lineDraft.y1 - lineDraft.y0);
    const cellLen = Math.max(adx, ady) + 1;
    let unitCost = 0;
    if (selectedTool === 'hw-wall') {
      unitCost = WALL_COST;
    } else if (selectedTool === 'hw-grate') {
      unitCost = GRATE_COST;
    } else if (selectedTool === 'hw-timber') {
      unitCost = TIMBER_WALL_COST;
    } else if (selectedTool === 'hw-glass') {
      unitCost = GLASS_WALL_COST;
    } else if (
      selectedTool === 'hw-mwall-0' ||
      selectedTool === 'hw-mwall-1' ||
      selectedTool === 'hw-mwall-2'
    ) {
      const ch = Number(selectedTool.slice(-1));
      unitCost = MAGIC_WALL_META[ch]?.cost ?? 0;
    } else if (typeof selectedTool === 'number') {
      unitCost = world.materials[selectedTool]?.buyCost ?? 0;
    }
    const lenLabel =
      adx > 0 && ady > 0
        ? `${cellLen} (Δ${adx}×${ady})`
        : adx > 0
          ? `${cellLen} cells →`
          : ady > 0
            ? `${cellLen} cells ↓`
            : '1 cell';
    const costLabel =
      unitCost > 0 && brushRadius === 0
        ? ` · ${formatMoney(cellLen * unitCost, world.currencySymbol)}`
        : '';
    const midX = (lineDraft.x0 + lineDraft.x1) / 2;
    const midY = (lineDraft.y0 + lineDraft.y1) / 2;
    const rawLeft = ((midX + 0.5) / workspaceSize) * 100;
    const rawTop = ((midY + 0.5) / workspaceSize) * 100;
    lineMeasure = {
      text: `${lenLabel}${costLabel}`,
      leftPct: Math.max(16, Math.min(84, rawLeft)),
      topPct: Math.max(8, Math.min(92, rawTop - 5)),
    };
  }

  return (
    <div className="canvas-frame">
      <div
        ref={viewportRef}
        className={`canvas-aspect ${paused ? 'paused' : ''}`}
        onPointerDown={handlePointerDown}
        onMouseDown={handleMouseDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerCancel}
        onPointerLeave={handlePointerLeave}
        onContextMenu={(e) => {
          e.preventDefault();
          if (lineDraftRef.current) {
            cancelLineDraft(e.currentTarget);
          }
        }}
      >
        <div
          className="canvas-zoom-layer"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          <canvas ref={canvasRef} className="sim-canvas" />

          {/* Placed Hardware Overlays */}
          <div className="hw-overlay-layer" aria-hidden="true">
            {lineDraft && (
              <svg
                className="line-preview-svg"
                viewBox={`0 0 ${workspaceSize} ${workspaceSize}`}
                preserveAspectRatio="none"
              >
                <line
                  x1={lineDraft.x0 + 0.5}
                  y1={lineDraft.y0 + 0.5}
                  x2={lineDraft.x1 + 0.5}
                  y2={lineDraft.y1 + 0.5}
                  stroke={previewColor}
                  strokeOpacity={0.65}
                  strokeWidth={brushRadius * 2 + 1}
                  strokeLinecap="round"
                />
                <line
                  x1={lineDraft.x0 + 0.5}
                  y1={lineDraft.y0 + 0.5}
                  x2={lineDraft.x1 + 0.5}
                  y2={lineDraft.y1 + 0.5}
                  stroke={lineDraft.isDiagonal ? '#facc15' : '#ffffff'}
                  strokeOpacity={0.9}
                  strokeWidth={Math.max(0.5, workspaceSize * 0.004)}
                  strokeDasharray="2 2"
                />
              </svg>
            )}

            {snapGuide.snapX !== null && (
              <div
                className="snap-guide-line vertical"
                style={{
                  left: `${((snapGuide.snapX + 0.5) / workspaceSize) * 100}%`,
                }}
              />
            )}
            {snapGuide.snapY !== null && (
              <div
                className="snap-guide-line horizontal"
                style={{
                  top: `${((snapGuide.snapY + 0.5) / workspaceSize) * 100}%`,
                }}
              />
            )}

            {lineSnapPoints.map((pt, idx) => (
              <div
                key={`line-snap-${idx}-${pt.x}-${pt.y}`}
                className="line-snap-anchor"
                style={{
                  left: `${((pt.x + 0.5) / workspaceSize) * 100}%`,
                  top: `${((pt.y + 0.5) / workspaceSize) * 100}%`,
                }}
              />
            ))}

            {hoveredAura && (
              <div
                className="aura-hint-ring"
                style={{
                  left: `${((hoveredAura.x + 0.5) / workspaceSize) * 100}%`,
                  top: `${((hoveredAura.y + 0.5) / workspaceSize) * 100}%`,
                  width: `${((hoveredAura.radius * 2 + 1) / workspaceSize) * 100}%`,
                  height: `${((hoveredAura.radius * 2 + 1) / workspaceSize) * 100}%`,
                  borderColor: hoveredAura.color,
                  boxShadow: `0 0 10px ${hoveredAura.color}55`,
                }}
              />
            )}

            {drains.map((d) => {
              const tier = DRAIN_SIZE_TIERS[d.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
              const ringPct = ((tier.radius * 2 + 1) / workspaceSize) * 100;
              const isSelected =
                selectedHardware?.kind === 'drain' && selectedHardware.id === d.id;
              const isHovered =
                hoveredHardware?.kind === 'drain' && hoveredHardware.id === d.id;
              const palette = getFilterDevicePalette(
                d.filter,
                d.materialFilter,
                world,
                'drain'
              );
              return (
                <React.Fragment key={`drain-${d.id}`}>
                  <div
                    className={`hw-drain-ring ${isSelected ? 'selected' : ''} ${
                      isHovered ? 'hovered' : ''
                    }`}
                    style={{
                      left: `${((d.x + 0.5) / workspaceSize) * 100}%`,
                      top: `${((d.y + 0.5) / workspaceSize) * 100}%`,
                      width: `${ringPct}%`,
                      height: `${ringPct}%`,
                      borderColor: isSelected ? undefined : palette.stroke,
                      backgroundColor: isSelected ? undefined : palette.bg,
                    }}
                  />
                  <div
                    className={`hw-node-marker drain-marker ${isSelected ? 'selected' : ''} ${
                      isHovered ? 'hovered' : ''
                    }`}
                    style={{
                      left: `${((d.x + 0.5) / workspaceSize) * 100}%`,
                      top: `${((d.y + 0.5) / workspaceSize) * 100}%`,
                      backgroundColor: palette.badgeBg,
                      color: palette.badgeText,
                    }}
                  >
                    D{d.id}
                  </div>
                </React.Fragment>
              );
            })}

            {spouts.map((s) => {
              const mat = world.materials[s.materialId] ?? world.materials[world.starterMaterialId];
              const isSelected =
                selectedHardware?.kind === 'spout' && selectedHardware.id === s.id;
              const isHovered =
                hoveredHardware?.kind === 'spout' && hoveredHardware.id === s.id;
              return (
                <div
                  key={`spout-${s.id}`}
                  className={`hw-node-marker spout-marker ${isSelected ? 'selected' : ''} ${
                    isHovered ? 'hovered' : ''
                  } ${s.paused ? 'is-paused' : ''}`}
                  style={{
                    left: `${((s.x + 0.5) / workspaceSize) * 100}%`,
                    top: `${((s.y + 0.5) / workspaceSize) * 100}%`,
                    backgroundColor: mat.hex,
                    color: getContrastText(mat.color),
                  }}
                >
                  S{s.id}
                  {!s.paused && (
                    <span
                      className="spout-emit-arrow"
                      style={{ borderTopColor: mat.hex }}
                    />
                  )}
                </div>
              );
            })}

            {/* Arcane Rift Connectors (SVG arrows) & Pending Rift Preview */}
            {(rifts.length > 0 || pendingRiftIn) && (
              <svg
                className="line-preview-svg rift-links-svg"
                viewBox={`0 0 ${workspaceSize} ${workspaceSize}`}
                preserveAspectRatio="none"
              >
                {rifts.map((rf) => {
                  const isSelected =
                    selectedHardware?.kind === 'rift' && selectedHardware.id === rf.id;
                  const isHovered =
                    hoveredHardware?.kind === 'rift' && hoveredHardware.id === rf.id;
                  const palette = getFilterDevicePalette(
                    rf.filter,
                    rf.materialFilter,
                    world,
                    'rift'
                  );
                  const x1 = rf.inX + 0.5;
                  const y1 = rf.inY + 0.5;
                  const x2 = rf.outX + 0.5;
                  const y2 = rf.outY + 0.5;
                  const mx = (x1 + x2) / 2;
                  const my = (y1 + y2) / 2;
                  const ang = Math.atan2(y2 - y1, x2 - x1);
                  const headLen = Math.max(1.8, workspaceSize * 0.018);
                  const ax1 = mx - headLen * Math.cos(ang - 0.52);
                  const ay1 = my - headLen * Math.sin(ang - 0.52);
                  const ax2 = mx - headLen * Math.cos(ang + 0.52);
                  const ay2 = my - headLen * Math.sin(ang + 0.52);
                  const strokeCol = isSelected ? '#facc15' : palette.badgeBg;
                  const opacity = rf.paused
                    ? 0.28
                    : isSelected || isHovered
                      ? 0.9
                      : 0.52;
                  const sw = Math.max(0.45, workspaceSize * (isSelected ? 0.0055 : 0.004));
                  return (
                    <g key={`rift-link-${rf.id}`} opacity={opacity}>
                      <line
                        x1={x1}
                        y1={y1}
                        x2={x2}
                        y2={y2}
                        stroke={strokeCol}
                        strokeWidth={sw}
                        strokeDasharray={`${Math.max(1.4, workspaceSize * 0.015)} ${Math.max(1.1, workspaceSize * 0.012)}`}
                      />
                      <polyline
                        points={`${ax1},${ay1} ${mx},${my} ${ax2},${ay2}`}
                        fill="none"
                        stroke={strokeCol}
                        strokeWidth={sw * 1.25}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </g>
                  );
                })}
                {pendingRiftIn && hoverPos && (
                  <line
                    x1={pendingRiftIn.x + 0.5}
                    y1={pendingRiftIn.y + 0.5}
                    x2={hoverPos.x + 0.5}
                    y2={hoverPos.y + 0.5}
                    stroke="#22d3ee"
                    strokeOpacity={0.85}
                    strokeWidth={Math.max(0.5, workspaceSize * 0.0045)}
                    strokeDasharray="2 2"
                  />
                )}
              </svg>
            )}

            {pendingRiftIn && (
              <>
                <div
                  className="hw-rift-ring rift-in pending"
                  style={{
                    left: `${((pendingRiftIn.x + 0.5) / workspaceSize) * 100}%`,
                    top: `${((pendingRiftIn.y + 0.5) / workspaceSize) * 100}%`,
                    width: `${((RIFT_SIZE_TIERS[0].radius * 2 + 1) / workspaceSize) * 100}%`,
                    height: `${((RIFT_SIZE_TIERS[0].radius * 2 + 1) / workspaceSize) * 100}%`,
                  }}
                />
                <div
                  className="hw-node-marker rift-marker pending"
                  style={{
                    left: `${((pendingRiftIn.x + 0.5) / workspaceSize) * 100}%`,
                    top: `${((pendingRiftIn.y + 0.5) / workspaceSize) * 100}%`,
                  }}
                >
                  IN
                </div>
              </>
            )}

            {rifts.map((rf) => {
              const tier = RIFT_SIZE_TIERS[rf.sizeLevel] ?? RIFT_SIZE_TIERS[0];
              const ringPct = ((tier.radius * 2 + 1) / workspaceSize) * 100;
              const isSelectedPair =
                selectedHardware?.kind === 'rift' && selectedHardware.id === rf.id;
              const isSelectedIn = isSelectedPair && selectedHardware.end === 'in';
              const isSelectedOut = isSelectedPair && selectedHardware.end === 'out';
              const isHoveredIn =
                hoveredHardware?.kind === 'rift' &&
                hoveredHardware.id === rf.id &&
                hoveredHardware.end === 'in';
              const isHoveredOut =
                hoveredHardware?.kind === 'rift' &&
                hoveredHardware.id === rf.id &&
                hoveredHardware.end === 'out';
              const palette = getFilterDevicePalette(
                rf.filter,
                rf.materialFilter,
                world,
                'rift'
              );
              return (
                <React.Fragment key={`rift-${rf.id}`}>
                  <div
                    className={`hw-rift-ring rift-in ${isSelectedIn ? 'selected' : ''} ${
                      isHoveredIn ? 'hovered' : ''
                    } ${rf.paused ? 'is-paused' : ''}`}
                    style={{
                      left: `${((rf.inX + 0.5) / workspaceSize) * 100}%`,
                      top: `${((rf.inY + 0.5) / workspaceSize) * 100}%`,
                      width: `${ringPct}%`,
                      height: `${ringPct}%`,
                      borderColor: isSelectedIn ? undefined : palette.stroke,
                      backgroundColor: isSelectedIn ? undefined : palette.bg,
                    }}
                  />
                  <div
                    className={`hw-node-marker rift-marker ${isSelectedIn ? 'selected' : ''} ${
                      isHoveredIn ? 'hovered' : ''
                    } ${rf.paused ? 'is-paused' : ''}`}
                    style={{
                      left: `${((rf.inX + 0.5) / workspaceSize) * 100}%`,
                      top: `${((rf.inY + 0.5) / workspaceSize) * 100}%`,
                      backgroundColor: palette.badgeBg,
                      color: palette.badgeText,
                    }}
                  >
                    R{rf.id}▸
                  </div>
                  <div
                    className={`hw-rift-ring rift-out ${isSelectedOut ? 'selected' : ''} ${
                      isHoveredOut ? 'hovered' : ''
                    } ${rf.paused ? 'is-paused' : ''}`}
                    style={{
                      left: `${((rf.outX + 0.5) / workspaceSize) * 100}%`,
                      top: `${((rf.outY + 0.5) / workspaceSize) * 100}%`,
                      width: `${ringPct}%`,
                      height: `${ringPct}%`,
                      borderColor: isSelectedOut ? undefined : palette.stroke,
                    }}
                  />
                  <div
                    className={`hw-node-marker rift-marker rift-out-marker ${
                      isSelectedOut ? 'selected' : ''
                    } ${isHoveredOut ? 'hovered' : ''} ${rf.paused ? 'is-paused' : ''}`}
                    style={{
                      left: `${((rf.outX + 0.5) / workspaceSize) * 100}%`,
                      top: `${((rf.outY + 0.5) / workspaceSize) * 100}%`,
                      borderColor: palette.badgeBg,
                      color: '#f8fafc',
                    }}
                  >
                    ▸R{rf.id}
                  </div>
                </React.Fragment>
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
            >
              {selectedTool === 'hw-spout' && (
                <span
                  className="spout-emit-arrow placement"
                  style={{ borderTopColor: previewColor }}
                />
              )}
            </div>
          )}

          {lineMeasure && (
            <div
              className="line-measure-badge"
              style={{
                left: `${lineMeasure.leftPct}%`,
                top: `${lineMeasure.topPct}%`,
              }}
            >
              {lineMeasure.text}
            </div>
          )}
        </div>

        {zoom > 1.01 && (
          <button
            type="button"
            className="zoom-reset-badge"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={resetView}
            title="Reset zoom and pan"
          >
            {zoom.toFixed(1)}× Reset
          </button>
        )}

        {paused && <div className="paused-badge">PAUSED — Staging Mode</div>}
      </div>
    </div>
  );
};
