import React from 'react';
import { Check, Expand, Lock, Paintbrush, Sparkles } from 'lucide-react';
import { MATERIALS, MaterialId } from '../engine/materials';
import { BRUSH_TIERS, MATERIAL_UNLOCKS, WORKSPACE_TIERS } from '../engine/upgrades';
import { formatMoney } from '../utils/format';

interface ShopPanelProps {
  money: number;
  workspaceLevel: number;
  brushLevel: number;
  brushRadius: number;
  unlockedMaterials: Set<MaterialId>;
  onBuyWorkspaceUpgrade: () => void;
  onBuyBrushUpgrade: () => void;
  onSelectBrushRadius: (r: number) => void;
  onUnlockMaterial: (id: MaterialId) => void;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  money,
  workspaceLevel,
  brushLevel,
  brushRadius,
  unlockedMaterials,
  onBuyWorkspaceUpgrade,
  onBuyBrushUpgrade,
  onSelectBrushRadius,
  onUnlockMaterial,
}) => {
  const currentTier = WORKSPACE_TIERS[workspaceLevel];
  const nextTier = WORKSPACE_TIERS[workspaceLevel + 1] ?? null;
  const selectedBrush =
    BRUSH_TIERS.find((b) => b.radius === brushRadius) ?? BRUSH_TIERS[brushLevel];
  const purchasedBrushes = BRUSH_TIERS.filter((b) => b.level <= brushLevel);
  const nextBrush = BRUSH_TIERS[brushLevel + 1] ?? null;

  return (
    <div className="panel-scroll">
      <section className="panel-section">
        <div className="section-heading">
          <Paintbrush size={15} />
          <span>Brush Size</span>
        </div>

        <div className="upgrade-card current-tier">
          <div className="upgrade-header">
            <div>
              <div className="upgrade-title">
                {selectedBrush.name}{' '}
                <span className="tier-pill">{selectedBrush.label}</span>
              </div>
              <div className="upgrade-desc">{selectedBrush.tagline}</div>
            </div>
            <span className="owned-badge">Lv {brushLevel + 1}</span>
          </div>
          {purchasedBrushes.length > 1 && (
            <div className="shop-brush-selector" role="group" aria-label="Select purchased brush">
              {purchasedBrushes.map((b) => (
                <button
                  key={b.label}
                  type="button"
                  aria-pressed={brushRadius === b.radius}
                  className={`brush-pill ${brushRadius === b.radius ? 'active' : ''}`}
                  onClick={() => onSelectBrushRadius(b.radius)}
                  title={`${b.name}: ${b.tagline}`}
                >
                  {b.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {nextBrush ? (
          <div className="upgrade-card">
            <div className="upgrade-header">
              <div>
                <div className="upgrade-title">
                  {nextBrush.name}{' '}
                  <span className="tier-pill accent">{nextBrush.label}</span>
                </div>
                <div className="upgrade-desc">{nextBrush.tagline}</div>
              </div>
            </div>
            <button
              type="button"
              className="buy-btn"
              disabled={money < nextBrush.cost}
              onClick={onBuyBrushUpgrade}
            >
              Upgrade Brush — {formatMoney(nextBrush.cost)}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> Maximum brush size unlocked!
          </div>
        )}
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <Expand size={15} />
          <span>Workspace Size</span>
        </div>

        <div className="upgrade-card current-tier">
          <div className="upgrade-header">
            <div>
              <div className="upgrade-title">
                {currentTier.name}{' '}
                <span className="tier-pill">
                  {currentTier.size}×{currentTier.size}
                </span>
              </div>
              <div className="upgrade-desc">{currentTier.tagline}</div>
            </div>
            <span className="owned-badge">Lv {workspaceLevel + 1}</span>
          </div>
        </div>

        {nextTier ? (
          <div className="upgrade-card">
            <div className="upgrade-header">
              <div>
                <div className="upgrade-title">
                  {nextTier.name}{' '}
                  <span className="tier-pill accent">
                    {nextTier.size}×{nextTier.size}
                  </span>
                </div>
                <div className="upgrade-desc">{nextTier.tagline}</div>
              </div>
            </div>
            <button
              type="button"
              className="buy-btn"
              disabled={money < nextTier.cost}
              onClick={onBuyWorkspaceUpgrade}
            >
              Expand Workspace — {formatMoney(nextTier.cost)}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> Maximum workspace size unlocked!
          </div>
        )}
      </section>

      <section className="panel-section">
        <div className="section-heading">
          <Sparkles size={15} />
          <span>Materials</span>
        </div>
        <p className="section-hint">
          Every buyable material sells for its exact buy cost—experiment risk-free.
        </p>

        <div className="unlock-list">
          {MATERIAL_UNLOCKS.map((u) => {
            const mat = MATERIALS[u.materialId];
            const isUnlocked = unlockedMaterials.has(u.materialId);
            const missingReq =
              u.requiresMaterial !== undefined &&
              !unlockedMaterials.has(u.requiresMaterial);
            const reqName =
              u.requiresMaterial !== undefined
                ? MATERIALS[u.requiresMaterial].name
                : null;
            const canAfford = money >= u.unlockCost;

            return (
              <div
                key={u.materialId}
                className={`upgrade-card ${isUnlocked ? 'unlocked-card' : ''}`}
              >
                <div className="upgrade-header">
                  <div className="upgrade-mat-row">
                    <span
                      className="swatch-dot lg"
                      style={{ backgroundColor: mat.hex }}
                    />
                    <div>
                      <div className="upgrade-title">
                        {mat.name}
                        <span className="unit-price">
                          {formatMoney(mat.buyCost ?? 0)} / cell
                        </span>
                      </div>
                      <div className="upgrade-desc">{u.tagline}</div>
                    </div>
                  </div>
                  {isUnlocked && (
                    <span className="owned-badge">
                      <Check size={12} /> Owned
                    </span>
                  )}
                </div>

                {!isUnlocked && (
                  <button
                    type="button"
                    className="buy-btn"
                    disabled={missingReq || !canAfford}
                    onClick={() => onUnlockMaterial(u.materialId)}
                  >
                    <Lock size={13} />{' '}
                    {missingReq
                      ? `Requires ${reqName} — ${formatMoney(u.unlockCost)}`
                      : `Unlock ${mat.name} — ${formatMoney(u.unlockCost)}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
