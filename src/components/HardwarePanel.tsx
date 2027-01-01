import React, { useEffect, useRef } from 'react';
import {
  ArrowDown,
  ArrowDownCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpCircle,
  Check,
  Cpu,
  Eraser,
  Filter,
  Grid3x3,
  Lock,
  MousePointerClick,
  Orbit,
  Package,
  Pause,
  Play,
  Redo2,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Trees,
  Undo2,
  Workflow,
  X,
} from 'lucide-react';
import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DRAIN_UNLOCK_PHASE,
  DrainMode,
  DrainNode,
  GLASS_UNLOCK_PHASE,
  GLASS_WALL_COST,
  GRATE_COST,
  GRATE_UNLOCK_PHASE,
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
} from '../engine/hardware';
import { MaterialCategory } from '../engine/materials';
import { CellMaterialId, WorldDef, getWorldValidSpoutMaterials } from '../engine/worlds';
import { formatEta, formatMoney } from '../utils/format';
import { BrushTool, SelectedHardware } from './SandboxCanvas';
import { SpecificMaterialFilter } from './SpecificMaterialFilter';

const FILTER_CATEGORIES: Array<{ key: MaterialCategory; label: string }> = [
  { key: 'base', label: 'Basic' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'keystone', label: 'Keystone' },
];

interface HardwarePanelProps {
  world: WorldDef;
  phase: number;
  money: number;
  selectedTool: BrushTool;
  onSelectTool: (tool: BrushTool) => void;
  unlockedMaterials: Set<CellMaterialId>;
  discoveredMaterials: Set<CellMaterialId>;
  drains: DrainNode[];
  spouts: SpoutNode[];
  rifts: RiftNode[];
  wallCount: number;
  selectedHardware: SelectedHardware;
  onSelectHardware: (target: SelectedHardware) => void;
  placementDrainFilter: HardwareFilter;
  onTogglePlacementDrainFilter: (category: MaterialCategory) => void;
  placementDrainMode: DrainMode;
  onSetPlacementDrainMode: (mode: DrainMode) => void;
  placementSpoutMaterial: CellMaterialId;
  onSelectPlacementSpoutMaterial: (matId: CellMaterialId) => void;
  placementRiftFilter: HardwareFilter;
  onTogglePlacementRiftFilter: (category: MaterialCategory) => void;
  pendingRiftIn: { x: number; y: number } | null;
  onCancelPendingRift: () => void;
  onUpgradeDrain: (id: number) => void;
  onDowngradeDrain: (id: number) => void;
  onToggleDrainFilter: (id: number, category: MaterialCategory) => void;
  onSetDrainMaterialFilter: (id: number, mats: CellMaterialId[] | undefined) => void;
  onSetDrainMode: (id: number, mode: DrainMode) => void;
  onRemoveDrain: (id: number) => void;
  stockpile: Record<number, number>;
  onUpgradeSpout: (id: number) => void;
  onUpgradeAllSpouts: () => void;
  onDowngradeSpout: (id: number) => void;
  onChangeSpoutMaterial: (id: number, matId: CellMaterialId) => void;
  onToggleSpoutPaused: (id: number) => void;
  onUpgradeRift: (id: number) => void;
  onDowngradeRift: (id: number) => void;
  onToggleRiftFilter: (id: number, category: MaterialCategory) => void;
  onSetRiftMaterialFilter: (id: number, mats: CellMaterialId[] | undefined) => void;
  onToggleRiftPaused: (id: number) => void;
  onRemoveRift: (id: number) => void;
  onNudgeHardware: (
    kind: 'drain' | 'spout' | 'rift',
    id: number,
    dx: number,
    dy: number,
    end?: 'in' | 'out'
  ) => void;
  onRemoveSpout: (id: number) => void;
  onClearDevices: () => void;
  canUndoWalls: boolean;
  canRedoWalls: boolean;
  onUndoWalls: () => void;
  onRedoWalls: () => void;
  magicGateClosed: [boolean, boolean, boolean];
  onToggleMagicGate: (channel: MagicWallChannel) => void;
  economyRates: {
    soldPerSec: number;
    spentPerSec: number;
    netPerSec: number;
  };
}

export const HardwarePanel: React.FC<HardwarePanelProps> = ({
  world,
  phase,
  money,
  selectedTool,
  onSelectTool,
  unlockedMaterials,
  discoveredMaterials,
  drains,
  spouts,
  rifts,
  wallCount,
  selectedHardware,
  onSelectHardware,
  placementDrainFilter,
  onTogglePlacementDrainFilter,
  placementDrainMode,
  onSetPlacementDrainMode,
  placementSpoutMaterial,
  onSelectPlacementSpoutMaterial,
  placementRiftFilter,
  onTogglePlacementRiftFilter,
  pendingRiftIn,
  onCancelPendingRift,
  onUpgradeDrain,
  onDowngradeDrain,
  onToggleDrainFilter,
  onSetDrainMaterialFilter,
  onSetDrainMode,
  onRemoveDrain,
  stockpile,
  onUpgradeSpout,
  onUpgradeAllSpouts,
  onDowngradeSpout,
  onChangeSpoutMaterial,
  onToggleSpoutPaused,
  onUpgradeRift,
  onDowngradeRift,
  onToggleRiftFilter,
  onSetRiftMaterialFilter,
  onToggleRiftPaused,
  onRemoveRift,
  onNudgeHardware,
  onRemoveSpout,
  onClearDevices,
  canUndoWalls,
  canRedoWalls,
  onUndoWalls,
  onRedoWalls,
  magicGateClosed,
  onToggleMagicGate,
  economyRates,
}) => {
  const cur = world.currencySymbol;
  const lastDrainSpecificRef = useRef<Record<number, CellMaterialId[]>>({});
  const lastRiftSpecificRef = useRef<Record<number, CellMaterialId[]>>({});
  const magicWallsUnlocked =
    world.supportsMagicWalls && phase >= world.magicWallUnlockPhase;
  const drainUnlocked = phase >= DRAIN_UNLOCK_PHASE;
  const stoneWallUnlocked = world.supportsStoneWalls && phase >= WALL_UNLOCK_PHASE;
  const grateUnlocked = world.supportsGrates && phase >= GRATE_UNLOCK_PHASE;
  const timberUnlocked = world.supportsTimberWalls && phase >= TIMBER_UNLOCK_PHASE;
  const glassUnlocked = world.supportsGlassWalls && phase >= GLASS_UNLOCK_PHASE;
  const spoutUnlocked = phase >= SPOUT_UNLOCK_PHASE;
  const riftUnlocked = world.supportsRifts && phase >= RIFT_UNLOCK_PHASE;
  const anyWallUnlocked =
    stoneWallUnlocked ||
    grateUnlocked ||
    timberUnlocked ||
    glassUnlocked ||
    magicWallsUnlocked;

  const selectedDrain =
    selectedHardware?.kind === 'drain'
      ? drains.find((d) => d.id === selectedHardware.id) ?? null
      : null;
  const selectedSpout =
    selectedHardware?.kind === 'spout'
      ? spouts.find((s) => s.id === selectedHardware.id) ?? null
      : null;
  const selectedRift =
    selectedHardware?.kind === 'rift'
      ? rifts.find((r) => r.id === selectedHardware.id) ?? null
      : null;
  const selectedRiftEnd: 'in' | 'out' =
    selectedHardware?.kind === 'rift' ? selectedHardware.end : 'in';

  const totalDeviceRefund =
    drains.reduce((sum, d) => sum + d.investedCost, 0) +
    spouts.reduce((sum, s) => sum + s.investedCost, 0) +
    rifts.reduce((sum, r) => sum + r.investedCost, 0);

  let upgradeableSpoutCount = 0;
  let upgradeAllSpoutsCost = 0;
  for (const s of spouts) {
    const nextTier = SPOUT_THROUGHPUT_TIERS[s.throughputLevel + 1];
    if (nextTier) {
      upgradeableSpoutCount++;
      upgradeAllSpoutsCost += nextTier.upgradeCost;
    }
  }

  const panelScrollRef = useRef<HTMLDivElement | null>(null);
  const inspectorRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!selectedHardware) return;
    // Never scroll the page on mobile / stacked layouts where the panel sits below the play area
    if (
      typeof window !== 'undefined' &&
      !window.matchMedia('(min-width: 901px)').matches
    ) {
      return;
    }
    const panel = panelScrollRef.current;
    const inspector = inspectorRef.current;
    if (!panel || !inspector) return;
    if (panel.scrollHeight <= panel.clientHeight + 2) return;
    const panelRect = panel.getBoundingClientRect();
    const inspRect = inspector.getBoundingClientRect();
    const targetTop = Math.max(0, panel.scrollTop + (inspRect.top - panelRect.top) - 8);
    panel.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [selectedHardware?.kind, selectedHardware?.id]);

  const validSpoutMats = getWorldValidSpoutMaterials(world);
  const spoutBaseOptions = world.baseMaterialIds.filter(
    (id) => validSpoutMats.has(id) && unlockedMaterials.has(id)
  );
  const spoutStockpileOptions = world.supportsStockpile
    ? world.stockpileMaterialIds.filter(
        (id) =>
          validSpoutMats.has(id) &&
          (discoveredMaterials.has(id) || (stockpile[id] ?? 0) > 0)
      )
    : [];
  const spoutMaterialOptions = [...spoutBaseOptions, ...spoutStockpileOptions];
  const discoveredMaterialList = world.allNonEmptyMaterials.filter((m) =>
    discoveredMaterials.has(m.id)
  );
  const progressStyle = (cost: number): React.CSSProperties => {
    const pct = cost > 0 ? Math.max(0, Math.min(100, (money / cost) * 100)) : 100;
    return { '--buy-progress': `${pct.toFixed(2)}%` } as React.CSSProperties;
  };
  const renderEta = (cost: number) => {
    const eta = formatEta(cost - money, economyRates.netPerSec);
    return eta ? <span className="btn-eta">({eta})</span> : null;
  };

  const inspectorSection = (
    <>
      {/* Selected Drain Inspector */}
      {selectedDrain && (
        <section ref={inspectorRef} className="panel-section">
          <div className="section-heading">
            <Filter size={14} />
            <span>Selected Drain #{selectedDrain.id}</span>
          </div>
          {(() => {
            const tier =
              DRAIN_SIZE_TIERS[selectedDrain.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
            const nextTier = DRAIN_SIZE_TIERS[selectedDrain.sizeLevel + 1] ?? null;
            const isSpecificMode = selectedDrain.materialFilter !== undefined;
            const selectedSpecific = selectedDrain.materialFilter ?? [];
            if (isSpecificMode) {
              lastDrainSpecificRef.current[selectedDrain.id] = selectedSpecific;
            }
            return (
              <div className="upgrade-card current-tier">
                <div className="upgrade-header">
                  <div>
                    <div className="upgrade-title">
                      Drain #{selectedDrain.id}{' '}
                      <span className="tier-pill">{tier.label} (r={tier.radius})</span>
                    </div>
                    <div className="upgrade-desc">
                      Pos ({selectedDrain.x}, {selectedDrain.y}) · Value{' '}
                      {formatMoney(selectedDrain.investedCost, cur)}
                    </div>
                  </div>
                </div>

                <div className="nudge-row">
                  <span className="hw-config-label">Nudge (1px)</span>
                  <div className="nudge-controls">
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge drain left"
                      onClick={() => onNudgeHardware('drain', selectedDrain.id, -1, 0)}
                    >
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge drain up"
                      onClick={() => onNudgeHardware('drain', selectedDrain.id, 0, -1)}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge drain down"
                      onClick={() => onNudgeHardware('drain', selectedDrain.id, 0, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge drain right"
                      onClick={() => onNudgeHardware('drain', selectedDrain.id, 1, 0)}
                    >
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                {world.supportsStockpile && (
                  <div className="drain-mode-header">
                    <span className="hw-config-label">Drain Action</span>
                    <div className="drain-mode-toggle" role="group" aria-label="Drain output mode">
                      <button
                        type="button"
                        className={`drain-mode-btn ${
                          selectedDrain.mode !== 'stockpile' ? 'active' : ''
                        }`}
                        onClick={() => onSetDrainMode(selectedDrain.id, 'sell')}
                      >
                        Sell
                      </button>
                      <button
                        type="button"
                        className={`drain-mode-btn ${
                          selectedDrain.mode === 'stockpile' ? 'active' : ''
                        }`}
                        onClick={() => onSetDrainMode(selectedDrain.id, 'stockpile')}
                        title="Harvester mode: collects Layer-1 crops into Stockpile instead of selling"
                      >
                        <Package size={11} /> Stockpile
                      </button>
                    </div>
                  </div>
                )}

                <div className="drain-mode-header">
                  <button
                    type="button"
                    className={`filter-header-btn ${
                      (
                        isSpecificMode
                          ? discoveredMaterialList.length > 0 &&
                            selectedSpecific.length === discoveredMaterialList.length
                          : FILTER_CATEGORIES.every((c) => selectedDrain.filter[c.key])
                      )
                        ? 'all-on'
                        : ''
                    }`}
                    onClick={() => {
                      if (isSpecificMode) {
                        const allIds = discoveredMaterialList.map((m) => m.id);
                        const allOn =
                          allIds.length > 0 &&
                          allIds.every((id) => selectedSpecific.includes(id));
                        onSetDrainMaterialFilter(selectedDrain.id, allOn ? [] : allIds);
                      } else {
                        const allOn = FILTER_CATEGORIES.every(
                          (c) => selectedDrain.filter[c.key]
                        );
                        for (const c of FILTER_CATEGORIES) {
                          if (selectedDrain.filter[c.key] === allOn) {
                            onToggleDrainFilter(selectedDrain.id, c.key);
                          }
                        }
                      }
                    }}
                    title="Toggle all materials"
                  >
                    <span>Collect Filter</span>
                  </button>
                  <div className="drain-mode-toggle" role="group" aria-label="Drain filter mode">
                    <button
                      type="button"
                      className={`drain-mode-btn ${!isSpecificMode ? 'active' : ''}`}
                      onClick={() => {
                        if (isSpecificMode) {
                          lastDrainSpecificRef.current[selectedDrain.id] =
                            selectedSpecific;
                        }
                        onSetDrainMaterialFilter(selectedDrain.id, undefined);
                      }}
                    >
                      Categories
                    </button>
                    <button
                      type="button"
                      className={`drain-mode-btn ${isSpecificMode ? 'active' : ''}`}
                      onClick={() => {
                        if (!isSpecificMode) {
                          const cached =
                            lastDrainSpecificRef.current[selectedDrain.id] ?? [];
                          onSetDrainMaterialFilter(selectedDrain.id, [...cached]);
                        }
                      }}
                    >
                      Specific
                    </button>
                  </div>
                </div>

                {!isSpecificMode ? (
                  <div className="eraser-filter-pills">
                    {FILTER_CATEGORIES.map((cat) => {
                      const active = selectedDrain.filter[cat.key];
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          aria-pressed={active}
                          className={`filter-pill filter-${cat.key} ${
                            active ? 'active' : ''
                          }`}
                          onClick={() => onToggleDrainFilter(selectedDrain.id, cat.key)}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <SpecificMaterialFilter
                    materials={discoveredMaterialList}
                    selectedIds={selectedSpecific}
                    onChange={(next) => onSetDrainMaterialFilter(selectedDrain.id, next)}
                    ariaLabel="Specific drain material filter"
                  />
                )}

                {nextTier ? (
                  <button
                    type="button"
                    className="buy-btn progress-btn"
                    style={progressStyle(nextTier.upgradeCost)}
                    disabled={money < nextTier.upgradeCost}
                    onClick={() => onUpgradeDrain(selectedDrain.id)}
                  >
                    <ArrowUpCircle size={14} /> Upgrade Size to {nextTier.label} (r=
                    {nextTier.radius}) — {formatMoney(nextTier.upgradeCost, cur)}{' '}
                    {renderEta(nextTier.upgradeCost)}
                  </button>
                ) : (
                  <div className="maxed-note">
                    <Check size={14} /> Max drain size ({tier.label}) reached!
                  </div>
                )}

                {selectedDrain.sizeLevel > 0 && (
                  <button
                    type="button"
                    className="bp-secondary-btn"
                    onClick={() => onDowngradeDrain(selectedDrain.id)}
                  >
                    <ArrowDownCircle size={13} /> Downgrade to{' '}
                    {DRAIN_SIZE_TIERS[selectedDrain.sizeLevel - 1].label} (+
                    {formatMoney(tier.upgradeCost, cur)})
                  </button>
                )}

                <button
                  type="button"
                  className="hw-remove-btn"
                  onClick={() => onRemoveDrain(selectedDrain.id)}
                >
                  <Trash2 size={13} /> Remove Drain (Refund{' '}
                  {formatMoney(selectedDrain.investedCost, cur)})
                </button>
              </div>
            );
          })()}
        </section>
      )}

      {/* Selected Spout Inspector */}
      {selectedSpout && (
        <section ref={inspectorRef} className="panel-section">
          <div className="section-heading">
            <Workflow size={14} />
            <span>Selected Spout #{selectedSpout.id}</span>
          </div>
          {(() => {
            const tier =
              SPOUT_THROUGHPUT_TIERS[selectedSpout.throughputLevel] ??
              SPOUT_THROUGHPUT_TIERS[0];
            const nextTier =
              SPOUT_THROUGHPUT_TIERS[selectedSpout.throughputLevel + 1] ?? null;
            return (
              <div className="upgrade-card current-tier">
                <div className="upgrade-header">
                  <div>
                    <div className="upgrade-title">
                      Spout #{selectedSpout.id}{' '}
                      <span className="tier-pill">{tier.label}</span>
                    </div>
                    <div className="upgrade-desc">
                      Pos ({selectedSpout.x}, {selectedSpout.y}) · Value{' '}
                      {formatMoney(selectedSpout.investedCost, cur)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`spout-pause-btn ${selectedSpout.paused ? 'paused' : ''}`}
                    onClick={() => onToggleSpoutPaused(selectedSpout.id)}
                  >
                    {selectedSpout.paused ? (
                      <>
                        <Play size={12} /> Resume
                      </>
                    ) : (
                      <>
                        <Pause size={12} /> Pause
                      </>
                    )}
                  </button>
                </div>

                <div className="nudge-row">
                  <span className="hw-config-label">Nudge (1px)</span>
                  <div className="nudge-controls">
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge spout left"
                      onClick={() => onNudgeHardware('spout', selectedSpout.id, -1, 0)}
                    >
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge spout up"
                      onClick={() => onNudgeHardware('spout', selectedSpout.id, 0, -1)}
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge spout down"
                      onClick={() => onNudgeHardware('spout', selectedSpout.id, 0, 1)}
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label="Nudge spout right"
                      onClick={() => onNudgeHardware('spout', selectedSpout.id, 1, 0)}
                    >
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                <div className="hw-config-label">Emitted Material</div>
                <div className="spout-mat-pills">
                  {spoutMaterialOptions.map((matId) => {
                    const mat = world.materials[matId];
                    const active = selectedSpout.materialId === matId;
                    const isCrop =
                      world.supportsStockpile &&
                      world.stockpileMaterialIds.includes(matId);
                    return (
                      <button
                        key={matId}
                        type="button"
                        className={`spout-mat-pill ${active ? 'active' : ''} ${
                          isCrop ? 'stockpile-pill' : ''
                        }`}
                        onClick={() =>
                          onChangeSpoutMaterial(selectedSpout.id, matId)
                        }
                        title={
                          isCrop
                            ? `Dispense ${mat.name} from Stockpile (${
                                stockpile[matId] ?? 0
                              } stored)`
                            : `Emit ${mat.name}`
                        }
                      >
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: mat.hex }}
                        />
                        <span>{mat.name}</span>
                        {isCrop && (
                          <span className="spout-stock-tag">
                            ×{stockpile[matId] ?? 0}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {nextTier ? (
                  <button
                    type="button"
                    className="buy-btn progress-btn"
                    style={progressStyle(nextTier.upgradeCost)}
                    disabled={money < nextTier.upgradeCost}
                    onClick={() => onUpgradeSpout(selectedSpout.id)}
                  >
                    <ArrowUpCircle size={14} /> Upgrade Rate to {nextTier.label} —{' '}
                    {formatMoney(nextTier.upgradeCost, cur)}{' '}
                    {renderEta(nextTier.upgradeCost)}
                  </button>
                ) : (
                  <div className="maxed-note">
                    <Check size={14} /> Max spout throughput ({tier.label}) reached!
                  </div>
                )}

                {selectedSpout.throughputLevel > 0 && (
                  <button
                    type="button"
                    className="bp-secondary-btn"
                    onClick={() => onDowngradeSpout(selectedSpout.id)}
                  >
                    <ArrowDownCircle size={13} /> Downgrade to{' '}
                    {SPOUT_THROUGHPUT_TIERS[selectedSpout.throughputLevel - 1].label} (+
                    {formatMoney(tier.upgradeCost, cur)})
                  </button>
                )}

                <button
                  type="button"
                  className="hw-remove-btn"
                  onClick={() => onRemoveSpout(selectedSpout.id)}
                >
                  <Trash2 size={13} /> Remove Spout (Refund{' '}
                  {formatMoney(selectedSpout.investedCost, cur)})
                </button>
              </div>
            );
          })()}
        </section>
      )}

      {/* Selected Arcane Rift Inspector */}
      {selectedRift && (
        <section ref={inspectorRef} className="panel-section">
          <div className="section-heading">
            <Orbit size={14} />
            <span>Selected Rift #{selectedRift.id}</span>
          </div>
          {(() => {
            const tier =
              RIFT_SIZE_TIERS[selectedRift.sizeLevel] ?? RIFT_SIZE_TIERS[0];
            const nextTier = RIFT_SIZE_TIERS[selectedRift.sizeLevel + 1] ?? null;
            const isSpecificMode = selectedRift.materialFilter !== undefined;
            const selectedSpecific = selectedRift.materialFilter ?? [];
            if (isSpecificMode) {
              lastRiftSpecificRef.current[selectedRift.id] = selectedSpecific;
            }
            return (
              <div className="upgrade-card current-tier">
                <div className="upgrade-header">
                  <div>
                    <div className="upgrade-title">
                      Rift #{selectedRift.id}{' '}
                      <span className="tier-pill">{tier.label} (r={tier.radius})</span>
                    </div>
                    <div className="upgrade-desc">
                      In ({selectedRift.inX},{selectedRift.inY}) → Out (
                      {selectedRift.outX},{selectedRift.outY}) · Value{' '}
                      {formatMoney(selectedRift.investedCost, cur)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`spout-pause-btn ${selectedRift.paused ? 'paused' : ''}`}
                    onClick={() => onToggleRiftPaused(selectedRift.id)}
                  >
                    {selectedRift.paused ? (
                      <>
                        <Play size={12} /> Resume
                      </>
                    ) : (
                      <>
                        <Pause size={12} /> Pause
                      </>
                    )}
                  </button>
                </div>

                <div className="nudge-row">
                  <div className="drain-mode-toggle" role="group" aria-label="Rift endpoint">
                    <button
                      type="button"
                      className={`drain-mode-btn ${selectedRiftEnd === 'in' ? 'active' : ''}`}
                      onClick={() =>
                        onSelectHardware({ kind: 'rift', id: selectedRift.id, end: 'in' })
                      }
                    >
                      In
                    </button>
                    <button
                      type="button"
                      className={`drain-mode-btn ${selectedRiftEnd === 'out' ? 'active' : ''}`}
                      onClick={() =>
                        onSelectHardware({ kind: 'rift', id: selectedRift.id, end: 'out' })
                      }
                    >
                      Out
                    </button>
                  </div>
                  <div className="nudge-controls">
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label={`Nudge rift ${selectedRiftEnd} left`}
                      onClick={() =>
                        onNudgeHardware('rift', selectedRift.id, -1, 0, selectedRiftEnd)
                      }
                    >
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label={`Nudge rift ${selectedRiftEnd} up`}
                      onClick={() =>
                        onNudgeHardware('rift', selectedRift.id, 0, -1, selectedRiftEnd)
                      }
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label={`Nudge rift ${selectedRiftEnd} down`}
                      onClick={() =>
                        onNudgeHardware('rift', selectedRift.id, 0, 1, selectedRiftEnd)
                      }
                    >
                      <ArrowDown size={13} />
                    </button>
                    <button
                      type="button"
                      className="nudge-btn"
                      aria-label={`Nudge rift ${selectedRiftEnd} right`}
                      onClick={() =>
                        onNudgeHardware('rift', selectedRift.id, 1, 0, selectedRiftEnd)
                      }
                    >
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                <div className="drain-mode-header">
                  <button
                    type="button"
                    className={`filter-header-btn ${
                      (
                        isSpecificMode
                          ? discoveredMaterialList.length > 0 &&
                            selectedSpecific.length === discoveredMaterialList.length
                          : FILTER_CATEGORIES.every((c) => selectedRift.filter[c.key])
                      )
                        ? 'all-on'
                        : ''
                    }`}
                    onClick={() => {
                      if (isSpecificMode) {
                        const allIds = discoveredMaterialList.map((m) => m.id);
                        const allOn =
                          allIds.length > 0 &&
                          allIds.every((id) => selectedSpecific.includes(id));
                        onSetRiftMaterialFilter(selectedRift.id, allOn ? [] : allIds);
                      } else {
                        const allOn = FILTER_CATEGORIES.every(
                          (c) => selectedRift.filter[c.key]
                        );
                        for (const c of FILTER_CATEGORIES) {
                          if (selectedRift.filter[c.key] === allOn) {
                            onToggleRiftFilter(selectedRift.id, c.key);
                          }
                        }
                      }
                    }}
                    title="Toggle all materials"
                  >
                    <span>Teleport Filter</span>
                  </button>
                  <div className="drain-mode-toggle" role="group" aria-label="Rift filter mode">
                    <button
                      type="button"
                      className={`drain-mode-btn ${!isSpecificMode ? 'active' : ''}`}
                      onClick={() => {
                        if (isSpecificMode) {
                          lastRiftSpecificRef.current[selectedRift.id] = selectedSpecific;
                        }
                        onSetRiftMaterialFilter(selectedRift.id, undefined);
                      }}
                    >
                      Categories
                    </button>
                    <button
                      type="button"
                      className={`drain-mode-btn ${isSpecificMode ? 'active' : ''}`}
                      onClick={() => {
                        if (!isSpecificMode) {
                          const cached = lastRiftSpecificRef.current[selectedRift.id] ?? [];
                          onSetRiftMaterialFilter(selectedRift.id, [...cached]);
                        }
                      }}
                    >
                      Specific
                    </button>
                  </div>
                </div>

                {!isSpecificMode ? (
                  <div className="eraser-filter-pills">
                    {FILTER_CATEGORIES.map((cat) => {
                      const active = selectedRift.filter[cat.key];
                      return (
                        <button
                          key={cat.key}
                          type="button"
                          aria-pressed={active}
                          className={`filter-pill filter-${cat.key} ${
                            active ? 'active' : ''
                          }`}
                          onClick={() => onToggleRiftFilter(selectedRift.id, cat.key)}
                        >
                          {cat.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <SpecificMaterialFilter
                    materials={discoveredMaterialList}
                    selectedIds={selectedSpecific}
                    onChange={(next) => onSetRiftMaterialFilter(selectedRift.id, next)}
                    ariaLabel="Specific rift material filter"
                  />
                )}

                {nextTier ? (
                  <button
                    type="button"
                    className="buy-btn progress-btn"
                    style={progressStyle(nextTier.upgradeCost)}
                    disabled={money < nextTier.upgradeCost}
                    onClick={() => onUpgradeRift(selectedRift.id)}
                  >
                    <ArrowUpCircle size={14} /> Upgrade Size to {nextTier.label} (r=
                    {nextTier.radius}) — {formatMoney(nextTier.upgradeCost, cur)}{' '}
                    {renderEta(nextTier.upgradeCost)}
                  </button>
                ) : (
                  <div className="maxed-note">
                    <Check size={14} /> Max rift size ({tier.label}) reached!
                  </div>
                )}

                {selectedRift.sizeLevel > 0 && (
                  <button
                    type="button"
                    className="bp-secondary-btn"
                    onClick={() => onDowngradeRift(selectedRift.id)}
                  >
                    <ArrowDownCircle size={13} /> Downgrade to{' '}
                    {RIFT_SIZE_TIERS[selectedRift.sizeLevel - 1].label} (+
                    {formatMoney(tier.upgradeCost, cur)})
                  </button>
                )}

                <button
                  type="button"
                  className="hw-remove-btn"
                  onClick={() => onRemoveRift(selectedRift.id)}
                >
                  <Trash2 size={13} /> Remove Rift (Refund{' '}
                  {formatMoney(selectedRift.investedCost, cur)})
                </button>
              </div>
            );
          })()}
        </section>
      )}
    </>
  );

  return (
    <div className="panel-scroll" ref={panelScrollRef}>
      <div className="codex-intro">
        <Cpu size={15} />
        <div>
          <strong>Hardware</strong> stays intact when you click <strong>Sell</strong>.
          {magicWallsUnlocked
            ? ' Toggle Magic Walls and inspect Drains, Spouts & Rifts below.'
            : ' Use Inspect to tap, drag, or nudge any Drain/Spout.'}
        </div>
      </div>

      {(drains.length > 0 || spouts.length > 0) && (
        <section className="panel-section stats-grid hw-rate-grid">
          <div className="stat-box">
            <span className="stat-label">Sold / s</span>
            <span className="stat-value rate-pos">
              +{formatMoney(economyRates.soldPerSec, cur)}
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Spent / s</span>
            <span className="stat-value rate-neg">
              -{formatMoney(economyRates.spentPerSec, cur)}
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Net / s</span>
            <span
              className={`stat-value ${
                economyRates.netPerSec >= 0 ? 'rate-pos' : 'rate-neg'
              }`}
            >
              {economyRates.netPerSec >= 0 ? '+' : ''}
              {formatMoney(economyRates.netPerSec, cur)}
            </span>
          </div>
        </section>
      )}

      {inspectorSection}

      {/* World 2 Magic Gates: 3 independent color-coded manual channels */}
      {magicWallsUnlocked && (
        <section className="panel-section">
          <div className="section-heading">
            <Sparkles size={14} />
            <span>Magic Walls</span>
          </div>
          <p className="section-hint">
            Paint independent gate channels ({formatMoney(MAGIC_WALL_META[0].cost, cur)}
            /cell) and toggle them Open or Closed. Particles inside a closed gate freeze
            in stasis.
          </p>

          <div className="magic-gates-list">
            {MAGIC_WALL_META.filter((meta) => phase >= meta.unlockPhase).map((meta) => {
              const toolId = `hw-mwall-${meta.channel}` as BrushTool;
              const closed = magicGateClosed[meta.channel];
              const isPainting = selectedTool === toolId;
              return (
                <div
                  key={meta.channel}
                  className="upgrade-card magic-gate-card"
                  style={{ borderColor: isPainting ? meta.hex : undefined }}
                >
                  <div className="magic-gate-top">
                    <button
                      type="button"
                      className={`magic-gate-paint-pill ${isPainting ? 'active' : ''}`}
                      style={{ '--gate-color': meta.hex } as React.CSSProperties}
                      onClick={() => onSelectTool(toolId)}
                    >
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: meta.hex }}
                      />
                      <strong>{meta.name}</strong>
                      <span className="unit-price">
                        {formatMoney(meta.cost, cur)}/cell ({meta.hotkey})
                      </span>
                    </button>

                    <button
                      type="button"
                      className={`magic-status-pill ${closed ? 'closed' : 'open'}`}
                      onClick={() => onToggleMagicGate(meta.channel)}
                    >
                      {closed ? 'CLOSED' : 'OPEN'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Tools Section: Inspect | Erase */}
      <section className="panel-section">
        <div className="section-heading">
          <span>Tools</span>
        </div>

        <div className="hw-tools-grid cols-2">
          {world.supportsTimberWalls && (
            <button
              type="button"
              disabled={!timberUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-timber' ? 'selected' : ''} ${
                !timberUnlocked ? 'locked' : ''
              }`}
              onClick={() => timberUnlocked && onSelectTool('hw-timber')}
              title="Opaque solid wall that blocks particles and casts Shade below"
            >
              {timberUnlocked ? (
                <Trees size={16} className="hw-icon amber" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Timber</span>
              <span className="hw-tool-cost">
                {timberUnlocked
                  ? `${formatMoney(TIMBER_WALL_COST, cur)}/cell`
                  : `Phase ${TIMBER_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          {world.supportsGlassWalls && (
            <button
              type="button"
              disabled={!glassUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-glass' ? 'selected' : ''} ${
                !glassUnlocked ? 'locked' : ''
              }`}
              onClick={() => glassUnlocked && onSelectTool('hw-glass')}
              title="Solid wall that lets Sunlight pass straight through for multi-tier farms"
            >
              {glassUnlocked ? (
                <Sun size={16} className="hw-icon accent" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Glass</span>
              <span className="hw-tool-cost">
                {glassUnlocked
                  ? `${formatMoney(GLASS_WALL_COST, cur)}/cell`
                  : `Phase ${GLASS_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={!drainUnlocked}
            className={`hw-tool-btn ${selectedTool === 'hw-select' ? 'selected' : ''} ${
              !drainUnlocked ? 'locked' : ''
            }`}
            onClick={() => drainUnlocked && onSelectTool('hw-select')}
          >
            <MousePointerClick size={16} className="hw-icon gold" />
            <span className="hw-tool-name">Inspect</span>
            <span className="hw-tool-cost">
              {drainUnlocked ? 'Tap / drag device' : 'Phase 3'}
            </span>
          </button>

          <button
            type="button"
            className={`hw-tool-btn ${selectedTool === 'eraser' ? 'selected' : ''}`}
            onClick={() => onSelectTool('eraser')}
          >
            <Eraser size={16} className="hw-icon warn" />
            <span className="hw-tool-name">Erase</span>
            <span className="hw-tool-cost">Filtered 100% refund</span>
          </button>
        </div>

        {anyWallUnlocked && (
          <div className="hw-undo-row">
            <button
              type="button"
              className="hw-undo-btn"
              disabled={!canUndoWalls}
              onClick={onUndoWalls}
              title="Undo last wall draw or wall erase (Ctrl+Z)"
            >
              <Undo2 size={14} /> Undo Wall
            </button>
            <button
              type="button"
              className="hw-undo-btn"
              disabled={!canRedoWalls}
              onClick={onRedoWalls}
              title="Redo last wall change (Ctrl+Y)"
            >
              <Redo2 size={14} /> Redo Wall
            </button>
          </div>
        )}
      </section>

      {/* Hardware Section */}
      <section className="panel-section">
        <div className="section-heading">
          <span>Hardware</span>
        </div>

        <div
          className={`hw-tools-grid ${
            world.supportsRifts && !world.supportsGrates ? 'cols-3' : 'cols-2'
          }`}
        >
          {world.supportsStoneWalls && (
            <button
              type="button"
              disabled={!stoneWallUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-wall' ? 'selected' : ''} ${
                !stoneWallUnlocked ? 'locked' : ''
              }`}
              onClick={() => stoneWallUnlocked && onSelectTool('hw-wall')}
            >
              {stoneWallUnlocked ? (
                <Square size={16} className="hw-icon muted" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Wall</span>
              <span className="hw-tool-cost">
                {stoneWallUnlocked
                  ? `${formatMoney(WALL_COST, cur)}/cell`
                  : `Phase ${WALL_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          {world.supportsGrates && (
            <button
              type="button"
              disabled={!grateUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-grate' ? 'selected' : ''} ${
                !grateUnlocked ? 'locked' : ''
              }`}
              onClick={() => grateUnlocked && onSelectTool('hw-grate')}
              title="Blocks powders while letting liquids & gases pass through"
            >
              {grateUnlocked ? (
                <Grid3x3 size={16} className="hw-icon accent" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Grate</span>
              <span className="hw-tool-cost">
                {grateUnlocked
                  ? `${formatMoney(GRATE_COST, cur)}/cell`
                  : `Phase ${GRATE_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          {world.supportsTimberWalls && (
            <button
              type="button"
              disabled={!timberUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-timber' ? 'selected' : ''} ${
                !timberUnlocked ? 'locked' : ''
              }`}
              onClick={() => timberUnlocked && onSelectTool('hw-timber')}
              title="Opaque solid wall that blocks particles and casts Shade below"
            >
              {timberUnlocked ? (
                <Trees size={16} className="hw-icon amber" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Timber</span>
              <span className="hw-tool-cost">
                {timberUnlocked
                  ? `${formatMoney(TIMBER_WALL_COST, cur)}/cell`
                  : `Phase ${TIMBER_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          {world.supportsGlassWalls && (
            <button
              type="button"
              disabled={!glassUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-glass' ? 'selected' : ''} ${
                !glassUnlocked ? 'locked' : ''
              }`}
              onClick={() => glassUnlocked && onSelectTool('hw-glass')}
              title="Solid wall that lets Sunlight pass straight through for multi-tier farms"
            >
              {glassUnlocked ? (
                <Sun size={16} className="hw-icon accent" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Glass</span>
              <span className="hw-tool-cost">
                {glassUnlocked
                  ? `${formatMoney(GLASS_WALL_COST, cur)}/cell`
                  : `Phase ${GLASS_UNLOCK_PHASE}`}
              </span>
            </button>
          )}

          <button
            type="button"
            disabled={!drainUnlocked}
            className={`hw-tool-btn ${selectedTool === 'hw-drain' ? 'selected' : ''} ${
              !drainUnlocked ? 'locked' : ''
            }`}
            onClick={() => drainUnlocked && onSelectTool('hw-drain')}
          >
            {drainUnlocked ? (
              <Filter size={16} className="hw-icon green" />
            ) : (
              <Lock size={15} className="hw-icon muted" />
            )}
            <span className="hw-tool-name">Drain</span>
            <span className="hw-tool-cost">
              {drainUnlocked ? formatMoney(DRAIN_BASE_COST, cur) : 'Phase 3'}
            </span>
          </button>

          <button
            type="button"
            disabled={!spoutUnlocked}
            className={`hw-tool-btn ${selectedTool === 'hw-spout' ? 'selected' : ''} ${
              !spoutUnlocked ? 'locked' : ''
            }`}
            onClick={() => spoutUnlocked && onSelectTool('hw-spout')}
          >
            {spoutUnlocked ? (
              <Workflow size={16} className="hw-icon purple" />
            ) : (
              <Lock size={15} className="hw-icon muted" />
            )}
            <span className="hw-tool-name">Spout</span>
            <span className="hw-tool-cost">
              {spoutUnlocked ? formatMoney(SPOUT_BASE_COST, cur) : 'Phase 4'}
            </span>
          </button>

          {world.supportsRifts && (
            <button
              type="button"
              disabled={!riftUnlocked}
              className={`hw-tool-btn ${selectedTool === 'hw-rift' ? 'selected' : ''} ${
                !riftUnlocked ? 'locked' : ''
              }`}
              onClick={() => riftUnlocked && onSelectTool('hw-rift')}
            >
              {riftUnlocked ? (
                <Orbit size={16} className="hw-icon indigo" />
              ) : (
                <Lock size={15} className="hw-icon muted" />
              )}
              <span className="hw-tool-name">Arcane Rift</span>
              <span className="hw-tool-cost">
                {riftUnlocked ? formatMoney(RIFT_BASE_COST, cur) : 'Phase 4'}
              </span>
            </button>
          )}
        </div>

        {/* Placement defaults for Drain / Spout */}
        {selectedTool === 'hw-drain' && drainUnlocked && (
          <div className="upgrade-card hw-config-box">
            <div className="hw-config-label">
              New Drain — tap canvas to place ({formatMoney(DRAIN_BASE_COST, cur)})
            </div>
            {world.supportsStockpile && (
              <div className="drain-mode-header">
                <span className="hw-config-label">Action</span>
                <div className="drain-mode-toggle" role="group" aria-label="New drain action">
                  <button
                    type="button"
                    className={`drain-mode-btn ${
                      placementDrainMode !== 'stockpile' ? 'active' : ''
                    }`}
                    onClick={() => onSetPlacementDrainMode('sell')}
                  >
                    Sell
                  </button>
                  <button
                    type="button"
                    className={`drain-mode-btn ${
                      placementDrainMode === 'stockpile' ? 'active' : ''
                    }`}
                    onClick={() => onSetPlacementDrainMode('stockpile')}
                  >
                    <Package size={11} /> Stockpile
                  </button>
                </div>
              </div>
            )}
            <div className="eraser-filter-pills">
              {FILTER_CATEGORIES.map((cat) => {
                const active = placementDrainFilter[cat.key];
                return (
                  <button
                    key={cat.key}
                    type="button"
                    aria-pressed={active}
                    className={`filter-pill filter-${cat.key} ${active ? 'active' : ''}`}
                    onClick={() => onTogglePlacementDrainFilter(cat.key)}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {selectedTool === 'hw-spout' && spoutUnlocked && (
          <div className="upgrade-card hw-config-box">
            <div className="hw-config-label">
              New Spout Material — tap canvas to place ({formatMoney(SPOUT_BASE_COST, cur)})
            </div>
            <div className="spout-mat-pills">
              {spoutMaterialOptions.map((matId) => {
                const mat = world.materials[matId];
                const active = placementSpoutMaterial === matId;
                const isCrop =
                  world.supportsStockpile &&
                  world.stockpileMaterialIds.includes(matId);
                return (
                  <button
                    key={matId}
                    type="button"
                    className={`spout-mat-pill ${active ? 'active' : ''} ${
                      isCrop ? 'stockpile-pill' : ''
                    }`}
                    onClick={() => onSelectPlacementSpoutMaterial(matId)}
                  >
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: mat.hex }}
                    />
                    <span>{mat.name}</span>
                    {isCrop && (
                      <span className="spout-stock-tag">
                        ×{stockpile[matId] ?? 0}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {selectedTool === 'hw-rift' && riftUnlocked && (
          <div className="upgrade-card hw-config-box">
            <div className="hw-config-label">
              {pendingRiftIn
                ? `Entry set at (${pendingRiftIn.x}, ${pendingRiftIn.y}) — tap canvas to place Exit (${formatMoney(
                    RIFT_BASE_COST,
                    cur
                  )})`
                : `New Rift Filter — tap canvas for Entry, then Exit (${formatMoney(
                    RIFT_BASE_COST,
                    cur
                  )})`}
            </div>
            <div className="eraser-filter-pills">
              {FILTER_CATEGORIES.map((cat) => {
                const active = placementRiftFilter[cat.key];
                return (
                  <button
                    key={cat.key}
                    type="button"
                    aria-pressed={active}
                    className={`filter-pill filter-${cat.key} ${active ? 'active' : ''}`}
                    onClick={() => onTogglePlacementRiftFilter(cat.key)}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
            {pendingRiftIn && (
              <button
                type="button"
                className="bp-secondary-btn"
                onClick={onCancelPendingRift}
              >
                <X size={13} /> Cancel Entry Placement
              </button>
            )}
          </div>
        )}
      </section>

      {/* Placed Hardware Inventory */}
      <section className="panel-section">
        <div className="section-heading">
          <span>
            Placed Hardware ({drains.length}D · {spouts.length}S
            {world.supportsRifts ? ` · ${rifts.length}R` : ''} · {wallCount}W)
          </span>
        </div>

        {drains.length === 0 &&
        spouts.length === 0 &&
        rifts.length === 0 &&
        wallCount === 0 ? (
          <div className="empty-state">
            No hardware placed yet. Choose{' '}
            <strong>
              {drainUnlocked
                ? spoutUnlocked
                  ? world.supportsStoneWalls
                    ? 'Wall, Grate, Drain, or Spout'
                    : 'Drain, Spout, Rift, or Magic Wall'
                  : magicWallsUnlocked
                    ? 'Drain or Magic Wall'
                    : 'Wall, Grate, or Drain'
                : world.supportsStoneWalls
                  ? 'Wall'
                  : 'a Magic Wall'}
            </strong>{' '}
            above and tap the canvas.
          </div>
        ) : (
          <div className="hw-device-list">
            {drains.map((d) => {
              const tier = DRAIN_SIZE_TIERS[d.sizeLevel] ?? DRAIN_SIZE_TIERS[0];
              const isSelected =
                selectedHardware?.kind === 'drain' && selectedHardware.id === d.id;
              const tags =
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
              return (
                <button
                  key={`list-drain-${d.id}`}
                  type="button"
                  className={`hw-device-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectHardware({ kind: 'drain', id: d.id });
                    onSelectTool('hw-select');
                  }}
                >
                  <span className="hw-device-left">
                    <Filter size={13} className="hw-icon green" />
                    <strong>
                      {d.mode === 'stockpile' ? `Harvester #${d.id}` : `Drain #${d.id}`}
                    </strong>
                    <span className="tier-pill">{tier.label}</span>
                  </span>
                  <span className="hw-device-right">
                    {tags} · ({d.x},{d.y})
                  </span>
                </button>
              );
            })}

            {spouts.map((s) => {
              const tier =
                SPOUT_THROUGHPUT_TIERS[s.throughputLevel] ??
                SPOUT_THROUGHPUT_TIERS[0];
              const mat =
                world.materials[s.materialId] ?? world.materials[world.starterMaterialId];
              const isSelected =
                selectedHardware?.kind === 'spout' && selectedHardware.id === s.id;
              return (
                <button
                  key={`list-spout-${s.id}`}
                  type="button"
                  className={`hw-device-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectHardware({ kind: 'spout', id: s.id });
                    onSelectTool('hw-select');
                  }}
                >
                  <span className="hw-device-left">
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: mat.hex }}
                    />
                    <strong>Spout #{s.id}</strong>
                    <span className="tier-pill">{tier.label}</span>
                    {s.paused && <span className="mini-paused">Paused</span>}
                  </span>
                  <span className="hw-device-right">
                    {mat.name} · ({s.x},{s.y})
                  </span>
                </button>
              );
            })}

            {rifts.map((rf) => {
              const tier = RIFT_SIZE_TIERS[rf.sizeLevel] ?? RIFT_SIZE_TIERS[0];
              const isSelected =
                selectedHardware?.kind === 'rift' && selectedHardware.id === rf.id;
              const tags =
                rf.materialFilter !== undefined
                  ? rf.materialFilter.length === 0
                    ? 'Off'
                    : rf.materialFilter.length === 1
                      ? world.materials[rf.materialFilter[0]]?.name ?? '1 mat'
                      : `${rf.materialFilter.length} mats`
                  : [
                      rf.filter.base && 'B',
                      rf.filter.intermediate && 'I',
                      rf.filter.keystone && 'K',
                    ]
                      .filter(Boolean)
                      .join('/') || 'Off';
              return (
                <button
                  key={`list-rift-${rf.id}`}
                  type="button"
                  className={`hw-device-row ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    onSelectHardware({ kind: 'rift', id: rf.id, end: 'in' });
                    onSelectTool('hw-select');
                  }}
                >
                  <span className="hw-device-left">
                    <Orbit size={13} className="hw-icon indigo" />
                    <strong>Rift #{rf.id}</strong>
                    <span className="tier-pill">{tier.label}</span>
                    {rf.paused && <span className="mini-paused">Paused</span>}
                  </span>
                  <span className="hw-device-right">
                    {tags} · ({rf.inX},{rf.inY})→({rf.outX},{rf.outY})
                  </span>
                </button>
              );
            })}

            {spouts.length >= 2 && upgradeableSpoutCount > 0 && (
              <button
                type="button"
                className="buy-btn progress-btn"
                style={progressStyle(upgradeAllSpoutsCost)}
                disabled={money < upgradeAllSpoutsCost}
                onClick={onUpgradeAllSpouts}
              >
                <ArrowUpCircle size={14} /> Upgrade All Spouts ({upgradeableSpoutCount}) —{' '}
                {formatMoney(upgradeAllSpoutsCost, cur)}{' '}
                {renderEta(upgradeAllSpoutsCost)}
              </button>
            )}

            {totalDeviceRefund > 0 && (
              <button
                type="button"
                className="hw-remove-btn"
                onClick={onClearDevices}
              >
                <Trash2 size={13} /> Clear{' '}
                {world.supportsRifts ? 'Drains, Spouts & Rifts' : 'Drains & Spouts'}{' '}
                (Refund {formatMoney(totalDeviceRefund, cur)})
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
