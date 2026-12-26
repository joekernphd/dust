import React from 'react';
import { AlertTriangle, Layers, RotateCcw, Sparkles } from 'lucide-react';
import { ALL_NON_EMPTY_MATERIALS } from '../engine/materials';
import { WorkspaceSummary } from '../engine/simulation';
import { formatCount, formatMoney } from '../utils/format';

interface WorkspaceContentsProps {
  summary: WorkspaceSummary;
  lifetimeEarned: number;
  totalSoldParticles: number;
  discoveredCount: number;
  totalMaterials: number;
  onResetGame: () => void;
}

export const WorkspaceContents: React.FC<WorkspaceContentsProps> = ({
  summary,
  lifetimeEarned,
  totalSoldParticles,
  discoveredCount,
  totalMaterials,
  onResetGame,
}) => {
  const rows = ALL_NON_EMPTY_MATERIALS.map((mat) => {
    const count = summary.counts[mat.id] ?? 0;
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
            Workspace is empty. Pour some free <strong>Dust</strong> to get started!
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
                      {formatCount(count)} × {formatMoney(mat.sellValue)}
                    </div>
                  </div>
                </div>
                <div className="content-val">{formatMoney(value)}</div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel-section stats-grid">
        <div className="stat-box">
          <span className="stat-label">Lifetime Earned</span>
          <span className="stat-value">{formatMoney(lifetimeEarned)}</span>
        </div>
        <div className="stat-box">
          <span className="stat-label">Particles Sold</span>
          <span className="stat-value">{formatCount(totalSoldParticles)}</span>
        </div>
        <div className="stat-box">
          <span className="stat-label">Discovered</span>
          <span className="stat-value">
            {discoveredCount} / {totalMaterials}
          </span>
        </div>
      </section>

      <section className="panel-section danger-zone">
        <div className="section-heading danger-heading">
          <AlertTriangle size={14} />
          <span>Danger Zone</span>
        </div>
        <button type="button" className="danger-btn" onClick={onResetGame}>
          <RotateCcw size={14} />
          <span>Reset All Progress</span>
        </button>
      </section>
    </div>
  );
};
