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
import { WorldDef, WorldId } from '../engine/worlds';
import { getWorldDef } from '../engine/worldRegistry';
import { formatEta, formatMoney } from '../utils/format';

interface ShopPanelProps {
  world: WorldDef;
  money: number;
  netPerSec: number;
  phase: number;
  workspaceLevel: number;
  maxWorkspaceLevel: number;
  brushLevel: number;
  brushRadius: number;
  unlockedWorlds: WorldId[];
  onAdvancePhase: () => void;
  onBuyWorkspaceUpgrade: () => void;
  onSwitchWorkspaceSize: (targetLevel: number) => void;
  onBuyBrushUpgrade: () => void;
  onSelectBrushRadius: (r: number) => void;
  onUnlockPortal: (targetWorldId: WorldId) => void;
  onSwitchWorld: (worldId: WorldId) => void;
}

export const ShopPanel: React.FC<ShopPanelProps> = ({
  world,
  money,
  netPerSec,
  phase,
  workspaceLevel,
  maxWorkspaceLevel,
  brushLevel,
  brushRadius,
  unlockedWorlds,
  onAdvancePhase,
  onBuyWorkspaceUpgrade,
  onSwitchWorkspaceSize,
  onBuyBrushUpgrade,
  onSelectBrushRadius,
  onUnlockPortal,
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

  const portal = world.portalTo ?? null;
  const portalTargetUnlocked =
    portal !== null && unlockedWorlds.includes(portal.targetWorldId);
  const allUpgradesPurchased =
    nextPhase === null && nextBrush === null && nextTier === null;
  const showPortal =
    portal !== null && (portalTargetUnlocked || allUpgradesPurchased);
  const portalTargetWorld = portal ? getWorldDef(portal.targetWorldId) : null;

  const progressStyle = (cost: number): React.CSSProperties => {
    const pct = cost > 0 ? Math.max(0, Math.min(100, (money / cost) * 100)) : 100;
    return { '--buy-progress': `${pct.toFixed(2)}%` } as React.CSSProperties;
  };

  const renderEta = (cost: number) => {
    const eta = formatEta(cost - money, netPerSec);
    return eta ? <span className="btn-eta">({eta})</span> : null;
  };

  return (
    <div className="panel-scroll">
      {showPortal && portal && portalTargetWorld && (
        <section className="panel-section">
          <div className="section-heading portal-heading">
            {portalTargetUnlocked ? <Sparkles size={15} /> : <Lock size={15} />}
            <span>{portalTargetUnlocked ? `${portal.badge} Portal` : '???'}</span>
          </div>
          <div className="upgrade-card portal-card">
            <div className="upgrade-header">
              <div>
                <div className="upgrade-title">
                  {portalTargetUnlocked ? (
                    <>
                      {portal.title}
                      <span className="tier-pill accent">{portal.badge}</span>
                    </>
                  ) : (
                    '???'
                  )}
                </div>
              </div>
              {portalTargetUnlocked && <span className="owned-badge">Open</span>}
            </div>
            {portalTargetUnlocked ? (
              <button
                type="button"
                className="buy-btn portal-btn"
                onClick={() => onSwitchWorld(portal.targetWorldId)}
              >
                <span>Enter {portalTargetWorld.name}</span>
                <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                className="buy-btn portal-btn progress-btn"
                style={progressStyle(portal.cost)}
                disabled={money < portal.cost}
                onClick={() => onUnlockPortal(portal.targetWorldId)}
              >
                <Lock size={13} />
                <span>??? — {formatMoney(portal.cost, cur)}</span>
                {renderEta(portal.cost)}
              </button>
            )}
          </div>
        </section>
      )}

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
              className="buy-btn progress-btn"
              style={progressStyle(nextPhase.cost)}
              disabled={money < nextPhase.cost}
              onClick={onAdvancePhase}
            >
              <Lock size={13} /> Unlock Phase {nextPhase.phase} —{' '}
              {formatMoney(nextPhase.cost, cur)} {renderEta(nextPhase.cost)}
            </button>
          </div>
        ) : (
          <div className="maxed-note">
            <Check size={14} /> All {world.shortName} phases unlocked!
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
              className="buy-btn progress-btn"
              style={progressStyle(nextBrush.cost)}
              disabled={brushPhaseLocked || money < nextBrush.cost}
              onClick={onBuyBrushUpgrade}
            >
              {brushPhaseLocked ? (
                <>
                  <Lock size={13} /> Requires Phase {nextBrush.requiredPhase} —{' '}
                  {formatMoney(nextBrush.cost, cur)} {renderEta(nextBrush.cost)}
                </>
              ) : (
                <>
                  Upgrade Brush — {formatMoney(nextBrush.cost, cur)}{' '}
                  {renderEta(nextBrush.cost)}
                </>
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
              className="buy-btn progress-btn"
              style={progressStyle(nextTier.cost)}
              disabled={workspacePhaseLocked || money < nextTier.cost}
              onClick={onBuyWorkspaceUpgrade}
            >
              {workspacePhaseLocked ? (
                <>
                  <Lock size={13} /> Requires Phase {nextTier.requiredPhase} —{' '}
                  {formatMoney(nextTier.cost, cur)} {renderEta(nextTier.cost)}
                </>
              ) : (
                <>
                  Expand Workspace — {formatMoney(nextTier.cost, cur)}{' '}
                  {renderEta(nextTier.cost)}
                </>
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
