import { MATERIAL_COUNT, MaterialId } from './materials';

export interface ReactionDef {
  id: string;
  a: MaterialId;
  b: MaterialId;
  product: MaterialId;
  /**
   * When set, only the `from` cell transforms into `to` while the other
   * reactant stays intact (e.g. Salt melts Ice into Water).
   */
  transformOnly?: { from: MaterialId; to: MaterialId };
  /** Probability per adjacent contact check per tick (0..1) */
  chance: number;
  tier: 0 | 1 | 2 | 3 | 4;
  tip: string;
}

export const REACTIONS: ReactionDef[] = [
  // Tier 1 — Easy & immediate
  {
    id: 'clay',
    a: MaterialId.DUST,
    b: MaterialId.WATER,
    product: MaterialId.CLAY,
    chance: 0.45,
    tier: 1,
    tip: 'Pour Water onto a pile of Dust for a quick 1.5× return.',
  },

  // Tier 2 — Thermal intermediates & quenching
  {
    id: 'slag',
    a: MaterialId.DUST,
    b: MaterialId.MAGMA,
    product: MaterialId.SLAG,
    chance: 0.5,
    tier: 2,
    tip: 'Melt Dust with Magma into heavy Slag (intermediate).',
  },
  {
    id: 'steam',
    a: MaterialId.WATER,
    b: MaterialId.MAGMA,
    product: MaterialId.STEAM,
    chance: 0.55,
    tier: 2,
    tip: 'Boil Water with Magma to send Steam rising to the top.',
  },
  {
    id: 'obsidian',
    a: MaterialId.SLAG,
    b: MaterialId.WATER,
    product: MaterialId.OBSIDIAN,
    chance: 0.5,
    tier: 2,
    tip: 'Quench glowing Slag with Water to forge Obsidian (4×).',
  },

  // Tier 3 — Salt chemistry & vertical multi-branch reactions
  {
    id: 'melt-ice',
    a: MaterialId.ICE,
    b: MaterialId.SALT,
    product: MaterialId.WATER,
    transformOnly: { from: MaterialId.ICE, to: MaterialId.WATER },
    chance: 0.015,
    tier: 3,
    tip: 'Salt slowly melts Ice walls into Water, letting separated reactions cascade.',
  },
  {
    id: 'melt-ice-magma',
    a: MaterialId.ICE,
    b: MaterialId.MAGMA,
    product: MaterialId.WATER,
    transformOnly: { from: MaterialId.ICE, to: MaterialId.WATER },
    chance: 0.12,
    tier: 2,
    tip: 'Magma quickly melts Ice dividers into Water, which can then boil into Steam.',
  },
  {
    id: 'brine',
    a: MaterialId.SALT,
    b: MaterialId.WATER,
    product: MaterialId.BRINE,
    chance: 0.55,
    tier: 3,
    tip: 'Drop Salt into a pool of Water to dissolve into dense Brine.',
  },
  {
    id: 'quartz',
    a: MaterialId.BRINE,
    b: MaterialId.MAGMA,
    product: MaterialId.QUARTZ,
    chance: 0.45,
    tier: 3,
    tip: 'Heat Brine with Magma to grow crisp Quartz crystals (4×).',
  },
  {
    id: 'mist',
    a: MaterialId.STEAM,
    b: MaterialId.SALT,
    product: MaterialId.MIST,
    chance: 0.65,
    tier: 3,
    tip: 'Sprinkle Salt through rising Steam clouds to form buoyant Ion Mist.',
  },
  {
    id: 'geode',
    a: MaterialId.MIST,
    b: MaterialId.SLAG,
    product: MaterialId.GEODE,
    chance: 0.65,
    tier: 3,
    tip: 'Drop Slag through a canopy of Ion Mist to crystallize Geodes (15×).',
  },

  // Tier 4 — Grand synthesis (uses all 5 base materials)
  {
    id: 'graphite',
    a: MaterialId.CARBON,
    b: MaterialId.MAGMA,
    product: MaterialId.GRAPHITE,
    chance: 0.45,
    tier: 4,
    tip: 'Superheat Carbon with Magma to anneal dense Graphite.',
  },
  {
    id: 'catalyst',
    a: MaterialId.GRAPHITE,
    b: MaterialId.BRINE,
    product: MaterialId.CATALYST,
    chance: 0.5,
    tier: 4,
    tip: 'Steep Graphite in Brine to synthesize radiant liquid Catalyst.',
  },
  {
    id: 'diamond',
    a: MaterialId.CATALYST,
    b: MaterialId.MIST,
    product: MaterialId.DIAMOND,
    chance: 0.7,
    tier: 4,
    tip: 'Bring rising Ion Mist into contact with Catalyst to grow Diamond (35×).',
  },
];

// Flat O(1) symmetric lookup tables indexed by (a * MATERIAL_COUNT + b)
const reactionLookup: Array<ReactionDef | null> = new Array(
  MATERIAL_COUNT * MATERIAL_COUNT
).fill(null);
const reactionIndexLookup = new Int16Array(MATERIAL_COUNT * MATERIAL_COUNT).fill(-1);

for (let i = 0; i < REACTIONS.length; i++) {
  const rule = REACTIONS[i];
  reactionLookup[rule.a * MATERIAL_COUNT + rule.b] = rule;
  reactionLookup[rule.b * MATERIAL_COUNT + rule.a] = rule;
  reactionIndexLookup[rule.a * MATERIAL_COUNT + rule.b] = i;
  reactionIndexLookup[rule.b * MATERIAL_COUNT + rule.a] = i;
}

export function getReaction(a: MaterialId, b: MaterialId): ReactionDef | null {
  return reactionLookup[a * MATERIAL_COUNT + b];
}

export function getReactionIndex(a: MaterialId, b: MaterialId): number {
  return reactionIndexLookup[a * MATERIAL_COUNT + b];
}
