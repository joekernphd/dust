import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Expand,
  Layers,
  Lock,
  Paintbrush,
  Sparkles,
} from 'lucide-react';
import { WORLD_2_PORTAL_COST, WorldDef, WorldId } from '../engine/worlds';
import { formatMoney } from '../utils/format';

interface ShopPanelProps {
  world: WorldDef;
  money: number;
  phase: number;
  workspaceLevel: number;
  maxWorkspaceLevel: number;
  brushLevel: number;
  brushRadius: number;
  world2Unlocked: boolean;
  onAdvancePhase: () => void;
  onBuyWorkspaceUpgrade: () => void;
  onSwitchWorkspaceSize: (targetLevel: number) => void;
  onBuyBrushUpgrade: () => void;
  onSelectBrushRadius: (r: number) => void;
  onUnlockWorld2: () => void;
  onSwitchWorld: (worldId: WorldId) => void;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  world,
  money,
  phase,
  workspaceLevel,
  maxWorkspaceLevel,
  brushLevel,
  brushRadius,
  world2Unlocked,
  onAdvancePhase,
  onBuyWorkspaceUpgrade,
  onSwitchWorkspaceSize,
  onBuyBrushUpgrade,
  onSelectBrushRadius,
  onUnlockWorld2,
  onSwitchWorld,
}) => {
  const [confirmDownsizeLevel, setConfirmDownsizeLevel] = useState<number | null>(
    null
  );

  useEffect(() => {
    setConfirmDownsizeLevel(null);
  }, [workspaceLevel, world.id]);

  const cur = world.currencySymbol;
  const currentPhase = world.phases[phase];
  const nextPhase = world.phases[phase + 1] ?? null;

  const currentTier = world.workspaceTiers[workspaceLevel];
  const purchasedWorkspaces = world.workspaceTiers.filter(
    (w) => w.level <= maxWorkspaceLevel
  );
  const nextTier = world.workspaceTiers[maxWorkspaceLevel + 1] ?? null;
  const workspacePhaseLocked =
    nextTier !== null && nextTier.requiredPhase > phase;

  const selectedBrush =
    world.brushTiers.find((b) => b.radius === brushRadius) ??
    world.brushTiers[brushLevel];
  const purchasedBrushes = world.brushTiers.filter((b) => b.level <= brushLevel);
  const nextBrush = world.brushTiers[brushLevel + 1] ?? null;
  const brushPhaseLocked =
    nextBrush !== null && nextBrush.requiredPhase > phase;

  const showWorld2Portal =
    world.id === 'world1' && (phase >= 3 || world2Unlocked);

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
              <div className="upgrade-desc">{currentPhase.perks[0]}</div>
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
                  const mat = world.materials[matId];
                  if (!mat) return null;
                  return (
                    <span key={matId} className="mat-chip">
                      <span
                        className="swatch-dot"
                        style={{ backgroundColor: mat.hex }}
                      />
                      {mat.name}
                      <span className="chip-val">
                        {formatMoney(mat.buyCost ?? 0, cur)}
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
              {formatMoney(nextPhase.cost, cur)}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> All {world.shortName} phases unlocked!
          </div>
        )}
      </section>

      {showWorld2Portal && (
        <section className="panel-section">
          <div className="section-heading portal-heading">
            <Sparkles size={15} />
            <span>World 2 Portal</span>
          </div>
          <div className="upgrade-card portal-card">
            <div className="upgrade-header">
              <div>
                <div className="upgrade-title">
                  Arcane Spire
                  <span className="tier-pill accent">World 2</span>
                </div>
                <div className="upgrade-desc">
                  Fantasy &amp; Magic realm with Kinetic Drop-Charging, Bidirectional
                  Leylines, Catalytic Rune Auras, and 3-Color Timed Magic Walls.
                </div>
              </div>
              {world2Unlocked && <span className="owned-badge">Open</span>}
            </div>
            {world2Unlocked ? (
              <button
                type="button"
                className="buy-btn portal-btn"
                onClick={() => onSwitchWorld('world2')}
              >
                <span>Enter World 2 — Arcane Spire</span>
                <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="buy-btn portal-btn"
                disabled={phase < 4 || money < WORLD_2_PORTAL_COST}
                onClick={onUnlockWorld2}
              >
                <Sparkles size={13} />
                {phase < 4
                  ? `Requires Phase 4 — ${formatMoney(WORLD_2_PORTAL_COST, cur)}`
                  : `Open World 2 Portal — ${formatMoney(WORLD_2_PORTAL_COST, cur)}`}
              </button>
            )}
          </div>
        </section>
      )}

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
                  {formatMoney(nextBrush.cost, cur)}
                </>
              ) : (
                `Upgrade Brush — ${formatMoney(nextBrush.cost, cur)}`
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
                    {world.workspaceTiers[confirmDownsizeLevel].size}×
                    {world.workspaceTiers[confirmDownsizeLevel].size}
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
                  {formatMoney(nextTier.cost, cur)}
                </>
              ) : (
                `Expand Workspace — ${formatMoney(nextTier.cost, cur)}`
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
