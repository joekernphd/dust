import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Coins,
  FlaskConical,
  Layers,
  Pause,
  Pin,
  Play,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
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
import { BRUSH_TIERS, MATERIAL_UNLOCKS, WORKSPACE_TIERS } from './engine/upgrades';
import {
  clearSavedGame,
  decodeGrid,
  encodeGrid,
  loadGame,
  saveGame,
} from './state/persistence';
import { formatMoney } from './utils/format';
import { BrushTool, SandboxCanvas } from './components/SandboxCanvas';
import { MaterialPalette } from './components/MaterialPalette';
import { ShopPanel } from './components/ShopPanel';
import { RecipeCodex } from './components/RecipeCodex';
import { WorkspaceContents } from './components/WorkspaceContents';

type SideTab = 'shop' | 'recipes' | 'contents';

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
    return {
      sim,
      money: saved.money,
      lifetimeEarned: saved.lifetimeEarned,
      totalSoldParticles: saved.totalSoldParticles,
      workspaceLevel: saved.workspaceLevel,
      brushLevel: saved.brushLevel,
      unlockedMaterials: new Set<MaterialId>(saved.unlockedMaterials),
      discoveredMaterials: new Set<MaterialId>(saved.discoveredMaterials),
      discoveredRecipes: new Set<string>(saved.discoveredRecipes),
      pinnedRecipes: new Set<string>(saved.pinnedRecipes),
    };
  }

  const starterTier = WORKSPACE_TIERS[0];
  return {
    sim: new DustSimulation(starterTier.size, starterTier.size),
    money: 0,
    lifetimeEarned: 0,
    totalSoldParticles: 0,
    workspaceLevel: 0,
    brushLevel: 0,
    unlockedMaterials: new Set<MaterialId>([MaterialId.DUST]),
    discoveredMaterials: new Set<MaterialId>([MaterialId.DUST]),
    discoveredRecipes: new Set<string>(),
    pinnedRecipes: new Set<string>(),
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
  const [totalSoldParticles, setTotalSoldParticles] = useState<number>(
    initialRef.current.totalSoldParticles
  );
  const [workspaceLevel, setWorkspaceLevel] = useState<number>(
    initialRef.current.workspaceLevel
  );
  const [brushLevel, setBrushLevel] = useState<number>(
    initialRef.current.brushLevel
  );
  const [unlockedMaterials, setUnlockedMaterials] = useState<Set<MaterialId>>(
    initialRef.current.unlockedMaterials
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

  const [selectedTool, setSelectedTool] = useState<BrushTool>(MaterialId.DUST);
  const [eraserFilter, setEraserFilter] = useState<EraserFilter>(() => ({
    ...ALL_ERASER_FILTER,
  }));
  const [brushRadius, setBrushRadius] = useState<number>(
    () => BRUSH_TIERS[initialRef.current!.brushLevel]?.radius ?? 0
  );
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

  const currentTier = WORKSPACE_TIERS[workspaceLevel];
  const nextTier = WORKSPACE_TIERS[workspaceLevel + 1] ?? null;
  const nextBrush = BRUSH_TIERS[brushLevel + 1] ?? null;

  const persistNow = useCallback(
    (overrides?: {
      money?: number;
      lifetimeEarned?: number;
      totalSoldParticles?: number;
      workspaceLevel?: number;
      brushLevel?: number;
      unlockedMaterials?: Set<MaterialId>;
      discoveredMaterials?: Set<MaterialId>;
      discoveredRecipes?: Set<string>;
      pinnedRecipes?: Set<string>;
    }) => {
      const sim = simRef.current;
      saveGame({
        version: 1,
        money: overrides?.money ?? moneyRef.current,
        lifetimeEarned: overrides?.lifetimeEarned ?? lifetimeEarned,
        totalSoldParticles: overrides?.totalSoldParticles ?? totalSoldParticles,
        workspaceLevel: overrides?.workspaceLevel ?? workspaceLevel,
        brushLevel: overrides?.brushLevel ?? brushLevel,
        unlockedMaterials: Array.from(overrides?.unlockedMaterials ?? unlockedMaterials),
        discoveredMaterials: Array.from(
          overrides?.discoveredMaterials ?? discoveredMaterials
        ),
        discoveredRecipes: Array.from(overrides?.discoveredRecipes ?? discoveredRecipes),
        pinnedRecipes: Array.from(overrides?.pinnedRecipes ?? pinnedRecipes),
        gridWidth: sim.width,
        gridHeight: sim.height,
        gridBase64: encodeGrid(sim.cells),
      });
    },
    [
      lifetimeEarned,
      totalSoldParticles,
      workspaceLevel,
      brushLevel,
      unlockedMaterials,
      discoveredMaterials,
      discoveredRecipes,
      pinnedRecipes,
    ]
  );

  // Periodic autosave + save on page hide
  useEffect(() => {
    const interval = window.setInterval(() => {
      persistNow();
    }, 3000);
    const onHide = () => persistNow();
    window.addEventListener('pagehide', onHide);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('pagehide', onHide);
    };
  }, [persistNow]);

  const handleSpend = useCallback((amount: number) => {
    setMoney((prev) => {
      const next = Math.max(0, prev - amount);
      moneyRef.current = next;
      return next;
    });
  }, []);

  const handleRefund = useCallback((amount: number) => {
    setMoney((prev) => {
      const next = prev + amount;
      moneyRef.current = next;
      return next;
    });
  }, []);

  const handleSimTick = useCallback(
    (formedMaterials: MaterialId[], triggeredRecipes: string[]) => {
      setSummary(simRef.current.getSummary());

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
    [showToast]
  );

  const handleSellWorkspace = useCallback(() => {
    const result = simRef.current.sellAll();
    if (result.particlesSold === 0) return;

    const nextMoney = moneyRef.current + result.totalValue;
    moneyRef.current = nextMoney;
    const nextLifetime = lifetimeEarned + result.totalValue;
    const nextSold = totalSoldParticles + result.particlesSold;

    setMoney(nextMoney);
    setLifetimeEarned(nextLifetime);
    setTotalSoldParticles(nextSold);
    setSummary(simRef.current.getSummary());
    setSellPop({ id: Date.now(), amount: result.totalValue });

    persistNow({
      money: nextMoney,
      lifetimeEarned: nextLifetime,
      totalSoldParticles: nextSold,
    });
  }, [lifetimeEarned, totalSoldParticles, persistNow]);

  const handleBuyWorkspaceUpgrade = useCallback(() => {
    if (!nextTier || moneyRef.current < nextTier.cost) return;

    const nextMoney = moneyRef.current - nextTier.cost;
    moneyRef.current = nextMoney;
    const nextLevel = workspaceLevel + 1;

    simRef.current.resize(nextTier.size, nextTier.size);
    setMoney(nextMoney);
    setWorkspaceLevel(nextLevel);
    setSummary(simRef.current.getSummary());

    showToast(
      `Upgraded to ${nextTier.name} (${nextTier.size}×${nextTier.size})!`,
      '#38bdf8'
    );
    persistNow({ money: nextMoney, workspaceLevel: nextLevel });
  }, [nextTier, workspaceLevel, showToast, persistNow]);

  const handleToggleEraserCategory = useCallback((category: MaterialCategory) => {
    setEraserFilter((prev) => ({
      ...prev,
      [category]: !prev[category],
    }));
  }, []);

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
    if (!nextBrush || moneyRef.current < nextBrush.cost) return;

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
  }, [nextBrush, brushLevel, showToast, persistNow]);

  const handleUnlockMaterial = useCallback(
    (matId: MaterialId) => {
      const def = MATERIAL_UNLOCKS.find((u) => u.materialId === matId);
      if (
        !def ||
        unlockedMaterials.has(matId) ||
        (def.requiresMaterial !== undefined &&
          !unlockedMaterials.has(def.requiresMaterial)) ||
        moneyRef.current < def.unlockCost
      ) {
        return;
      }

      const nextMoney = moneyRef.current - def.unlockCost;
      moneyRef.current = nextMoney;
      const nextUnlocked = new Set(unlockedMaterials);
      nextUnlocked.add(matId);
      const nextDiscovered = new Set(discoveredMaterials);
      nextDiscovered.add(matId);

      setMoney(nextMoney);
      setUnlockedMaterials(nextUnlocked);
      setDiscoveredMaterials(nextDiscovered);
      setSelectedTool(matId);

      const mat = MATERIALS[matId];
      showToast(`Unlocked ${mat.name}! (${formatMoney(mat.buyCost ?? 0)}/cell)`, mat.hex);
      persistNow({
        money: nextMoney,
        unlockedMaterials: nextUnlocked,
        discoveredMaterials: nextDiscovered,
      });
    },
    [unlockedMaterials, discoveredMaterials, showToast, persistNow]
  );

  const handleResetGame = useCallback(() => {
    if (!window.confirm('Reset all progress, money, and workspace upgrades?')) {
      return;
    }
    clearSavedGame();
    const starter = WORKSPACE_TIERS[0];
    simRef.current = new DustSimulation(starter.size, starter.size);
    moneyRef.current = 0;
    setMoney(0);
    setLifetimeEarned(0);
    setTotalSoldParticles(0);
    setWorkspaceLevel(0);
    setBrushLevel(0);
    setBrushRadius(BRUSH_TIERS[0].radius);
    setUnlockedMaterials(new Set([MaterialId.DUST]));
    setDiscoveredMaterials(new Set([MaterialId.DUST]));
    setDiscoveredRecipes(new Set());
    setPinnedRecipes(new Set());
    setSelectedTool(MaterialId.DUST);
    setPaused(false);
    setSummary(simRef.current.getSummary());
    showToast('Progress reset. Welcome back to dust!');
  }, [showToast]);

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setPaused((p) => !p);
      } else if (e.key === 'e' || e.key === 'E') {
        setSelectedTool('eraser');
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
  }, [unlockedMaterials]);

  const canBuySomething =
    (nextTier !== null && money >= nextTier.cost) ||
    (nextBrush !== null && money >= nextBrush.cost) ||
    MATERIAL_UNLOCKS.some(
      (u) =>
        !unlockedMaterials.has(u.materialId) &&
        (u.requiresMaterial === undefined ||
          unlockedMaterials.has(u.requiresMaterial)) &&
        money >= u.unlockCost
    );

  const activeEraserLabels = [
    eraserFilter.base && 'Basic',
    eraserFilter.intermediate && 'Intermediate',
    eraserFilter.keystone && 'Keystone',
  ].filter(Boolean) as string[];

  const pinnedReactionList = REACTIONS.filter(
    (r) => pinnedRecipes.has(r.id) && discoveredRecipes.has(r.id)
  );

  const fillPct =
    summary.capacity > 0 ? Math.round((summary.totalParticles / summary.capacity) * 100) : 0;

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>dust</h1>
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
            className={`sell-cta ${summary.totalValue > 0 ? 'ready' : ''}`}
            disabled={summary.totalParticles === 0}
            onClick={handleSellWorkspace}
            title="Sell all materials in your workspace and clear space"
          >
            <span>Sell</span>
            <strong className="sell-cta-val">{formatMoney(summary.totalValue)}</strong>
          </button>
        </div>

        <div className="top-actions">
          <button
            type="button"
            className={`icon-btn ${paused ? 'active-warn' : ''}`}
            onClick={() => setPaused((p) => !p)}
            title={paused ? 'Resume simulation (Space)' : 'Pause to stage reactions (Space)'}
            aria-label={paused ? 'Resume simulation' : 'Pause simulation'}
          >
            {paused ? <Play size={16} /> : <Pause size={16} />}
          </button>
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
            eraserFilter={eraserFilter}
            paused={paused}
            workspaceSize={currentTier.size}
            moneyRef={moneyRef}
            onSpend={handleSpend}
            onRefund={handleRefund}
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
              <span>
                Space: <strong>{fillPct}%</strong> ({summary.totalParticles.toLocaleString()}/
                {summary.capacity.toLocaleString()})
              </span>
              <span className="tool-hint">
                {selectedTool === 'eraser'
                  ? activeEraserLabels.length > 0
                    ? `Eraser (${activeEraserLabels.join(', ')}): refunds exact sell value`
                    : 'Eraser: select at least one material filter'
                  : `${MATERIALS[selectedTool].name}: ${
                      MATERIALS[selectedTool].buyCost === 0
                        ? 'Free (sells $1)'
                        : `${formatMoney(MATERIALS[selectedTool].buyCost ?? 0)} buy / ${formatMoney(
                            MATERIALS[selectedTool].sellValue
                          )} sell`
                    }`}
              </span>
            </div>

            <MaterialPalette
              unlockedMaterials={unlockedMaterials}
              selectedTool={selectedTool}
              onSelectTool={setSelectedTool}
              eraserFilter={eraserFilter}
              onToggleEraserCategory={handleToggleEraserCategory}
              brushLevel={brushLevel}
              brushRadius={brushRadius}
              onSelectBrushRadius={setBrushRadius}
              money={money}
              onOpenShop={() => setActiveTab('shop')}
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
                workspaceLevel={workspaceLevel}
                brushLevel={brushLevel}
                brushRadius={brushRadius}
                unlockedMaterials={unlockedMaterials}
                onBuyWorkspaceUpgrade={handleBuyWorkspaceUpgrade}
                onBuyBrushUpgrade={handleBuyBrushUpgrade}
                onSelectBrushRadius={setBrushRadius}
                onUnlockMaterial={handleUnlockMaterial}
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
                onResetGame={handleResetGame}
              />
            )}
          </div>
        </aside>
      </main>
    </div>
  );
};

export default App;
