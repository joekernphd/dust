import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  Cpu,
  Download,
  FlaskConical,
  Flower2,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Pin,
  Play,
  RotateCcw,
  Settings,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import {
  BLUEPRINT_SLOT_COUNT,
  ReactorBlueprint,
  applyBlueprint,
  canLoadBlueprint,
  captureBlueprint,
} from './engine/blueprints';
import {
  DEFAULT_DRAIN_FILTER,
  DEFAULT_HARDWARE_ERASE_FILTER,
  DEFAULT_RIFT_FILTER,
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DRAIN_UNLOCK_PHASE,
  DrainNode,
  GLASS_UNLOCK_PHASE,
  GLASS_WALL_COST,
  GRATE_COST,
  GRATE_UNLOCK_PHASE,
  HardwareEraseFilter,
  HardwareFilter,
  MAGIC_WALL_META,
  MagicWallChannel,
  RIFT_BASE_COST,
  RIFT_SIZE_TIERS,
  RIFT_UNLOCK_PHASE,
  RiftNode,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SPOUT_UNLOCK_PHASE,
  SpoutNode,
  TIMBER_UNLOCK_PHASE,
  TIMBER_WALL_COST,
  WALL_COST,
  WALL_UNLOCK_PHASE,
  WallType,
} from './engine/hardware';
import { MaterialCategory } from './engine/materials';
import { SpecificMaterialFilter } from './components/SpecificMaterialFilter';
import {
  ALL_ERASER_FILTER,
  DustSimulation,
  EraserFilter,
  WorkspaceSummary,
} from './engine/simulation';
import { DEFAULT_WORLD_ID, WORLD_ORDER, getWorldDef } from './engine/worldRegistry';
import {
  CellMaterialId,
  WorldDef,
  WorldId,
  getWorldUnlockedMaterialsForPhase,
} from './engine/worlds';
import {
  SavedAppState,
  SavedWorldState,
  clearSavedGame,
  createAllEmptyWorldStates,
  createEmptyWorldState,
  decodeGrid,
  encodeGrid,
  exportSavedGameJson,
  getWorldSchemaVersion,
  loadMultiWorldGame,
  parseSavedAppStateJson,
  saveMultiWorldGame,
} from './state/persistence';
import { formatMoney } from './utils/format';
import {
  BrushTool,
  HoverInspectInfo,
  SandboxCanvas,
  SelectedHardware,
} from './components/SandboxCanvas';
import { MaterialPalette } from './components/MaterialPalette';
import { ShopPanel } from './components/ShopPanel';
import { HardwarePanel } from './components/HardwarePanel';
import { RecipeCodex } from './components/RecipeCodex';
import { SoundDebugPanel } from './components/SoundDebugPanel';
import { WorkspaceContents } from './components/WorkspaceContents';

type SideTab = 'shop' | 'hardware' | 'recipes' | 'contents';

interface ToastMessage {
  id: number;
  text: string;
  accent?: string;
}

function buildSimFromWorldSave(
  worldDef: WorldDef,
  saved: SavedWorldState
): DustSimulation {
  const tier = worldDef.workspaceTiers[saved.workspaceLevel] ?? worldDef.workspaceTiers[0];
  const savedW = saved.gridWidth > 0 ? saved.gridWidth : tier.size;
  const savedH = saved.gridHeight > 0 ? saved.gridHeight : tier.size;
  const sim = new DustSimulation(savedW, savedH, worldDef);
  if (saved.gridBase64) {
    try {
      sim.loadCells(savedW, savedH, decodeGrid(saved.gridBase64));
    } catch {
      // Fallback to clean grid if corrupt
    }
  }
  try {
    const rawWalls = saved.wallsBase64 ? decodeGrid(saved.wallsBase64) : null;
    sim.loadHardware(
      rawWalls,
      saved.drains,
      saved.spouts,
      saved.magicGates,
      saved.rifts
    );
  } catch {
    // Fallback to no hardware if corrupt
  }
  if (sim.width !== tier.size || sim.height !== tier.size) {
    sim.resize(tier.size, tier.size);
  }
  sim.loadStockpile(saved.stockpile);
  return sim;
}

function createInitialState() {
  const savedApp = loadMultiWorldGame();
  if (savedApp) {
    const activeWorld = savedApp.activeWorld;
    const worldDef = getWorldDef(activeWorld);
    const activeSave = savedApp.worlds[activeWorld];
    const sim = buildSimFromWorldSave(worldDef, activeSave);
    return {
      activeWorld,
      unlockedWorlds: savedApp.unlockedWorlds,
      wideMode: savedApp.wideMode,
      showGrid: savedApp.showGrid ?? true,
      snappingEnabled: savedApp.snappingEnabled ?? true,
      leftyMode: savedApp.leftyMode ?? false,
      soundEnabled: savedApp.soundEnabled ?? true,
      soundVolume: savedApp.soundVolume ?? 0.7,
      worlds: savedApp.worlds,
      sim,
      activeSave,
    };
  }

  const worlds = createAllEmptyWorldStates();
  const defaultWorldDef = getWorldDef(DEFAULT_WORLD_ID);
  const sim = buildSimFromWorldSave(defaultWorldDef, worlds[DEFAULT_WORLD_ID]);
  return {
    activeWorld: DEFAULT_WORLD_ID,
    unlockedWorlds: [DEFAULT_WORLD_ID] as WorldId[],
    wideMode: true,
    showGrid: true,
    snappingEnabled: true,
    leftyMode: false,
    soundEnabled: true,
    soundVolume: 0.7,
    worlds,
    sim,
    activeSave: worlds[DEFAULT_WORLD_ID],
  };
}

export const App: React.FC = () => {
  const initialRef = useRef<ReturnType<typeof createInitialState> | null>(null);
  if (!initialRef.current) {
    initialRef.current = createInitialState();
  }

  const [activeWorld, setActiveWorld] = useState<WorldId>(
    initialRef.current.activeWorld
  );
  const activeWorldRef = useRef<WorldId>(activeWorld);
  activeWorldRef.current = activeWorld;

  const [unlockedWorlds, setUnlockedWorlds] = useState<WorldId[]>(
    initialRef.current.unlockedWorlds
  );
  const unlockedWorldsRef = useRef<WorldId[]>(unlockedWorlds);
  unlockedWorldsRef.current = unlockedWorlds;

  const savedWorldsRef = useRef<Record<WorldId, SavedWorldState>>(
    initialRef.current.worlds
  );

  const world = useMemo(() => getWorldDef(activeWorld), [activeWorld]);
  const cur = world.currencySymbol;

  const simRef = useRef<DustSimulation>(initialRef.current.sim);
  const initSave = initialRef.current.activeSave;

  const [money, setMoney] = useState<number>(initSave.money);
  const moneyRef = useRef<number>(money);
  moneyRef.current = money;

  const [lifetimeEarned, setLifetimeEarned] = useState<number>(
    initSave.lifetimeEarned
  );
  const lifetimeEarnedRef = useRef<number>(lifetimeEarned);
  lifetimeEarnedRef.current = lifetimeEarned;

  const [totalSoldParticles, setTotalSoldParticles] = useState<number>(
    initSave.totalSoldParticles
  );
  const totalSoldParticlesRef = useRef<number>(totalSoldParticles);
  totalSoldParticlesRef.current = totalSoldParticles;

  const [phase, setPhase] = useState<number>(initSave.phase);
  const [workspaceLevel, setWorkspaceLevel] = useState<number>(
    initSave.workspaceLevel
  );
  const [maxWorkspaceLevel, setMaxWorkspaceLevel] = useState<number>(
    initSave.maxWorkspaceLevel
  );
  const [brushLevel, setBrushLevel] = useState<number>(initSave.brushLevel);

  const unlockedMaterials = useMemo(
    () => getWorldUnlockedMaterialsForPhase(world, phase),
    [world, phase]
  );
  const [discoveredMaterials, setDiscoveredMaterials] = useState<Set<CellMaterialId>>(
    () => new Set<CellMaterialId>(initSave.discoveredMaterials)
  );
  const discoveredMaterialsRef = useRef<Set<CellMaterialId>>(discoveredMaterials);
  discoveredMaterialsRef.current = discoveredMaterials;
  const [discoveredRecipes, setDiscoveredRecipes] = useState<Set<string>>(
    () => new Set<string>(initSave.discoveredRecipes)
  );
  const discoveredRecipesRef = useRef<Set<string>>(discoveredRecipes);
  discoveredRecipesRef.current = discoveredRecipes;
  const [pinnedRecipes, setPinnedRecipes] = useState<Set<string>>(
    () => new Set<string>(initSave.pinnedRecipes)
  );
  const [blueprints, setBlueprints] = useState<Array<ReactorBlueprint | null>>(
    initSave.blueprints
  );

  const [selectedTool, setSelectedTool] = useState<BrushTool>(
    () => getWorldDef(initialRef.current!.activeWorld).starterMaterialId
  );
  const [eraserFilter, setEraserFilter] = useState<EraserFilter>(() => ({
    ...ALL_ERASER_FILTER,
  }));
  const [eraserMaterialFilter, setEraserMaterialFilter] = useState<
    CellMaterialId[] | undefined
  >(undefined);
  const lastEraserSpecificRef = useRef<CellMaterialId[]>([]);
  const lastEraserHwByModeRef = useRef<{
    categories: HardwareEraseFilter;
    specific: HardwareEraseFilter;
  }>({
    categories: { ...DEFAULT_HARDWARE_ERASE_FILTER },
    specific: { ...DEFAULT_HARDWARE_ERASE_FILTER },
  });
  const [sellFilter, setSellFilter] = useState<EraserFilter>(() => ({
    ...initSave.sellFilter,
  }));
  const [sellMaterialFilter, setSellMaterialFilter] = useState<
    CellMaterialId[] | undefined
  >(() =>
    initSave.sellMaterialFilter ? [...initSave.sellMaterialFilter] : undefined
  );
  const lastSellSpecificRef = useRef<CellMaterialId[]>(
    initSave.sellMaterialFilter ? [...initSave.sellMaterialFilter] : []
  );
  const [sellHardwareFilter, setSellHardwareFilter] = useState<HardwareEraseFilter>(
    () => ({ ...initSave.sellHardwareFilter })
  );
  const lastSellHwByModeRef = useRef<{
    categories: HardwareEraseFilter;
    specific: HardwareEraseFilter;
  }>({
    categories:
      initSave.sellMaterialFilter === undefined
        ? { ...initSave.sellHardwareFilter }
        : { ...DEFAULT_HARDWARE_ERASE_FILTER },
    specific:
      initSave.sellMaterialFilter !== undefined
        ? { ...initSave.sellHardwareFilter }
        : { ...DEFAULT_HARDWARE_ERASE_FILTER },
  });
  const [sellFilterOpen, setSellFilterOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [soundDebugOpen, setSoundDebugOpen] = useState<boolean>(false);
  const [resetTaps, setResetTaps] = useState<number>(0);
  const sellPopoverRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [wideMode, setWideMode] = useState<boolean>(initialRef.current.wideMode);
  const [showGrid, setShowGrid] = useState<boolean>(initialRef.current.showGrid);
  const [snappingEnabled, setSnappingEnabled] = useState<boolean>(
    initialRef.current.snappingEnabled
  );
  const [leftyMode, setLeftyMode] = useState<boolean>(
    initialRef.current.leftyMode
  );
  const [soundEnabled, setSoundEnabled] = useState<boolean>(
    initialRef.current.soundEnabled
  );
  const [soundVolume, setSoundVolume] = useState<number>(
    initialRef.current.soundVolume
  );
  const [hardwareEraseFilter, setHardwareEraseFilter] =
    useState<HardwareEraseFilter>(() => ({ ...DEFAULT_HARDWARE_ERASE_FILTER }));
  const [placementDrainFilter, setPlacementDrainFilter] = useState<HardwareFilter>(
    () => ({ ...DEFAULT_DRAIN_FILTER })
  );
  const [placementRiftFilter, setPlacementRiftFilter] = useState<HardwareFilter>(
    () => ({ ...DEFAULT_RIFT_FILTER })
  );
  const [pendingRiftIn, setPendingRiftIn] = useState<{ x: number; y: number } | null>(
    null
  );
  const [placementSpoutMaterial, setPlacementSpoutMaterial] = useState<CellMaterialId>(
    () => getWorldDef(initialRef.current!.activeWorld).starterMaterialId
  );
  const [selectedHardware, setSelectedHardware] = useState<SelectedHardware>(null);
  const [drains, setDrains] = useState<DrainNode[]>(() =>
    simRef.current.drains.map((d) => ({
      ...d,
      filter: { ...d.filter },
      materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
    }))
  );
  const [spouts, setSpouts] = useState<SpoutNode[]>(() =>
    simRef.current.spouts.map((s) => ({ ...s }))
  );
  const [rifts, setRifts] = useState<RiftNode[]>(() =>
    simRef.current.rifts.map((rf) => ({
      ...rf,
      filter: { ...rf.filter },
      materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
    }))
  );
  const [stockpile, setStockpile] = useState<Record<number, number>>(() =>
    simRef.current.getStockpileSnapshot()
  );
  const [magicGateClosed, setMagicGateClosed] = useState<[boolean, boolean, boolean]>(
    () => [
      simRef.current.isMagicGateClosed(0),
      simRef.current.isMagicGateClosed(1),
      simRef.current.isMagicGateClosed(2),
    ]
  );
  const [canUndoWalls, setCanUndoWalls] = useState(false);
  const [canRedoWalls, setCanRedoWalls] = useState(false);
  const [brushRadius, setBrushRadius] = useState<number>(
    () =>
      getWorldDef(initialRef.current!.activeWorld).brushTiers[initSave.brushLevel]
        ?.radius ?? 0
  );
  const [lineMode, setLineMode] = useState<boolean>(false);
  const [hoverInspect, setHoverInspect] = useState<HoverInspectInfo | null>(null);
  const rateSamplesRef = useRef<Array<{ t: number; sold: number; spent: number }>>([]);
  const [economyRates, setEconomyRates] = useState({
    soldPerSec: 0,
    spentPerSec: 0,
    netPerSec: 0,
  });
  const [paused, setPaused] = useState<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const pausedAtRef = useRef<number | null>(null);

  // Freeze the rolling 4s economy rate window while paused and shift timestamps forward on resume
  useEffect(() => {
    const now = performance.now();
    if (paused) {
      if (pausedAtRef.current === null) {
        pausedAtRef.current = now;
      }
      soundEngine.silencePhysics();
    } else if (pausedAtRef.current !== null) {
      const elapsed = Math.max(0, now - pausedAtRef.current);
      pausedAtRef.current = null;
      const arr = rateSamplesRef.current;
      for (let i = 0; i < arr.length; i++) {
        arr[i].t += elapsed;
      }
    }
    pausedRef.current = paused;
  }, [paused]);

  // Keep procedural Web Audio engine synced with sound preferences and page lifecycle
  useEffect(() => {
    soundEngine.setEnabled(soundEnabled);
  }, [soundEnabled]);

  useEffect(() => {
    soundEngine.setVolume(soundVolume);
  }, [soundVolume]);

  useEffect(() => {
    const unlock = () => soundEngine.unlock();
    const onVisibility = () => {
      soundEngine.setPageHidden(document.visibilityState === 'hidden');
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  const [activeTab, setActiveTab] = useState<SideTab>('shop');
  const activeTabRef = useRef<SideTab>('shop');
  activeTabRef.current = activeTab;
  const [hasUnreadRecipes, setHasUnreadRecipes] = useState<boolean>(false);
  const [summary, setSummary] = useState<WorkspaceSummary>(() =>
    simRef.current.getSummary()
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [sellPop, setSellPop] = useState<{ id: number; amount: number } | null>(null);
  const [stockpileActivity, setStockpileActivity] = useState<{
    id: number;
    text: string;
    kind: 'harvest' | 'sell';
  } | null>(null);
  const [stockpileHarvestFlash, setStockpileHarvestFlash] = useState<{
    id: number;
    deltas: Record<number, number>;
  } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const stockpileActivityTimerRef = useRef<number | null>(null);
  const stockpileFlashTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text: string, accent?: string) => {
    setToast({ id: Date.now() + Math.random(), text, accent });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  const flashStockpileActivity = useCallback(
    (text: string, kind: 'harvest' | 'sell') => {
      setStockpileActivity({ id: Date.now() + Math.random(), text, kind });
      if (stockpileActivityTimerRef.current) {
        window.clearTimeout(stockpileActivityTimerRef.current);
      }
      stockpileActivityTimerRef.current = window.setTimeout(() => {
        setStockpileActivity(null);
      }, 2600);
    },
    []
  );

  const flashStockpileDeltas = useCallback((deltas: Record<number, number>) => {
    setStockpileHarvestFlash({ id: Date.now() + Math.random(), deltas });
    if (stockpileFlashTimerRef.current) {
      window.clearTimeout(stockpileFlashTimerRef.current);
    }
    stockpileFlashTimerRef.current = window.setTimeout(() => {
      setStockpileHarvestFlash(null);
    }, 1800);
  }, []);

  const clearStockpileFeedback = useCallback(() => {
    if (stockpileActivityTimerRef.current) {
      window.clearTimeout(stockpileActivityTimerRef.current);
      stockpileActivityTimerRef.current = null;
    }
    if (stockpileFlashTimerRef.current) {
      window.clearTimeout(stockpileFlashTimerRef.current);
      stockpileFlashTimerRef.current = null;
    }
    setStockpileActivity(null);
    setStockpileHarvestFlash(null);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      if (stockpileActivityTimerRef.current) {
        window.clearTimeout(stockpileActivityTimerRef.current);
      }
      if (stockpileFlashTimerRef.current) {
        window.clearTimeout(stockpileFlashTimerRef.current);
      }
    };
  }, []);

  const nextPhase = world.phases[phase + 1] ?? null;
  const currentTier = world.workspaceTiers[workspaceLevel] ?? world.workspaceTiers[0];
  const nextTier = world.workspaceTiers[maxWorkspaceLevel + 1] ?? null;
  const nextBrush = world.brushTiers[brushLevel + 1] ?? null;

  const buildCurrentWorldSnapshot = useCallback(
    (overrides?: {
      money?: number;
      lifetimeEarned?: number;
      totalSoldParticles?: number;
      phase?: number;
      workspaceLevel?: number;
      maxWorkspaceLevel?: number;
      brushLevel?: number;
      discoveredMaterials?: Set<CellMaterialId>;
      discoveredRecipes?: Set<string>;
      pinnedRecipes?: Set<string>;
      sellFilter?: EraserFilter;
      sellMaterialFilter?: CellMaterialId[] | undefined;
      sellHardwareFilter?: HardwareEraseFilter;
      blueprints?: Array<ReactorBlueprint | null>;
    }): SavedWorldState => {
      const sim = simRef.current;
      const effectivePhase = overrides?.phase ?? phase;
      const effectiveWs = overrides?.workspaceLevel ?? workspaceLevel;
      const effectiveMaxWs = Math.max(
        effectiveWs,
        overrides?.maxWorkspaceLevel ?? maxWorkspaceLevel
      );
      return {
        schemaVersion: getWorldSchemaVersion(sim.world),
        money: overrides?.money ?? moneyRef.current,
        lifetimeEarned: overrides?.lifetimeEarned ?? lifetimeEarnedRef.current,
        totalSoldParticles:
          overrides?.totalSoldParticles ?? totalSoldParticlesRef.current,
        phase: effectivePhase,
        workspaceLevel: effectiveWs,
        maxWorkspaceLevel: effectiveMaxWs,
        brushLevel: overrides?.brushLevel ?? brushLevel,
        unlockedMaterials: Array.from(
          getWorldUnlockedMaterialsForPhase(sim.world, effectivePhase)
        ),
        discoveredMaterials: Array.from(
          overrides?.discoveredMaterials ?? discoveredMaterials
        ),
        discoveredRecipes: Array.from(overrides?.discoveredRecipes ?? discoveredRecipes),
        pinnedRecipes: Array.from(overrides?.pinnedRecipes ?? pinnedRecipes),
        sellFilter: overrides?.sellFilter ?? sellFilter,
        sellMaterialFilter:
          overrides && 'sellMaterialFilter' in overrides
            ? overrides.sellMaterialFilter
            : sellMaterialFilter,
        sellHardwareFilter: overrides?.sellHardwareFilter ?? sellHardwareFilter,
        gridWidth: sim.width,
        gridHeight: sim.height,
        gridBase64: encodeGrid(sim.cells),
        wallsBase64: encodeGrid(sim.walls),
        drains: sim.drains.map((d) => ({
          ...d,
          filter: { ...d.filter },
          materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
        })),
        spouts: sim.spouts.map((s) => ({ ...s })),
        rifts: sim.rifts.map((rf) => ({
          ...rf,
          filter: { ...rf.filter },
          materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
        })),
        magicGates: [
          { ...sim.magicGates[0] },
          { ...sim.magicGates[1] },
          { ...sim.magicGates[2] },
        ],
        stockpile: sim.getStockpileSnapshot(),
        blueprints: overrides?.blueprints ?? blueprints,
      };
    },
    [
      phase,
      workspaceLevel,
      maxWorkspaceLevel,
      brushLevel,
      discoveredMaterials,
      discoveredRecipes,
      pinnedRecipes,
      sellFilter,
      sellMaterialFilter,
      sellHardwareFilter,
      blueprints,
    ]
  );

  const persistNow = useCallback(
    (overrides?: {
      money?: number;
      lifetimeEarned?: number;
      totalSoldParticles?: number;
      phase?: number;
      workspaceLevel?: number;
      maxWorkspaceLevel?: number;
      brushLevel?: number;
      discoveredMaterials?: Set<CellMaterialId>;
      discoveredRecipes?: Set<string>;
      pinnedRecipes?: Set<string>;
      sellFilter?: EraserFilter;
      sellMaterialFilter?: CellMaterialId[] | undefined;
      sellHardwareFilter?: HardwareEraseFilter;
      wideMode?: boolean;
      showGrid?: boolean;
      snappingEnabled?: boolean;
      leftyMode?: boolean;
      soundEnabled?: boolean;
      soundVolume?: number;
      blueprints?: Array<ReactorBlueprint | null>;
      activeWorld?: WorldId;
      unlockedWorlds?: WorldId[];
    }) => {
      const curWorldId = activeWorldRef.current;
      const curSnap = buildCurrentWorldSnapshot(overrides);
      savedWorldsRef.current = {
        ...savedWorldsRef.current,
        [curWorldId]: curSnap,
      };
      saveMultiWorldGame({
        version: 2,
        activeWorld: overrides?.activeWorld ?? curWorldId,
        unlockedWorlds: overrides?.unlockedWorlds ?? unlockedWorldsRef.current,
        wideMode: overrides?.wideMode ?? wideMode,
        showGrid: overrides?.showGrid ?? showGrid,
        snappingEnabled: overrides?.snappingEnabled ?? snappingEnabled,
        leftyMode: overrides?.leftyMode ?? leftyMode,
        soundEnabled: overrides?.soundEnabled ?? soundEnabled,
        soundVolume: overrides?.soundVolume ?? soundVolume,
        worlds: savedWorldsRef.current,
      });
    },
    [
      buildCurrentWorldSnapshot,
      wideMode,
      showGrid,
      snappingEnabled,
      leftyMode,
      soundEnabled,
      soundVolume,
    ]
  );

  const persistNowRef = useRef(persistNow);
  persistNowRef.current = persistNow;

  // Periodic autosave + save on page hide / backgrounding (never starved by Drain ticks)
  useEffect(() => {
    const interval = window.setInterval(() => {
      persistNowRef.current();
    }, 3000);
    const onHide = () => persistNowRef.current();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        persistNowRef.current();
      }
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const syncHardwareSnapshots = useCallback(() => {
    const sim = simRef.current;
    setDrains(
      sim.drains.map((d) => ({
        ...d,
        filter: { ...d.filter },
        materialFilter: d.materialFilter ? [...d.materialFilter] : undefined,
      }))
    );
    setSpouts(sim.spouts.map((s) => ({ ...s })));
    setRifts(
      sim.rifts.map((rf) => ({
        ...rf,
        filter: { ...rf.filter },
        materialFilter: rf.materialFilter ? [...rf.materialFilter] : undefined,
      }))
    );
    setMagicGateClosed([
      sim.isMagicGateClosed(0),
      sim.isMagicGateClosed(1),
      sim.isMagicGateClosed(2),
    ]);
    setCanUndoWalls(sim.canUndoWalls);
    setCanRedoWalls(sim.canRedoWalls);
    setStockpile(sim.getStockpileSnapshot());
    setSummary(sim.getSummary());
    setSelectedHardware((prev) => {
      if (!prev) return null;
      if (prev.kind === 'drain' && !sim.drains.some((d) => d.id === prev.id)) {
        return null;
      }
      if (prev.kind === 'spout' && !sim.spouts.some((s) => s.id === prev.id)) {
        return null;
      }
      if (prev.kind === 'rift' && !sim.rifts.some((rf) => rf.id === prev.id)) {
        return null;
      }
      return prev;
    });
  }, []);

  const handleSwitchWorld = useCallback(
    (targetWorldId: WorldId, forceUnlockedList?: WorldId[]) => {
      const effectiveUnlocked = forceUnlockedList ?? unlockedWorldsRef.current;
      if (
        targetWorldId === activeWorldRef.current ||
        !effectiveUnlocked.includes(targetWorldId)
      ) {
        return;
      }

      // 1) Snapshot outgoing world cleanly
      const outgoingId = activeWorldRef.current;
      const outgoingSnap = buildCurrentWorldSnapshot();
      savedWorldsRef.current = {
        ...savedWorldsRef.current,
        [outgoingId]: outgoingSnap,
      };

      // 2) Hydrate incoming world
      const nextWorldDef = getWorldDef(targetWorldId);
      const incoming =
        savedWorldsRef.current[targetWorldId] ?? createEmptyWorldState(nextWorldDef);
      const nextSim = buildSimFromWorldSave(nextWorldDef, incoming);
      simRef.current = nextSim;

      activeWorldRef.current = targetWorldId;
      moneyRef.current = incoming.money;
      lifetimeEarnedRef.current = incoming.lifetimeEarned;
      totalSoldParticlesRef.current = incoming.totalSoldParticles;
      rateSamplesRef.current = [];

      setActiveWorld(targetWorldId);
      setMoney(incoming.money);
      setLifetimeEarned(incoming.lifetimeEarned);
      setTotalSoldParticles(incoming.totalSoldParticles);
      setPhase(incoming.phase);
      setWorkspaceLevel(incoming.workspaceLevel);
      setMaxWorkspaceLevel(incoming.maxWorkspaceLevel);
      setBrushLevel(incoming.brushLevel);
      setBrushRadius(
        nextWorldDef.brushTiers[incoming.brushLevel]?.radius ?? 0
      );
      setDiscoveredMaterials(new Set<CellMaterialId>(incoming.discoveredMaterials));
      setDiscoveredRecipes(new Set<string>(incoming.discoveredRecipes));
      setPinnedRecipes(new Set<string>(incoming.pinnedRecipes));
      setBlueprints(incoming.blueprints);
      setSellFilter({ ...incoming.sellFilter });
      const nextSellSpecific = incoming.sellMaterialFilter
        ? [...incoming.sellMaterialFilter]
        : undefined;
      setSellMaterialFilter(nextSellSpecific);
      lastSellSpecificRef.current = nextSellSpecific ? [...nextSellSpecific] : [];
      setEraserMaterialFilter(undefined);
      lastEraserSpecificRef.current = [];
      lastEraserHwByModeRef.current = {
        categories: { ...DEFAULT_HARDWARE_ERASE_FILTER },
        specific: { ...DEFAULT_HARDWARE_ERASE_FILTER },
      };
      setSellHardwareFilter({ ...incoming.sellHardwareFilter });
      lastSellHwByModeRef.current = {
        categories:
          nextSellSpecific === undefined
            ? { ...incoming.sellHardwareFilter }
            : { ...DEFAULT_HARDWARE_ERASE_FILTER },
        specific:
          nextSellSpecific !== undefined
            ? { ...incoming.sellHardwareFilter }
            : { ...DEFAULT_HARDWARE_ERASE_FILTER },
      };
      setSellFilterOpen(false);
      setSelectedTool(nextWorldDef.starterMaterialId);
      setPlacementSpoutMaterial(nextWorldDef.starterMaterialId);
      setPendingRiftIn(null);
      setSelectedHardware(null);
      setLineMode(false);
      setHoverInspect(null);
      setSellPop(null);
      clearStockpileFeedback();
      setEconomyRates({ soldPerSec: 0, spentPerSec: 0, netPerSec: 0 });
      setPaused(false);
      setActiveTab('shop');
      setHasUnreadRecipes(false);
      soundEngine.silencePhysics();
      syncHardwareSnapshots();

      saveMultiWorldGame({
        version: 2,
        activeWorld: targetWorldId,
        unlockedWorlds: effectiveUnlocked,
        wideMode,
        showGrid,
        snappingEnabled,
        leftyMode,
        soundEnabled,
        soundVolume,
        worlds: savedWorldsRef.current,
      });

      showToast(`Entered ${nextWorldDef.name}!`, nextWorldDef.accentColor);
    },
    [
      buildCurrentWorldSnapshot,
      syncHardwareSnapshots,
      wideMode,
      showGrid,
      snappingEnabled,
      leftyMode,
      soundEnabled,
      soundVolume,
      showToast,
    ]
  );

  const handleUnlockPortal = useCallback(
    (targetWorldId: WorldId) => {
      const portal = getWorldDef(activeWorldRef.current).portalTo;
      if (
        !portal ||
        portal.targetWorldId !== targetWorldId ||
        phase < portal.requiredPhase ||
        unlockedWorldsRef.current.includes(targetWorldId) ||
        moneyRef.current < portal.cost
      ) {
        return;
      }

      const nextMoney = moneyRef.current - portal.cost;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);

      const nextUnlocked: WorldId[] = [...unlockedWorldsRef.current, targetWorldId];
      unlockedWorldsRef.current = nextUnlocked;
      setUnlockedWorlds(nextUnlocked);

      // Save current world with portal cost deducted, then travel to destination world
      soundEngine.playUpgrade();
      persistNow({ money: nextMoney, unlockedWorlds: nextUnlocked });
      handleSwitchWorld(targetWorldId, nextUnlocked);
    },
    [phase, persistNow, handleSwitchWorld]
  );

  const handleSpend = useCallback((amount: number) => {
    const next = Math.max(0, moneyRef.current - amount);
    moneyRef.current = next;
    setMoney(next);
  }, []);

  const handleRefund = useCallback((amount: number) => {
    const next = moneyRef.current + amount;
    moneyRef.current = next;
    setMoney(next);
  }, []);

  const recomputeRates = useCallback((now: number) => {
    const windowMs = 4000;
    const cutoff = now - windowMs;
    const arr = rateSamplesRef.current;
    while (arr.length > 0 && arr[0].t < cutoff) {
      arr.shift();
    }
    if (arr.length === 0) {
      setEconomyRates((prev) =>
        prev.soldPerSec === 0 && prev.spentPerSec === 0
          ? prev
          : { soldPerSec: 0, spentPerSec: 0, netPerSec: 0 }
      );
      return;
    }
    let totalSold = 0;
    let totalSpent = 0;
    for (const s of arr) {
      totalSold += s.sold;
      totalSpent += s.spent;
    }
    const spanSec = Math.max(1, (now - arr[0].t) / 1000);
    const soldPerSec = totalSold / spanSec;
    const spentPerSec = totalSpent / spanSec;
    setEconomyRates({
      soldPerSec,
      spentPerSec,
      netPerSec: soldPerSec - spentPerSec,
    });
  }, []);

  const handleAutoEconomy = useCallback(
    (soldValue: number, soldParticles: number, spentValue: number) => {
      setMoney(moneyRef.current);
      if (soldValue > 0) {
        const nextLifetime = lifetimeEarnedRef.current + soldValue;
        lifetimeEarnedRef.current = nextLifetime;
        setLifetimeEarned(nextLifetime);
      }
      if (soldParticles > 0) {
        const nextSold = totalSoldParticlesRef.current + soldParticles;
        totalSoldParticlesRef.current = nextSold;
        setTotalSoldParticles(nextSold);
      }
      if ((soldValue > 0 || spentValue > 0) && !pausedRef.current) {
        const now = performance.now();
        rateSamplesRef.current.push({ t: now, sold: soldValue, spent: spentValue });
        recomputeRates(now);
      }
    },
    [recomputeRates]
  );

  const handleToggleMagicGate = useCallback(
    (channel: MagicWallChannel) => {
      const sim = simRef.current;
      if (!sim.world.supportsMagicWalls) return;
      sim.toggleMagicGate(channel);
      soundEngine.playGateToggle(sim.isMagicGateClosed(channel));
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleTogglePlacementDrainFilter = useCallback(
    (category: MaterialCategory) => {
      setPlacementDrainFilter((prev) => ({
        ...prev,
        [category]: !prev[category],
      }));
    },
    []
  );

  const handleTogglePlacementRiftFilter = useCallback(
    (category: MaterialCategory) => {
      setPlacementRiftFilter((prev) => ({
        ...prev,
        [category]: !prev[category],
      }));
    },
    []
  );

  const handleSelectTool = useCallback((tool: BrushTool) => {
    setSelectedTool(tool);
    if (tool !== 'hw-rift') {
      setPendingRiftIn(null);
    }
  }, []);

  const handlePlaceDrain = useCallback(
    (x: number, y: number) => {
      if (moneyRef.current < DRAIN_BASE_COST) {
        showToast(
          `Need ${formatMoney(DRAIN_BASE_COST, cur)} to place a Drain`,
          '#f87171'
        );
        return;
      }
      const res = simRef.current.placeDrain(
        x,
        y,
        placementDrainFilter,
        moneyRef.current
      );
      if (!res) {
        showToast('Too close to another device', '#fb923c');
        return;
      }
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      setSelectedHardware({ kind: 'drain', id: res.node.id });
      setSelectedTool('hw-select');
      setActiveTab('hardware');
      soundEngine.playHardwarePlace();
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [
      placementDrainFilter,
      cur,
      showToast,
      syncHardwareSnapshots,
      persistNow,
    ]
  );

  const handleSellStockpileCrop = useCallback(
    (matId: CellMaterialId) => {
      const sim = simRef.current;
      if (!sim.world.supportsStockpile) return;
      const res = sim.sellStockpile(matId);
      if (res.particlesSold === 0) return;
      const nextMoney = moneyRef.current + res.totalValue;
      const nextLifetime = lifetimeEarnedRef.current + res.totalValue;
      const nextSold = totalSoldParticlesRef.current + res.particlesSold;
      moneyRef.current = nextMoney;
      lifetimeEarnedRef.current = nextLifetime;
      totalSoldParticlesRef.current = nextSold;
      setMoney(nextMoney);
      setLifetimeEarned(nextLifetime);
      setTotalSoldParticles(nextSold);
      setSellPop({ id: Date.now() + Math.random(), amount: res.totalValue });
      soundEngine.playSell();
      setStockpile(sim.getStockpileSnapshot());
      const matName = sim.world.materials[matId]?.name ?? 'crops';
      flashStockpileActivity(
        `Sold ${res.particlesSold.toLocaleString()} ${matName} (+${formatMoney(
          res.totalValue,
          sim.world.currencySymbol
        )})`,
        'sell'
      );
      persistNow({
        money: nextMoney,
        lifetimeEarned: nextLifetime,
        totalSoldParticles: nextSold,
      });
    },
    [flashStockpileActivity, persistNow]
  );

  const handlePlaceSpout = useCallback(
    (x: number, y: number) => {
      if (phase < SPOUT_UNLOCK_PHASE) return;
      if (moneyRef.current < SPOUT_BASE_COST) {
        showToast(
          `Need ${formatMoney(SPOUT_BASE_COST, cur)} to place a Spout`,
          '#f87171'
        );
        return;
      }
      const res = simRef.current.placeSpout(
        x,
        y,
        placementSpoutMaterial,
        moneyRef.current
      );
      if (!res) {
        showToast('Too close to another device', '#fb923c');
        return;
      }
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      setSelectedHardware({ kind: 'spout', id: res.node.id });
      setSelectedTool('hw-select');
      setActiveTab('hardware');
      soundEngine.playHardwarePlace();
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [phase, placementSpoutMaterial, cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handlePlaceRiftPoint = useCallback(
    (x: number, y: number) => {
      if (!world.supportsRifts || phase < RIFT_UNLOCK_PHASE) return;
      if (!pendingRiftIn) {
        if (moneyRef.current < RIFT_BASE_COST) {
          showToast(
            `Need ${formatMoney(RIFT_BASE_COST, cur)} to place an Arcane Rift`,
            '#f87171'
          );
          return;
        }
        setPendingRiftIn({ x, y });
        showToast(
          `Rift Entry set at (${x},${y}) — tap canvas to place Exit`,
          '#818cf8'
        );
        return;
      }

      if (moneyRef.current < RIFT_BASE_COST) {
        setPendingRiftIn(null);
        showToast(
          `Need ${formatMoney(RIFT_BASE_COST, cur)} to place an Arcane Rift`,
          '#f87171'
        );
        return;
      }

      const res = simRef.current.placeRift(
        pendingRiftIn.x,
        pendingRiftIn.y,
        x,
        y,
        placementRiftFilter,
        moneyRef.current
      );
      if (!res) {
        showToast('Exit must be away from Entry and other devices', '#fb923c');
        return;
      }
      setPendingRiftIn(null);
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      setSelectedHardware({ kind: 'rift', id: res.node.id, end: 'in' });
      setSelectedTool('hw-select');
      setActiveTab('hardware');
      soundEngine.playHardwarePlace();
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [
      world.supportsRifts,
      phase,
      pendingRiftIn,
      placementRiftFilter,
      cur,
      showToast,
      syncHardwareSnapshots,
      persistNow,
    ]
  );

  const handleUpgradeRift = useCallback(
    (id: number) => {
      const res = simRef.current.upgradeRiftSize(id, moneyRef.current);
      if (!res) return;
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = RIFT_SIZE_TIERS[res.node.sizeLevel];
      soundEngine.playUpgrade();
      showToast(`Rift #${id} upgraded to ${tier.label} (r=${tier.radius})!`, '#818cf8');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleDowngradeRift = useCallback(
    (id: number) => {
      const res = simRef.current.downgradeRiftSize(id);
      if (!res) return;
      const nextMoney = moneyRef.current + res.refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = RIFT_SIZE_TIERS[res.node.sizeLevel];
      showToast(
        `Rift #${id} downgraded to ${tier.label} (+${formatMoney(res.refunded, cur)})`,
        '#818cf8'
      );
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleToggleRiftFilter = useCallback(
    (id: number, category: MaterialCategory) => {
      const rift = simRef.current.rifts.find((r) => r.id === id);
      if (!rift) return;
      simRef.current.setRiftFilter(id, {
        ...rift.filter,
        [category]: !rift.filter[category],
      });
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleSetRiftMaterialFilter = useCallback(
    (id: number, mats: CellMaterialId[] | undefined) => {
      simRef.current.setRiftMaterialFilter(id, mats);
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleToggleRiftPaused = useCallback(
    (id: number) => {
      const nextPaused = simRef.current.toggleRiftPaused(id);
      if (nextPaused === null) return;
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleRemoveRift = useCallback(
    (id: number) => {
      const refunded = simRef.current.removeRift(id);
      if (refunded <= 0) return;
      const nextMoney = moneyRef.current + refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      soundEngine.playHardwareRemove();
      showToast(`Removed Rift #${id} (+${formatMoney(refunded, cur)})`, '#818cf8');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleUpgradeDrain = useCallback(
    (id: number) => {
      const res = simRef.current.upgradeDrainSize(id, moneyRef.current);
      if (!res) return;
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = DRAIN_SIZE_TIERS[res.node.sizeLevel];
      soundEngine.playUpgrade();
      showToast(`Drain #${id} upgraded to ${tier.label} (r=${tier.radius})!`, '#34d399');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleDowngradeDrain = useCallback(
    (id: number) => {
      const res = simRef.current.downgradeDrainSize(id);
      if (!res) return;
      const nextMoney = moneyRef.current + res.refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = DRAIN_SIZE_TIERS[res.node.sizeLevel];
      showToast(
        `Drain #${id} downgraded to ${tier.label} (+${formatMoney(res.refunded, cur)})`,
        '#34d399'
      );
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleToggleDrainFilter = useCallback(
    (id: number, category: MaterialCategory) => {
      const drain = simRef.current.drains.find((d) => d.id === id);
      if (!drain) return;
      simRef.current.setDrainFilter(id, {
        ...drain.filter,
        [category]: !drain.filter[category],
      });
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleSetDrainMaterialFilter = useCallback(
    (id: number, mats: CellMaterialId[] | undefined) => {
      simRef.current.setDrainMaterialFilter(id, mats);
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleRemoveDrain = useCallback(
    (id: number) => {
      const refunded = simRef.current.removeDrain(id);
      if (refunded <= 0) return;
      const nextMoney = moneyRef.current + refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      soundEngine.playHardwareRemove();
      showToast(`Removed Drain #${id} (+${formatMoney(refunded, cur)})`, '#34d399');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleUpgradeSpout = useCallback(
    (id: number) => {
      const res = simRef.current.upgradeSpoutThroughput(id, moneyRef.current);
      if (!res) return;
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = SPOUT_THROUGHPUT_TIERS[res.node.throughputLevel];
      soundEngine.playUpgrade();
      showToast(`Spout #${id} upgraded to ${tier.label}!`, '#c084fc');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleUpgradeAllSpouts = useCallback(() => {
    const res = simRef.current.upgradeAllSpoutsThroughput(moneyRef.current);
    if (!res) return;
    const nextMoney = Math.max(0, moneyRef.current - res.spent);
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    soundEngine.playUpgrade();
    showToast(
      `Upgraded ${res.upgraded} spout${res.upgraded === 1 ? '' : 's'} (-${formatMoney(
        res.spent,
        cur
      )})!`,
      '#c084fc'
    );
    syncHardwareSnapshots();
    persistNow({ money: nextMoney });
  }, [cur, showToast, syncHardwareSnapshots, persistNow]);

  const handleDowngradeSpout = useCallback(
    (id: number) => {
      const res = simRef.current.downgradeSpoutThroughput(id);
      if (!res) return;
      const nextMoney = moneyRef.current + res.refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = SPOUT_THROUGHPUT_TIERS[res.node.throughputLevel];
      showToast(
        `Spout #${id} downgraded to ${tier.label} (+${formatMoney(res.refunded, cur)})`,
        '#c084fc'
      );
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleChangeSpoutMaterial = useCallback(
    (id: number, matId: CellMaterialId) => {
      if (!unlockedMaterials.has(matId)) return;
      simRef.current.setSpoutMaterial(id, matId);
      syncHardwareSnapshots();
      persistNow();
    },
    [unlockedMaterials, syncHardwareSnapshots, persistNow]
  );

  const handleToggleSpoutPaused = useCallback(
    (id: number) => {
      const nextPaused = simRef.current.toggleSpoutPaused(id);
      if (nextPaused === null) return;
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleNudgeHardware = useCallback(
    (
      kind: 'drain' | 'spout' | 'rift',
      id: number,
      dx: number,
      dy: number,
      end: 'in' | 'out' = 'in'
    ) => {
      const moved = simRef.current.nudgeHardware(kind, id, dx, dy, end);
      if (!moved) return;
      syncHardwareSnapshots();
      persistNow();
    },
    [syncHardwareSnapshots, persistNow]
  );

  const handleRemoveSpout = useCallback(
    (id: number) => {
      const refunded = simRef.current.removeSpout(id);
      if (refunded <= 0) return;
      const nextMoney = moneyRef.current + refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      soundEngine.playHardwareRemove();
      showToast(`Removed Spout #${id} (+${formatMoney(refunded, cur)})`, '#c084fc');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [cur, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleClearDevices = useCallback(() => {
    const refunded = simRef.current.clearDevices();
    if (refunded <= 0) return;
    const nextMoney = moneyRef.current + refunded;
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    const label = simRef.current.world.supportsRifts
      ? 'Drains, Spouts & Rifts'
      : 'Drains & Spouts';
    soundEngine.playHardwareRemove();
    showToast(`Cleared ${label} (+${formatMoney(refunded, cur)})`, '#fb923c');
    syncHardwareSnapshots();
    persistNow({ money: nextMoney });
  }, [cur, showToast, syncHardwareSnapshots, persistNow]);

  const handleUndoWalls = useCallback(() => {
    const res = simRef.current.undoWalls(moneyRef.current);
    if (!res.changed) return;
    const nextMoney = Math.max(0, moneyRef.current + res.refunded - res.spent);
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    syncHardwareSnapshots();
    persistNow({ money: nextMoney });
  }, [syncHardwareSnapshots, persistNow]);

  const handleRedoWalls = useCallback(() => {
    const res = simRef.current.redoWalls(moneyRef.current);
    if (!res.changed) return;
    const nextMoney = Math.max(0, moneyRef.current + res.refunded - res.spent);
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    syncHardwareSnapshots();
    persistNow({ money: nextMoney });
  }, [syncHardwareSnapshots, persistNow]);

  const handleSimTick = useCallback(
    (formedMaterials: CellMaterialId[], triggeredRecipes: string[]) => {
      const sim = simRef.current;
      const wDef = sim.world;
      setSummary(sim.getSummary());
      if (rateSamplesRef.current.length > 0 && !pausedRef.current) {
        recomputeRates(performance.now());
      }

      if (wDef.supportsMagicWalls) {
        const c0 = sim.isMagicGateClosed(0);
        const c1 = sim.isMagicGateClosed(1);
        const c2 = sim.isMagicGateClosed(2);
        setMagicGateClosed((prev) =>
          prev[0] === c0 && prev[1] === c1 && prev[2] === c2 ? prev : [c0, c1, c2]
        );
      }

      if (wDef.supportsStockpile) {
        setStockpile((prev) => {
          let changed = false;
          for (const cropId of wDef.stockpileMaterialIds) {
            if ((prev[cropId] ?? 0) !== sim.getStockpileCount(cropId)) {
              changed = true;
              break;
            }
          }
          return changed ? sim.getStockpileSnapshot() : prev;
        });
      }

      let discoveredNew = false;

      if (formedMaterials.length > 0) {
        const knownMats = discoveredMaterialsRef.current;
        const newlyFormed = formedMaterials.filter((m) => !knownMats.has(m));
        if (newlyFormed.length > 0) {
          discoveredNew = true;
          const next = new Set(knownMats);
          for (const matId of newlyFormed) {
            next.add(matId);
            const def = wDef.materials[matId];
            if (def) {
              const badge =
                def.category === 'keystone'
                  ? `Keystone ×${def.multiplier} (${formatMoney(def.sellValue, wDef.currencySymbol)})`
                  : `Intermediate (${formatMoney(def.sellValue, wDef.currencySymbol)})`;
              showToast(`Discovered ${def.name}! ${badge}`, def.hex);
            }
          }
          discoveredMaterialsRef.current = next;
          setDiscoveredMaterials(next);
        }
      }

      if (triggeredRecipes.length > 0) {
        const known = discoveredRecipesRef.current;
        const newlyDiscovered = triggeredRecipes.filter((id) => !known.has(id));
        if (newlyDiscovered.length > 0) {
          discoveredNew = true;
          const next = new Set(known);
          for (const recipeId of newlyDiscovered) {
            next.add(recipeId);
            const rule = wDef.reactions.find((r) => r.id === recipeId);
            if (rule?.transformOnly) {
              const matA = wDef.materials[rule.a];
              const matB = wDef.materials[rule.b];
              const prod = wDef.materials[rule.product];
              showToast(
                `Discovered ${matA.name} + ${matB.name} → ${prod.name}!`,
                prod.hex
              );
            }
          }
          discoveredRecipesRef.current = next;
          setDiscoveredRecipes(next);
          if (activeTabRef.current !== 'recipes') {
            setHasUnreadRecipes(true);
          }
        }
      }

      if (discoveredNew) {
        soundEngine.playDiscovery();
      }
    },
    [showToast, recomputeRates]
  );

  const magicWallsUnlocked =
    world.supportsMagicWalls && phase >= world.magicWallUnlockPhase;
  const drainUnlocked = phase >= DRAIN_UNLOCK_PHASE;
  const riftUnlocked = world.supportsRifts && phase >= RIFT_UNLOCK_PHASE;
  const stoneWallUnlocked = world.supportsStoneWalls && phase >= WALL_UNLOCK_PHASE;
  const grateUnlocked = world.supportsGrates && phase >= GRATE_UNLOCK_PHASE;
  const timberUnlocked = world.supportsTimberWalls && phase >= TIMBER_UNLOCK_PHASE;
  const glassUnlocked = world.supportsGlassWalls && phase >= GLASS_UNLOCK_PHASE;
  const anyWallUnlocked =
    stoneWallUnlocked ||
    grateUnlocked ||
    timberUnlocked ||
    glassUnlocked ||
    magicWallsUnlocked;
  const hardwareTabUnlocked =
    drainUnlocked || magicWallsUnlocked || stoneWallUnlocked || timberUnlocked;

  const effectiveSellHardwareFilter = useMemo<HardwareEraseFilter>(
    () => ({
      drain: drainUnlocked && sellHardwareFilter.drain,
      spout: phase >= SPOUT_UNLOCK_PHASE && sellHardwareFilter.spout,
      wall: anyWallUnlocked && sellHardwareFilter.wall,
      rift: riftUnlocked && sellHardwareFilter.rift,
    }),
    [drainUnlocked, riftUnlocked, anyWallUnlocked, phase, sellHardwareFilter]
  );

  const effectiveHardwareEraseFilter = useMemo<HardwareEraseFilter>(
    () => ({
      drain: drainUnlocked && hardwareEraseFilter.drain,
      spout: phase >= SPOUT_UNLOCK_PHASE && hardwareEraseFilter.spout,
      wall: anyWallUnlocked && hardwareEraseFilter.wall,
      rift: riftUnlocked && hardwareEraseFilter.rift,
    }),
    [drainUnlocked, riftUnlocked, anyWallUnlocked, phase, hardwareEraseFilter]
  );

  const handleSellWorkspace = useCallback(() => {
    const sim = simRef.current;
    const prevStockpile = sim.world.supportsStockpile
      ? sim.getStockpileSnapshot()
      : null;
    const result = sim.sellAll(sellFilter, sellMaterialFilter, {
      harvestStockpileCrops: true,
    });
    const hwResult = sim.sellHardware(effectiveSellHardwareFilter);
    const totalRefund = result.totalValue + hwResult.refunded;
    const harvestedCrops = result.harvestedCrops ?? 0;
    const hwRemovedCount =
      hwResult.removedWalls +
      hwResult.removedDrains +
      hwResult.removedSpouts +
      hwResult.removedRifts;
    if (result.particlesSold === 0 && harvestedCrops === 0 && hwRemovedCount === 0) {
      return;
    }

    const nextMoney = moneyRef.current + totalRefund;
    moneyRef.current = nextMoney;
    const nextLifetime = lifetimeEarnedRef.current + result.totalValue;
    lifetimeEarnedRef.current = nextLifetime;
    const nextSold = totalSoldParticlesRef.current + result.particlesSold;
    totalSoldParticlesRef.current = nextSold;

    setMoney(nextMoney);
    setLifetimeEarned(nextLifetime);
    setTotalSoldParticles(nextSold);
    if (harvestedCrops > 0) {
      const nextStockpile = sim.getStockpileSnapshot();
      setStockpile(nextStockpile);
      const deltas: Record<number, number> = {};
      const harvestedIds: number[] = [];
      for (const cropId of sim.world.stockpileMaterialIds) {
        const diff = (nextStockpile[cropId] ?? 0) - (prevStockpile?.[cropId] ?? 0);
        if (diff > 0) {
          deltas[cropId] = diff;
          harvestedIds.push(cropId);
        }
      }
      if (harvestedIds.length > 0) {
        flashStockpileDeltas(deltas);
        const label =
          harvestedIds.length === 1
            ? `+${deltas[harvestedIds[0]].toLocaleString()} ${
                sim.world.materials[harvestedIds[0]]?.name ?? 'crops'
              } → Stockpile`
            : `+${harvestedCrops.toLocaleString()} → Stockpile`;
        flashStockpileActivity(label, 'harvest');
      }
    }
    if (hwRemovedCount > 0) {
      syncHardwareSnapshots();
    } else {
      setSummary(sim.getSummary());
    }
    if (totalRefund > 0) {
      setSellPop({ id: Date.now(), amount: totalRefund });
      soundEngine.playSell();
    } else if (harvestedCrops > 0) {
      soundEngine.playHardwarePlace();
    }

    persistNow({
      money: nextMoney,
      lifetimeEarned: nextLifetime,
      totalSoldParticles: nextSold,
    });
  }, [
    sellFilter,
    sellMaterialFilter,
    effectiveSellHardwareFilter,
    flashStockpileActivity,
    flashStockpileDeltas,
    syncHardwareSnapshots,
    persistNow,
  ]);

  const handleToggleSellCategory = useCallback(
    (category: MaterialCategory) => {
      setSellFilter((prev) => {
        const next = { ...prev, [category]: !prev[category] };
        persistNow({ sellFilter: next });
        return next;
      });
    },
    [persistNow]
  );

  const handleSetSellMaterialFilter = useCallback(
    (mats: CellMaterialId[] | undefined) => {
      const next = mats ? Array.from(new Set(mats)) : undefined;
      const wasSpecific = sellMaterialFilter !== undefined;
      const isSpecific = next !== undefined;
      if (isSpecific) {
        lastSellSpecificRef.current = next;
      }
      setSellMaterialFilter(next);
      if (wasSpecific !== isSpecific) {
        lastSellHwByModeRef.current[wasSpecific ? 'specific' : 'categories'] = {
          ...sellHardwareFilter,
        };
        const nextHw = {
          ...lastSellHwByModeRef.current[isSpecific ? 'specific' : 'categories'],
        };
        setSellHardwareFilter(nextHw);
        persistNow({ sellMaterialFilter: next, sellHardwareFilter: nextHw });
      } else {
        persistNow({ sellMaterialFilter: next });
      }
    },
    [sellMaterialFilter, sellHardwareFilter, persistNow]
  );

  const handleSetEraserMaterialFilter = useCallback(
    (mats: CellMaterialId[] | undefined) => {
      const next = mats ? Array.from(new Set(mats)) : undefined;
      const wasSpecific = eraserMaterialFilter !== undefined;
      const isSpecific = next !== undefined;
      if (isSpecific) {
        lastEraserSpecificRef.current = next;
      }
      setEraserMaterialFilter(next);
      if (wasSpecific !== isSpecific) {
        lastEraserHwByModeRef.current[wasSpecific ? 'specific' : 'categories'] = {
          ...hardwareEraseFilter,
        };
        setHardwareEraseFilter({
          ...lastEraserHwByModeRef.current[isSpecific ? 'specific' : 'categories'],
        });
      }
    },
    [eraserMaterialFilter, hardwareEraseFilter]
  );

  const handleToggleSellHardwareCategory = useCallback(
    (category: keyof HardwareEraseFilter) => {
      setSellHardwareFilter((prev) => {
        const next = { ...prev, [category]: !prev[category] };
        lastSellHwByModeRef.current[
          sellMaterialFilter !== undefined ? 'specific' : 'categories'
        ] = { ...next };
        persistNow({ sellHardwareFilter: next });
        return next;
      });
    },
    [sellMaterialFilter, persistNow]
  );

  const handleBuyWorkspaceUpgrade = useCallback(() => {
    if (
      !nextTier ||
      nextTier.requiredPhase > phase ||
      moneyRef.current < nextTier.cost
    ) {
      return;
    }

    const nextMoney = moneyRef.current - nextTier.cost;
    moneyRef.current = nextMoney;
    const nextLevel = maxWorkspaceLevel + 1;

    simRef.current.resize(nextTier.size, nextTier.size);
    setMoney(nextMoney);
    setWorkspaceLevel(nextLevel);
    setMaxWorkspaceLevel(nextLevel);
    syncHardwareSnapshots();
    soundEngine.playUpgrade();

    showToast(
      `Upgraded to ${nextTier.name} (${nextTier.size}×${nextTier.size})!`,
      '#38bdf8'
    );
    persistNow({
      money: nextMoney,
      workspaceLevel: nextLevel,
      maxWorkspaceLevel: nextLevel,
    });
  }, [nextTier, phase, maxWorkspaceLevel, showToast, syncHardwareSnapshots, persistNow]);

  const handleSwitchWorkspaceSize = useCallback(
    (targetLevel: number) => {
      if (
        targetLevel < 0 ||
        targetLevel > maxWorkspaceLevel ||
        targetLevel === workspaceLevel
      ) {
        return;
      }

      const targetTier = world.workspaceTiers[targetLevel];
      const sim = simRef.current;

      if (targetLevel < workspaceLevel) {
        const matRes = sim.sellAll();
        const hwRefund = sim.clearHardware();
        const totalRefund = matRes.totalValue + hwRefund;
        const nextMoney = moneyRef.current + totalRefund;
        moneyRef.current = nextMoney;
        const nextLifetime = lifetimeEarnedRef.current + matRes.totalValue;
        lifetimeEarnedRef.current = nextLifetime;
        const nextSold = totalSoldParticlesRef.current + matRes.particlesSold;
        totalSoldParticlesRef.current = nextSold;

        sim.resize(targetTier.size, targetTier.size);
        setMoney(nextMoney);
        setLifetimeEarned(nextLifetime);
        setTotalSoldParticles(nextSold);
        setWorkspaceLevel(targetLevel);
        setSelectedHardware(null);
        if (totalRefund > 0) {
          setSellPop({ id: Date.now(), amount: totalRefund });
        }
        syncHardwareSnapshots();
        showToast(
          `Downsized to ${targetTier.size}×${targetTier.size}${
            totalRefund > 0 ? ` (+${formatMoney(totalRefund, cur)})` : ''
          }`,
          '#fb923c'
        );
        persistNow({
          money: nextMoney,
          lifetimeEarned: nextLifetime,
          totalSoldParticles: nextSold,
          workspaceLevel: targetLevel,
        });
      } else {
        sim.resize(targetTier.size, targetTier.size);
        setWorkspaceLevel(targetLevel);
        syncHardwareSnapshots();
        showToast(`Switched to ${targetTier.size}×${targetTier.size}`, '#38bdf8');
        persistNow({ workspaceLevel: targetLevel });
      }
    },
    [
      world,
      cur,
      maxWorkspaceLevel,
      workspaceLevel,
      syncHardwareSnapshots,
      showToast,
      persistNow,
    ]
  );

  const handleToggleEraserCategory = useCallback((category: MaterialCategory) => {
    setEraserFilter((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  }, []);

  const handleToggleHardwareEraseCategory = useCallback(
    (category: keyof HardwareEraseFilter) => {
      setHardwareEraseFilter((prev) => {
        const next = { ...prev, [category]: !prev[category] };
        lastEraserHwByModeRef.current[
          eraserMaterialFilter !== undefined ? 'specific' : 'categories'
        ] = { ...next };
        return next;
      });
    },
    [eraserMaterialFilter]
  );

  const handleTogglePinRecipe = useCallback(
    (recipeId: string) => {
      setPinnedRecipes((prev) => {
        const next = new Set(prev);
        if (next.has(recipeId)) {
          next.delete(recipeId);
        } else {
          next.add(recipeId);
        }
        persistNow({ pinnedRecipes: next });
        return next;
      });
    },
    [persistNow]
  );

  const handleBuyBrushUpgrade = useCallback(() => {
    if (
      !nextBrush ||
      nextBrush.requiredPhase > phase ||
      moneyRef.current < nextBrush.cost
    ) {
      return;
    }

    const nextMoney = moneyRef.current - nextBrush.cost;
    moneyRef.current = nextMoney;
    const nextLevel = brushLevel + 1;

    setMoney(nextMoney);
    setBrushLevel(nextLevel);
    setBrushRadius(nextBrush.radius);
    soundEngine.playUpgrade();

    showToast(
      `Upgraded brush to ${nextBrush.name} (${nextBrush.label})!`,
      '#38bdf8'
    );
    persistNow({ money: nextMoney, brushLevel: nextLevel });
  }, [nextBrush, phase, brushLevel, showToast, persistNow]);

  const handleAdvancePhase = useCallback(() => {
    if (!nextPhase || moneyRef.current < nextPhase.cost) {
      return;
    }

    const nextMoney = moneyRef.current - nextPhase.cost;
    moneyRef.current = nextMoney;
    const newPhase = nextPhase.phase;

    const nextDiscovered = new Set(discoveredMaterials);
    for (const matId of nextPhase.unlocksMaterials) {
      nextDiscovered.add(matId);
    }

    setMoney(nextMoney);
    setPhase(newPhase);
    setDiscoveredMaterials(nextDiscovered);
    soundEngine.playUpgrade();

    const firstUnlocked = nextPhase.unlocksMaterials[0];
    if (firstUnlocked !== undefined) {
      setSelectedTool(firstUnlocked);
    }

    showToast(
      `Unlocked ${nextPhase.name}!`,
      firstUnlocked !== undefined
        ? world.materials[firstUnlocked]?.hex ?? '#38bdf8'
        : '#38bdf8'
    );
    persistNow({
      money: nextMoney,
      phase: newPhase,
      discoveredMaterials: nextDiscovered,
    });
  }, [nextPhase, discoveredMaterials, world, showToast, persistNow]);

  const handleSaveBlueprint = useCallback(
    (slotIndex: number) => {
      const existingName = blueprints[slotIndex]?.name ?? `Blueprint ${slotIndex + 1}`;
      const bp = captureBlueprint(
        simRef.current,
        workspaceLevel,
        slotIndex,
        existingName
      );
      const next = blueprints.map((item, i) => (i === slotIndex ? bp : item));
      setBlueprints(next);
      showToast(`Saved "${bp.name}" (${bp.size}×${bp.size})`, '#38bdf8');
      persistNow({ blueprints: next });
    },
    [blueprints, workspaceLevel, showToast, persistNow]
  );

  const handleGetBlueprintLoadCheck = useCallback(
    (bp: ReactorBlueprint) =>
      canLoadBlueprint(bp, {
        phase,
        maxWorkspaceLevel,
        money,
        sim: simRef.current,
      }),
    [phase, maxWorkspaceLevel, money]
  );

  const handleLoadBlueprint = useCallback(
    (slotIndex: number) => {
      const bp = blueprints[slotIndex];
      if (!bp) return;

      const check = canLoadBlueprint(bp, {
        phase,
        maxWorkspaceLevel,
        money: moneyRef.current,
        sim: simRef.current,
      });
      if (!check.ok) {
        showToast(check.reason ?? 'Cannot load blueprint', '#f87171');
        return;
      }

      const applied = applyBlueprint(simRef.current, bp);
      const nextMoney = Math.max(0, moneyRef.current + applied.netMoneyDelta);
      moneyRef.current = nextMoney;
      const nextLifetime = lifetimeEarnedRef.current + applied.looseSoldValue;
      lifetimeEarnedRef.current = nextLifetime;
      const nextSold = totalSoldParticlesRef.current + applied.looseSoldParticles;
      totalSoldParticlesRef.current = nextSold;

      setMoney(nextMoney);
      setLifetimeEarned(nextLifetime);
      setTotalSoldParticles(nextSold);
      setWorkspaceLevel(bp.workspaceLevel);
      setSelectedHardware(null);
      syncHardwareSnapshots();

      showToast(`Loaded "${bp.name}" (${bp.size}×${bp.size})`, '#34d399');
      persistNow({
        money: nextMoney,
        lifetimeEarned: nextLifetime,
        totalSoldParticles: nextSold,
        workspaceLevel: bp.workspaceLevel,
      });
    },
    [
      blueprints,
      phase,
      maxWorkspaceLevel,
      syncHardwareSnapshots,
      showToast,
      persistNow,
    ]
  );

  const handleRenameBlueprint = useCallback(
    (slotIndex: number, name: string) => {
      const existing = blueprints[slotIndex];
      if (!existing) return;
      const next = blueprints.map((item, i) =>
        i === slotIndex ? { ...item!, name } : item
      );
      setBlueprints(next);
      persistNow({ blueprints: next });
    },
    [blueprints, persistNow]
  );

  const handleDeleteBlueprint = useCallback(
    (slotIndex: number) => {
      const existing = blueprints[slotIndex];
      if (!existing) return;
      const next = blueprints.map((item, i) => (i === slotIndex ? null : item));
      setBlueprints(next);
      showToast(`Deleted "${existing.name}"`, '#fb923c');
      persistNow({ blueprints: next });
    },
    [blueprints, showToast, persistNow]
  );

  const handleDevCheat = useCallback(() => {
    const bonus = 1_000_000_000_000;
    const nextMoney = moneyRef.current + bonus;
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    setSellPop({ id: Date.now(), amount: bonus });
    showToast(`Dev grant: +${formatMoney(bonus, cur)}`, '#facc15');
    persistNow({ money: nextMoney });
  }, [cur, showToast, persistNow]);

  const handleResetGame = useCallback(() => {
    if (!window.confirm('Reset ALL progress across all worlds, money, and upgrades?')) {
      return;
    }
    clearSavedGame();
    const freshWorlds = createAllEmptyWorldStates();
    const defaultWorldDef = getWorldDef(DEFAULT_WORLD_ID);
    savedWorldsRef.current = freshWorlds;
    const starter = defaultWorldDef.workspaceTiers[0];
    simRef.current = new DustSimulation(starter.size, starter.size, defaultWorldDef);
    activeWorldRef.current = DEFAULT_WORLD_ID;
    unlockedWorldsRef.current = [DEFAULT_WORLD_ID];
    moneyRef.current = 0;
    lifetimeEarnedRef.current = 0;
    totalSoldParticlesRef.current = 0;
    rateSamplesRef.current = [];
    setActiveWorld(DEFAULT_WORLD_ID);
    setUnlockedWorlds([DEFAULT_WORLD_ID]);
    setMoney(0);
    setLifetimeEarned(0);
    setTotalSoldParticles(0);
    setPhase(0);
    setWorkspaceLevel(0);
    setMaxWorkspaceLevel(0);
    setBrushLevel(0);
    setBrushRadius(defaultWorldDef.brushTiers[0].radius);
    setDiscoveredMaterials(new Set([defaultWorldDef.starterMaterialId]));
    setDiscoveredRecipes(new Set());
    setPinnedRecipes(new Set());
    setBlueprints(Array.from({ length: BLUEPRINT_SLOT_COUNT }, () => null));
    setSelectedTool(defaultWorldDef.starterMaterialId);
    setEraserFilter({ ...ALL_ERASER_FILTER });
    setEraserMaterialFilter(undefined);
    lastEraserSpecificRef.current = [];
    lastEraserHwByModeRef.current = {
      categories: { ...DEFAULT_HARDWARE_ERASE_FILTER },
      specific: { ...DEFAULT_HARDWARE_ERASE_FILTER },
    };
    setHardwareEraseFilter({ ...DEFAULT_HARDWARE_ERASE_FILTER });
    setSellFilter({ ...ALL_ERASER_FILTER });
    setSellMaterialFilter(undefined);
    lastSellSpecificRef.current = [];
    lastSellHwByModeRef.current = {
      categories: { ...DEFAULT_HARDWARE_ERASE_FILTER },
      specific: { ...DEFAULT_HARDWARE_ERASE_FILTER },
    };
    setSellHardwareFilter({ ...DEFAULT_HARDWARE_ERASE_FILTER });
    setSellFilterOpen(false);
    setPlacementDrainFilter({ ...DEFAULT_DRAIN_FILTER });
    setPlacementRiftFilter({ ...DEFAULT_RIFT_FILTER });
    setPendingRiftIn(null);
    setPlacementSpoutMaterial(defaultWorldDef.starterMaterialId);
    setSelectedHardware(null);
    setDrains([]);
    setSpouts([]);
    setRifts([]);
    setStockpile({});
    setMagicGateClosed([true, true, true]);
    setCanUndoWalls(false);
    setCanRedoWalls(false);
    setLineMode(false);
    setHoverInspect(null);
    setSellPop(null);
    clearStockpileFeedback();
    setEconomyRates({ soldPerSec: 0, spentPerSec: 0, netPerSec: 0 });
    setActiveTab('shop');
    setHasUnreadRecipes(false);
    setPaused(false);
    soundEngine.silencePhysics();
    setSummary(simRef.current.getSummary());
    showToast('Progress reset. Welcome back to dust!');
  }, [showToast]);

  const handleExportSave = useCallback(() => {
    const curWorldId = activeWorldRef.current;
    const curSnap = buildCurrentWorldSnapshot();
    savedWorldsRef.current = {
      ...savedWorldsRef.current,
      [curWorldId]: curSnap,
    };
    const fullState: SavedAppState = {
      version: 2,
      activeWorld: curWorldId,
      unlockedWorlds: unlockedWorldsRef.current,
      wideMode,
      showGrid,
      snappingEnabled,
      leftyMode,
      soundEnabled,
      soundVolume,
      worlds: savedWorldsRef.current,
    };
    saveMultiWorldGame(fullState);

    const json = exportSavedGameJson(fullState);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `dust-save-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Save exported!', '#38bdf8');
  }, [
    buildCurrentWorldSnapshot,
    wideMode,
    showGrid,
    snappingEnabled,
    leftyMode,
    soundEnabled,
    soundVolume,
    showToast,
  ]);

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;

      try {
        const raw = await file.text();
        const parsed = parseSavedAppStateJson(raw);
        if (!parsed) {
          showToast('Invalid save file.', '#f87171');
          return;
        }

        savedWorldsRef.current = parsed.worlds;
        unlockedWorldsRef.current = parsed.unlockedWorlds;
        activeWorldRef.current = parsed.activeWorld;

        const nextWorldDef = getWorldDef(parsed.activeWorld);
        const incoming =
          parsed.worlds[parsed.activeWorld] ?? createEmptyWorldState(nextWorldDef);
        const nextSim = buildSimFromWorldSave(nextWorldDef, incoming);
        simRef.current = nextSim;

        moneyRef.current = incoming.money;
        lifetimeEarnedRef.current = incoming.lifetimeEarned;
        totalSoldParticlesRef.current = incoming.totalSoldParticles;
        rateSamplesRef.current = [];

        setUnlockedWorlds(parsed.unlockedWorlds);
        setActiveWorld(parsed.activeWorld);
        setWideMode(parsed.wideMode);
        if (typeof parsed.showGrid === 'boolean') {
          setShowGrid(parsed.showGrid);
        }
        if (typeof parsed.snappingEnabled === 'boolean') {
          setSnappingEnabled(parsed.snappingEnabled);
        }
        if (typeof parsed.leftyMode === 'boolean') {
          setLeftyMode(parsed.leftyMode);
        }
        if (typeof parsed.soundEnabled === 'boolean') {
          setSoundEnabled(parsed.soundEnabled);
        }
        if (typeof parsed.soundVolume === 'number') {
          setSoundVolume(parsed.soundVolume);
        }
        soundEngine.silencePhysics();
        setMoney(incoming.money);
        setLifetimeEarned(incoming.lifetimeEarned);
        setTotalSoldParticles(incoming.totalSoldParticles);
        setPhase(incoming.phase);
        setWorkspaceLevel(incoming.workspaceLevel);
        setMaxWorkspaceLevel(incoming.maxWorkspaceLevel);
        setBrushLevel(incoming.brushLevel);
        setBrushRadius(nextWorldDef.brushTiers[incoming.brushLevel]?.radius ?? 0);
        setDiscoveredMaterials(new Set<CellMaterialId>(incoming.discoveredMaterials));
        setDiscoveredRecipes(new Set<string>(incoming.discoveredRecipes));
        setPinnedRecipes(new Set<string>(incoming.pinnedRecipes));
        setBlueprints(incoming.blueprints);
        setSellFilter({ ...incoming.sellFilter });
        const nextSellSpecific = incoming.sellMaterialFilter
          ? [...incoming.sellMaterialFilter]
          : undefined;
        setSellMaterialFilter(nextSellSpecific);
        lastSellSpecificRef.current = nextSellSpecific ? [...nextSellSpecific] : [];
        setEraserFilter({ ...ALL_ERASER_FILTER });
        setEraserMaterialFilter(undefined);
        lastEraserSpecificRef.current = [];
        setHardwareEraseFilter({ ...DEFAULT_HARDWARE_ERASE_FILTER });
        lastEraserHwByModeRef.current = {
          categories: { ...DEFAULT_HARDWARE_ERASE_FILTER },
          specific: { ...DEFAULT_HARDWARE_ERASE_FILTER },
        };
        setSellHardwareFilter({ ...incoming.sellHardwareFilter });
        lastSellHwByModeRef.current = {
          categories:
            nextSellSpecific === undefined
              ? { ...incoming.sellHardwareFilter }
              : { ...DEFAULT_HARDWARE_ERASE_FILTER },
          specific:
            nextSellSpecific !== undefined
              ? { ...incoming.sellHardwareFilter }
              : { ...DEFAULT_HARDWARE_ERASE_FILTER },
        };
        setSellFilterOpen(false);
        setSettingsOpen(false);
        setResetTaps(0);
        setSelectedTool(nextWorldDef.starterMaterialId);
        setPlacementSpoutMaterial(nextWorldDef.starterMaterialId);
        setPendingRiftIn(null);
        setSelectedHardware(null);
        setLineMode(false);
        setHoverInspect(null);
        setSellPop(null);
        clearStockpileFeedback();
        setEconomyRates({ soldPerSec: 0, spentPerSec: 0, netPerSec: 0 });
        setPaused(false);
        setHasUnreadRecipes(false);
        syncHardwareSnapshots();
        saveMultiWorldGame(parsed);
        showToast('Save imported!', '#4ade80');
      } catch {
        showToast('Could not read save file.', '#f87171');
      }
    },
    [syncHardwareSnapshots, showToast]
  );

  // Close Sell Filter / Settings / Sound Debug popovers on click outside
  useEffect(() => {
    if (!sellFilterOpen && !settingsOpen && !soundDebugOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        sellPopoverRef.current &&
        !sellPopoverRef.current.contains(e.target as Node)
      ) {
        setSellFilterOpen(false);
        setSettingsOpen(false);
        setSoundDebugOpen(false);
        setResetTaps(0);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [sellFilterOpen, settingsOpen, soundDebugOpen]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedoWalls();
        } else {
          handleUndoWalls();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedoWalls();
        return;
      }
      if (
        selectedHardware &&
        selectedTool === 'hw-select' &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
        const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
        handleNudgeHardware(
          selectedHardware.kind,
          selectedHardware.id,
          dx,
          dy,
          selectedHardware.kind === 'rift' ? selectedHardware.end : undefined
        );
        return;
      }
      if (e.key === 'Escape') {
        setSellFilterOpen(false);
        setSettingsOpen(false);
        setSoundDebugOpen(false);
        setResetTaps(0);
        setPendingRiftIn(null);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'e' || e.key === 'E') {
        setSelectedTool('eraser');
      } else if (e.key === 'l' || e.key === 'L') {
        setLineMode((m) => !m);
      } else if (e.key === '[') {
        const unlocked = world.brushTiers.filter((b) => b.level <= brushLevel);
        const curIdx = unlocked.findIndex((b) => b.radius === brushRadius);
        if (curIdx > 0) {
          setBrushRadius(unlocked[curIdx - 1].radius);
        }
      } else if (e.key === ']') {
        const unlocked = world.brushTiers.filter((b) => b.level <= brushLevel);
        const curIdx = unlocked.findIndex((b) => b.radius === brushRadius);
        if (curIdx >= 0 && curIdx < unlocked.length - 1) {
          setBrushRadius(unlocked[curIdx + 1].radius);
        }
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleSellWorkspace();
      } else if (
        magicWallsUnlocked &&
        phase >= MAGIC_WALL_META[0].unlockPhase &&
        (e.key === 'z' || e.key === 'Z')
      ) {
        handleToggleMagicGate(0);
      } else if (
        magicWallsUnlocked &&
        phase >= MAGIC_WALL_META[1].unlockPhase &&
        (e.key === 'x' || e.key === 'X')
      ) {
        handleToggleMagicGate(1);
      } else if (
        magicWallsUnlocked &&
        phase >= MAGIC_WALL_META[2].unlockPhase &&
        (e.key === 'c' || e.key === 'C')
      ) {
        handleToggleMagicGate(2);
      } else if (e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1;
        const matId = world.baseMaterialIds[idx];
        if (matId !== undefined && unlockedMaterials.has(matId)) {
          setSelectedTool(matId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    world,
    phase,
    unlockedMaterials,
    magicWallsUnlocked,
    brushLevel,
    brushRadius,
    selectedHardware,
    selectedTool,
    handleUndoWalls,
    handleRedoWalls,
    handleNudgeHardware,
    handleSellWorkspace,
    handleToggleMagicGate,
  ]);

  const portal = world.portalTo ?? null;
  const canBuyPortal =
    portal !== null &&
    !unlockedWorlds.includes(portal.targetWorldId) &&
    nextPhase === null &&
    nextBrush === null &&
    nextTier === null &&
    money >= portal.cost;

  const canBuySomething =
    (nextPhase !== null && money >= nextPhase.cost) ||
    (nextTier !== null &&
      nextTier.requiredPhase <= phase &&
      money >= nextTier.cost) ||
    (nextBrush !== null &&
      nextBrush.requiredPhase <= phase &&
      money >= nextBrush.cost) ||
    canBuyPortal;

  const activeEraserLabels = [
    ...(eraserMaterialFilter !== undefined
      ? [
          eraserMaterialFilter.length === 0
            ? 'No mats'
            : eraserMaterialFilter.length === 1
              ? world.materials[eraserMaterialFilter[0]]?.name ?? '1 mat'
              : `${eraserMaterialFilter.length} mats`,
        ]
      : [
          eraserFilter.base && 'Basic',
          eraserFilter.intermediate && 'Intermediate',
          eraserFilter.keystone && 'Keystone',
        ]),
    drainUnlocked && hardwareEraseFilter.drain && 'Drain',
    phase >= SPOUT_UNLOCK_PHASE && hardwareEraseFilter.spout && 'Spout',
    riftUnlocked && hardwareEraseFilter.rift && 'Rift',
    anyWallUnlocked &&
      hardwareEraseFilter.wall &&
      (world.supportsStoneWalls
        ? grateUnlocked
          ? 'Wall/Grate'
          : 'Wall'
        : 'Magic Wall'),
  ].filter(Boolean) as string[];

  const pinnedReactionList = world.reactions.filter(
    (r) => pinnedRecipes.has(r.id) && discoveredRecipes.has(r.id)
  );

  const fillPct =
    summary.capacity > 0 ? Math.round((summary.totalParticles / summary.capacity) * 100) : 0;

  const isSellFiltered =
    sellMaterialFilter !== undefined ||
    !sellFilter.base ||
    !sellFilter.intermediate ||
    !sellFilter.keystone ||
    effectiveSellHardwareFilter.drain ||
    effectiveSellHardwareFilter.spout ||
    effectiveSellHardwareFilter.rift ||
    effectiveSellHardwareFilter.wall;

  let filteredSellValue = 0;
  let filteredSellCount = 0;
  let filteredHarvestCount = 0;
  for (const mat of world.allNonEmptyMaterials) {
    if (sellMaterialFilter !== undefined) {
      if (!sellMaterialFilter.includes(mat.id)) continue;
    } else if (!sellFilter[mat.category]) {
      continue;
    }
    const c = summary.counts[mat.id] ?? 0;
    if (c > 0) {
      filteredSellCount += c;
      if (world.supportsStockpile && world.stockpileMaterialIds.includes(mat.id)) {
        filteredHarvestCount += c;
      } else {
        filteredSellValue += c * mat.sellValue;
      }
    }
  }
  if (effectiveSellHardwareFilter.drain && drains.length > 0) {
    filteredSellCount += drains.length;
    filteredSellValue += drains.reduce((sum, d) => sum + d.investedCost, 0);
  }
  if (effectiveSellHardwareFilter.spout && spouts.length > 0) {
    filteredSellCount += spouts.length;
    filteredSellValue += spouts.reduce((sum, s) => sum + s.investedCost, 0);
  }
  if (effectiveSellHardwareFilter.rift && rifts.length > 0) {
    filteredSellCount += rifts.length;
    filteredSellValue += rifts.reduce((sum, rf) => sum + rf.investedCost, 0);
  }
  if (effectiveSellHardwareFilter.wall && summary.wallCount > 0) {
    filteredSellCount += summary.wallCount;
    filteredSellValue += summary.wallValue;
  }

  const hoverReadout = (() => {
    if (!hoverInspect) return null;
    const { x, y, materialId, wallType, sunlit, roofShaded, hardware } = hoverInspect;
    const lightTag =
      sunlit !== undefined
        ? sunlit
          ? ' · Sun'
          : roofShaded
            ? ' · Roof Shade'
            : ' · Shade'
        : '';
    if (hardware) {
      if (hardware.kind === 'drain') {
        const d = drains.find((item) => item.id === hardware.id);
        if (d) {
          const tier = DRAIN_SIZE_TIERS[d.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
          const f =
            d.materialFilter !== undefined
              ? d.materialFilter.length === 0
                ? 'Off'
                : d.materialFilter.length === 1
                  ? world.materials[d.materialFilter[0]]?.name ?? '1 mat'
                  : `${d.materialFilter.length} mats`
              : [
                  d.filter.base && 'B',
                  d.filter.intermediate && 'I',
                  d.filter.keystone && 'K',
                ]
                  .filter(Boolean)
                  .join('/') || 'Off';
          return `Drain #${d.id} · ${f} · ${tier.label} @ (${d.x},${d.y})`;
        }
      } else if (hardware.kind === 'spout') {
        const s = spouts.find((item) => item.id === hardware.id);
        if (s) {
          const tier =
            SPOUT_THROUGHPUT_TIERS[s.throughputLevel] ?? SPOUT_THROUGHPUT_TIERS[0];
          const mat =
            world.materials[s.materialId] ?? world.materials[world.starterMaterialId];
          return `Spout #${s.id} · ${mat.name} · ${tier.label}${
            s.paused ? ' [PAUSED]' : ''
          } @ (${s.x},${s.y})`;
        }
      } else {
        const rf = rifts.find((item) => item.id === hardware.id);
        if (rf) {
          const tier = RIFT_SIZE_TIERS[rf.sizeLevel] ?? RIFT_SIZE_TIERS[0];
          const endLabel = hardware.end === 'in' ? 'In' : 'Out';
          const ex = hardware.end === 'in' ? rf.inX : rf.outX;
          const ey = hardware.end === 'in' ? rf.inY : rf.outY;
          return `Rift #${rf.id} (${endLabel}) · ${tier.label}${
            rf.paused ? ' [PAUSED]' : ''
          } @ (${ex},${ey})`;
        }
      }
    }
    if (wallType === WallType.STONE) {
      return `Wall (${formatMoney(WALL_COST, cur)}) @ (${x},${y})`;
    }
    if (wallType === WallType.TIMBER) {
      return `Timber Wall (${formatMoney(TIMBER_WALL_COST, cur)}) · Casts Shade @ (${x},${y})`;
    }
    if (wallType === WallType.GLASS) {
      return `Greenhouse Glass (${formatMoney(GLASS_WALL_COST, cur)})${lightTag} @ (${x},${y})`;
    }
    if (wallType === WallType.GRATE) {
      const matSuffix =
        materialId !== 0 && world.materials[materialId]
          ? ` + ${world.materials[materialId].name}`
          : '';
      return `Grate (${formatMoney(GRATE_COST, cur)})${matSuffix} @ (${x},${y})`;
    }
    if (wallType >= WallType.MAGIC_RED && wallType <= WallType.MAGIC_GOLD) {
      const ch = (wallType - 2) as MagicWallChannel;
      const meta = MAGIC_WALL_META[ch];
      const stateLabel = magicGateClosed[ch] ? 'CLOSED' : 'OPEN';
      const matSuffix =
        materialId !== 0 && world.materials[materialId]
          ? ` + ${world.materials[materialId].name}`
          : '';
      return `${meta.name} [${stateLabel}] (${formatMoney(
        meta.cost,
        cur
      )})${matSuffix} @ (${x},${y})`;
    }
    if (materialId !== 0 && world.materials[materialId]) {
      const m = world.materials[materialId];
      return `${m.name} (${formatMoney(m.sellValue, cur)})${lightTag} @ (${x},${y})`;
    }
    if (sunlit !== undefined) {
      return `${sunlit ? 'Sunlight' : roofShaded ? 'Roof Shade' : 'Shade'} @ (${x},${y})`;
    }
    return null;
  })();

  const selectedToolHint = (() => {
    if (hoverReadout) return hoverReadout;
    if (selectedTool === 'eraser') {
      return activeEraserLabels.length > 0
        ? `Eraser (${activeEraserLabels.join(', ')}): 100% refund`
        : 'Eraser: select at least one filter';
    }
    if (selectedTool === 'hw-select') {
      return world.supportsRifts
        ? 'Inspect: tap, drag, or use arrow keys to nudge Drain/Spout/Rift'
        : 'Inspect: tap, drag, or use arrow keys to nudge Drain/Spout';
    }
    if (selectedTool === 'hw-drain') {
      return `Filtered Drain (${formatMoney(DRAIN_BASE_COST, cur)}): tap canvas to place`;
    }
    if (selectedTool === 'hw-spout') {
      return `Material Spout (${formatMoney(SPOUT_BASE_COST, cur)}): tap canvas to place`;
    }
    if (selectedTool === 'hw-rift') {
      return pendingRiftIn
        ? `Arcane Rift Exit (${formatMoney(RIFT_BASE_COST, cur)}): tap destination (Esc to cancel)`
        : `Arcane Rift (${formatMoney(RIFT_BASE_COST, cur)}): tap canvas for Entry, then Exit`;
    }
    if (selectedTool === 'hw-wall') {
      return `Permanent Wall (${formatMoney(WALL_COST, cur)}/cell): ${
        lineMode ? 'drag for straight line' : 'drag to build (Shift = line)'
      }`;
    }
    if (selectedTool === 'hw-grate') {
      return `Permeable Grate (${formatMoney(
        GRATE_COST,
        cur
      )}/cell): blocks powders, lets liquids & gases pass`;
    }
    if (selectedTool === 'hw-timber') {
      return `Timber Wall (${formatMoney(
        TIMBER_WALL_COST,
        cur
      )}/cell): opaque solid barrier that casts Shade below`;
    }
    if (selectedTool === 'hw-glass') {
      return `Greenhouse Glass (${formatMoney(
        GLASS_WALL_COST,
        cur
      )}/cell): solid barrier that lets Sunlight pass through`;
    }
    if (
      selectedTool === 'hw-mwall-0' ||
      selectedTool === 'hw-mwall-1' ||
      selectedTool === 'hw-mwall-2'
    ) {
      const ch = Number(selectedTool.slice(-1)) as MagicWallChannel;
      const meta = MAGIC_WALL_META[ch];
      return `${meta.name} (${formatMoney(
        meta.cost,
        cur
      )}/cell): press ${meta.hotkey} to toggle Open/Closed`;
    }
    const mat = world.materials[selectedTool] ?? world.materials[world.starterMaterialId];
    if (world.supportsStockpile && world.stockpileMaterialIds.includes(mat.id)) {
      const stored = stockpile[mat.id] ?? 0;
      return `${mat.name} (Stockpile: ×${stored}): dispenses free · sells ${formatMoney(
        mat.sellValue,
        cur
      )}`;
    }
    return `${mat.name}: ${
      mat.buyCost === 0
        ? `Free (sells ${cur}1)`
        : `${formatMoney(mat.buyCost ?? 0, cur)} buy / ${formatMoney(
            mat.sellValue,
            cur
          )} sell`
    }`;
  })();

  return (
    <div
      className={`app-shell ${wideMode ? 'wide-mode' : 'split-mode'}${
        leftyMode ? ' lefty-mode' : ''
      } ${world.themeClass}`}
    >
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>dust</h1>
          {unlockedWorlds.length > 1 && (
            <div className="world-switcher" role="group" aria-label="Select world">
              {WORLD_ORDER.filter((wId) => unlockedWorlds.includes(wId)).map((wId) => {
                const wDef = getWorldDef(wId);
                const isActive = activeWorld === wId;
                return (
                  <button
                    key={wId}
                    type="button"
                    aria-pressed={isActive}
                    className={`world-pill ${isActive ? 'active' : ''}`}
                    onClick={() => handleSwitchWorld(wId)}
                    title={wDef.name}
                  >
                    {wDef.badgeLabel}
                  </button>
                );
              })}
            </div>
          )}
          <span className="phase-badge">Phase {phase}</span>
          <span className="workspace-badge">
            {currentTier.size}×{currentTier.size}
          </span>
        </div>

        <div className="hud-metrics">
          <div className="wallet-pill" title={`Available ${world.currencyName}`}>
            {world.currencyIcon === 'sparkles' ? (
              <Sparkles size={16} className="arcane-icon" />
            ) : world.currencyIcon === 'flower' ? (
              <Flower2 size={16} className="botany-icon" />
            ) : (
              <Coins size={16} className="gold-icon" />
            )}
            <span className="wallet-amount">{formatMoney(money, cur)}</span>
            {sellPop && (
              <span key={sellPop.id} className="sell-pop">
                +{formatMoney(sellPop.amount, cur)}
              </span>
            )}
          </div>

          <button
            type="button"
            className={`sell-cta ${
              filteredSellValue > 0 || filteredHarvestCount > 0 ? 'ready' : ''
            }`}
            disabled={filteredSellCount === 0}
            onClick={handleSellWorkspace}
            title={
              world.supportsStockpile
                ? 'Sell materials matching your Sell filter (S) · Layer-1 crops harvest into Stockpile'
                : 'Sell materials matching your Sell filter (S)'
            }
          >
            <span>Sell</span>
            <strong className="sell-cta-val">
              {filteredSellValue > 0
                ? formatMoney(filteredSellValue, cur)
                : filteredHarvestCount > 0
                  ? `+${filteredHarvestCount.toLocaleString()} crops`
                  : formatMoney(0, cur)}
              {filteredSellValue > 0 && filteredHarvestCount > 0 && (
                <span className="sell-cta-harvest">
                  {' '}
                  +{filteredHarvestCount.toLocaleString()}
                </span>
              )}
            </strong>
          </button>
        </div>

        <div className="top-actions" ref={sellPopoverRef}>
          <button
            type="button"
            className={`icon-btn desktop-only-btn ${wideMode ? 'active-accent' : ''}`}
            onClick={() => {
              setWideMode((prev) => {
                const next = !prev;
                persistNow({ wideMode: next });
                return next;
              });
            }}
            title={
              wideMode
                ? 'Switch to side-by-side full-height play area'
                : 'Switch to wide top-header layout'
            }
            aria-label={
              wideMode
                ? 'Switch to side-by-side full-height play area'
                : 'Switch to wide top-header layout'
            }
          >
            {wideMode ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
          </button>
          <button
            type="button"
            className={`icon-btn ${sellFilterOpen ? 'active-accent' : ''}`}
            onClick={() => {
              setSellFilterOpen((o) => !o);
              setSettingsOpen(false);
              setResetTaps(0);
            }}
            title="Filter what Sell removes"
            aria-label="Toggle sell filter"
            aria-expanded={sellFilterOpen}
          >
            <SlidersHorizontal size={15} />
            {isSellFiltered && <span className="filter-active-dot" />}
          </button>
          <button
            type="button"
            className={`icon-btn ${!soundEnabled ? 'active-warn' : ''}`}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              soundEngine.setEnabled(next);
              if (next) {
                soundEngine.unmuteAllIfAllMuted();
                soundEngine.unlock();
              }
              persistNow({ soundEnabled: next });
            }}
            title={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
            aria-pressed={!soundEnabled}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
          </button>
          <button
            type="button"
            className={`icon-btn ${settingsOpen || soundDebugOpen ? 'active-accent' : ''}`}
            onClick={() => {
              if (soundDebugOpen) {
                setSoundDebugOpen(false);
                setSettingsOpen(false);
              } else {
                setSettingsOpen((o) => !o);
              }
              setSellFilterOpen(false);
              setResetTaps(0);
            }}
            title="Settings"
            aria-label="Toggle settings"
            aria-expanded={settingsOpen || soundDebugOpen}
          >
            <Settings size={15} />
          </button>
          <button
            type="button"
            className={`icon-btn ${paused ? 'active-warn' : ''}`}
            onClick={() => setPaused((p) => !p)}
            title={paused ? 'Resume simulation (Space)' : 'Pause to stage reactions (Space)'}
            aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>

          {soundDebugOpen && (
            <SoundDebugPanel
              soundEnabled={soundEnabled}
              onEnableSound={() => {
                setSoundEnabled(true);
                soundEngine.setEnabled(true);
                soundEngine.unlock();
                persistNow({ soundEnabled: true });
              }}
              onDisableSound={() => {
                setSoundEnabled(false);
                soundEngine.setEnabled(false);
                persistNow({ soundEnabled: false });
              }}
              onClose={() => setSoundDebugOpen(false)}
            />
          )}

          {settingsOpen && (
            <div className="sell-filter-popover" role="group" aria-label="Settings">
              <div className="sell-popover-header">
                <span className="brush-label">Settings</span>
                <button
                  type="button"
                  className="bp-icon-btn subtle"
                  aria-label="Close settings"
                  onClick={() => {
                    setSettingsOpen(false);
                    setResetTaps(0);
                  }}
                >
                  <X size={13} />
                </button>
              </div>

              <div className="settings-row">
                <span className="brush-label">Background Grid</span>
                <button
                  type="button"
                  aria-pressed={showGrid}
                  className={`filter-pill filter-intermediate ${showGrid ? 'active' : ''}`}
                  onClick={() => {
                    setShowGrid((prev) => {
                      const next = !prev;
                      persistNow({ showGrid: next });
                      return next;
                    });
                  }}
                >
                  {showGrid ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-row">
                <span className="brush-label">Snapping</span>
                <button
                  type="button"
                  aria-pressed={snappingEnabled}
                  className={`filter-pill filter-intermediate ${
                    snappingEnabled ? 'active' : ''
                  }`}
                  onClick={() => {
                    setSnappingEnabled((prev) => {
                      const next = !prev;
                      persistNow({ snappingEnabled: next });
                      return next;
                    });
                  }}
                >
                  {snappingEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-row">
                <span className="brush-label">Lefty Mode</span>
                <button
                  type="button"
                  aria-pressed={leftyMode}
                  className={`filter-pill filter-intermediate ${
                    leftyMode ? 'active' : ''
                  }`}
                  onClick={() => {
                    setLeftyMode((prev) => {
                      const next = !prev;
                      persistNow({ leftyMode: next });
                      return next;
                    });
                  }}
                >
                  {leftyMode ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-row">
                <span className="brush-label">Sound</span>
                <button
                  type="button"
                  aria-pressed={soundEnabled}
                  className={`filter-pill filter-intermediate ${
                    soundEnabled ? 'active' : ''
                  }`}
                  onClick={() => {
                    const next = !soundEnabled;
                    setSoundEnabled(next);
                    soundEngine.setEnabled(next);
                    if (next) {
                      soundEngine.unmuteAllIfAllMuted();
                      soundEngine.unlock();
                    }
                    persistNow({ soundEnabled: next });
                  }}
                >
                  {soundEnabled ? 'On' : 'Off'}
                </button>
              </div>

              <div className="settings-row">
                <label className="brush-label" htmlFor="sound-volume-slider">
                  Volume
                </label>
                <div className="settings-volume-control">
                  <input
                    id="sound-volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={Math.round(soundVolume * 100)}
                    disabled={!soundEnabled}
                    className="settings-volume-slider"
                    aria-label="Sound volume"
                    onChange={(e) => {
                      const next = Math.max(0, Math.min(1, Number(e.target.value) / 100));
                      setSoundVolume(next);
                      soundEngine.setVolume(next);
                      persistNow({ soundVolume: next });
                    }}
                  />
                  <span className="settings-volume-pct">
                    {Math.round(soundVolume * 100)}%
                  </span>
                </div>
              </div>

              <div className="settings-row">
                <span className="brush-label">Sound Debug Panel</span>
                <button
                  type="button"
                  aria-pressed={soundDebugOpen}
                  className={`filter-pill filter-intermediate ${
                    soundDebugOpen ? 'active' : ''
                  }`}
                  onClick={() => {
                    setSoundDebugOpen((prev) => !prev);
                    setSettingsOpen(false);
                  }}
                >
                  {soundDebugOpen ? 'Hide' : 'Open'}
                </button>
              </div>

              <div className="settings-row">
                <span className="brush-label">Simulation Speed</span>
                <span className="tier-pill">60 TPS</span>
              </div>

              <div className="settings-save-wrap">
                <span className="brush-label">Save Data</span>
                <div className="settings-save-actions">
                  <button
                    type="button"
                    className="save-io-btn"
                    onClick={handleExportSave}
                  >
                    <Upload size={13} />
                    <span>Export</span>
                  </button>
                  <button
                    type="button"
                    className="save-io-btn"
                    onClick={() => importInputRef.current?.click()}
                  >
                    <Download size={13} />
                    <span>Import</span>
                  </button>
                </div>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="sr-only-input"
                  aria-label="Import save JSON file"
                  onChange={handleImportFile}
                />
              </div>

              <div className="settings-danger-wrap">
                <button
                  type="button"
                  className={`danger-btn ${resetTaps > 0 ? 'armed' : ''}`}
                  onClick={() => {
                    if (resetTaps < 2) {
                      setResetTaps((t) => t + 1);
                    } else {
                      setResetTaps(0);
                      setSettingsOpen(false);
                      handleResetGame();
                    }
                  }}
                >
                  <RotateCcw size={14} />
                  <span>
                    {resetTaps === 0
                      ? 'Reset All Progress'
                      : resetTaps === 1
                        ? 'Are you sure? (Tap 2 more times)'
                        : 'Final warning! (Tap 1 more time)'}
                  </span>
                </button>
                {resetTaps > 0 && (
                  <button
                    type="button"
                    className="downsize-cancel-btn"
                    onClick={() => setResetTaps(0)}
                  >
                    Cancel Reset
                  </button>
                )}
              </div>
            </div>
          )}

          {sellFilterOpen && (() => {
            const discoveredMatList = world.allNonEmptyMaterials.filter((m) =>
              discoveredMaterials.has(m.id)
            );
            const sellCatKeys = ['base', 'intermediate', 'keystone'] as const;
            const allSellMatsOn =
              sellMaterialFilter !== undefined
                ? discoveredMatList.length > 0 &&
                  discoveredMatList.every((m) => sellMaterialFilter.includes(m.id))
                : sellCatKeys.every((k) => sellFilter[k]);
            const visibleSellHwKeys = (['drain', 'spout', 'rift', 'wall'] as const).filter(
              (key) => {
                if (key === 'drain' && !drainUnlocked) return false;
                if (key === 'spout' && phase < SPOUT_UNLOCK_PHASE) return false;
                if (key === 'rift' && !riftUnlocked) return false;
                if (key === 'wall' && !anyWallUnlocked) return false;
                return true;
              }
            );
            const allSellHwOn =
              visibleSellHwKeys.length > 0 &&
              visibleSellHwKeys.every((k) => sellHardwareFilter[k]);

            return (
              <div className="sell-filter-popover" role="group" aria-label="Sell filter">
                <div className="sell-popover-header">
                  <span className="brush-label">Sell Filter</span>
                  <button
                    type="button"
                    className="bp-icon-btn subtle"
                    aria-label="Close sell filter"
                    onClick={() => setSellFilterOpen(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <div className="drain-mode-header">
                  <button
                    type="button"
                    className={`filter-header-btn ${allSellMatsOn ? 'all-on' : ''}`}
                    onClick={() => {
                      if (sellMaterialFilter !== undefined) {
                        const allIds = discoveredMatList.map((m) => m.id);
                        handleSetSellMaterialFilter(allSellMatsOn ? [] : allIds);
                      } else {
                        const next: EraserFilter = {
                          base: !allSellMatsOn,
                          intermediate: !allSellMatsOn,
                          keystone: !allSellMatsOn,
                        };
                        setSellFilter(next);
                        persistNow({ sellFilter: next });
                      }
                    }}
                    title="Toggle all materials"
                  >
                    <span>Materials</span>
                  </button>
                  <div
                    className="drain-mode-toggle"
                    role="group"
                    aria-label="Sell filter mode"
                  >
                    <button
                      type="button"
                      className={`drain-mode-btn ${
                        sellMaterialFilter === undefined ? 'active' : ''
                      }`}
                      onClick={() => handleSetSellMaterialFilter(undefined)}
                    >
                      Categories
                    </button>
                    <button
                      type="button"
                      className={`drain-mode-btn ${
                        sellMaterialFilter !== undefined ? 'active' : ''
                      }`}
                      onClick={() => {
                        if (sellMaterialFilter === undefined) {
                          handleSetSellMaterialFilter([
                            ...lastSellSpecificRef.current,
                          ]);
                        }
                      }}
                    >
                      Specific
                    </button>
                  </div>
                </div>
                {sellMaterialFilter === undefined ? (
                  <div className="eraser-filter-group">
                    <div className="eraser-filter-pills">
                      {sellCatKeys.map((key) => {
                        const label =
                          key === 'base'
                            ? 'Basic'
                            : key === 'intermediate'
                              ? 'Intermediate'
                              : 'Keystone';
                        const active = sellFilter[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={active}
                            className={`filter-pill filter-${key} ${
                              active ? 'active' : ''
                            }`}
                            onClick={() => handleToggleSellCategory(key)}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <SpecificMaterialFilter
                    materials={discoveredMatList}
                    selectedIds={sellMaterialFilter}
                    onChange={handleSetSellMaterialFilter}
                    ariaLabel="Specific material sell filter"
                  />
                )}

                {hardwareTabUnlocked && visibleSellHwKeys.length > 0 && (
                  <div className="eraser-filter-group">
                    <button
                      type="button"
                      className={`filter-header-btn ${allSellHwOn ? 'all-on' : ''}`}
                      onClick={() => {
                        const next = { ...sellHardwareFilter };
                        for (const k of visibleSellHwKeys) {
                          next[k] = !allSellHwOn;
                        }
                        lastSellHwByModeRef.current[
                          sellMaterialFilter !== undefined ? 'specific' : 'categories'
                        ] = { ...next };
                        setSellHardwareFilter(next);
                        persistNow({ sellHardwareFilter: next });
                      }}
                      title="Toggle all hardware"
                    >
                      <span>Hardware</span>
                    </button>
                    <div className="eraser-filter-pills">
                      {visibleSellHwKeys.map((key) => {
                        const label =
                          key === 'drain'
                            ? 'Drain'
                            : key === 'spout'
                              ? 'Spout'
                              : key === 'rift'
                                ? 'Rift'
                                : world.supportsTimberWalls
                                  ? glassUnlocked
                                    ? 'Timber/Glass'
                                    : 'Timber'
                                  : world.supportsStoneWalls
                                    ? grateUnlocked
                                      ? 'Wall/Grate'
                                      : 'Wall'
                                    : 'Magic Wall';
                        const active = sellHardwareFilter[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-pressed={active}
                            className={`filter-pill filter-hw ${
                              active ? 'active' : ''
                            }`}
                            onClick={() => handleToggleSellHardwareCategory(key)}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      </header>

      {toast && (
        <div
          key={toast.id}
          className="toast-banner"
          style={toast.accent ? { borderColor: toast.accent } : undefined}
        >
          <Sparkles size={15} style={{ color: toast.accent ?? '#facc15' }} />
          <span>{toast.text}</span>
        </div>
      )}

      <main className="main-grid">
        <section className="stage-column">
          <SandboxCanvas
            simRef={simRef}
            world={world}
            selectedTool={selectedTool}
            brushRadius={brushRadius}
            lineMode={lineMode}
            eraserFilter={eraserFilter}
            eraserMaterialFilter={eraserMaterialFilter}
            hardwareEraseFilter={effectiveHardwareEraseFilter}
            paused={paused}
            showGrid={showGrid}
            snappingEnabled={snappingEnabled}
            workspaceSize={currentTier.size}
            moneyRef={moneyRef}
            drains={drains}
            spouts={spouts}
            rifts={rifts}
            pendingRiftIn={pendingRiftIn}
            selectedHardware={selectedHardware}
            onSpend={handleSpend}
            onRefund={handleRefund}
            onAutoEconomy={handleAutoEconomy}
            onPlaceDrain={handlePlaceDrain}
            onPlaceSpout={handlePlaceSpout}
            onPlaceRiftPoint={handlePlaceRiftPoint}
            onSelectHardware={(target) => {
              setSelectedHardware(target);
              if (target && hardwareTabUnlocked) {
                setActiveTab('hardware');
              }
            }}
            onHardwareChanged={() => {
              syncHardwareSnapshots();
              persistNow();
            }}
            onHoverInspect={setHoverInspect}
            onSimTick={handleSimTick}
          />

          <div className="stage-footer">
            {pinnedReactionList.length > 0 && (
              <div className="pinned-strip" aria-label="Pinned recipes">
                <span className="pinned-strip-label">
                  <Pin size={12} /> Pinned
                </span>
                <div className="pinned-strip-items">
                  {pinnedReactionList.map((rule) => {
                    const matA = world.materials[rule.a];
                    const matB = world.materials[rule.b];
                    const prod = world.materials[rule.product];
                    return (
                      <div key={rule.id} className="pinned-pill">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: matA.hex }}
                        />
                        <span>{matA.name}</span>
                        {rule.kind === 'drop-charge' || rule.kind === 'sunlight' ? (
                          <span className="op">
                            {rule.mechanicBadge ??
                              (rule.kind === 'sunlight' ? 'Sun' : 'Drop')}
                          </span>
                        ) : (
                          <>
                            <span className="op">
                              {rule.kind === 'aura'
                                ? 'near'
                                : rule.kind === 'growth'
                                  ? 'fed'
                                  : '+'}
                            </span>
                            <span
                              className="swatch-dot"
                              style={{ backgroundColor: matB.hex }}
                            />
                            <span>{matB.name}</span>
                            {rule.requiresLight && (
                              <span className="op">
                                (
                                {rule.requiresLight === 'sun'
                                  ? 'Sun'
                                  : rule.requiresLight === 'roof-shade'
                                    ? 'Timber Roof'
                                    : 'Shade'}
                                )
                              </span>
                            )}
                          </>
                        )}
                        <span className="op">→</span>
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: prod.hex }}
                        />
                        <strong>{prod.name}</strong>
                        <button
                          type="button"
                          className="pinned-remove-btn"
                          aria-label={`Unpin ${prod.name} recipe`}
                          onClick={() => handleTogglePinRecipe(rule.id)}
                        >
                          <X size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="stage-status-line">
              <span className="status-left-group">
                <span>
                  Space: <strong>{fillPct}%</strong> ({summary.totalParticles.toLocaleString()}/
                  {summary.capacity.toLocaleString()})
                </span>
                {(drains.length > 0 || spouts.length > 0) && (
                  <span
                    className={`net-rate-pill ${
                      economyRates.netPerSec >= 0 ? 'pos' : 'neg'
                    }`}
                    title={`Sold +${formatMoney(economyRates.soldPerSec, cur)}/s · Spent -${formatMoney(
                      economyRates.spentPerSec,
                      cur
                    )}/s`}
                  >
                    Net {economyRates.netPerSec >= 0 ? '+' : ''}
                    {formatMoney(economyRates.netPerSec, cur)}/s
                  </span>
                )}
                {stockpileActivity && (
                  <span
                    key={stockpileActivity.id}
                    className={`stockpile-activity-pill ${stockpileActivity.kind}`}
                  >
                    {stockpileActivity.text}
                  </span>
                )}
              </span>
              <span className="tool-hint">{selectedToolHint}</span>
            </div>

            <MaterialPalette
              world={world}
              phase={phase}
              unlockedMaterials={unlockedMaterials}
              selectedTool={selectedTool}
              onSelectTool={handleSelectTool}
              eraserFilter={eraserFilter}
              onToggleEraserCategory={handleToggleEraserCategory}
              eraserMaterialFilter={eraserMaterialFilter}
              onSetEraserMaterialFilter={(mats) => {
                if (mats !== undefined && eraserMaterialFilter === undefined && mats.length === 0) {
                  handleSetEraserMaterialFilter([...lastEraserSpecificRef.current]);
                } else {
                  handleSetEraserMaterialFilter(mats);
                }
              }}
              discoveredMaterials={discoveredMaterials}
              hardwareEraseFilter={hardwareEraseFilter}
              onToggleHardwareEraseCategory={handleToggleHardwareEraseCategory}
              brushLevel={brushLevel}
              brushRadius={brushRadius}
              onSelectBrushRadius={setBrushRadius}
              lineMode={lineMode}
              onToggleLineMode={() => setLineMode((m) => !m)}
              money={money}
              onOpenShop={() => setActiveTab('shop')}
              canUndoWalls={canUndoWalls}
              canRedoWalls={canRedoWalls}
              onUndoWalls={handleUndoWalls}
              onRedoWalls={handleRedoWalls}
              magicGateClosed={magicGateClosed}
              onToggleMagicGate={handleToggleMagicGate}
              stockpile={stockpile}
              stockpileHarvestFlash={stockpileHarvestFlash}
              onSellStockpileCrop={handleSellStockpileCrop}
            />
          </div>
        </section>

        <aside className="side-panel">
          <div className="tab-strip" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'shop'}
              className={`tab-btn ${activeTab === 'shop' ? 'active' : ''}`}
              onClick={() => setActiveTab('shop')}
            >
              <ShoppingBag size={15} />
              <span>Shop</span>
              {canBuySomething && <span className="notify-dot" />}
            </button>
            {hardwareTabUnlocked && (
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'hardware'}
                className={`tab-btn ${activeTab === 'hardware' ? 'active' : ''}`}
                onClick={() => setActiveTab('hardware')}
              >
                <Cpu size={15} />
                <span>Hardware</span>
              </button>
            )}
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'recipes'}
              className={`tab-btn ${activeTab === 'recipes' ? 'active' : ''}`}
              onClick={() => {
                setActiveTab('recipes');
                setHasUnreadRecipes(false);
              }}
            >
              <FlaskConical size={15} />
              <span>Recipes</span>
              {hasUnreadRecipes && <span className="notify-dot" />}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'contents'}
              className={`tab-btn ${activeTab === 'contents' ? 'active' : ''}`}
              onClick={() => setActiveTab('contents')}
            >
              <Layers size={15} />
              <span>Space</span>
            </button>
          </div>

          <div className="tab-body">
            {activeTab === 'shop' && (
              <ShopPanel
                world={world}
                money={money}
                netPerSec={economyRates.netPerSec}
                phase={phase}
                workspaceLevel={workspaceLevel}
                maxWorkspaceLevel={maxWorkspaceLevel}
                brushLevel={brushLevel}
                brushRadius={brushRadius}
                unlockedWorlds={unlockedWorlds}
                onAdvancePhase={handleAdvancePhase}
                onBuyWorkspaceUpgrade={handleBuyWorkspaceUpgrade}
                onSwitchWorkspaceSize={handleSwitchWorkspaceSize}
                onBuyBrushUpgrade={handleBuyBrushUpgrade}
                onSelectBrushRadius={setBrushRadius}
                onUnlockPortal={handleUnlockPortal}
                onSwitchWorld={handleSwitchWorld}
              />
            )}
            {activeTab === 'hardware' && hardwareTabUnlocked && (
              <HardwarePanel
                world={world}
                phase={phase}
                money={money}
                selectedTool={selectedTool}
                onSelectTool={handleSelectTool}
                unlockedMaterials={unlockedMaterials}
                discoveredMaterials={discoveredMaterials}
                drains={drains}
                spouts={spouts}
                rifts={rifts}
                wallCount={summary.wallCount}
                selectedHardware={selectedHardware}
                onSelectHardware={setSelectedHardware}
                placementDrainFilter={placementDrainFilter}
                onTogglePlacementDrainFilter={handleTogglePlacementDrainFilter}
                placementSpoutMaterial={placementSpoutMaterial}
                onSelectPlacementSpoutMaterial={setPlacementSpoutMaterial}
                placementRiftFilter={placementRiftFilter}
                onTogglePlacementRiftFilter={handleTogglePlacementRiftFilter}
                pendingRiftIn={pendingRiftIn}
                onCancelPendingRift={() => setPendingRiftIn(null)}
                onUpgradeDrain={handleUpgradeDrain}
                onDowngradeDrain={handleDowngradeDrain}
                onToggleDrainFilter={handleToggleDrainFilter}
                onSetDrainMaterialFilter={handleSetDrainMaterialFilter}
                onRemoveDrain={handleRemoveDrain}
                stockpile={stockpile}
                onUpgradeSpout={handleUpgradeSpout}
                onUpgradeAllSpouts={handleUpgradeAllSpouts}
                onDowngradeSpout={handleDowngradeSpout}
                onChangeSpoutMaterial={handleChangeSpoutMaterial}
                onToggleSpoutPaused={handleToggleSpoutPaused}
                onUpgradeRift={handleUpgradeRift}
                onDowngradeRift={handleDowngradeRift}
                onToggleRiftFilter={handleToggleRiftFilter}
                onSetRiftMaterialFilter={handleSetRiftMaterialFilter}
                onToggleRiftPaused={handleToggleRiftPaused}
                onRemoveRift={handleRemoveRift}
                onNudgeHardware={handleNudgeHardware}
                onRemoveSpout={handleRemoveSpout}
                onClearDevices={handleClearDevices}
                canUndoWalls={canUndoWalls}
                canRedoWalls={canRedoWalls}
                onUndoWalls={handleUndoWalls}
                onRedoWalls={handleRedoWalls}
                magicGateClosed={magicGateClosed}
                onToggleMagicGate={handleToggleMagicGate}
                economyRates={economyRates}
              />
            )}
            {activeTab === 'recipes' && (
              <RecipeCodex
                world={world}
                phase={phase}
                discoveredRecipes={discoveredRecipes}
                pinnedRecipes={pinnedRecipes}
                onTogglePinRecipe={handleTogglePinRecipe}
              />
            )}
            {activeTab === 'contents' && (
              <WorkspaceContents
                world={world}
                summary={summary}
                lifetimeEarned={lifetimeEarned}
                totalSoldParticles={totalSoldParticles}
                discoveredCount={discoveredMaterials.size}
                totalMaterials={world.allNonEmptyMaterials.length}
                blueprints={blueprints}
                getBlueprintLoadCheck={handleGetBlueprintLoadCheck}
                onSaveBlueprint={handleSaveBlueprint}
                onLoadBlueprint={handleLoadBlueprint}
                onRenameBlueprint={handleRenameBlueprint}
                onDeleteBlueprint={handleDeleteBlueprint}
                onDevCheat={handleDevCheat}
              />
            )}
          </div>
        </aside>
      </main>
    </div>
  );
};

export default App;
