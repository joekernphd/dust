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
  Lock,
  MousePointerClick,
  Pause,
  Play,
  Redo2,
  Square,
  Trash2,
  Undo2,
  Workflow,
} from 'lucide-react';
import {
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  DrainNode,
  HardwareFilter,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  SPOUT_UNLOCK_PHASE,
  SpoutNode,
  WALL_COST,
  WALL_UNLOCK_PHASE,
} from '../engine/hardware';
import {
  ALL_NON_EMPTY_MATERIALS,
  BASE_MATERIAL_IDS,
  MATERIALS,
  MaterialCategory,
  MaterialId,
} from '../engine/materials';
import { formatMoney } from '../utils/format';
import { BrushTool, SelectedHardware } from './SandboxCanvas';

const FILTER_CATEGORIES: Array<{ key: MaterialCategory; label: string }> = [
  { key: 'base', label: 'Basic' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'keystone', label: 'Keystone' },
];

interface HardwarePanelProps {
  phase: number;
  money: number;
  selectedTool: BrushTool;
  onSelectTool: (tool: BrushTool) => void;
  unlockedMaterials: Set<MaterialId>;
  discoveredMaterials: Set<MaterialId>;
  drains: DrainNode[];
  spouts: SpoutNode[];
  wallCount: number;
  selectedHardware: SelectedHardware;
  onSelectHardware: (target: SelectedHardware) => void;
  placementDrainFilter: HardwareFilter;
  onTogglePlacementDrainFilter: (category: MaterialCategory) => void;
  placementSpoutMaterial: MaterialId;
  onSelectPlacementSpoutMaterial: (matId: MaterialId) => void;
  onUpgradeDrain: (id: number) => void;
  onDowngradeDrain: (id: number) => void;
  onToggleDrainFilter: (id: number, category: MaterialCategory) => void;
  onSetDrainMaterialFilter: (id: number, mats: MaterialId[] | undefined) => void;
  onRemoveDrain: (id: number) => void;
  onUpgradeSpout: (id: number) => void;
  onDowngradeSpout: (id: number) => void;
  onChangeSpoutMaterial: (id: number, matId: MaterialId) => void;
  onToggleSpoutPaused: (id: number) => void;
  onNudgeHardware: (kind: 'drain' | 'spout', id: number, dx: number, dy: number) => void;
  onRemoveSpout: (id: number) => void;
  onClearDevices: () => void;
  canUndoWalls: boolean;
  canRedoWalls: boolean;
  onUndoWalls: () => void;
  onRedoWalls: () => void;
  economyRates: {
    soldPerSec: number;
    spentPerSec: number;
    netPerSec: number;
  };
}

export const HardwarePanel: React.FC<HardwarePanelProps> = ({
  phase,
  money,
  selectedTool,
  onSelectTool,
  unlockedMaterials,
  discoveredMaterials,
  drains,
  spouts,
  wallCount,
  selectedHardware,
  onSelectHardware,
  placementDrainFilter,
  onTogglePlacementDrainFilter,
  placementSpoutMaterial,
  onSelectPlacementSpoutMaterial,
  onUpgradeDrain,
  onDowngradeDrain,
  onToggleDrainFilter,
  onSetDrainMaterialFilter,
  onRemoveDrain,
  onUpgradeSpout,
  onDowngradeSpout,
  onChangeSpoutMaterial,
  onToggleSpoutPaused,
  onNudgeHardware,
  onRemoveSpout,
  onClearDevices,
  canUndoWalls,
  canRedoWalls,
  onUndoWalls,
  onRedoWalls,
  economyRates,
}) => {
  const wallUnlocked = phase >= WALL_UNLOCK_PHASE;
  const spoutUnlocked = phase >= SPOUT_UNLOCK_PHASE;

  const selectedDrain =
    selectedHardware?.kind === 'drain'
      ? drains.find((d) => d.id === selectedHardware.id) ?? null
      : null;
  const selectedSpout =
    selectedHardware?.kind === 'spout'
      ? spouts.find((s) => s.id === selectedHardware.id) ?? null
      : null;

  const totalDeviceRefund =
    drains.reduce((sum, d) => sum + d.investedCost, 0) +
    spouts.reduce((sum, s) => sum + s.investedCost, 0);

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
    // Only scroll internally if the side panel is its own scroll container
    if (panel.scrollHeight <= panel.clientHeight + 2) return;
    const panelRect = panel.getBoundingClientRect();
    const inspRect = inspector.getBoundingClientRect();
    const targetTop = Math.max(0, panel.scrollTop + (inspRect.top - panelRect.top) - 8);
    panel.scrollTo({ top: targetTop, behavior: 'smooth' });
  }, [selectedHardware?.kind, selectedHardware?.id]);

  // Exclude Ice from spout options
  const spoutMaterialOptions = BASE_MATERIAL_IDS.filter(
    (id) => id !== MaterialId.ICE && unlockedMaterials.has(id)
  );
  const discoveredMaterialList = ALL_NON_EMPTY_MATERIALS.filter((m) =>
    discoveredMaterials.has(m.id)
  );

  return (
    <div className="panel-scroll" ref={panelScrollRef}>
      <div className="codex-intro">
        <Cpu size={15} />
        <div>
          <strong>Hardware</strong> stays intact when you click <strong>Sell</strong>.
          Use <strong>Inspect</strong> to tap, drag, or nudge any Drain/Spout.
        </div>
      </div>

      {(drains.length > 0 || spouts.length > 0) && (
        <section className="panel-section stats-grid hw-rate-grid">
          <div className="stat-box">
            <span className="stat-label">Sold / s</span>
            <span className="stat-value rate-pos">
              +{formatMoney(economyRates.soldPerSec)}
            </span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Spent / s</span>
            <span className="stat-value rate-neg">
              -{formatMoney(economyRates.spentPerSec)}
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
              {formatMoney(economyRates.netPerSec)}
            </span>
          </div>
        </section>
      )}

      {/* Tools Section: Inspect | Erase */}
      <section className="panel-section">
        <div className="section-heading">
          <span>Tools</span>
        </div>

        <div className="hw-tools-grid cols-2">
          <button
            type="button"
            className={`hw-tool-btn ${selectedTool === 'hw-select' ? 'selected' : ''}`}
            onClick={() => onSelectTool('hw-select')}
          >
            <MousePointerClick size={16} className="hw-icon gold" />
            <span className="hw-tool-name">Inspect</span>
            <span className="hw-tool-cost">Tap / drag device</span>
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

        {wallUnlocked && (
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

      {/* Hardware Section: Drain | Spout | Wall */}
      <section className="panel-section">
        <div className="section-heading">
          <span>Hardware</span>
        </div>

        <div className="hw-tools-grid cols-3">
          <button
            type="button"
            className={`hw-tool-btn ${selectedTool === 'hw-drain' ? 'selected' : ''}`}
            onClick={() => onSelectTool('hw-drain')}
          >
            <Filter size={16} className="hw-icon green" />
            <span className="hw-tool-name">Drain</span>
            <span className="hw-tool-cost">{formatMoney(DRAIN_BASE_COST)}</span>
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
              {spoutUnlocked ? formatMoney(SPOUT_BASE_COST) : 'Phase 4'}
            </span>
          </button>

          <button
            type="button"
            disabled={!wallUnlocked}
            className={`hw-tool-btn ${selectedTool === 'hw-wall' ? 'selected' : ''} ${
              !wallUnlocked ? 'locked' : ''
            }`}
            onClick={() => wallUnlocked && onSelectTool('hw-wall')}
          >
            {wallUnlocked ? (
              <Square size={16} className="hw-icon muted" />
            ) : (
              <Lock size={15} className="hw-icon muted" />
            )}
            <span className="hw-tool-name">Wall</span>
            <span className="hw-tool-cost">
              {wallUnlocked ? `${formatMoney(WALL_COST)}/cell` : 'Phase 4'}
            </span>
          </button>
        </div>

        {/* Placement defaults for Drain / Spout */}
        {selectedTool === 'hw-drain' && (
          <div className="upgrade-card hw-config-box">
            <div className="hw-config-label">
              New Drain Filter — tap canvas to place ({formatMoney(DRAIN_BASE_COST)})
            </div>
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
              New Spout Material — tap canvas to place ({formatMoney(SPOUT_BASE_COST)})
            </div>
            <div className="spout-mat-pills">
              {spoutMaterialOptions.map((matId) => {
                const mat = MATERIALS[matId];
                const active = placementSpoutMaterial === matId;
                return (
                  <button
                    key={matId}
                    type="button"
                    className={`spout-mat-pill ${active ? 'active' : ''}`}
                    onClick={() => onSelectPlacementSpoutMaterial(matId)}
                  >
                    <span
                      className="swatch-dot"
                      style={{ backgroundColor: mat.hex }}
                    />
                    <span>{mat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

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
                      {formatMoney(selectedDrain.investedCost)}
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

                <div className="drain-mode-header">
                  <span className="hw-config-label">Collect Filter</span>
                  <div className="drain-mode-toggle" role="group" aria-label="Drain filter mode">
                    <button
                      type="button"
                      className={`drain-mode-btn ${!isSpecificMode ? 'active' : ''}`}
                      onClick={() => onSetDrainMaterialFilter(selectedDrain.id, undefined)}
                    >
                      Categories
                    </button>
                    <button
                      type="button"
                      className={`drain-mode-btn ${isSpecificMode ? 'active' : ''}`}
                      onClick={() => {
                        if (!isSpecificMode) {
                          onSetDrainMaterialFilter(selectedDrain.id, []);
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
                  <div className="specific-mat-wrap">
                    <div className="spout-mat-pills">
                      {discoveredMaterialList.map((mat) => {
                        const active = selectedSpecific.includes(mat.id);
                        return (
                          <button
                            key={mat.id}
                            type="button"
                            aria-pressed={active}
                            className={`spout-mat-pill specific-pill ${
                              active ? 'active' : ''
                            }`}
                            onClick={() => {
                              const next = active
                                ? selectedSpecific.filter((id) => id !== mat.id)
                                : [...selectedSpecific, mat.id];
                              onSetDrainMaterialFilter(selectedDrain.id, next);
                            }}
                          >
                            <span
                              className="swatch-dot"
                              style={{ backgroundColor: mat.hex }}
                            />
                            <span>{mat.name}</span>
                          </button>
                        );
                      })}
                    </div>
                    {selectedSpecific.length === 0 && (
                      <div className="section-hint">
                        Tap one or more materials above to collect only those exact types.
                      </div>
                    )}
                  </div>
                )}

                {nextTier ? (
                  <button
                    type="button"
                    className="buy-btn"
                    disabled={money < nextTier.upgradeCost}
                    onClick={() => onUpgradeDrain(selectedDrain.id)}
                  >
                    <ArrowUpCircle size={14} /> Upgrade Size to {nextTier.label} (r=
                    {nextTier.radius}) — {formatMoney(nextTier.upgradeCost)}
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
                    {formatMoney(tier.upgradeCost)})
                  </button>
                )}

                <button
                  type="button"
                  className="hw-remove-btn"
                  onClick={() => onRemoveDrain(selectedDrain.id)}
                >
                  <Trash2 size={13} /> Remove Drain (Refund{' '}
                  {formatMoney(selectedDrain.investedCost)})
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
                      {formatMoney(selectedSpout.investedCost)}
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
                    const mat = MATERIALS[matId];
                    const active = selectedSpout.materialId === matId;
                    return (
                      <button
                        key={matId}
                        type="button"
                        className={`spout-mat-pill ${active ? 'active' : ''}`}
                        onClick={() => onChangeSpoutMaterial(selectedSpout.id, matId)}
                      >
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: mat.hex }}
                        />
                        <span>{mat.name}</span>
                      </button>
                    );
                  })}
                </div>

                {nextTier ? (
                  <button
                    type="button"
                    className="buy-btn"
                    disabled={money < nextTier.upgradeCost}
                    onClick={() => onUpgradeSpout(selectedSpout.id)}
                  >
                    <ArrowUpCircle size={14} /> Upgrade Rate to {nextTier.label} —{' '}
                    {formatMoney(nextTier.upgradeCost)}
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
                    {formatMoney(tier.upgradeCost)})
                  </button>
                )}

                <button
                  type="button"
                  className="hw-remove-btn"
                  onClick={() => onRemoveSpout(selectedSpout.id)}
                >
                  <Trash2 size={13} /> Remove Spout (Refund{' '}
                  {formatMoney(selectedSpout.investedCost)})
                </button>
              </div>
            );
          })()}
        </section>
      )}

      {/* Placed Hardware Inventory */}
      <section className="panel-section">
        <div className="section-heading">
          <span>
            Placed Hardware ({drains.length}D · {spouts.length}S · {wallCount}W)
          </span>
        </div>

        {drains.length === 0 && spouts.length === 0 && wallCount === 0 ? (
          <div className="empty-state">
            No hardware placed yet. Choose <strong>Drain</strong>
            {spoutUnlocked ? ', Spout, or Wall' : ''} above and tap the canvas.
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
                      ? MATERIALS[d.materialFilter[0]].name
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
                    <strong>Drain #{d.id}</strong>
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
              const mat = MATERIALS[s.materialId];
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

            {totalDeviceRefund > 0 && (
              <button
                type="button"
                className="hw-remove-btn"
                onClick={onClearDevices}
              >
                <Trash2 size={13} /> Clear Drains &amp; Spouts (Refund{' '}
                {formatMoney(totalDeviceRefund)})
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
