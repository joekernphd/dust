import React from 'react';
import { FlaskConical, Lock, Pin, Sparkles } from 'lucide-react';
import { MATERIALS } from '../engine/materials';
import { REACTIONS, ReactionDef } from '../engine/reactions';
import { formatMoney } from '../utils/format';

interface RecipeCodexProps {
  discoveredRecipes: Set<string>;
  pinnedRecipes: Set<string>;
  onTogglePinRecipe: (recipeId: string) => void;
}

const TIER_LABELS: Record<number, string> = {
  1: 'Phase 1 — Starter Reaction',
  2: 'Phase 2 — Thermal Synthesis',
  3: 'Phase 3 — Salt & Vertical Vapor',
  4: 'Phase 4 — Grand Synthesis',
};

const RecipeCard: React.FC<{
  rule: ReactionDef;
  isPinned: boolean;
  onTogglePin: (id: string) => void;
}> = ({ rule, isPinned, onTogglePin }) => {
  const matA = MATERIALS[rule.a];
  const matB = MATERIALS[rule.b];
  const prod = MATERIALS[rule.product];

  return (
    <div
      className={`recipe-card discovered ${
        prod.category === 'keystone' ? 'keystone-card' : 'intermediate-card'
      } ${isPinned ? 'pinned-card' : ''}`}
    >
      <div className="recipe-top-row">
        <div className="recipe-equation">
          <span className="mat-chip">
            <span className="swatch-dot" style={{ backgroundColor: matA.hex }} />
            {matA.name}
            <span className="chip-val">{formatMoney(matA.costSum)}</span>
          </span>
          <span className="op">+</span>
          <span className="mat-chip">
            <span className="swatch-dot" style={{ backgroundColor: matB.hex }} />
            {matB.name}
            <span className="chip-val">{formatMoney(matB.costSum)}</span>
          </span>
          <span className="op">→</span>
          <span className="mat-chip product-chip">
            <span className="swatch-dot" style={{ backgroundColor: prod.hex }} />
            {prod.name}
          </span>
        </div>

        <button
          type="button"
          className={`pin-btn ${isPinned ? 'active' : ''}`}
          aria-pressed={isPinned}
          aria-label={isPinned ? `Unpin ${prod.name} recipe` : `Pin ${prod.name} recipe`}
          title={isPinned ? 'Unpin recipe' : 'Pin recipe for quick view'}
          onClick={() => onTogglePin(rule.id)}
        >
          <Pin size={13} />
        </button>
      </div>

      <div className="recipe-footer">
        <span
          className={`role-tag ${
            rule.transformOnly
              ? 'intermediate'
              : prod.category === 'keystone'
                ? 'keystone'
                : 'intermediate'
          }`}
        >
          {rule.transformOnly ? (
            'Cascade (Preserves Value)'
          ) : prod.category === 'keystone' ? (
            <>
              <Sparkles size={11} /> Keystone ×{prod.multiplier}
            </>
          ) : (
            'Intermediate (Sum)'
          )}
        </span>
        <span className="recipe-value">
          {rule.transformOnly ? (
            <>
              Melts to: <strong>{prod.name}</strong>
            </>
          ) : (
            <>
              Sells: <strong>{formatMoney(prod.sellValue)}</strong>
            </>
          )}
        </span>
      </div>

      <div className="recipe-tip">{rule.tip}</div>
    </div>
  );
};

const LockedRecipeCard: React.FC<{ rule: ReactionDef }> = ({ rule }) => {
  const prod = MATERIALS[rule.product];

  return (
    <div
      className={`recipe-card locked-recipe-card ${
        prod.category === 'keystone' ? 'keystone-card' : 'intermediate-card'
      }`}
    >
      <div className="recipe-top-row">
        <div className="recipe-equation">
          <span className="mat-chip unknown-chip">?</span>
          <span className="op">+</span>
          <span className="mat-chip unknown-chip">?</span>
          <span className="op">→</span>
          <span className="mat-chip product-chip unknown-chip">
            <Lock size={11} />
            Undiscovered
          </span>
        </div>
      </div>

      <div className="recipe-footer">
        <span
          className={`role-tag ${
            rule.transformOnly
              ? 'intermediate'
              : prod.category === 'keystone'
                ? 'keystone'
                : 'intermediate'
          }`}
        >
          {rule.transformOnly ? (
            'Cascade (Preserves Value)'
          ) : prod.category === 'keystone' ? (
            <>
              <Sparkles size={11} /> Keystone ×{prod.multiplier}
            </>
          ) : (
            'Intermediate (Sum)'
          )}
        </span>
        <span className="recipe-value locked-val">???</span>
      </div>

      <div className="recipe-tip">Experiment with materials to reveal this recipe.</div>
    </div>
  );
};

export const RecipeCodex: React.FC<RecipeCodexProps> = ({
  discoveredRecipes,
  pinnedRecipes,
  onTogglePinRecipe,
}) => {
  const tiers = [1, 2, 3, 4] as const;
  const discoveredReactions = REACTIONS.filter((r) =>
    discoveredRecipes.has(r.id)
  );
  const pinnedList = discoveredReactions.filter((r) => pinnedRecipes.has(r.id));

  return (
    <div className="panel-scroll">
      <div className="codex-intro">
        <FlaskConical size={15} />
        <div>
          <strong>Intermediates</strong> sell for the exact sum of their inputs and free
          space. <strong>Keystones</strong> multiply that total for big profit.
          <div style={{ marginTop: 4 }}>
            Discovered: <strong>{discoveredReactions.length}</strong> / {REACTIONS.length}
            {' · '}Tap <Pin size={11} style={{ verticalAlign: 'middle' }} /> to pin a
            recipe above the palette.
          </div>
        </div>
      </div>

      {pinnedList.length > 0 && (
        <section className="panel-section">
          <div className="section-heading">
            <Pin size={13} />
            <span>Pinned ({pinnedList.length})</span>
          </div>
          <div className="recipe-list">
            {pinnedList.map((rule) => (
              <RecipeCard
                key={`pinned-${rule.id}`}
                rule={rule}
                isPinned={true}
                onTogglePin={onTogglePinRecipe}
              />
            ))}
          </div>
        </section>
      )}

      {tiers.map((tier) => {
        const tierReactions = REACTIONS.filter((r) => r.tier === tier);
        if (tierReactions.length === 0) return null;

        return (
          <section key={tier} className="panel-section">
            <div className="section-heading">
              <span>{TIER_LABELS[tier]}</span>
            </div>

            <div className="recipe-list">
              {tierReactions.map((rule) =>
                discoveredRecipes.has(rule.id) ? (
                  <RecipeCard
                    key={rule.id}
                    rule={rule}
                    isPinned={pinnedRecipes.has(rule.id)}
                    onTogglePin={onTogglePinRecipe}
                  />
                ) : (
                  <LockedRecipeCard key={rule.id} rule={rule} />
                )
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
