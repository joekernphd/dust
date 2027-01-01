import React from 'react';
import {
  Eraser,
  Filter,
  Grid3x3,
  Lock,
  MousePointerClick,
  Orbit,
  Package,
  Redo2,
  Slash,
  Square,
  Sun,
  Trees,
  Undo2,
  Workflow,
} from 'lucide-react';
import {
  DRAIN_BASE_COST,
  DRAIN_UNLOCK_PHASE,
  GLASS_UNLOCK_PHASE,
  GLASS_WALL_COST,
  GRATE_COST,
  GRATE_UNLOCK_PHASE,
  HardwareEraseFilter,
  MAGIC_WALL_META,
  MagicWallChannel,
  RIFT_BASE_COST,
  RIFT_UNLOCK_PHASE,
  SPOUT_BASE_COST,
  SPOUT_UNLOCK_PHASE,
  TIMBER_UNLOCK_PHASE,
  TIMBER_WALL_COST,
  WALL_COST,
  WALL_UNLOCK_PHASE,
} from '../engine/hardware';
import { MaterialCategory } from '../engine/materials';
import { EraserFilter } from '../engine/simulation';
import { CellMaterialId, WorldDef } from '../engine/worlds';
import { formatMoney } from '../utils/format';
import { BrushTool } from './SandboxCanvas';
import { SpecificMaterialFilter } from './SpecificMaterialFilter';

const ERASER_CATEGORIES: Array<{ key: MaterialCategory; label: string }> = [
  { key: 'base', label: 'Basic' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'keystone', label: 'Keystone' },
];

const HW_ERASER_CATEGORIES: Array<{ key: keyof HardwareEraseFilter; label: string }> = [
  { key: 'drain', label: 'Drain' },
  { key: 'spout', label: 'Spout' },
  { key: 'rift', label: 'Rift' },
  { key: 'wall', label: 'Wall' },
];

interface MaterialPaletteProps {
  world: WorldDef;
  phase: number;
  unlockedMaterials: Set<CellMaterialId>;
  selectedTool: BrushTool;
  onSelectTool: (tool: BrushTool) => void;
  eraserFilter: EraserFilter;
  onToggleEraserCategory: (category: MaterialCategory) => void;
  eraserMaterialFilter: CellMaterialId[] | undefined;
  onSetEraserMaterialFilter: (mats: CellMaterialId[] | undefined) => void;
  discoveredMaterials: Set<CellMaterialId>;
  hardwareEraseFilter: HardwareEraseFilter;
  onToggleHardwareEraseCategory: (category: keyof HardwareEraseFilter) => void;
  brushLevel: number;
  brushRadius: number;
  onSelectBrushRadius: (r: number) => void;
  lineMode: boolean;
  onToggleLineMode: () => void;
  money: number;
  onOpenShop: () => void;
  canUndoWalls: boolean;
  canRedoWalls: boolean;
  onUndoWalls: () => void;
  onRedoWalls: () => void;
  magicGateClosed: [boolean, boolean, boolean];
  onToggleMagicGate: (channel: MagicWallChannel) => void;
  stockpile: Record<number, number>;
  gridCropCount: number;
  onHarvestStockpile: () => void;
  onSellStockpileCrop: (matId: CellMaterialId) => void;
}

export const MaterialPalette: React.FC<MaterialPaletteProps> = ({
  world,
  phase,
  unlockedMaterials,
  selectedTool,
  onSelectTool,
  eraserFilter,
  onToggleEraserCategory,
  eraserMaterialFilter,
  onSetEraserMaterialFilter,
  discoveredMaterials,
  hardwareEraseFilter,
  onToggleHardwareEraseCategory,
  brushLevel,
  brushRadius,
  onSelectBrushRadius,
  lineMode,
  onToggleLineMode,
  money,
  onOpenShop,
  canUndoWalls,
  canRedoWalls,
  onUndoWalls,
  onRedoWalls,
  magicGateClosed,
  onToggleMagicGate,
  stockpile,
  gridCropCount,
  onHarvestStockpile,
  onSellStockpileCrop,
}) => {
  const cur = world.currencySymbol;
  const unlockedBaseMaterials = world.baseMaterialIds.filter((id) =>
    unlockedMaterials.has(id)
  );
  const magicWallsUnlocked =
    world.supportsMagicWalls && phase >= world.magicWallUnlockPhase;
  const drainUnlocked = phase >= DRAIN_UNLOCK_PHASE;
  const spoutUnlocked = phase >= SPOUT_UNLOCK_PHASE;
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
  const discoveredStockpileCrops = world.supportsStockpile
    ? world.stockpileMaterialIds.filter(
        (id) => discoveredMaterials.has(id) || (stockpile[id] ?? 0) > 0
      )
    : [];
  const isSpecificEraserMode = eraserMaterialFilter !== undefined;
  const selectedEraserSpecific = eraserMaterialFilter ?? [];
  const discoveredMaterialList = world.allNonEmptyMaterials.filter((m) =>
    discoveredMaterials.has(m.id)
  );

  return (
    <div className="palette-bar">
      {/* Only show unlocked materials */}
      <div className="palette-materials">
        {unlockedBaseMaterials.map((id) => {
          const mat = world.materials[id];
          const isSelected = selectedTool === id;
          const cost = mat.buyCost ?? 0;
          const canAfford = cost === 0 || money >= cost;

          return (
            <button
              key={id}
              type="button"
              className={`mat-btn ${isSelected ? 'selected' : ''} ${
                !canAfford ? 'cant-afford' : ''
              }`}
              onClick={() => onSelectTool(id)}
              title={`${mat.name}: ${
                cost === 0 ? 'Free' : `${formatMoney(cost, cur)}/cell`
              } — ${mat.description}`}
            >
              <span
                className="mat-swatch"
                style={{
                  backgroundColor: mat.hex,
                  boxShadow: isSelected ? `0 0 12px ${mat.hex}99` : undefined,
                }}
              />
              <span className="mat-btn-meta">
                <span className="mat-btn-name">{mat.name}</span>
                <span className="mat-btn-cost">
                  {cost === 0 ? 'FREE' : formatMoney(cost, cur)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Erase + Brush Size */}
      <div className="palette-controls-row">
        <button
          type="button"
          className={`mat-btn eraser-btn ${selectedTool === 'eraser' ? 'selected' : ''}`}
          onClick={() => onSelectTool('eraser')}
          title="Erase materials & hardware with category filters (100% refund)"
        >
          <span className="mat-swatch eraser-swatch">
            <Eraser size={14} />
          </span>
          <span className="mat-btn-meta">
            <span className="mat-btn-name">Erase</span>
            <span className="mat-btn-cost">Refund</span>
          </span>
        </button>

        <div className="brush-group" role="group" aria-label="Brush size">
          <button
            type="button"
            aria-pressed={lineMode}
            className={`line-mode-btn ${lineMode ? 'active' : ''}`}
            onClick={onToggleLineMode}
            title="Straight-line drawing mode (or hold Shift + drag)"
          >
            <Slash size={12} />
            <span>Line</span>
          </button>
          <span className="brush-label">Brush</span>
          <div className="brush-pills">
            {world.brushTiers.map((b) => {
              const unlocked = b.level <= brushLevel;
              return (
                <button
                  key={b.label}
                  type="button"
                  aria-pressed={unlocked && brushRadius === b.radius}
                  className={`brush-pill ${
                    unlocked && brushRadius === b.radius ? 'active' : ''
                  } ${!unlocked ? 'locked' : ''}`}
                  onClick={() => {
                    if (unlocked) {
                      onSelectBrushRadius(b.radius);
                    } else {
                      onOpenShop();
                    }
                  }}
                  title={
                    unlocked
                      ? `${b.name}: ${b.tagline}`
                      : `Unlock ${b.name} brush in the Shop`
                  }
                >
                  {unlocked ? b.label : <Lock size={10} />}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* World 2 Magic Walls quick-paint & 1-tap gate toggle strip */}
      {magicWallsUnlocked && (
        <div className="magic-gate-strip" role="group" aria-label="Magic Walls">
          {MAGIC_WALL_META.filter((meta) => phase >= meta.unlockPhase).map((meta) => {
            const toolId = `hw-mwall-${meta.channel}` as BrushTool;
            const closed = magicGateClosed[meta.channel];
            const isSelected = selectedTool === toolId;
            return (
              <div
                key={meta.channel}
                className={`magic-gate-chip ${isSelected ? 'selected' : ''}`}
                style={{ '--gate-color': meta.hex } as React.CSSProperties}
              >
                <button
                  type="button"
                  className="magic-gate-paint-btn"
                  onClick={() => onSelectTool(toolId)}
                  title={`Paint ${meta.name} (${formatMoney(meta.cost, cur)}/cell)`}
                >
                  <span
                    className="swatch-dot"
                    style={{ backgroundColor: meta.hex }}
                  />
                  <span>{meta.shortName}</span>
                </button>
                <button
                  type="button"
                  className={`magic-gate-state-btn ${closed ? 'closed' : 'open'}`}
                  onClick={() => onToggleMagicGate(meta.channel)}
                  title={`Toggle ${meta.name} (${meta.hotkey}) — currently ${
                    closed ? 'Closed' : 'Open'
                  }`}
                >
                  <span>{closed ? 'Shut' : 'Open'}</span>
                </button>
              </div>
            );
          })}

          {!drainUnlocked && (
            <div className="hw-quick-history">
              <button
                type="button"
                className="hw-quick-btn icon-only"
                disabled={!canUndoWalls}
                onClick={onUndoWalls}
                title="Undo wall change (Ctrl+Z)"
                aria-label="Undo wall change"
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                className="hw-quick-btn icon-only"
                disabled={!canRedoWalls}
                onClick={onRedoWalls}
                title="Redo wall change (Ctrl+Y)"
                aria-label="Redo wall change"
              >
                <Redo2 size={13} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* World 3 Stockpile strip: Harvest ripe Layer-1 crops & dispense or liquidate anytime */}
      {world.supportsStockpile &&
        (discoveredStockpileCrops.length > 0 || gridCropCount > 0) && (
          <div className="stockpile-strip" role="group" aria-label="Crop Stockpile">
            <button
              type="button"
              className={`stockpile-harvest-btn ${gridCropCount > 0 ? 'has-crops' : ''}`}
              disabled={gridCropCount === 0}
              onClick={onHarvestStockpile}
              title="Harvest all ripe Layer-1 crops on the grid into your Stockpile (Hotkey: H)"
            >
              <Package size={13} />
              <span>Harvest{gridCropCount > 0 ? ` (${gridCropCount})` : ''}</span>
            </button>

            <div className="stockpile-crops">
              {discoveredStockpileCrops.map((cropId) => {
                const mat = world.materials[cropId];
                if (!mat) return null;
                const count = stockpile[cropId] ?? 0;
                const isSelected = selectedTool === cropId;
                return (
                  <div
                    key={cropId}
                    className={`stockpile-chip ${isSelected ? 'selected' : ''} ${
                      count === 0 ? 'empty' : ''
                    }`}
                  >
                    <button
                      type="button"
                      className="stockpile-paint-btn"
                      onClick={() => onSelectTool(cropId)}
                      title={`Paint ${mat.name} from Stockpile (Free from Stockpile · ${count} stored · Sells ${formatMoney(
                        mat.sellValue,
                        cur
                      )} each)`}
                    >
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: mat.hex }}
                      />
                      <span className="stockpile-name">{mat.name}</span>
                      <span className="stockpile-count">×{count}</span>
                    </button>
                    {count > 0 && (
                      <button
                        type="button"
                        className="stockpile-sell-btn"
                        onClick={() => onSellStockpileCrop(cropId)}
                        title={`Sell all ${count} stockpiled ${mat.name} for ${formatMoney(
                          count * mat.sellValue,
                          cur
                        )}`}
                      >
                        Sell
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* Always-visible Hardware quick selectors (only unlocked hardware) */}
      {(drainUnlocked || stoneWallUnlocked || timberUnlocked) && (
        <div className="hw-quick-row" role="group" aria-label="Hardware quick select">
          {drainUnlocked && (
            <>
              <button
                type="button"
                className={`hw-quick-btn ${selectedTool === 'hw-select' ? 'selected' : ''}`}
                onClick={() => onSelectTool('hw-select')}
              >
                <MousePointerClick size={13} className="hw-icon gold" />
                <span>Inspect</span>
              </button>

              <button
                type="button"
                className={`hw-quick-btn ${selectedTool === 'hw-drain' ? 'selected' : ''}`}
                onClick={() => onSelectTool('hw-drain')}
                title={`Place Drain (${formatMoney(DRAIN_BASE_COST, cur)})`}
              >
                <Filter size={13} className="hw-icon green" />
                <span>Drain</span>
              </button>
            </>
          )}

          {spoutUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-spout' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-spout')}
              title={`Place Spout (${formatMoney(SPOUT_BASE_COST, cur)})`}
            >
              <Workflow size={13} className="hw-icon purple" />
              <span>Spout</span>
            </button>
          )}

          {riftUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-rift' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-rift')}
              title={`Place Arcane Rift pair (${formatMoney(RIFT_BASE_COST, cur)})`}
            >
              <Orbit size={13} className="hw-icon indigo" />
              <span>Rift</span>
            </button>
          )}

          {stoneWallUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-wall' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-wall')}
              title={`Build Wall (${formatMoney(WALL_COST, cur)}/cell)`}
            >
              <Square size={13} className="hw-icon muted" />
              <span>Wall</span>
            </button>
          )}

          {grateUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-grate' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-grate')}
              title={`Build Permeable Grate (${formatMoney(GRATE_COST, cur)}/cell)`}
            >
              <Grid3x3 size={13} className="hw-icon accent" />
              <span>Grate</span>
            </button>
          )}

          {timberUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-timber' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-timber')}
              title={`Build Opaque Timber Wall — casts Shade below (${formatMoney(
                TIMBER_WALL_COST,
                cur
              )}/cell)`}
            >
              <Trees size={13} className="hw-icon amber" />
              <span>Timber</span>
            </button>
          )}

          {glassUnlocked && (
            <button
              type="button"
              className={`hw-quick-btn ${selectedTool === 'hw-glass' ? 'selected' : ''}`}
              onClick={() => onSelectTool('hw-glass')}
              title={`Build Greenhouse Glass — solid to particles, lets Sunlight pass (${formatMoney(
                GLASS_WALL_COST,
                cur
              )}/cell)`}
            >
              <Sun size={13} className="hw-icon accent" />
              <span>Glass</span>
            </button>
          )}

          {anyWallUnlocked && (
            <div className="hw-quick-history">
              <button
                type="button"
                className="hw-quick-btn icon-only"
                disabled={!canUndoWalls}
                onClick={onUndoWalls}
                title="Undo wall change (Ctrl+Z)"
                aria-label="Undo wall change"
              >
                <Undo2 size={13} />
              </button>
              <button
                type="button"
                className="hw-quick-btn icon-only"
                disabled={!canRedoWalls}
                onClick={onRedoWalls}
                title="Redo wall change (Ctrl+Y)"
                aria-label="Redo wall change"
              >
                <Redo2 size={13} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unified Eraser Filters: separate Material and Hardware groups */}
      {selectedTool === 'eraser' && (
        <div className="eraser-filter-stack">
          <div className="drain-mode-header">
            <button
              type="button"
              className={`filter-header-btn ${
                (
                  isSpecificEraserMode
                    ? discoveredMaterialList.length > 0 &&
                      discoveredMaterialList.every((m) =>
                        selectedEraserSpecific.includes(m.id)
                      )
                    : ERASER_CATEGORIES.every((c) => eraserFilter[c.key])
                )
                  ? 'all-on'
                  : ''
              }`}
              onClick={() => {
                if (isSpecificEraserMode) {
                  const allIds = discoveredMaterialList.map((m) => m.id);
                  const allOn =
                    allIds.length > 0 &&
                    allIds.every((id) => selectedEraserSpecific.includes(id));
                  onSetEraserMaterialFilter(allOn ? [] : allIds);
                } else {
                  const allOn = ERASER_CATEGORIES.every((c) => eraserFilter[c.key]);
                  for (const c of ERASER_CATEGORIES) {
                    if (eraserFilter[c.key] === allOn) {
                      onToggleEraserCategory(c.key);
                    }
                  }
                }
              }}
              title="Toggle all materials"
            >
              <span>Materials</span>
            </button>
            <div className="drain-mode-toggle" role="group" aria-label="Eraser filter mode">
              <button
                type="button"
                className={`drain-mode-btn ${!isSpecificEraserMode ? 'active' : ''}`}
                onClick={() => onSetEraserMaterialFilter(undefined)}
              >
                Categories
              </button>
              <button
                type="button"
                className={`drain-mode-btn ${isSpecificEraserMode ? 'active' : ''}`}
                onClick={() => {
                  if (!isSpecificEraserMode) {
                    onSetEraserMaterialFilter([]);
                  }
                }}
              >
                Specific
              </button>
            </div>
          </div>

          {!isSpecificEraserMode ? (
            <div className="eraser-filter-group" role="group" aria-label="Material erase filter">
              <div className="eraser-filter-pills">
                {ERASER_CATEGORIES.map((cat) => {
                  const active = eraserFilter[cat.key];
                  return (
                    <button
                      key={cat.key}
                      type="button"
                      aria-pressed={active}
                      className={`filter-pill filter-${cat.key} ${active ? 'active' : ''}`}
                      onClick={() => onToggleEraserCategory(cat.key)}
                    >
                      {cat.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <SpecificMaterialFilter
              materials={discoveredMaterialList}
              selectedIds={selectedEraserSpecific}
              onChange={onSetEraserMaterialFilter}
              ariaLabel="Specific material erase filter"
            />
          )}

          {(drainUnlocked || magicWallsUnlocked || stoneWallUnlocked || timberUnlocked) && (() => {
            const visibleHwCats = HW_ERASER_CATEGORIES.filter((cat) => {
              const locked =
                (cat.key === 'drain' && !drainUnlocked) ||
                (cat.key === 'spout' && !spoutUnlocked) ||
                (cat.key === 'rift' && !riftUnlocked) ||
                (cat.key === 'wall' && !anyWallUnlocked);
              return !locked;
            });
            const allHwOn =
              visibleHwCats.length > 0 &&
              visibleHwCats.every((c) => hardwareEraseFilter[c.key]);
            return (
              <div className="eraser-filter-group hw-sub" role="group" aria-label="Hardware erase filter">
                <button
                  type="button"
                  className={`filter-header-btn ${allHwOn ? 'all-on' : ''}`}
                  onClick={() => {
                    for (const c of visibleHwCats) {
                      if (hardwareEraseFilter[c.key] === allHwOn) {
                        onToggleHardwareEraseCategory(c.key);
                      }
                    }
                  }}
                  title="Toggle all hardware"
                >
                  <span>Hardware</span>
                </button>
                <div className="eraser-filter-pills">
                  {visibleHwCats.map((cat) => {
                    const active = hardwareEraseFilter[cat.key];
                    const label =
                      cat.key === 'wall'
                        ? world.supportsTimberWalls
                          ? glassUnlocked
                            ? 'Timber/Glass'
                            : 'Timber'
                          : !world.supportsStoneWalls
                            ? 'Magic Wall'
                            : grateUnlocked
                              ? 'Wall/Grate'
                              : 'Wall'
                        : cat.label;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        aria-pressed={active}
                        className={`filter-pill filter-hw ${active ? 'active' : ''}`}
                        onClick={() => onToggleHardwareEraseCategory(cat.key)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
