import React from 'react';
import { Eraser, Lock } from 'lucide-react';
import { BASE_MATERIAL_IDS, MATERIALS, MaterialId } from '../engine/materials';
import { formatMoney } from '../utils/format';
import { BrushTool } from './SandboxCanvas';

interface MaterialPaletteProps {
  unlockedMaterials: Set<MaterialId>;
  selectedTool: BrushTool;
  onSelectTool: (tool: BrushTool) => void;
  brushRadius: number;
  onSelectBrushRadius: (r: number) => void;
  money: number;
  onOpenShop: () => void;
}

const BRUSH_SIZES = [
  { label: 'S', radius: 1 },
  { label: 'M', radius: 2 },
  { label: 'L', radius: 4 },
  { label: 'XL', radius: 7 },
];

export const MaterialPalette: React.FC<MaterialPaletteProps> = ({
  unlockedMaterials,
  selectedTool,
  onSelectTool,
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
      </div>

      <div className="brush-group" role="group" aria-label="Brush size">
        <span className="brush-label">Brush</span>
        <div className="brush-pills">
          {BRUSH_SIZES.map((b) => (
            <button
              key={b.label}
              type="button"
              className={`brush-pill ${brushRadius === b.radius ? 'active' : ''}`}
              onClick={() => onSelectBrushRadius(b.radius)}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
