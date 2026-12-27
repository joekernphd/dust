import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Expand, Layers, Lock, Paintbrush } from 'lucide-react';
import { MATERIALS } from '../engine/materials';
import { BRUSH_TIERS, PHASE_TIERS, WORKSPACE_TIERS } from '../engine/upgrades';
import { formatMoney } from '../utils/format';

interface ShopPanelProps {
  money: number;
  phase: number;
  workspaceLevel: number;
  maxWorkspaceLevel: number;
  brushLevel: number;
  brushRadius: number;
  onAdvancePhase: () => void;
  onBuyWorkspaceUpgrade: () => void;
  onSwitchWorkspaceSize: (targetLevel: number) => void;
  onBuyBrushUpgrade: () => void;
  onSelectBrushRadius: (r: number) => void;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  money,
  phase,
  workspaceLevel,
  maxWorkspaceLevel,
  brushLevel,
  brushRadius,
  onAdvancePhase,
  onBuyWorkspaceUpgrade,
  onSwitchWorkspaceSize,
  onBuyBrushUpgrade,
  onSelectBrushRadius,
}) => {
  const [confirmDownsizeLevel, setConfirmDownsizeLevel] = useState<number | null>(
    null
  );

  useEffect(() => {
    setConfirmDownsizeLevel(null);
  }, [workspaceLevel]);

  const currentPhase = PHASE_TIERS[phase];
  const nextPhase = PHASE_TIERS[phase + 1] ?? null;

  const currentTier = WORKSPACE_TIERS[workspaceLevel];
  const purchasedWorkspaces = WORKSPACE_TIERS.filter(
    (w) => w.level <= maxWorkspaceLevel
  );
  const nextTier = WORKSPACE_TIERS[maxWorkspaceLevel + 1] ?? null;
  const workspacePhaseLocked =
    nextTier !== null && nextTier.requiredPhase > phase;

  const selectedBrush =
    BRUSH_TIERS.find((b) => b.radius === brushRadius) ?? BRUSH_TIERS[brushLevel];
  const purchasedBrushes = BRUSH_TIERS.filter((b) => b.level <= brushLevel);
  const nextBrush = BRUSH_TIERS[brushLevel + 1] ?? null;
  const brushPhaseLocked =
    nextBrush !== null && nextBrush.requiredPhase > phase;

  return (
    <div className="panel-scroll">
      <section className="panel-section">
        <div className="section-heading">
          <Layers size={15} />
          <span>Phase Progression</span>
        </div>

        <div className="upgrade-card current-tier">
          <div className="upgrade-header">
            <div>
              <div className="upgrade-title">{currentPhase.name}</div>
              <div className="upgrade-desc">
                {currentPhase.perks[0]}
              </div>
            </div>
            <span className="owned-badge">Phase {phase}</span>
          </div>
        </div>

        {nextPhase ? (
          <div className="upgrade-card phase-next-card">
            <div className="upgrade-header">
              <div>
                <div className="upgrade-title">
                  {nextPhase.name}
                  <span className="tier-pill accent">Phase {nextPhase.phase}</span>
                </div>
              </div>
            </div>

            {nextPhase.unlocksMaterials.length > 0 && (
              <div className="phase-mats-preview">
                {nextPhase.unlocksMaterials.map((matId) => {
                  const mat = MATERIALS[matId];
                  return (
                    <span key={matId} className="mat-chip">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: mat.hex }}
                      />
                      {mat.name}
                      <span className="chip-val">
                        {formatMoney(mat.buyCost ?? 0)}
                      </span>
                    </span>
                  );
                })}
              </div>
            )}

            <ul className="phase-perks">
              {nextPhase.perks.map((perk) => (
                <li key={perk}>{perk}</li>
              ))}
            </ul>

            <button
              type="button"
              className="buy-btn"
              disabled={money < nextPhase.cost}
              onClick={onAdvancePhase}
            >
              <Lock size={13} /> Unlock Phase {nextPhase.phase} —{' '}
              {formatMoney(nextPhase.cost)}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> All World 1 phases unlocked!
          </div>
        )}
      </section>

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
            <div
              className="shop-brush-selector"
              role="group"
              aria-label="Select purchased brush"
            >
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
              disabled={brushPhaseLocked || money < nextBrush.cost}
              onClick={onBuyBrushUpgrade}
            >
              {brushPhaseLocked ? (
                <>
                  <Lock size={13} /> Requires Phase {nextBrush.requiredPhase} —{' '}
                  {formatMoney(nextBrush.cost)}
                </>
              ) : (
                `Upgrade Brush — ${formatMoney(nextBrush.cost)}`
              )}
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

          {purchasedWorkspaces.length > 1 && (
            <div
              className="shop-brush-selector"
              role="group"
              aria-label="Select purchased workspace size"
            >
              {purchasedWorkspaces.map((w) => (
                <button
                  key={w.level}
                  type="button"
                  aria-pressed={workspaceLevel === w.level}
                  className={`brush-pill ${
                    workspaceLevel === w.level ? 'active' : ''
                  }`}
                  onClick={() => {
                    if (w.level === workspaceLevel) {
                      setConfirmDownsizeLevel(null);
                    } else if (w.level < workspaceLevel) {
                      setConfirmDownsizeLevel(w.level);
                    } else {
                      setConfirmDownsizeLevel(null);
                      onSwitchWorkspaceSize(w.level);
                    }
                  }}
                  title={`${w.name} (${w.size}×${w.size})`}
                >
                  {w.size}
                </button>
              ))}
            </div>
          )}

          {confirmDownsizeLevel !== null && confirmDownsizeLevel < workspaceLevel && (
            <div className="downsize-warning-box" role="alert">
              <div className="downsize-warning-text">
                <AlertTriangle size={14} />
                <span>
                  Downsizing workspace sells all materials and hardware. Switch to{' '}
                  <strong>
                    {WORKSPACE_TIERS[confirmDownsizeLevel].size}×
                    {WORKSPACE_TIERS[confirmDownsizeLevel].size}
                  </strong>
                  ?
                </span>
              </div>
              <div className="downsize-actions">
                <button
                  type="button"
                  className="downsize-confirm-btn"
                  onClick={() => {
                    onSwitchWorkspaceSize(confirmDownsizeLevel);
                    setConfirmDownsizeLevel(null);
                  }}
                >
                  Confirm Downsize
                </button>
                <button
                  type="button"
                  className="downsize-cancel-btn"
                  onClick={() => setConfirmDownsizeLevel(null)}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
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
              disabled={workspacePhaseLocked || money < nextTier.cost}
              onClick={onBuyWorkspaceUpgrade}
            >
              {workspacePhaseLocked ? (
                <>
                  <Lock size={13} /> Requires Phase {nextTier.requiredPhase} —{' '}
                  {formatMoney(nextTier.cost)}
                </>
              ) : (
                `Expand Workspace — ${formatMoney(nextTier.cost)}`
              )}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> Maximum workspace size unlocked!
          </div>
        )}
      </section>
    </div>
  );
};
