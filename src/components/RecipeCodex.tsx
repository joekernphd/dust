import React from 'react';
import {
  ArrowDown,
  FlaskConical,
  Lock,
  Moon,
  Pin,
  Sparkles,
  Sprout,
  Sun,
} from 'lucide-react';
import { WorldDef, WorldReactionDef } from '../engine/worlds';
import { formatMoney } from '../utils/format';

interface RecipeCodexProps {
  world: WorldDef;
  phase: number;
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
  const isSunlight = rule.kind === 'sunlight';
  const isSunlightDecay = isSunlight && prod.category === 'base';
  const isGrowth = rule.kind === 'growth';
  const needsSun = rule.requiresLight === 'sun';
  const needsRoofShade = rule.requiresLight === 'roof-shade';
  const needsShade = rule.requiresLight === 'shade' || needsRoofShade;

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
            {!isGrowth && (
              <span className="chip-val">{formatMoney(matA.costSum, cur)}</span>
            )}
          </span>
          {isDropCharge ? (
            <span className="mechanic-inline-badge">
              <ArrowDown size={10} />
              {rule.mechanicBadge ?? 'Drop'}
            </span>
          ) : isSunlight ? (
            <span className="mechanic-inline-badge">
              <Sun size={10} />
              {rule.mechanicBadge ?? 'Sunlight'}
            </span>
          ) : (
            <>
              <span className="op">
                {isAura ? 'near' : isGrowth ? 'fed' : '+'}
              </span>
              <span className="mat-chip">
                <span className="swatch-dot" style={{ backgroundColor: matB.hex }} />
                {matB.name}
                {!isAura && (
                  <span className="chip-val">{formatMoney(matB.costSum, cur)}</span>
                )}
              </span>
              {(needsSun || needsShade) && (
                <span className="mechanic-inline-badge">
                  {needsSun ? <Sun size={10} /> : <Moon size={10} />}
                  {rule.mechanicBadge ??
                    (needsSun ? 'Sunlight' : needsRoofShade ? 'Timber Roof' : 'Shade')}
                </span>
              )}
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
            rule.transformOnly || isDropCharge || isAura || isSunlight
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
            'Catalytic Aura (Preserves Catalyst)'
          ) : isSunlightDecay ? (
            <>
              <Sun size={11} /> Sunlight Decay (Lossless)
            </>
          ) : isSunlight ? (
            <>
              <Sun size={11} /> Germination (Sunlight)
            </>
          ) : isGrowth && prod.category === 'keystone' ? (
            <>
              <Sprout size={11} /> Crop ×{prod.multiplier}
            </>
          ) : isGrowth ? (
            <>
              <Sprout size={11} /> Living Growth (Sum)
            </>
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
  const isSunlight = rule.kind === 'sunlight';
  const isSunlightDecay = isSunlight && prod.category === 'base';
  const isGrowth = rule.kind === 'growth';
  const needsSun = rule.requiresLight === 'sun';
  const needsRoofShade = rule.requiresLight === 'roof-shade';
  const needsShade = rule.requiresLight === 'shade' || needsRoofShade;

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
          ) : isSunlight ? (
            <span className="mechanic-inline-badge">
              <Sun size={10} />
              Sunlight
            </span>
          ) : (
            <>
              <span className="op">
                {isAura ? 'near' : isGrowth ? 'fed' : '+'}
              </span>
              <span className="mat-chip unknown-chip">?</span>
              {(needsSun || needsShade) && (
                <span className="mechanic-inline-badge">
                  {needsSun ? <Sun size={10} /> : <Moon size={10} />}
                  {needsSun ? 'Sunlight' : needsRoofShade ? 'Timber Roof' : 'Shade'}
                </span>
              )}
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
            rule.transformOnly || isDropCharge || isAura || isSunlight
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
          ) : isSunlightDecay ? (
            'Sunlight Decay (Lossless)'
          ) : isSunlight ? (
            'Germination (Sunlight)'
          ) : isGrowth && prod.category === 'keystone' ? (
            <>
              <Sprout size={11} /> Crop ×{prod.multiplier}
            </>
          ) : isGrowth ? (
            'Living Growth'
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
            ? needsRoofShade
              ? 'Try flowing dense sap near living fungi beneath a Timber roof.'
              : 'Try flowing liquid near a solid catalyst.'
            : isSunlightDecay
              ? 'Try exposing enriched sap to direct Sunlight.'
              : isSunlight
                ? 'Try letting seeds settle on solid ground under open Sunlight.'
                : isGrowth
                  ? needsShade
                    ? 'Try feeding living fungi inside Shade.'
                    : 'Try irrigating sunlit living plants.'
                  : needsRoofShade
                    ? 'Try combining these materials beneath a Timber roof.'
                    : needsShade
                      ? 'Try combining these materials inside Shade.'
                      : needsSun
                        ? 'Try combining these materials under open Sunlight.'
                        : 'Experiment with materials to reveal this recipe.'}
      </div>
    </div>
  );
};

export const RecipeCodex: React.FC<RecipeCodexProps> = ({
  world,
  phase,
  discoveredRecipes,
  pinnedRecipes,
  onTogglePinRecipe,
}) => {
  const tiers = ([0, 1, 2, 3, 4] as const).filter((tier) => tier <= phase);
  const availableReactions = world.reactions.filter((r) => r.tier <= phase);
  const discoveredReactions = availableReactions.filter((r) =>
    discoveredRecipes.has(r.id)
  );
  const pinnedList = discoveredReactions.filter((r) => pinnedRecipes.has(r.id));
  const discoveryPct =
    availableReactions.length > 0
      ? (discoveredReactions.length / availableReactions.length) * 100
      : 0;

  return (
    <div className="panel-scroll">
      <div className="codex-intro">
        <FlaskConical size={15} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong>Intermediates</strong> sell for the exact sum of their inputs and free
          space. <strong>Keystones</strong> multiply that total for big profit.
          <div style={{ marginTop: 6 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                marginBottom: 4,
              }}
            >
              <span>
                Discovered: <strong>{discoveredReactions.length}</strong> /{' '}
                {availableReactions.length}
              </span>
              <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>
                {Math.round(discoveryPct)}%
              </span>
            </div>
            <div className="fill-bar-track">
              <div
                className="fill-bar-fill"
                style={{ width: `${Math.min(100, discoveryPct)}%` }}
              />
            </div>
          </div>
          <div style={{ marginTop: 5 }}>
            Tap <Pin size={11} style={{ verticalAlign: 'middle' }} /> to pin a recipe
            above the palette.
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
