import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  Cpu,
  FlaskConical,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Pin,
  Play,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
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
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DrainNode,
  HardwareEraseFilter,
  HardwareFilter,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SPOUT_UNLOCK_PHASE,
  SpoutNode,
  WALL_COST,
} from './engine/hardware';
import {
  ALL_NON_EMPTY_MATERIALS,
  BASE_MATERIAL_IDS,
  MATERIALS,
  MaterialCategory,
  MaterialId,
} from './engine/materials';
import { REACTIONS } from './engine/reactions';
import {
  ALL_ERASER_FILTER,
  DustSimulation,
  EraserFilter,
  WorkspaceSummary,
} from './engine/simulation';
import {
  BRUSH_TIERS,
  HARDWARE_UNLOCK_PHASE,
  PHASE_TIERS,
  WORKSPACE_TIERS,
  getUnlockedMaterialsForPhase,
} from './engine/upgrades';
import {
  clearSavedGame,
  decodeGrid,
  encodeGrid,
  loadGame,
  saveGame,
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
import { WorkspaceContents } from './components/WorkspaceContents';

type SideTab = 'shop' | 'hardware' | 'recipes' | 'contents';

interface ToastMessage {
  id: number;
  text: string;
  accent?: string;
}

function createInitialState() {
  const saved = loadGame();
  if (saved) {
    const tier = WORKSPACE_TIERS[saved.workspaceLevel] ?? WORKSPACE_TIERS[0];
    const sim = new DustSimulation(tier.size, tier.size);
    if (saved.gridBase64 && saved.gridWidth === tier.size && saved.gridHeight === tier.size) {
      try {
        sim.loadCells(saved.gridWidth, saved.gridHeight, decodeGrid(saved.gridBase64));
      } catch {
        // Fallback to clean grid if corrupt
      }
    }
    try {
      const rawWalls =
        saved.wallsBase64 && saved.gridWidth === tier.size && saved.gridHeight === tier.size
          ? decodeGrid(saved.wallsBase64)
          : null;
      sim.loadHardware(rawWalls, saved.drains, saved.spouts);
    } catch {
      // Fallback to no hardware if corrupt
    }
    return {
      sim,
      money: saved.money,
      lifetimeEarned: saved.lifetimeEarned,
      totalSoldParticles: saved.totalSoldParticles,
      phase: saved.phase,
      workspaceLevel: saved.workspaceLevel,
      maxWorkspaceLevel: saved.maxWorkspaceLevel,
      brushLevel: saved.brushLevel,
      discoveredMaterials: new Set<MaterialId>(saved.discoveredMaterials),
      discoveredRecipes: new Set<string>(saved.discoveredRecipes),
      pinnedRecipes: new Set<string>(saved.pinnedRecipes),
      sellFilter: saved.sellFilter,
      sellHardwareFilter: saved.sellHardwareFilter,
      wideMode: saved.wideMode,
      blueprints: saved.blueprints,
    };
  }

  const starterTier = WORKSPACE_TIERS[0];
  return {
    sim: new DustSimulation(starterTier.size, starterTier.size),
    money: 0,
    lifetimeEarned: 0,
    totalSoldParticles: 0,
    phase: 0,
    workspaceLevel: 0,
    maxWorkspaceLevel: 0,
    brushLevel: 0,
    discoveredMaterials: new Set<MaterialId>([MaterialId.DUST]),
    discoveredRecipes: new Set<string>(),
    pinnedRecipes: new Set<string>(),
    sellFilter: { ...ALL_ERASER_FILTER },
    sellHardwareFilter: { ...DEFAULT_HARDWARE_ERASE_FILTER },
    wideMode: true,
    blueprints: Array.from({ length: BLUEPRINT_SLOT_COUNT }, () => null) as Array<
      ReactorBlueprint | null
    >,
  };
}

export const App: React.FC = () => {
  const initialRef = useRef<ReturnType<typeof createInitialState> | null>(null);
  if (!initialRef.current) {
    initialRef.current = createInitialState();
  }

  const simRef = useRef<DustSimulation>(initialRef.current.sim);
  const [money, setMoney] = useState<number>(initialRef.current.money);
  const moneyRef = useRef<number>(money);
  moneyRef.current = money;

  const [lifetimeEarned, setLifetimeEarned] = useState<number>(
    initialRef.current.lifetimeEarned
  );
  const lifetimeEarnedRef = useRef<number>(lifetimeEarned);
  lifetimeEarnedRef.current = lifetimeEarned;

  const [totalSoldParticles, setTotalSoldParticles] = useState<number>(
    initialRef.current.totalSoldParticles
  );
  const totalSoldParticlesRef = useRef<number>(totalSoldParticles);
  totalSoldParticlesRef.current = totalSoldParticles;
  const [phase, setPhase] = useState<number>(initialRef.current.phase);
  const [workspaceLevel, setWorkspaceLevel] = useState<number>(
    initialRef.current.workspaceLevel
  );
  const [maxWorkspaceLevel, setMaxWorkspaceLevel] = useState<number>(
    initialRef.current.maxWorkspaceLevel
  );
  const [brushLevel, setBrushLevel] = useState<number>(
    initialRef.current.brushLevel
  );
  const unlockedMaterials = useMemo(
    () => getUnlockedMaterialsForPhase(phase),
    [phase]
  );
  const [discoveredMaterials, setDiscoveredMaterials] = useState<Set<MaterialId>>(
    initialRef.current.discoveredMaterials
  );
  const [discoveredRecipes, setDiscoveredRecipes] = useState<Set<string>>(
    initialRef.current.discoveredRecipes
  );
  const [pinnedRecipes, setPinnedRecipes] = useState<Set<string>>(
    initialRef.current.pinnedRecipes
  );
  const [blueprints, setBlueprints] = useState<Array<ReactorBlueprint | null>>(
    initialRef.current.blueprints
  );

  const [selectedTool, setSelectedTool] = useState<BrushTool>(MaterialId.DUST);
  const [eraserFilter, setEraserFilter] = useState<EraserFilter>(() => ({
    ...ALL_ERASER_FILTER,
  }));
  const [sellFilter, setSellFilter] = useState<EraserFilter>(() => ({
    ...initialRef.current!.sellFilter,
  }));
  const [sellHardwareFilter, setSellHardwareFilter] = useState<HardwareEraseFilter>(
    () => ({ ...initialRef.current!.sellHardwareFilter })
  );
  const [sellFilterOpen, setSellFilterOpen] = useState<boolean>(false);
  const sellPopoverRef = useRef<HTMLDivElement | null>(null);
  const [wideMode, setWideMode] = useState<boolean>(initialRef.current.wideMode);
  const [hardwareEraseFilter, setHardwareEraseFilter] =
    useState<HardwareEraseFilter>(() => ({ ...DEFAULT_HARDWARE_ERASE_FILTER }));
  const [placementDrainFilter, setPlacementDrainFilter] = useState<HardwareFilter>(
    () => ({ ...DEFAULT_DRAIN_FILTER })
  );
  const [placementSpoutMaterial, setPlacementSpoutMaterial] = useState<MaterialId>(
    MaterialId.DUST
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
  const [canUndoWalls, setCanUndoWalls] = useState(false);
  const [canRedoWalls, setCanRedoWalls] = useState(false);
  const [brushRadius, setBrushRadius] = useState<number>(
    () => BRUSH_TIERS[initialRef.current!.brushLevel]?.radius ?? 0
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
  const [activeTab, setActiveTab] = useState<SideTab>('shop');
  const [summary, setSummary] = useState<WorkspaceSummary>(() =>
    simRef.current.getSummary()
  );
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [sellPop, setSellPop] = useState<{ id: number; amount: number } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const showToast = useCallback((text: string, accent?: string) => {
    setToast({ id: Date.now() + Math.random(), text, accent });
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const nextPhase = PHASE_TIERS[phase + 1] ?? null;
  const currentTier = WORKSPACE_TIERS[workspaceLevel];
  const nextTier = WORKSPACE_TIERS[maxWorkspaceLevel + 1] ?? null;
  const nextBrush = BRUSH_TIERS[brushLevel + 1] ?? null;

  const persistNow = useCallback(
    (overrides?: {
      money?: number;
      lifetimeEarned?: number;
      totalSoldParticles?: number;
      phase?: number;
      workspaceLevel?: number;
      maxWorkspaceLevel?: number;
      brushLevel?: number;
      discoveredMaterials?: Set<MaterialId>;
      discoveredRecipes?: Set<string>;
      pinnedRecipes?: Set<string>;
      sellFilter?: EraserFilter;
      sellHardwareFilter?: HardwareEraseFilter;
      wideMode?: boolean;
      blueprints?: Array<ReactorBlueprint | null>;
    }) => {
      const sim = simRef.current;
      const effectivePhase = overrides?.phase ?? phase;
      const effectiveWs = overrides?.workspaceLevel ?? workspaceLevel;
      const effectiveMaxWs = Math.max(
        effectiveWs,
        overrides?.maxWorkspaceLevel ?? maxWorkspaceLevel
      );
      saveGame({
        version: 1,
        money: overrides?.money ?? moneyRef.current,
        lifetimeEarned: overrides?.lifetimeEarned ?? lifetimeEarnedRef.current,
        totalSoldParticles:
          overrides?.totalSoldParticles ?? totalSoldParticlesRef.current,
        phase: effectivePhase,
        workspaceLevel: effectiveWs,
        maxWorkspaceLevel: effectiveMaxWs,
        brushLevel: overrides?.brushLevel ?? brushLevel,
        unlockedMaterials: Array.from(getUnlockedMaterialsForPhase(effectivePhase)),
        discoveredMaterials: Array.from(
          overrides?.discoveredMaterials ?? discoveredMaterials
        ),
        discoveredRecipes: Array.from(overrides?.discoveredRecipes ?? discoveredRecipes),
        pinnedRecipes: Array.from(overrides?.pinnedRecipes ?? pinnedRecipes),
        sellFilter: overrides?.sellFilter ?? sellFilter,
        sellHardwareFilter: overrides?.sellHardwareFilter ?? sellHardwareFilter,
        wideMode: overrides?.wideMode ?? wideMode,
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
        blueprints: overrides?.blueprints ?? blueprints,
      });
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
      sellHardwareFilter,
      wideMode,
      blueprints,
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
    setCanUndoWalls(sim.canUndoWalls);
    setCanRedoWalls(sim.canRedoWalls);
    setSummary(sim.getSummary());
    setSelectedHardware((prev) => {
      if (!prev) return null;
      if (prev.kind === 'drain' && !sim.drains.some((d) => d.id === prev.id)) {
        return null;
      }
      if (prev.kind === 'spout' && !sim.spouts.some((s) => s.id === prev.id)) {
        return null;
      }
      return prev;
    });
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
      if (soldValue > 0 || spentValue > 0) {
        const now = performance.now();
        rateSamplesRef.current.push({ t: now, sold: soldValue, spent: spentValue });
        recomputeRates(now);
      }
    },
    [recomputeRates]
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

  const handlePlaceDrain = useCallback(
    (x: number, y: number) => {
      if (moneyRef.current < DRAIN_BASE_COST) {
        showToast(`Need ${formatMoney(DRAIN_BASE_COST)} to place a Drain`, '#f87171');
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
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [placementDrainFilter, showToast, syncHardwareSnapshots, persistNow]
  );

  const handlePlaceSpout = useCallback(
    (x: number, y: number) => {
      if (phase < SPOUT_UNLOCK_PHASE) return;
      if (moneyRef.current < SPOUT_BASE_COST) {
        showToast(`Need ${formatMoney(SPOUT_BASE_COST)} to place a Spout`, '#f87171');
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
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [phase, placementSpoutMaterial, showToast, syncHardwareSnapshots, persistNow]
  );

  const handleUpgradeDrain = useCallback(
    (id: number) => {
      const res = simRef.current.upgradeDrainSize(id, moneyRef.current);
      if (!res) return;
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = DRAIN_SIZE_TIERS[res.node.sizeLevel];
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
        `Drain #${id} downgraded to ${tier.label} (+${formatMoney(res.refunded)})`,
        '#34d399'
      );
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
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
    (id: number, mats: MaterialId[] | undefined) => {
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
      showToast(`Removed Drain #${id} (+${formatMoney(refunded)})`, '#34d399');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleUpgradeSpout = useCallback(
    (id: number) => {
      const res = simRef.current.upgradeSpoutThroughput(id, moneyRef.current);
      if (!res) return;
      const nextMoney = Math.max(0, moneyRef.current - res.spent);
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = SPOUT_THROUGHPUT_TIERS[res.node.throughputLevel];
      showToast(`Spout #${id} upgraded to ${tier.label}!`, '#c084fc');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleDowngradeSpout = useCallback(
    (id: number) => {
      const res = simRef.current.downgradeSpoutThroughput(id);
      if (!res) return;
      const nextMoney = moneyRef.current + res.refunded;
      moneyRef.current = nextMoney;
      setMoney(nextMoney);
      const tier = SPOUT_THROUGHPUT_TIERS[res.node.throughputLevel];
      showToast(
        `Spout #${id} downgraded to ${tier.label} (+${formatMoney(res.refunded)})`,
        '#c084fc'
      );
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleChangeSpoutMaterial = useCallback(
    (id: number, matId: MaterialId) => {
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
    (kind: 'drain' | 'spout', id: number, dx: number, dy: number) => {
      const moved = simRef.current.nudgeHardware(kind, id, dx, dy);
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
      showToast(`Removed Spout #${id} (+${formatMoney(refunded)})`, '#c084fc');
      syncHardwareSnapshots();
      persistNow({ money: nextMoney });
    },
    [showToast, syncHardwareSnapshots, persistNow]
  );

  const handleClearDevices = useCallback(() => {
    const refunded = simRef.current.clearDevices();
    if (refunded <= 0) return;
    const nextMoney = moneyRef.current + refunded;
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    setSelectedHardware(null);
    showToast(`Cleared Drains & Spouts (+${formatMoney(refunded)})`, '#fb923c');
    syncHardwareSnapshots();
    persistNow({ money: nextMoney });
  }, [showToast, syncHardwareSnapshots, persistNow]);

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
    (formedMaterials: MaterialId[], triggeredRecipes: string[]) => {
      setSummary(simRef.current.getSummary());
      if (rateSamplesRef.current.length > 0) {
        recomputeRates(performance.now());
      }

      if (formedMaterials.length > 0) {
        setDiscoveredMaterials((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const matId of formedMaterials) {
            if (!next.has(matId)) {
              next.add(matId);
              changed = true;
              const def = MATERIALS[matId];
              const badge =
                def.category === 'keystone'
                  ? `Keystone ×${def.multiplier} (${formatMoney(def.sellValue)})`
                  : `Intermediate (${formatMoney(def.sellValue)})`;
              showToast(`Discovered ${def.name}! ${badge}`, def.hex);
            }
          }
          return changed ? next : prev;
        });
      }

      if (triggeredRecipes.length > 0) {
        setDiscoveredRecipes((prev) => {
          let changed = false;
          const next = new Set(prev);
          for (const recipeId of triggeredRecipes) {
            if (!next.has(recipeId)) {
              next.add(recipeId);
              changed = true;
              const rule = REACTIONS.find((r) => r.id === recipeId);
              if (rule?.transformOnly) {
                const matA = MATERIALS[rule.a];
                const matB = MATERIALS[rule.b];
                const prod = MATERIALS[rule.product];
                showToast(
                  `Discovered ${matA.name} + ${matB.name} → ${prod.name}!`,
                  prod.hex
                );
              }
            }
          }
          return changed ? next : prev;
        });
      }
    },
    [showToast, recomputeRates]
  );

  const hardwareUnlocked = phase >= HARDWARE_UNLOCK_PHASE;

  const effectiveSellHardwareFilter = useMemo<HardwareEraseFilter>(
    () => ({
      drain: hardwareUnlocked && sellHardwareFilter.drain,
      spout: phase >= SPOUT_UNLOCK_PHASE && sellHardwareFilter.spout,
      wall: phase >= SPOUT_UNLOCK_PHASE && sellHardwareFilter.wall,
    }),
    [hardwareUnlocked, phase, sellHardwareFilter]
  );

  const effectiveHardwareEraseFilter = useMemo<HardwareEraseFilter>(
    () => ({
      drain: hardwareUnlocked && hardwareEraseFilter.drain,
      spout: phase >= SPOUT_UNLOCK_PHASE && hardwareEraseFilter.spout,
      wall: phase >= SPOUT_UNLOCK_PHASE && hardwareEraseFilter.wall,
    }),
    [hardwareUnlocked, phase, hardwareEraseFilter]
  );

  const handleSellWorkspace = useCallback(() => {
    const result = simRef.current.sellAll(sellFilter);
    const hwResult = simRef.current.sellHardware(effectiveSellHardwareFilter);
    const totalRefund = result.totalValue + hwResult.refunded;
    const hwRemovedCount =
      hwResult.removedWalls + hwResult.removedDrains + hwResult.removedSpouts;
    if (result.particlesSold === 0 && hwRemovedCount === 0) return;

    const nextMoney = moneyRef.current + totalRefund;
    moneyRef.current = nextMoney;
    const nextLifetime = lifetimeEarnedRef.current + result.totalValue;
    lifetimeEarnedRef.current = nextLifetime;
    const nextSold = totalSoldParticlesRef.current + result.particlesSold;
    totalSoldParticlesRef.current = nextSold;

    setMoney(nextMoney);
    setLifetimeEarned(nextLifetime);
    setTotalSoldParticles(nextSold);
    if (hwRemovedCount > 0) {
      syncHardwareSnapshots();
    } else {
      setSummary(simRef.current.getSummary());
    }
    setSellPop({ id: Date.now(), amount: totalRefund });

    persistNow({
      money: nextMoney,
      lifetimeEarned: nextLifetime,
      totalSoldParticles: nextSold,
    });
  }, [
    sellFilter,
    effectiveSellHardwareFilter,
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

  const handleToggleSellHardwareCategory = useCallback(
    (category: keyof HardwareEraseFilter) => {
      setSellHardwareFilter((prev) => {
        const next = { ...prev, [category]: !prev[category] };
        persistNow({ sellHardwareFilter: next });
        return next;
      });
    },
    [persistNow]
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

      const targetTier = WORKSPACE_TIERS[targetLevel];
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
            totalRefund > 0 ? ` (+${formatMoney(totalRefund)})` : ''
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
      setHardwareEraseFilter((prev) => ({
        ...prev,
        [category]: !prev[category],
      }));
    },
    []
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

    const firstUnlocked = nextPhase.unlocksMaterials[0];
    if (firstUnlocked !== undefined) {
      setSelectedTool(firstUnlocked);
    }

    showToast(
      `Unlocked ${nextPhase.name}!`,
      firstUnlocked !== undefined ? MATERIALS[firstUnlocked].hex : '#38bdf8'
    );
    persistNow({
      money: nextMoney,
      phase: newPhase,
      discoveredMaterials: nextDiscovered,
    });
  }, [nextPhase, discoveredMaterials, showToast, persistNow]);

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
    const bonus = 100_000_000_000;
    const nextMoney = moneyRef.current + bonus;
    moneyRef.current = nextMoney;
    setMoney(nextMoney);
    setSellPop({ id: Date.now(), amount: bonus });
    showToast(`Dev grant: +${formatMoney(bonus)}`, '#facc15');
    persistNow({ money: nextMoney });
  }, [showToast, persistNow]);

  const handleResetGame = useCallback(() => {
    if (!window.confirm('Reset all progress, money, and workspace upgrades?')) {
      return;
    }
    clearSavedGame();
    const starter = WORKSPACE_TIERS[0];
    simRef.current = new DustSimulation(starter.size, starter.size);
    moneyRef.current = 0;
    lifetimeEarnedRef.current = 0;
    totalSoldParticlesRef.current = 0;
    rateSamplesRef.current = [];
    setMoney(0);
    setLifetimeEarned(0);
    setTotalSoldParticles(0);
    setPhase(0);
    setWorkspaceLevel(0);
    setMaxWorkspaceLevel(0);
    setBrushLevel(0);
    setBrushRadius(BRUSH_TIERS[0].radius);
    setDiscoveredMaterials(new Set([MaterialId.DUST]));
    setDiscoveredRecipes(new Set());
    setPinnedRecipes(new Set());
    setBlueprints(Array.from({ length: BLUEPRINT_SLOT_COUNT }, () => null));
    setSelectedTool(MaterialId.DUST);
    setEraserFilter({ ...ALL_ERASER_FILTER });
    setHardwareEraseFilter({ ...DEFAULT_HARDWARE_ERASE_FILTER });
    setSellFilter({ ...ALL_ERASER_FILTER });
    setSellHardwareFilter({ ...DEFAULT_HARDWARE_ERASE_FILTER });
    setSellFilterOpen(false);
    setPlacementDrainFilter({ ...DEFAULT_DRAIN_FILTER });
    setPlacementSpoutMaterial(MaterialId.DUST);
    setSelectedHardware(null);
    setDrains([]);
    setSpouts([]);
    setCanUndoWalls(false);
    setCanRedoWalls(false);
    setLineMode(false);
    setHoverInspect(null);
    setSellPop(null);
    setEconomyRates({ soldPerSec: 0, spentPerSec: 0, netPerSec: 0 });
    setActiveTab('shop');
    setPaused(false);
    setSummary(simRef.current.getSummary());
    showToast('Progress reset. Welcome back to dust!');
  }, [showToast]);

  // Close Sell Filter popover on click outside
  useEffect(() => {
    if (!sellFilterOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (
        sellPopoverRef.current &&
        !sellPopoverRef.current.contains(e.target as Node)
      ) {
        setSellFilterOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [sellFilterOpen]);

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
        handleNudgeHardware(selectedHardware.kind, selectedHardware.id, dx, dy);
        return;
      }
      if (e.key === 'Escape') {
        setSellFilterOpen(false);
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
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        handleSellWorkspace();
      } else if (e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1;
        const matId = BASE_MATERIAL_IDS[idx];
        if (matId && unlockedMaterials.has(matId)) {
          setSelectedTool(matId);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    unlockedMaterials,
    selectedHardware,
    selectedTool,
    handleUndoWalls,
    handleRedoWalls,
    handleNudgeHardware,
    handleSellWorkspace,
  ]);

  const canBuySomething =
    (nextPhase !== null && money >= nextPhase.cost) ||
    (nextTier !== null &&
      nextTier.requiredPhase <= phase &&
      money >= nextTier.cost) ||
    (nextBrush !== null &&
      nextBrush.requiredPhase <= phase &&
      money >= nextBrush.cost);

  const activeEraserLabels = [
    eraserFilter.base && 'Basic',
    eraserFilter.intermediate && 'Intermediate',
    eraserFilter.keystone && 'Keystone',
    hardwareUnlocked && hardwareEraseFilter.drain && 'Drain',
    hardwareUnlocked && hardwareEraseFilter.spout && 'Spout',
    hardwareUnlocked && hardwareEraseFilter.wall && 'Wall',
  ].filter(Boolean) as string[];

  const pinnedReactionList = REACTIONS.filter(
    (r) => pinnedRecipes.has(r.id) && discoveredRecipes.has(r.id)
  );

  const fillPct =
    summary.capacity > 0 ? Math.round((summary.totalParticles / summary.capacity) * 100) : 0;

  const isSellFiltered =
    !sellFilter.base ||
    !sellFilter.intermediate ||
    !sellFilter.keystone ||
    effectiveSellHardwareFilter.drain ||
    effectiveSellHardwareFilter.spout ||
    effectiveSellHardwareFilter.wall;

  let filteredSellValue = 0;
  let filteredSellCount = 0;
  for (const mat of ALL_NON_EMPTY_MATERIALS) {
    if (!sellFilter[mat.category]) continue;
    const c = summary.counts[mat.id] ?? 0;
    if (c > 0) {
      filteredSellCount += c;
      filteredSellValue += c * mat.sellValue;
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
  if (effectiveSellHardwareFilter.wall && summary.wallCount > 0) {
    filteredSellCount += summary.wallCount;
    filteredSellValue += summary.wallCount * WALL_COST;
  }

  const hoverReadout = (() => {
    if (!hoverInspect) return null;
    const { x, y, materialId, isWall, hardware } = hoverInspect;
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
                  ? MATERIALS[d.materialFilter[0]].name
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
      } else {
        const s = spouts.find((item) => item.id === hardware.id);
        if (s) {
          const tier =
            SPOUT_THROUGHPUT_TIERS[s.throughputLevel] ?? SPOUT_THROUGHPUT_TIERS[0];
          const mat = MATERIALS[s.materialId];
          return `Spout #${s.id} · ${mat.name} · ${tier.label}${
            s.paused ? ' [PAUSED]' : ''
          } @ (${s.x},${s.y})`;
        }
      }
    }
    if (isWall) {
      return `Wall (${formatMoney(WALL_COST)}) @ (${x},${y})`;
    }
    if (materialId !== MaterialId.EMPTY) {
      const m = MATERIALS[materialId];
      return `${m.name} (${formatMoney(m.sellValue)}) @ (${x},${y})`;
    }
    return null;
  })();

  return (
    <div className={`app-shell ${wideMode ? 'wide-mode' : 'split-mode'}`}>
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>dust</h1>
          <span className="phase-badge">Phase {phase}</span>
          <span className="workspace-badge">
            {currentTier.size}×{currentTier.size}
          </span>
        </div>

        <div className="hud-metrics">
          <div className="wallet-pill" title="Available funds">
            <Coins size={16} className="gold-icon" />
            <span className="wallet-amount">{formatMoney(money)}</span>
            {sellPop && (
              <span key={sellPop.id} className="sell-pop">
                +{formatMoney(sellPop.amount)}
              </span>
            )}
          </div>

          <button
            type="button"
            className={`sell-cta ${filteredSellValue > 0 ? 'ready' : ''}`}
            disabled={filteredSellCount === 0}
            onClick={handleSellWorkspace}
            title="Sell materials matching your Sell filter (S)"
          >
            <span>Sell</span>
            <strong className="sell-cta-val">{formatMoney(filteredSellValue)}</strong>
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
            onClick={() => setSellFilterOpen((o) => !o)}
            title="Filter which material categories Sell removes"
            aria-label="Toggle sell filter"
            aria-expanded={sellFilterOpen}
          >
            <SlidersHorizontal size={15} />
            {isSellFiltered && <span className="filter-active-dot" />}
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

          {sellFilterOpen && (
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
              <div className="eraser-filter-group">
                <span className="brush-label">Materials</span>
                <div className="eraser-filter-pills">
                  {(['base', 'intermediate', 'keystone'] as const).map((key) => {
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
                        className={`filter-pill filter-${key} ${active ? 'active' : ''}`}
                        onClick={() => handleToggleSellCategory(key)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {hardwareUnlocked && (
                <div className="eraser-filter-group">
                  <span className="brush-label">Hardware</span>
                  <div className="eraser-filter-pills">
                    {(['drain', 'spout', 'wall'] as const).map((key) => {
                      if (key !== 'drain' && phase < SPOUT_UNLOCK_PHASE) return null;
                      const label =
                        key === 'drain' ? 'Drain' : key === 'spout' ? 'Spout' : 'Wall';
                      const active = sellHardwareFilter[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          aria-pressed={active}
                          className={`filter-pill filter-hw ${active ? 'active' : ''}`}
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
          )}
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
            selectedTool={selectedTool}
            brushRadius={brushRadius}
            lineMode={lineMode}
            eraserFilter={eraserFilter}
            hardwareEraseFilter={effectiveHardwareEraseFilter}
            paused={paused}
            workspaceSize={currentTier.size}
            moneyRef={moneyRef}
            drains={drains}
            spouts={spouts}
            selectedHardware={selectedHardware}
            onSpend={handleSpend}
            onRefund={handleRefund}
            onAutoEconomy={handleAutoEconomy}
            onPlaceDrain={handlePlaceDrain}
            onPlaceSpout={handlePlaceSpout}
            onSelectHardware={(target) => {
              setSelectedHardware(target);
              if (target && hardwareUnlocked) {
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
                    const matA = MATERIALS[rule.a];
                    const matB = MATERIALS[rule.b];
                    const prod = MATERIALS[rule.product];
                    return (
                      <div key={rule.id} className="pinned-pill">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: matA.hex }}
                        />
                        <span>{matA.name}</span>
                        <span className="op">+</span>
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: matB.hex }}
                        />
                        <span>{matB.name}</span>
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
                    title={`Sold +${formatMoney(economyRates.soldPerSec)}/s · Spent -${formatMoney(
                      economyRates.spentPerSec
                    )}/s`}
                  >
                    Net {economyRates.netPerSec >= 0 ? '+' : ''}
                    {formatMoney(economyRates.netPerSec)}/s
                  </span>
                )}
              </span>
              <span className="tool-hint">
                {hoverReadout ??
                  (selectedTool === 'eraser'
                    ? activeEraserLabels.length > 0
                      ? `Eraser (${activeEraserLabels.join(', ')}): 100% refund`
                      : 'Eraser: select at least one filter'
                    : selectedTool === 'hw-select'
                      ? 'Inspect: tap, drag, or use arrow keys to nudge Drain/Spout'
                      : selectedTool === 'hw-drain'
                        ? `Filtered Drain (${formatMoney(DRAIN_BASE_COST)}): tap canvas to place`
                        : selectedTool === 'hw-spout'
                          ? `Material Spout (${formatMoney(SPOUT_BASE_COST)}): tap canvas to place`
                          : selectedTool === 'hw-wall'
                            ? `Permanent Wall (${formatMoney(WALL_COST)}/cell): ${
                                lineMode ? 'drag for straight line' : 'drag to build (Shift = line)'
                              }`
                            : `${MATERIALS[selectedTool].name}: ${
                                MATERIALS[selectedTool].buyCost === 0
                                  ? 'Free (sells $1)'
                                  : `${formatMoney(MATERIALS[selectedTool].buyCost ?? 0)} buy / ${formatMoney(
                                      MATERIALS[selectedTool].sellValue
                                    )} sell`
                              }`)}
              </span>
            </div>

            <MaterialPalette
              phase={phase}
              unlockedMaterials={unlockedMaterials}
              selectedTool={selectedTool}
              onSelectTool={setSelectedTool}
              eraserFilter={eraserFilter}
              onToggleEraserCategory={handleToggleEraserCategory}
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
            {hardwareUnlocked && (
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
              onClick={() => setActiveTab('recipes')}
            >
              <FlaskConical size={15} />
              <span>Recipes</span>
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
                money={money}
                phase={phase}
                workspaceLevel={workspaceLevel}
                maxWorkspaceLevel={maxWorkspaceLevel}
                brushLevel={brushLevel}
                brushRadius={brushRadius}
                onAdvancePhase={handleAdvancePhase}
                onBuyWorkspaceUpgrade={handleBuyWorkspaceUpgrade}
                onSwitchWorkspaceSize={handleSwitchWorkspaceSize}
                onBuyBrushUpgrade={handleBuyBrushUpgrade}
                onSelectBrushRadius={setBrushRadius}
              />
            )}
            {activeTab === 'hardware' && hardwareUnlocked && (
              <HardwarePanel
                phase={phase}
                money={money}
                selectedTool={selectedTool}
                onSelectTool={setSelectedTool}
                unlockedMaterials={unlockedMaterials}
                discoveredMaterials={discoveredMaterials}
                drains={drains}
                spouts={spouts}
                wallCount={summary.wallCount}
                selectedHardware={selectedHardware}
                onSelectHardware={setSelectedHardware}
                placementDrainFilter={placementDrainFilter}
                onTogglePlacementDrainFilter={handleTogglePlacementDrainFilter}
                placementSpoutMaterial={placementSpoutMaterial}
                onSelectPlacementSpoutMaterial={setPlacementSpoutMaterial}
                onUpgradeDrain={handleUpgradeDrain}
                onDowngradeDrain={handleDowngradeDrain}
                onToggleDrainFilter={handleToggleDrainFilter}
                onSetDrainMaterialFilter={handleSetDrainMaterialFilter}
                onRemoveDrain={handleRemoveDrain}
                onUpgradeSpout={handleUpgradeSpout}
                onDowngradeSpout={handleDowngradeSpout}
                onChangeSpoutMaterial={handleChangeSpoutMaterial}
                onToggleSpoutPaused={handleToggleSpoutPaused}
                onNudgeHardware={handleNudgeHardware}
                onRemoveSpout={handleRemoveSpout}
                onClearDevices={handleClearDevices}
                canUndoWalls={canUndoWalls}
                canRedoWalls={canRedoWalls}
                onUndoWalls={handleUndoWalls}
                onRedoWalls={handleRedoWalls}
                economyRates={economyRates}
              />
            )}
            {activeTab === 'recipes' && (
              <RecipeCodex
                discoveredRecipes={discoveredRecipes}
                pinnedRecipes={pinnedRecipes}
                onTogglePinRecipe={handleTogglePinRecipe}
              />
            )}
            {activeTab === 'contents' && (
              <WorkspaceContents
                summary={summary}
                lifetimeEarned={lifetimeEarned}
                totalSoldParticles={totalSoldParticles}
                discoveredCount={discoveredMaterials.size}
                totalMaterials={ALL_NON_EMPTY_MATERIALS.length}
                blueprints={blueprints}
                getBlueprintLoadCheck={handleGetBlueprintLoadCheck}
                onSaveBlueprint={handleSaveBlueprint}
                onLoadBlueprint={handleLoadBlueprint}
                onRenameBlueprint={handleRenameBlueprint}
                onDeleteBlueprint={handleDeleteBlueprint}
                onResetGame={handleResetGame}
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
