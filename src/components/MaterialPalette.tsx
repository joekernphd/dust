import React from 'react';
import { Eraser, Lock } from 'lucide-react';
import { BASE_MATERIAL_IDS, MATERIALS, MaterialCategory, MaterialId } from '../engine/materials';
import { EraserFilter } from '../engine/simulation';
import { BRUSH_TIERS } from '../engine/upgrades';
import { formatMoney } from '../utils/format';
import { BrushTool } from './SandboxCanvas';

const ERASER_CATEGORIES: Array<{ key: MaterialCategory; label: string }> = [
  { key: 'base', label: 'Basic' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'keystone', label: 'Keystone' },
];

interface MaterialPaletteProps {
  unlockedMaterials: Set<MaterialId>;
  selectedTool: BrushTool;
  onSelectTool: (tool: BrushTool) => void;
  eraserFilter: EraserFilter;
  onToggleEraserCategory: (category: MaterialCategory) => void;
  brushLevel: number;
  brushRadius: number;
  onSelectBrushRadius: (r: number) => void;
  money: number;
  onOpenShop: () => void;
}

export const MaterialPalette: React.FC<MaterialPaletteProps> = ({
  unlockedMaterials,
  selectedTool,
  onSelectTool,
  eraserFilter,
  onToggleEraserCategory,
  brushLevel,
  brushRadius,
  onSelectBrushRadius,
  money,
  onOpenShop,
}) => {
  return (
    <div className="palette-bar">
        <div className="palette-materials">
        {BASE_MATERIAL_IDS.map((id) => {
          const mat = MATERIALS[id];
          const unlocked = unlockedMaterials.has(id);
          const isSelected = selectedTool === id;
          const cost = mat.buyCost ?? 0;
          const canAfford = cost === 0 || money >= cost;

          return (
            <button
              key={id}
              type="button"
              className={`mat-btn ${isSelected ? 'selected' : ''} ${
                !unlocked ? 'locked' : ''
              } ${unlocked && !canAfford ? 'cant-afford' : ''}`}
              onClick={() => {
                if (unlocked) {
                  onSelectTool(id);
                } else {
                  onOpenShop();
                }
              }}
              title={
                unlocked
                  ? `${mat.name}: ${cost === 0 ? 'Free' : `${formatMoney(cost)}/cell`} — ${mat.description}`
                  : `Unlock ${mat.name} in the Shop`
              }
            >
              <span
                className="mat-swatch"
                style={{
                  backgroundColor: unlocked ? mat.hex : '#2a3347',
                  boxShadow:
                    unlocked && isSelected ? `0 0 12px ${mat.hex}99` : undefined,
                }}
              >
                {!unlocked && <Lock size={12} />}
              </span>
              <span className="mat-btn-meta">
                <span className="mat-btn-name">{mat.name}</span>
                <span className="mat-btn-cost">
                  {!unlocked ? 'Locked' : cost === 0 ? 'FREE' : formatMoney(cost)}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="palette-controls-row">
        <button
          type="button"
          className={`mat-btn eraser-btn ${selectedTool === 'eraser' ? 'selected' : ''}`}
          onClick={() => onSelectTool('eraser')}
          title="Erase particles and refund their exact sell value"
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
          <span className="brush-label">Brush</span>
          <div className="brush-pills">
            {BRUSH_TIERS.map((b) => {
              const unlocked = b.level <= brushLevel;
              return (
                <button
                  key={b.label}
                  type="button"
                  aria-pressed={unlocked && brushRadius === b.radius}
                  className={`brush-pill ${unlocked && brushRadius === b.radius ? 'active' : ''} ${
                    !unlocked ? 'locked' : ''
                  }`}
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

      {selectedTool === 'eraser' && (
        <div className="eraser-filter-group" role="group" aria-label="Eraser material filter">
          <span className="brush-label">Erase filter</span>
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
                  title={`${active ? 'Erasing' : 'Keeping'} ${cat.label.toLowerCase()} materials`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
