import React from 'react';
import { ArrowDown, FlaskConical, Lock, Pin, Sparkles } from 'lucide-react';
import { WorldDef, WorldReactionDef } from '../engine/worlds';
import { formatMoney } from '../utils/format';

interface RecipeCodexProps {
  world: WorldDef;
  discoveredRecipes: Set<string>;
  pinnedRecipes: Set<string>;
  onTogglePinRecipe: (recipeId: string) => void;
}

const RecipeCard: React.FC<{
  world: WorldDef;
  rule: WorldReactionDef;
  isPinned: boolean;
  onTogglePin: (id: string) => void;
}> = ({ world, rule, isPinned, onTogglePin }) => {
  const matA = world.materials[rule.a];
  const matB = world.materials[rule.b];
  const prod = world.materials[rule.product];
  const cur = world.currencySymbol;
  const isDropCharge = rule.kind === 'drop-charge';
  const isAura = rule.kind === 'aura';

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
            <span className="chip-val">{formatMoney(matA.costSum, cur)}</span>
          </span>
          {isDropCharge ? (
            <span className="mechanic-inline-badge">
              <ArrowDown size={10} />
              {rule.mechanicBadge ?? 'Drop'}
            </span>
          ) : (
            <>
              <span className="op">{isAura ? 'near' : '+'}</span>
              <span className="mat-chip">
                <span className="swatch-dot" style={{ backgroundColor: matB.hex }} />
                {matB.name}
                {!isAura && (
                  <span className="chip-val">{formatMoney(matB.costSum, cur)}</span>
                )}
              </span>
            </>
          )}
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
            rule.transformOnly || isDropCharge || isAura
              ? 'intermediate'
              : prod.category === 'keystone'
                ? 'keystone'
                : 'intermediate'
          }`}
        >
          {rule.transformOnly ? (
            'Cascade (Preserves Value)'
          ) : isDropCharge ? (
            'Drop-Charge (Kinetic)'
          ) : isAura ? (
            'Catalytic Aura (Preserves Rune)'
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
              Sells: <strong>{formatMoney(prod.sellValue, cur)}</strong>
            </>
          )}
        </span>
      </div>

      <div className="recipe-tip">{rule.tip}</div>
    </div>
  );
};

const LockedRecipeCard: React.FC<{ world: WorldDef; rule: WorldReactionDef }> = ({
  world,
  rule,
}) => {
  const prod = world.materials[rule.product];
  const isDropCharge = rule.kind === 'drop-charge';
  const isAura = rule.kind === 'aura';

  return (
    <div
      className={`recipe-card locked-recipe-card ${
        prod.category === 'keystone' ? 'keystone-card' : 'intermediate-card'
      }`}
    >
      <div className="recipe-top-row">
        <div className="recipe-equation">
          <span className="mat-chip unknown-chip">?</span>
          {isDropCharge ? (
            <span className="mechanic-inline-badge">
              <ArrowDown size={10} />
              Drop
            </span>
          ) : (
            <>
              <span className="op">{isAura ? 'near' : '+'}</span>
              <span className="mat-chip unknown-chip">?</span>
            </>
          )}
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
            rule.transformOnly || isDropCharge || isAura
              ? 'intermediate'
              : prod.category === 'keystone'
                ? 'keystone'
                : 'intermediate'
          }`}
        >
          {rule.transformOnly ? (
            'Cascade (Preserves Value)'
          ) : isDropCharge ? (
            'Drop-Charge (Kinetic)'
          ) : isAura ? (
            'Catalytic Aura'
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

      <div className="recipe-tip">
        {isDropCharge
          ? 'Try dropping heavy magical ore from high up through open air.'
          : isAura
            ? 'Try flowing liquid near a solid rune crystal.'
            : 'Experiment with materials to reveal this recipe.'}
      </div>
    </div>
  );
};

export const RecipeCodex: React.FC<RecipeCodexProps> = ({
  world,
  discoveredRecipes,
  pinnedRecipes,
  onTogglePinRecipe,
}) => {
  const tiers = [1, 2, 3, 4] as const;
  const discoveredReactions = world.reactions.filter((r) =>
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
            Discovered: <strong>{discoveredReactions.length}</strong> /{' '}
            {world.reactions.length}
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
                world={world}
                rule={rule}
                isPinned={true}
                onTogglePin={onTogglePinRecipe}
              />
            ))}
          </div>
        </section>
      )}

      {tiers.map((tier) => {
        const tierReactions = world.reactions.filter((r) => r.tier === tier);
        if (tierReactions.length === 0) return null;

        return (
          <section key={tier} className="panel-section">
            <div className="section-heading">
              <span>{world.tierLabels[tier] ?? `Phase ${tier}`}</span>
            </div>

            <div className="recipe-list">
              {tierReactions.map((rule) =>
                discoveredRecipes.has(rule.id) ? (
                  <RecipeCard
                    key={rule.id}
                    world={world}
                    rule={rule}
                    isPinned={pinnedRecipes.has(rule.id)}
                    onTogglePin={onTogglePinRecipe}
                  />
                ) : (
                  <LockedRecipeCard key={rule.id} world={world} rule={rule} />
                )
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
