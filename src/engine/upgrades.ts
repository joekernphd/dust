import { MaterialId } from './materials';

export interface PhaseTier {
  phase: number;
  name: string;
  cost: number;
  unlocksMaterials: MaterialId[];
  unlocksHardwareTab?: boolean;
  perks: string[];
}

export const PHASE_TIERS: PhaseTier[] = [
  {
    phase: 0,
    name: 'Phase 0 — Dust',
    cost: 0,
    unlocksMaterials: [MaterialId.DUST],
    perks: ['Free Dust powder', '36×36 Dust Tray & 1px Pinpoint brush'],
  },
  {
    phase: 1,
    name: 'Phase 1 — Fluidity',
    cost: 3_500,
    unlocksMaterials: [MaterialId.WATER],
    perks: [
      'Unlocks Water ($30/cell)',
      'Unlocks Brush Lv 1 (S) & Workspace Lv 1 (56×56) in Shop',
    ],
  },
  {
    phase: 2,
    name: 'Phase 2 — Thermal',
    cost: 180_000,
    unlocksMaterials: [MaterialId.MAGMA, MaterialId.ICE],
    perks: [
      'Unlocks Magma ($700/cell) & Ice dividers ($30/cell)',
      'Unlocks Brush Lv 2 (M) & Workspace Lv 2 (84×84) in Shop',
    ],
  },
  {
    phase: 3,
    name: 'Phase 3 — Alchemy & Drains',
    cost: 5_500_000,
    unlocksMaterials: [MaterialId.SALT],
    unlocksHardwareTab: true,
    perks: [
      'Unlocks Salt ($12,000/cell)',
      'Unlocks Brush Lv 3 (L) & Workspace Lv 3 (120×120) in Shop',
      'Unlocks Hardware tab, Hardware Erase filters & Filtered Drains',
    ],
  },
  {
    phase: 4,
    name: 'Phase 4 — Grand Automation',
    cost: 200_000_000,
    unlocksMaterials: [MaterialId.CARBON],
    unlocksHardwareTab: true,
    perks: [
      'Unlocks Carbon ($250,000/cell)',
      'Unlocks Brush Lv 4 (XL) & Workspace Lv 4–5 (168×168 & 224×224)',
      'Unlocks Wall hardware ($100k/cell) & Material Spouts ($1B)',
    ],
  },
];

export const HARDWARE_UNLOCK_PHASE = 3;

export function getUnlockedMaterialsForPhase(phase: number): Set<MaterialId> {
  const unlocked = new Set<MaterialId>();
  for (const tier of PHASE_TIERS) {
    if (tier.phase <= phase) {
      for (const matId of tier.unlocksMaterials) {
        unlocked.add(matId);
      }
    }
  }
  return unlocked;
}

export function getRequiredPhaseForMaterial(matId: MaterialId): number {
  for (const tier of PHASE_TIERS) {
    if (tier.unlocksMaterials.includes(matId)) {
      return tier.phase;
    }
  }
  return 0;
}

export interface WorkspaceTier {
  level: number;
  name: string;
  size: number; // width & height (square workspace)
  cost: number;
  requiredPhase: number;
  tagline: string;
}

export const WORKSPACE_TIERS: WorkspaceTier[] = [
  {
    level: 0,
    name: 'Dust Tray',
    size: 36,
    cost: 0,
    requiredPhase: 0,
    tagline: 'Cozy starter basin (1,296 cells)',
  },
  {
    level: 1,
    name: 'Bench Basin',
    size: 56,
    cost: 30_000,
    requiredPhase: 1,
    tagline: 'Room for pools & layering (3,136 cells)',
  },
  {
    level: 2,
    name: 'Lab Vessel',
    size: 84,
    cost: 1_250_000,
    requiredPhase: 2,
    tagline: 'Vertical headroom for rising Steam (7,056 cells)',
  },
  {
    level: 3,
    name: 'Reaction Chamber',
    size: 120,
    cost: 42_500_000,
    requiredPhase: 3,
    tagline: 'Dual-branch synthesis & Geodes (14,400 cells)',
  },
  {
    level: 4,
    name: 'Industrial Vat',
    size: 168,
    cost: 1_400_000_000,
    requiredPhase: 4,
    tagline: 'High-volume multi-stage setups (28,224 cells)',
  },
  {
    level: 5,
    name: 'Synthesis Vault',
    size: 224,
    cost: 42_500_000_000,
    requiredPhase: 4,
    tagline: 'Massive chamber for Diamond runs (50,176 cells)',
  },
];

export interface BrushTier {
  level: number;
  label: string;
  name: string;
  radius: number;
  cost: number;
  requiredPhase: number;
  tagline: string;
}

export const BRUSH_TIERS: BrushTier[] = [
  {
    level: 0,
    label: '1px',
    name: 'Pinpoint',
    radius: 0,
    cost: 0,
    requiredPhase: 0,
    tagline: 'Places 1 pixel per tick',
  },
  {
    level: 1,
    label: 'S',
    name: 'Fine Tip',
    radius: 1,
    cost: 30_000,
    requiredPhase: 1,
    tagline: 'Small cluster (~5 pixels per tick)',
  },
  {
    level: 2,
    label: 'M',
    name: 'Wide Nozzle',
    radius: 2,
    cost: 1_250_000,
    requiredPhase: 2,
    tagline: 'Medium pour (~13 pixels per tick)',
  },
  {
    level: 3,
    label: 'L',
    name: 'Broad Pour',
    radius: 4,
    cost: 42_500_000,
    requiredPhase: 3,
    tagline: 'Large pour (~50 pixels per tick)',
  },
  {
    level: 4,
    label: 'XL',
    name: 'Flood Gate',
    radius: 7,
    cost: 1_400_000_000,
    requiredPhase: 4,
    tagline: 'Massive pour (~150 pixels per tick)',
  },
];
