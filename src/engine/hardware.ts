import { MaterialCategory } from './materials';
import { CellMaterialId } from './worlds';

export type HardwareFilter = Record<MaterialCategory, boolean>;

export type HardwareEraseFilter = {
  drain: boolean;
  spout: boolean;
  wall: boolean;
  rift: boolean;
};

export const DEFAULT_HARDWARE_ERASE_FILTER: HardwareEraseFilter = {
  drain: false,
  spout: false,
  wall: false,
  rift: false,
};

export const DEFAULT_DRAIN_FILTER: HardwareFilter = {
  base: true,
  intermediate: true,
  keystone: true,
};

export const DEFAULT_RIFT_FILTER: HardwareFilter = {
  base: true,
  intermediate: true,
  keystone: true,
};

export const WALL_COST = 100;
export const GRATE_COST = 100;
export const MAGIC_WALL_COST = 100;
export const TIMBER_WALL_COST = 100;
export const GLASS_WALL_COST = 100;
export const DRAIN_BASE_COST = 50_000_000;
export const SPOUT_BASE_COST = 500_000_000;
export const RIFT_BASE_COST = 500_000_000;

export const WALL_UNLOCK_PHASE = 2;
export const GRATE_UNLOCK_PHASE = 3;
export const MAGIC_WALL_UNLOCK_PHASE = 2;
export const TIMBER_UNLOCK_PHASE = 2;
export const GLASS_UNLOCK_PHASE = 3;
export const DRAIN_UNLOCK_PHASE = 3;
export const SPOUT_UNLOCK_PHASE = 4;
export const RIFT_UNLOCK_PHASE = 4;

/** Encoded wall cell values stored inside flat `walls: Uint8Array` */
export const WallType = {
  NONE: 0,
  STONE: 1,
  MAGIC_RED: 2,
  MAGIC_BLUE: 3,
  MAGIC_GOLD: 4,
  GRATE: 5,
  TIMBER: 6,
  GLASS: 7,
} as const;

export type WallType = (typeof WallType)[keyof typeof WallType];
export type MagicWallChannel = 0 | 1 | 2; // 0 = Red, 1 = Blue, 2 = Gold
export type MagicGateMode = 'closed' | 'open';

export interface MagicGateConfig {
  mode: MagicGateMode;
}

export const MAGIC_WALL_META: Array<{
  channel: MagicWallChannel;
  wallType: WallType;
  name: string;
  shortName: string;
  hex: string;
  rgb: [number, number, number];
  hotkey: string;
  cost: number;
  unlockPhase: number;
}> = [
  {
    channel: 0,
    wallType: WallType.MAGIC_RED,
    name: 'Crimson Gate',
    shortName: 'Red',
    hex: '#f43f5e',
    rgb: [244, 63, 94],
    hotkey: 'Z',
    cost: MAGIC_WALL_COST,
    unlockPhase: 2,
  },
  {
    channel: 1,
    wallType: WallType.MAGIC_BLUE,
    name: 'Cobalt Gate',
    shortName: 'Blue',
    hex: '#3b82f6',
    rgb: [59, 130, 246],
    hotkey: 'X',
    cost: MAGIC_WALL_COST,
    unlockPhase: 3,
  },
  {
    channel: 2,
    wallType: WallType.MAGIC_GOLD,
    name: 'Amber Gate',
    shortName: 'Gold',
    hex: '#f59e0b',
    rgb: [245, 158, 11],
    hotkey: 'C',
    cost: MAGIC_WALL_COST,
    unlockPhase: 4,
  },
];

export function createDefaultMagicGates(): [
  MagicGateConfig,
  MagicGateConfig,
  MagicGateConfig,
] {
  return [{ mode: 'closed' }, { mode: 'closed' }, { mode: 'closed' }];
}

export function getWallCellCost(wallType: number): number {
  if (wallType === WallType.STONE) return WALL_COST;
  if (wallType === WallType.GRATE) return GRATE_COST;
  if (wallType === WallType.TIMBER) return TIMBER_WALL_COST;
  if (wallType === WallType.GLASS) return GLASS_WALL_COST;
  if (wallType >= WallType.MAGIC_RED && wallType <= WallType.MAGIC_GOLD) {
    return MAGIC_WALL_META[wallType - WallType.MAGIC_RED].cost;
  }
  return 0;
}

export function isMagicGateClosed(cfg: MagicGateConfig): boolean {
  return cfg.mode !== 'open';
}

export interface DrainSizeTier {
  level: number;
  label: string;
  radius: number;
  upgradeCost: number;
  tagline: string;
}

export const DRAIN_SIZE_TIERS: DrainSizeTier[] = [
  {
    level: 0,
    label: 'r=2',
    radius: 2,
    upgradeCost: 0,
    tagline: 'Base collector (r=2, 1×)',
  },
  {
    level: 1,
    label: 'r=4',
    radius: 4,
    upgradeCost: 50_000_000,
    tagline: 'Medium collector (r=4, 2×)',
  },
  {
    level: 2,
    label: 'r=8',
    radius: 8,
    upgradeCost: 100_000_000,
    tagline: 'Wide collector (r=8, 4×)',
  },
  {
    level: 3,
    label: 'r=16',
    radius: 16,
    upgradeCost: 200_000_000,
    tagline: 'Huge collector (r=16, 8×)',
  },
  {
    level: 4,
    label: 'r=32',
    radius: 32,
    upgradeCost: 400_000_000,
    tagline: 'Massive collector (r=32, 16×)',
  },
];

export interface RiftSizeTier {
  level: number;
  label: string;
  radius: number;
  upgradeCost: number;
  tagline: string;
}

export const RIFT_SIZE_TIERS: RiftSizeTier[] = [
  {
    level: 0,
    label: 'r=1',
    radius: 1,
    upgradeCost: 0,
    tagline: 'Base rift (r=1, 1×)',
  },
  {
    level: 1,
    label: 'r=2',
    radius: 2,
    upgradeCost: 500_000_000,
    tagline: 'Medium rift (r=2, 2×)',
  },
  {
    level: 2,
    label: 'r=4',
    radius: 4,
    upgradeCost: 1_000_000_000,
    tagline: 'Wide rift (r=4, 4×)',
  },
  {
    level: 3,
    label: 'r=8',
    radius: 8,
    upgradeCost: 2_000_000_000,
    tagline: 'Huge rift (r=8, 8×)',
  },
  {
    level: 4,
    label: 'r=16',
    radius: 16,
    upgradeCost: 4_000_000_000,
    tagline: 'Massive rift (r=16, 16×)',
  },
];

export interface SpoutThroughputTier {
  level: number;
  label: string;
  intervalTicks: number;
  cellsPerBurst: number;
  upgradeCost: number;
  tagline: string;
}

export const SPOUT_THROUGHPUT_TIERS: SpoutThroughputTier[] = [
  {
    level: 0,
    label: '1 / 4t',
    intervalTicks: 4,
    cellsPerBurst: 1,
    upgradeCost: 0,
    tagline: '1 cell every 4 ticks (1×)',
  },
  {
    level: 1,
    label: '1 / 2t',
    intervalTicks: 2,
    cellsPerBurst: 1,
    upgradeCost: 500_000_000,
    tagline: '1 cell every 2 ticks (2×)',
  },
  {
    level: 2,
    label: '1 / tick',
    intervalTicks: 1,
    cellsPerBurst: 1,
    upgradeCost: 1_000_000_000,
    tagline: '1 cell every tick (4×)',
  },
  {
    level: 3,
    label: '2 / tick',
    intervalTicks: 1,
    cellsPerBurst: 2,
    upgradeCost: 2_000_000_000,
    tagline: '2 cells every tick (8×)',
  },
  {
    level: 4,
    label: '4 / tick',
    intervalTicks: 1,
    cellsPerBurst: 4,
    upgradeCost: 4_000_000_000,
    tagline: '4 cells every tick (16×)',
  },
  {
    level: 5,
    label: '8 / tick',
    intervalTicks: 1,
    cellsPerBurst: 8,
    upgradeCost: 8_000_000_000,
    tagline: '8 cells every tick (32×)',
  },
];

export type DrainMode = 'sell' | 'stockpile';

export interface DrainNode {
  id: number;
  x: number;
  y: number;
  sizeLevel: number;
  filter: HardwareFilter;
  /** When set, collects ONLY these exact material IDs instead of using category `filter` */
  materialFilter?: CellMaterialId[];
  /** 'sell' (default) auto-sells matching particles; 'stockpile' harvests eligible Layer-1 crops */
  mode?: DrainMode;
  investedCost: number;
}

export interface SpoutNode {
  id: number;
  x: number;
  y: number;
  materialId: CellMaterialId;
  throughputLevel: number;
  cooldown: number;
  investedCost: number;
  paused?: boolean;
}

export interface RiftNode {
  id: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  sizeLevel: number;
  filter: HardwareFilter;
  /** When set, teleports ONLY these exact material IDs instead of using category `filter` */
  materialFilter?: CellMaterialId[];
  investedCost: number;
  paused?: boolean;
}
