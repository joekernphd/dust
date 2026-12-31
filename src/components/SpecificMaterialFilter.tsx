import React from 'react';
import { MaterialCategory } from '../engine/materials';
import { CellMaterialId, WorldMaterialDef } from '../engine/worlds';

const CATEGORY_ORDER: Array<{ key: MaterialCategory; label: string }> = [
  { key: 'base', label: 'Basic' },
  { key: 'intermediate', label: 'Intermediate' },
  { key: 'keystone', label: 'Keystone' },
];

interface SpecificMaterialFilterProps {
  materials: WorldMaterialDef[];
  selectedIds: CellMaterialId[];
  onChange: (nextIds: CellMaterialId[]) => void;
  ariaLabel?: string;
}

export const SpecificMaterialFilter: React.FC<SpecificMaterialFilterProps> = ({
  materials,
  selectedIds,
  onChange,
  ariaLabel,
}) => {
  return (
    <div className="specific-mat-wrap" role="group" aria-label={ariaLabel}>
      {CATEGORY_ORDER.map((cat) => {
        const groupMats = materials.filter((m) => m.category === cat.key);
        if (groupMats.length === 0) return null;

        const groupIds = groupMats.map((m) => m.id);
        const selectedCount = groupIds.filter((id) => selectedIds.includes(id)).length;
        const allSelected = selectedCount === groupIds.length;
        const partialSelected = selectedCount > 0 && !allSelected;

        const handleToggleGroup = () => {
          if (allSelected) {
            onChange(selectedIds.filter((id) => !groupIds.includes(id)));
          } else {
            onChange(Array.from(new Set([...selectedIds, ...groupIds])));
          }
        };

        return (
          <div key={cat.key} className="specific-mat-group">
            <button
              type="button"
              className={`filter-header-btn filter-subhead-${cat.key} ${
                allSelected ? 'all-on' : partialSelected ? 'partial' : ''
              }`}
              onClick={handleToggleGroup}
              title={
                allSelected
                  ? `Deselect all ${cat.label} materials`
                  : `Select all ${cat.label} materials`
              }
            >
              <span>{cat.label}</span>
              <span className="filter-header-count">
                {selectedCount}/{groupIds.length}
              </span>
            </button>
            <div className="spout-mat-pills">
              {groupMats.map((mat) => {
                const active = selectedIds.includes(mat.id);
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
                        ? selectedIds.filter((id) => id !== mat.id)
                        : [...selectedIds, mat.id];
                      onChange(next);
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
          </div>
        );
      })}
    </div>
  );
};
