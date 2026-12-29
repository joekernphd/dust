import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  Download,
  Layers,
  Pencil,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BlueprintLoadCheck,
  ReactorBlueprint,
} from '../engine/blueprints';
import { MaterialId } from '../engine/materials';
import { WorkspaceSummary } from '../engine/simulation';
import { WorldDef } from '../engine/worlds';
import { formatCount, formatMoney } from '../utils/format';

interface WorkspaceContentsProps {
  world: WorldDef;
  summary: WorkspaceSummary;
  lifetimeEarned: number;
  totalSoldParticles: number;
  discoveredCount: number;
  totalMaterials: number;
  blueprints: Array<ReactorBlueprint | null>;
  getBlueprintLoadCheck: (bp: ReactorBlueprint) => BlueprintLoadCheck;
  onSaveBlueprint: (slotIndex: number) => void;
  onLoadBlueprint: (slotIndex: number) => void;
  onRenameBlueprint: (slotIndex: number, name: string) => void;
  onDeleteBlueprint: (slotIndex: number) => void;
  onResetGame: () => void;
  onDevCheat: () => void;
}

export const WorkspaceContents: React.FC<WorkspaceContentsProps> = ({
  world,
  summary,
  lifetimeEarned,
  totalSoldParticles,
  discoveredCount,
  totalMaterials,
  blueprints,
  getBlueprintLoadCheck,
  onSaveBlueprint,
  onLoadBlueprint,
  onRenameBlueprint,
  onDeleteBlueprint,
  onResetGame,
  onDevCheat,
}) => {
  const cheatRef = useRef<{ expect: 'lifetime' | 'discovered'; pairs: number }>({
    expect: 'lifetime',
    pairs: 0,
  });
  const [confirmAction, setConfirmAction] = useState<{
    slot: number;
    type: 'load' | 'overwrite' | 'delete';
  } | null>(null);
  const [resetTaps, setResetTaps] = useState<number>(0);
  const [editingSlot, setEditingSlot] = useState<number | null>(null);
  const [draftName, setDraftName] = useState<string>('');

  const handleStatClick = (stat: 'lifetime' | 'sold' | 'discovered') => {
    const state = cheatRef.current;
    if (stat === 'lifetime') {
      if (state.expect === 'lifetime') {
        state.expect = 'discovered';
      } else {
        cheatRef.current = { expect: 'discovered', pairs: 0 };
      }
      return;
    }
    if (stat === 'discovered') {
      if (state.expect === 'discovered') {
        state.pairs += 1;
        state.expect = 'lifetime';
      } else {
        cheatRef.current = { expect: 'lifetime', pairs: 0 };
      }
      return;
    }
    const triggered = state.expect === 'lifetime' && state.pairs >= 5;
    cheatRef.current = { expect: 'lifetime', pairs: 0 };
    if (triggered) {
      onDevCheat();
    }
  };

  const cur = world.currencySymbol;
  const starterName = world.materials[world.starterMaterialId]?.name ?? 'Dust';
  const rows = world.allNonEmptyMaterials
    .map((mat) => {
      const count = summary.counts[mat.id as MaterialId] ?? 0;
      return {
        mat,
        count,
        value: count * mat.sellValue,
      };
    })
    .filter((r) => r.count > 0)
    .sort((a, b) => b.value - a.value);

  const fillPct =
    summary.capacity > 0 ? (summary.totalParticles / summary.capacity) * 100 : 0;

  const dividerId = world.blueprintDividerMaterialId;
  const dividerName =
    dividerId !== null ? world.materials[dividerId]?.name ?? null : null;
  const wallTerm = world.supportsStoneWalls
    ? world.supportsMagicWalls
      ? 'Walls & Magic Walls'
      : 'Walls'
    : 'Magic Walls';
  const dividerCount =
    dividerId !== null ? (summary.counts[dividerId as MaterialId] ?? 0) : 0;
  const hasSavableLayout =
    summary.wallCount > 0 ||
    summary.drainCount > 0 ||
    summary.spoutCount > 0 ||
    dividerCount > 0;
  const hasAnythingInSpace =
    summary.totalParticles > 0 ||
    summary.wallCount > 0 ||
    summary.drainCount > 0 ||
    summary.spoutCount > 0;

  const commitRename = (slotIndex: number) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameBlueprint(slotIndex, trimmed);
    }
    setEditingSlot(null);
  };

  return (
    <div className="panel-scroll">
      <section className="panel-section">
        <div className="section-heading">
          <Layers size={15} />
          <span>In Workspace ({fillPct.toFixed(1)}% full)</span>
        </div>

        <div className="fill-bar-track">
          <div
            className="fill-bar-fill"
            style={{ width: `${Math.min(100, fillPct)}%` }}
          />
        </div>

        {rows.length === 0 ? (
          <div className="empty-state">
            Workspace is empty. Pour some free <strong>{starterName}</strong> to get started!
          </div>
        ) : (
          <div className="contents-list">
            {rows.map(({ mat, count, value }) => (
              <div key={mat.id} className="content-row">
                <div className="content-left">
                  <span
                    className="swatch-dot"
                    style={{ backgroundColor: mat.hex }}
                  />
                  <div>
                    <div className="content-name">
                      {mat.name}
                      {mat.category === 'keystone' && (
                        <span className="mini-mult">
                          <Sparkles size={10} />×{mat.multiplier}
                        </span>
                      )}
                      {mat.category === 'intermediate' && (
                        <span className="mini-inter">Int</span>
                      )}
                    </div>
                    <div className="content-sub">
                      {formatCount(count)} × {formatMoney(mat.sellValue, cur)}
                    </div>
                  </div>
                </div>
                <div className="content-val">{formatMoney(value, cur)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section stats-grid">
        <div className="stat-box" onClick={() => handleStatClick('lifetime')}>
          <span className="stat-label">Lifetime Earned</span>
          <span className="stat-value">{formatMoney(lifetimeEarned, cur)}</span>
        </div>
        <div className="stat-box" onClick={() => handleStatClick('sold')}>
          <span className="stat-label">Particles Sold</span>
          <span className="stat-value">{formatCount(totalSoldParticles)}</span>
        </div>
        <div className="stat-box" onClick={() => handleStatClick('discovered')}>
          <span className="stat-label">Discovered</span>
          <span className="stat-value">
            {discoveredCount} / {totalMaterials}
          </span>
        </div>
      </section>

      {/* Layout Blueprints */}
      <section className="panel-section">
        <div className="section-heading">
          <Bookmark size={14} />
          <span>Layout Blueprints</span>
        </div>
        <p className="section-hint">
          Saves placed {wallTerm}, Drains
          {dividerName ? `, Spouts & ${dividerName} dividers` : ' & Spouts'}. Loading
          sells current materials and refunds existing hardware before building the saved
          layout.
        </p>

        <div className="bp-list">
          {blueprints.map((bp, slotIndex) => {
            if (!bp) {
              return (
                <div key={slotIndex} className="upgrade-card bp-card empty">
                  <div className="upgrade-header">
                    <div>
                      <div className="upgrade-title">Slot {slotIndex + 1}</div>
                      <div className="upgrade-desc">Empty blueprint slot</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="buy-btn"
                    disabled={!hasSavableLayout}
                    onClick={() => onSaveBlueprint(slotIndex)}
                    title={
                      hasSavableLayout
                        ? `Save current ${wallTerm}, Drains${
                            dividerName ? `, Spouts & ${dividerName} dividers` : ' & Spouts'
                          }`
                        : `Place ${wallTerm}, Drains, Spouts${
                            dividerName ? `, or ${dividerName}` : ''
                          } first`
                    }
                  >
                    <Save size={13} /> Save Current Layout
                  </button>
                </div>
              );
            }

            const check = getBlueprintLoadCheck(bp);
            const parts = [
              bp.drains.length > 0 && `${bp.drains.length}D`,
              bp.spouts.length > 0 && `${bp.spouts.length}S`,
              bp.wallCount > 0 && `${bp.wallCount}W`,
              bp.iceCount > 0 && `${bp.iceCount} Ice`,
            ]
              .filter(Boolean)
              .join(' · ');

            const isEditing = editingSlot === slotIndex;
            const activeConfirm =
              confirmAction?.slot === slotIndex ? confirmAction.type : null;

            return (
              <div key={slotIndex} className="upgrade-card bp-card">
                <div className="upgrade-header">
                  <div className="bp-title-wrap">
                    {isEditing ? (
                      <div className="bp-rename-row">
                        <input
                          type="text"
                          className="bp-name-input"
                          value={draftName}
                          maxLength={28}
                          autoFocus
                          onChange={(e) => setDraftName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename(slotIndex);
                            if (e.key === 'Escape') setEditingSlot(null);
                          }}
                        />
                        <button
                          type="button"
                          className="bp-icon-btn"
                          aria-label="Save name"
                          onClick={() => commitRename(slotIndex)}
                        >
                          <Check size={13} />
                        </button>
                        <button
                          type="button"
                          className="bp-icon-btn"
                          aria-label="Cancel rename"
                          onClick={() => setEditingSlot(null)}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ) : (
                      <div className="upgrade-title">
                        <span>{bp.name}</span>
                        <span className="tier-pill">
                          {bp.size}×{bp.size}
                        </span>
                        <button
                          type="button"
                          className="bp-icon-btn subtle"
                          aria-label={`Rename ${bp.name}`}
                          title="Rename blueprint"
                          onClick={() => {
                            setEditingSlot(slotIndex);
                            setDraftName(bp.name);
                          }}
                        >
                          <Pencil size={11} />
                        </button>
                      </div>
                    )}
                    <div className="upgrade-desc">
                      {parts || 'Empty'} · Cost {formatMoney(bp.totalCost, cur)}
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`bp-icon-btn danger ${
                      activeConfirm === 'delete' ? 'armed' : ''
                    }`}
                    aria-label={`Delete ${bp.name}`}
                    title="Delete blueprint (2 taps)"
                    onClick={() => {
                      if (activeConfirm === 'delete') {
                        setConfirmAction(null);
                        onDeleteBlueprint(slotIndex);
                      } else {
                        setConfirmAction({ slot: slotIndex, type: 'delete' });
                      }
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>

                {!check.ok && (
                  <div className="bp-blocked-note">
                    {check.shortfall !== undefined
                      ? `Need ${formatMoney(check.shortfall, cur)} more to build`
                      : check.reason}
                  </div>
                )}

                {activeConfirm === 'load' ? (
                  <div className="downsize-warning-box" role="alert">
                    <div className="downsize-warning-text">
                      <AlertTriangle size={14} />
                      <span>
                        Loading sells all current materials and replaces existing
                        hardware with <strong>{bp.name}</strong>.
                      </span>
                    </div>
                    <div className="downsize-actions">
                      <button
                        type="button"
                        className="downsize-confirm-btn"
                        onClick={() => {
                          setConfirmAction(null);
                          onLoadBlueprint(slotIndex);
                        }}
                      >
                        Confirm Load
                      </button>
                      <button
                        type="button"
                        className="downsize-cancel-btn"
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : activeConfirm === 'overwrite' ? (
                  <div className="downsize-warning-box" role="alert">
                    <div className="downsize-warning-text">
                      <AlertTriangle size={14} />
                      <span>
                        Overwrite <strong>{bp.name}</strong> with your current layout?
                      </span>
                    </div>
                    <div className="downsize-actions">
                      <button
                        type="button"
                        className="downsize-confirm-btn"
                        onClick={() => {
                          setConfirmAction(null);
                          onSaveBlueprint(slotIndex);
                        }}
                      >
                        Confirm Overwrite
                      </button>
                      <button
                        type="button"
                        className="downsize-cancel-btn"
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : activeConfirm === 'delete' ? (
                  <div className="downsize-warning-box danger" role="alert">
                    <div className="downsize-warning-text">
                      <AlertTriangle size={14} />
                      <span>
                        Delete blueprint <strong>{bp.name}</strong>?
                      </span>
                    </div>
                    <div className="downsize-actions">
                      <button
                        type="button"
                        className="downsize-confirm-btn danger"
                        onClick={() => {
                          setConfirmAction(null);
                          onDeleteBlueprint(slotIndex);
                        }}
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        className="downsize-cancel-btn"
                        onClick={() => setConfirmAction(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bp-actions">
                    <button
                      type="button"
                      className="buy-btn"
                      disabled={!check.ok}
                      onClick={() => {
                        if (hasAnythingInSpace) {
                          setConfirmAction({ slot: slotIndex, type: 'load' });
                        } else {
                          onLoadBlueprint(slotIndex);
                        }
                      }}
                    >
                      <Download size={13} /> Load
                    </button>
                    <button
                      type="button"
                      className="bp-secondary-btn"
                      disabled={!hasSavableLayout}
                      onClick={() =>
                        setConfirmAction({ slot: slotIndex, type: 'overwrite' })
                      }
                      title="Overwrite this slot with your current layout (2 taps)"
                    >
                      <Save size={13} /> Overwrite
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel-section danger-zone">
        <div className="section-heading danger-heading">
          <AlertTriangle size={14} />
          <span>Danger Zone</span>
        </div>
        <button
          type="button"
          className={`danger-btn ${resetTaps > 0 ? 'armed' : ''}`}
          onClick={() => {
            if (resetTaps < 2) {
              setResetTaps((t) => t + 1);
            } else {
              setResetTaps(0);
              onResetGame();
            }
          }}
        >
          <RotateCcw size={14} />
          <span>
            {resetTaps === 0
              ? 'Reset All Progress'
              : resetTaps === 1
                ? 'Are you sure? (Tap 2 more times)'
                : 'Final warning! (Tap 1 more time)'}
          </span>
        </button>
        {resetTaps > 0 && (
          <button
            type="button"
            className="downsize-cancel-btn"
            onClick={() => setResetTaps(0)}
          >
            Cancel Reset
          </button>
        )}
      </section>
    </div>
  );
};
