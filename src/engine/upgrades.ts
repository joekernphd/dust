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
    perks: ['Free Dust', '41×41 Starter Tray & 1px Pinpoint brush'],
  },
  {
    phase: 1,
    name: 'Phase 1 — Fluidity',
    cost: 3_500,
    unlocksMaterials: [MaterialId.WATER],
    perks: [
      'Unlocked Water ($30/cell)',
      'Unlocked Brush Lv 1 (S) & Workspace Lv 1 (61×61) in Shop',
    ],
  },
  {
    phase: 2,
    name: 'Phase 2 — Thermal & Walls',
    cost: 180_000,
    unlocksMaterials: [MaterialId.MAGMA],
    unlocksHardwareTab: true,
    perks: [
      'Unlocked Magma ($700/cell)',
      'Unlocked Hardware tab & Walls ($100/cell)',
      'Unlocked Brush Lv 2 (M) & Workspace Lv 2 (81×81) in Shop',
    ],
  },
  {
    phase: 3,
    name: 'Phase 3 — Alchemy, Grates & Drains',
    cost: 5_500_000,
    unlocksMaterials: [MaterialId.SALT],
    unlocksHardwareTab: true,
    perks: [
      'Unlocked Salt ($12,000/cell)',
      'Unlocked Grates ($100/cell) & Drains ($50M)',
      'Unlocked Brush Lv 3 (L) & Workspace Lv 3 (121×121) in Shop',
    ],
  },
  {
    phase: 4,
    name: 'Phase 4 — Grand Automation',
    cost: 1_000_000_000,
    unlocksMaterials: [MaterialId.CARBON],
    unlocksHardwareTab: true,
    perks: [
      'Unlocked Carbon ($250,000/cell)',
      'Unlocked Brush Lv 4 (XL) & Workspace Lv 4–5 (171×171 & 221×221)',
      'Unlocked Spouts ($500M)',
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
    name: 'Starter Tray',
    size: 41,
    cost: 0,
    requiredPhase: 0,
    tagline: 'Compact starter space (1,681 cells)',
  },
  {
    level: 1,
    name: 'Medium Basin',
    size: 61,
    cost: 30_000,
    requiredPhase: 1,
    tagline: 'Room for pools & layering (3,721 cells)',
  },
  {
    level: 2,
    name: 'Tall Chamber',
    size: 81,
    cost: 1_250_000,
    requiredPhase: 2,
    tagline: 'Extra height for vertical flows (6,561 cells)',
  },
  {
    level: 3,
    name: 'Wide Chamber',
    size: 121,
    cost: 42_500_000,
    requiredPhase: 3,
    tagline: 'Spacious multi-branch synthesis (14,641 cells)',
  },
  {
    level: 4,
    name: 'Grand Chamber',
    size: 171,
    cost: 5_000_000_000,
    requiredPhase: 4,
    tagline: 'High-volume multi-stage setups (29,241 cells)',
  },
  {
    level: 5,
    name: 'Synthesis Vault',
    size: 221,
    cost: 42_500_000_000,
    requiredPhase: 4,
    tagline: 'Maximum space for endgame runs (48,841 cells)',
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
    tagline: 'Places 1 cell per tick',
  },
  {
    level: 1,
    label: 'S',
    name: 'Fine Tip',
    radius: 1,
    cost: 30_000,
    requiredPhase: 1,
    tagline: 'Small cluster (~5 cells per tick)',
  },
  {
    level: 2,
    label: 'M',
    name: 'Medium Brush',
    radius: 2,
    cost: 1_250_000,
    requiredPhase: 2,
    tagline: 'Medium pour (~13 cells per tick)',
  },
  {
    level: 3,
    label: 'L',
    name: 'Broad Pour',
    radius: 4,
    cost: 42_500_000,
    requiredPhase: 3,
    tagline: 'Large pour (~50 cells per tick)',
  },
  {
    level: 4,
    label: 'XL',
    name: 'Deluge',
    radius: 7,
    cost: 5_000_000_000,
    requiredPhase: 4,
    tagline: 'Massive pour (~150 cells per tick)',
  },
];
