export const MaterialId = {
  EMPTY: 0,
  // Base materials (placed by player)
  DUST: 1,
  WATER: 2,
  MAGMA: 3,
  SALT: 4,
  CARBON: 5,
  ICE: 17,
  // Intermediate materials (sell = sum of input costs)
  SLAG: 6,
  STEAM: 7,
  BRINE: 8,
  MIST: 9,
  GRAPHITE: 10,
  CATALYST: 11,
  // Keystone materials (sell = sum of input costs * multiplier)
  CLAY: 12,
  OBSIDIAN: 13,
  QUARTZ: 14,
  GEODE: 15,
  DIAMOND: 16,
} as const;

export type MaterialId = (typeof MaterialId)[keyof typeof MaterialId];

export const MATERIAL_COUNT = 18;

export type MaterialCategory = 'base' | 'intermediate' | 'keystone';
export type PhysicsBehavior = 'empty' | 'powder' | 'liquid' | 'gas' | 'solid';

export interface MaterialDef {
  id: MaterialId;
  name: string;
  category: MaterialCategory;
  behavior: PhysicsBehavior;
  /** Cost to place 1 particle (0 for Dust, null for non-buyable reaction products) */
  buyCost: number | null;
  /** Sum of base material values that went into 1 particle */
  costSum: number;
  /** Keystone multiplier (1 for base & intermediate materials) */
  multiplier: number;
  /** Exact sell value per particle */
  sellValue: number;
  /** Relative density for sinking/floating (higher sinks through lower) */
  density: number;
  /** Horizontal flow distance per tick for liquids/gases */
  dispersion: number;
  /** Base RGB color [r, g, b] */
  color: [number, number, number];
  /** Per-grain brightness jitter */
  colorJitter: number;
  /** Subtle animated shimmer for glowing/crystalline materials */
  shimmer?: boolean;
  /** CSS hex string for UI badges */
  hex: string;
  /** Short flavor / physics description */
  description: string;
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  [MaterialId.EMPTY]: {
    id: MaterialId.EMPTY,
    name: 'Empty',
    category: 'base',
    behavior: 'empty',
    buyCost: null,
    costSum: 0,
    multiplier: 1,
    sellValue: 0,
    density: 0,
    dispersion: 0,
    color: [14, 19, 29],
    colorJitter: 0,
    hex: '#0e131d',
    description: 'Open workspace cell.',
  },

  // --- BASE MATERIALS ---
  [MaterialId.DUST]: {
    id: MaterialId.DUST,
    name: 'Dust',
    category: 'base',
    behavior: 'powder',
    buyCost: 0,
    costSum: 1,
    multiplier: 1,
    sellValue: 1,
    density: 60,
    dispersion: 1,
    color: [214, 182, 128],
    colorJitter: 20,
    hex: '#d6b680',
    description: 'Free fine powder. Piles into dunes and fuels early reactions.',
  },
  [MaterialId.WATER]: {
    id: MaterialId.WATER,
    name: 'Water',
    category: 'base',
    behavior: 'liquid',
    buyCost: 30,
    costSum: 30,
    multiplier: 1,
    sellValue: 30,
    density: 30,
    dispersion: 5,
    color: [56, 178, 240],
    colorJitter: 14,
    shimmer: true,
    hex: '#38b2f0',
    description: 'Flows freely across the basin. Combines with powders and cools magma.',
  },
  [MaterialId.MAGMA]: {
    id: MaterialId.MAGMA,
    name: 'Magma',
    category: 'base',
    behavior: 'liquid',
    buyCost: 700,
    costSum: 700,
    multiplier: 1,
    sellValue: 700,
    density: 48,
    dispersion: 2,
    color: [249, 102, 36],
    colorJitter: 22,
    shimmer: true,
    hex: '#f96624',
    description: 'Dense, slow-moving molten heat. Drives high-value thermal synthesis.',
  },
  [MaterialId.SALT]: {
    id: MaterialId.SALT,
    name: 'Salt',
    category: 'base',
    behavior: 'powder',
    buyCost: 12_000,
    costSum: 12_000,
    multiplier: 1,
    sellValue: 12_000,
    density: 74,
    dispersion: 1,
    color: [232, 238, 245],
    colorJitter: 12,
    hex: '#e8eef5',
    description: 'Heavy mineral grains that sink through liquids and enrich vapor.',
  },
  [MaterialId.CARBON]: {
    id: MaterialId.CARBON,
    name: 'Carbon',
    category: 'base',
    behavior: 'powder',
    buyCost: 250_000,
    costSum: 250_000,
    multiplier: 1,
    sellValue: 250_000,
    density: 70,
    dispersion: 1,
    color: [72, 80, 96],
    colorJitter: 14,
    hex: '#485060',
    description: 'Refined dark powder used in grand multi-stage synthesis.',
  },
  [MaterialId.ICE]: {
    id: MaterialId.ICE,
    name: 'Ice',
    category: 'base',
    behavior: 'solid',
    buyCost: 30,
    costSum: 30,
    multiplier: 1,
    sellValue: 30,
    density: 100,
    dispersion: 0,
    color: [168, 224, 255],
    colorJitter: 12,
    shimmer: true,
    hex: '#a8e0ff',
    description: 'Solid divider that holds back reactions. Salt or Magma melts it into Water.',
  },

  // --- INTERMEDIATE MATERIALS (sell = exact sum of ingredient cost sums) ---
  [MaterialId.SLAG]: {
    id: MaterialId.SLAG,
    name: 'Slag',
    category: 'intermediate',
    behavior: 'powder',
    buyCost: null,
    costSum: 701, // Dust (1) + Magma (700)
    multiplier: 1,
    sellValue: 701,
    density: 86,
    dispersion: 1,
    color: [148, 86, 62],
    colorJitter: 18,
    shimmer: true,
    hex: '#94563e',
    description: 'Heavy superheated rock. Quench with Water or expose to rising Mist.',
  },
  [MaterialId.STEAM]: {
    id: MaterialId.STEAM,
    name: 'Steam',
    category: 'intermediate',
    behavior: 'gas',
    buyCost: null,
    costSum: 730, // Water (30) + Magma (700)
    multiplier: 1,
    sellValue: 730,
    density: 5,
    dispersion: 4,
    color: [198, 220, 238],
    colorJitter: 16,
    shimmer: true,
    hex: '#c6dcee',
    description: 'Buoyant vapor that rises to the top of your workspace. Catch it with Salt.',
  },
  [MaterialId.BRINE]: {
    id: MaterialId.BRINE,
    name: 'Brine',
    category: 'intermediate',
    behavior: 'liquid',
    buyCost: null,
    costSum: 12_030, // Salt (12,000) + Water (30)
    multiplier: 1,
    sellValue: 12_030,
    density: 42,
    dispersion: 4,
    color: [45, 206, 196],
    colorJitter: 15,
    shimmer: true,
    hex: '#2dcec4',
    description: 'Mineral-rich liquid. Crystallizes with Magma or activates Graphite.',
  },
  [MaterialId.MIST]: {
    id: MaterialId.MIST,
    name: 'Ion Mist',
    category: 'intermediate',
    behavior: 'gas',
    buyCost: null,
    costSum: 12_730, // Steam (730) + Salt (12,000)
    multiplier: 1,
    sellValue: 12_730,
    density: 8,
    dispersion: 3,
    color: [192, 168, 250],
    colorJitter: 18,
    shimmer: true,
    hex: '#c0a8fa',
    description: 'Charged buoyant cloud. Needs room to drift into Slag or Catalyst.',
  },
  [MaterialId.GRAPHITE]: {
    id: MaterialId.GRAPHITE,
    name: 'Graphite',
    category: 'intermediate',
    behavior: 'powder',
    buyCost: null,
    costSum: 250_700, // Carbon (250,000) + Magma (700)
    multiplier: 1,
    sellValue: 250_700,
    density: 92,
    dispersion: 1,
    color: [110, 124, 148],
    colorJitter: 16,
    shimmer: true,
    hex: '#6e7c94',
    description: 'Dense annealed carbon lattices. Submerge in Brine to create Catalyst.',
  },
  [MaterialId.CATALYST]: {
    id: MaterialId.CATALYST,
    name: 'Catalyst',
    category: 'intermediate',
    behavior: 'liquid',
    buyCost: null,
    costSum: 262_730, // Graphite (250,700) + Brine (12,030)
    multiplier: 1,
    sellValue: 262_730,
    density: 56,
    dispersion: 3,
    color: [244, 194, 58],
    colorJitter: 20,
    shimmer: true,
    hex: '#f4c23a',
    description: 'Radiant golden reagent. Reacts with Ion Mist to nucleate Diamond.',
  },

  // --- KEYSTONE MATERIALS (sell = sum of ingredient cost sums * multiplier) ---
  [MaterialId.CLAY]: {
    id: MaterialId.CLAY,
    name: 'Clay',
    category: 'keystone',
    behavior: 'powder',
    buyCost: null,
    costSum: 31, // Dust (1) + Water (30)
    multiplier: 1.5,
    sellValue: 46.5,
    density: 80,
    dispersion: 1,
    color: [204, 108, 76],
    colorJitter: 16,
    hex: '#cc6c4c',
    description: 'Easy starter keystone. Reliable early profit from Dust and Water.',
  },
  [MaterialId.OBSIDIAN]: {
    id: MaterialId.OBSIDIAN,
    name: 'Obsidian',
    category: 'keystone',
    behavior: 'solid',
    buyCost: null,
    costSum: 731, // Slag (701) + Water (30)
    multiplier: 4.0,
    sellValue: 2_924,
    density: 100,
    dispersion: 0,
    color: [104, 72, 168],
    colorJitter: 18,
    shimmer: true,
    hex: '#6848a8',
    description: 'Volcanic glass solid formed by quenching molten Slag with Water.',
  },
  [MaterialId.QUARTZ]: {
    id: MaterialId.QUARTZ,
    name: 'Quartz',
    category: 'keystone',
    behavior: 'solid',
    buyCost: null,
    costSum: 12_730, // Brine (12,030) + Magma (700)
    multiplier: 8.0,
    sellValue: 101_840,
    density: 100,
    dispersion: 0,
    color: [120, 238, 224],
    colorJitter: 20,
    shimmer: true,
    hex: '#78eee0',
    description: 'Crisp hydrothermal crystal grown by boiling Brine with Magma.',
  },
  [MaterialId.GEODE]: {
    id: MaterialId.GEODE,
    name: 'Geode',
    category: 'keystone',
    behavior: 'solid',
    buyCost: null,
    costSum: 13_431, // Ion Mist (12,730) + Slag (701)
    multiplier: 15.0,
    sellValue: 201_465,
    density: 100,
    dispersion: 0,
    color: [216, 98, 232],
    colorJitter: 24,
    shimmer: true,
    hex: '#d862e8',
    description: 'Dual-branch crystal forged where rising Ion Mist meets glowing Slag.',
  },
  [MaterialId.DIAMOND]: {
    id: MaterialId.DIAMOND,
    name: 'Diamond',
    category: 'keystone',
    behavior: 'solid',
    buyCost: null,
    costSum: 275_460, // Catalyst (262,730) + Ion Mist (12,730)
    multiplier: 35.0,
    sellValue: 9_641_100,
    density: 100,
    dispersion: 0,
    color: [152, 245, 255],
    colorJitter: 26,
    shimmer: true,
    hex: '#98f5ff',
    description: 'Grand keystone requiring all 5 base materials and ample chamber space.',
  },
};

export const BASE_MATERIAL_IDS: MaterialId[] = [
  MaterialId.DUST,
  MaterialId.WATER,
  MaterialId.ICE,
  MaterialId.MAGMA,
  MaterialId.SALT,
  MaterialId.CARBON,
];

export const ALL_NON_EMPTY_MATERIALS: MaterialDef[] = Object.values(MATERIALS).filter(
  (m) => m.id !== MaterialId.EMPTY
);
