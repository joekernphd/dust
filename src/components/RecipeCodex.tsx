import React from 'react';
import { FlaskConical, Sparkles } from 'lucide-react';
import { MATERIALS, MaterialId } from '../engine/materials';
import { REACTIONS } from '../engine/reactions';
import { formatMoney } from '../utils/format';

interface RecipeCodexProps {
  discoveredMaterials: Set<MaterialId>;
  unlockedMaterials: Set<MaterialId>;
}

const TIER_LABELS: Record<number, string> = {
  1: 'Tier 1 — Starter Reaction',
  2: 'Tier 2 — Thermal Synthesis',
  3: 'Tier 3 — Salt & Vertical Vapor',
  4: 'Tier 4 — Grand Synthesis',
};

export const RecipeCodex: React.FC<RecipeCodexProps> = ({
  discoveredMaterials,
  unlockedMaterials,
}) => {
  const tiers = [1, 2, 3, 4] as const;

  return (
    <div className="panel-scroll">
      <div className="codex-intro">
        <FlaskConical size={15} />
        <div>
          <strong>Intermediates</strong> sell for the exact sum of their inputs and free
          space. <strong>Keystones</strong> multiply that total for big profit.
        </div>
      </div>

      {tiers.map((tier) => {
        const tierReactions = REACTIONS.filter((r) => r.tier === tier);
        return (
          <section key={tier} className="panel-section">
            <div className="section-heading">
              <span>{TIER_LABELS[tier]}</span>
            </div>

            <div className="recipe-list">
              {tierReactions.map((rule) => {
                const matA = MATERIALS[rule.a];
                const matB = MATERIALS[rule.b];
                const prod = MATERIALS[rule.product];
                const discovered = discoveredMaterials.has(rule.product);

                const isAvailable =
                  (matA.category !== 'base' || unlockedMaterials.has(matA.id)) &&
                  (matB.category !== 'base' || unlockedMaterials.has(matB.id));

                return (
                  <div
                    key={rule.id}
                    className={`recipe-card ${
                      prod.category === 'keystone' ? 'keystone-card' : 'intermediate-card'
                    } ${discovered ? 'discovered' : ''} ${
                      !isAvailable && !discovered ? 'dimmed' : ''
                    }`}
                  >
                    <div className="recipe-equation">
                      <span className="mat-chip">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: matA.hex }}
                        />
                        {matA.name}
                        <span className="chip-val">{formatMoney(matA.costSum)}</span>
                      </span>
                      <span className="op">+</span>
                      <span className="mat-chip">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: matB.hex }}
                        />
                        {matB.name}
                        <span className="chip-val">{formatMoney(matB.costSum)}</span>
                      </span>
                      <span className="op">→</span>
                      <span className="mat-chip product-chip">
                        <span
                          className="swatch-dot"
                          style={{ backgroundColor: prod.hex }}
                        />
                        {prod.name}
                      </span>
                    </div>

                    <div className="recipe-footer">
                      <span
                        className={`role-tag ${
                          prod.category === 'keystone' ? 'keystone' : 'intermediate'
                        }`}
                      >
                        {prod.category === 'keystone' ? (
                          <>
                            <Sparkles size={11} /> Keystone ×{prod.multiplier}
                          </>
                        ) : (
                          'Intermediate (Sum)'
                        )}
                      </span>
                      <span className="recipe-value">
                        Sells: <strong>{formatMoney(prod.sellValue)}</strong>
                      </span>
                    </div>

                    <div className="recipe-tip">{rule.tip}</div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};
