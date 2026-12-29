import { MaterialCategory } from './materials';
import { CellMaterialId } from './worlds';

export type HardwareFilter = Record<MaterialCategory, boolean>;

export type HardwareEraseFilter = {
  drain: boolean;
  spout: boolean;
  wall: boolean;
};

export const DEFAULT_HARDWARE_ERASE_FILTER: HardwareEraseFilter = {
  drain: false,
  spout: false,
  wall: false,
};

export const DEFAULT_DRAIN_FILTER: HardwareFilter = {
  base: true,
  intermediate: true,
  keystone: true,
};

export const WALL_COST = 100_000;
export const MAGIC_WALL_COST = 100;
export const DRAIN_BASE_COST = 100_000_000;
export const SPOUT_BASE_COST = 1_000_000_000;

export const WALL_UNLOCK_PHASE = 4;
export const MAGIC_WALL_UNLOCK_PHASE = 2;
export const DRAIN_UNLOCK_PHASE = 3;
export const SPOUT_UNLOCK_PHASE = 4;

/** Encoded wall cell values stored inside flat `walls: Uint8Array` */
export const WallType = {
  NONE: 0,
  STONE: 1,
  MAGIC_RED: 2,
  MAGIC_BLUE: 3,
  MAGIC_GOLD: 4,
} as const;

export type WallType = (typeof WallType)[keyof typeof WallType];
export type MagicWallChannel = 0 | 1 | 2; // 0 = Red, 1 = Blue, 2 = Gold
export type MagicGateMode = 'closed' | 'open' | 'timer';

export interface MagicGateConfig {
  mode: MagicGateMode;
  closedTicks: number;
  openTicks: number;
  phaseOffset: number;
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
    cost: 100,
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
    cost: 2_500,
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
    cost: 100_000,
    unlockPhase: 4,
  },
];

export function createDefaultMagicGates(): [
  MagicGateConfig,
  MagicGateConfig,
  MagicGateConfig,
] {
  return [
    { mode: 'closed', closedTicks: 60, openTicks: 60, phaseOffset: 0 },
    { mode: 'closed', closedTicks: 60, openTicks: 60, phaseOffset: 0 },
    { mode: 'closed', closedTicks: 60, openTicks: 60, phaseOffset: 0 },
  ];
}

export function getWallCellCost(wallType: number): number {
  if (wallType === WallType.STONE) return WALL_COST;
  if (wallType >= WallType.MAGIC_RED && wallType <= WallType.MAGIC_GOLD) {
    return MAGIC_WALL_META[wallType - WallType.MAGIC_RED].cost;
  }
  return 0;
}

export function isMagicGateClosedAtTick(
  cfg: MagicGateConfig,
  tickCount: number
): boolean {
  if (cfg.mode === 'closed') return true;
  if (cfg.mode === 'open') return false;
  const closed = Math.max(1, Math.floor(cfg.closedTicks));
  const open = Math.max(1, Math.floor(cfg.openTicks));
  const period = closed + open;
  const offset = ((Math.floor(cfg.phaseOffset) % period) + period) % period;
  const pos = (tickCount + offset) % period;
  return pos < closed;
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
    upgradeCost: 100_000_000,
    tagline: 'Medium collector (r=4, 2×)',
  },
  {
    level: 2,
    label: 'r=8',
    radius: 8,
    upgradeCost: 200_000_000,
    tagline: 'Wide collector (r=8, 4×)',
  },
  {
    level: 3,
    label: 'r=16',
    radius: 16,
    upgradeCost: 400_000_000,
    tagline: 'Huge collector (r=16, 8×)',
  },
  {
    level: 4,
    label: 'r=32',
    radius: 32,
    upgradeCost: 800_000_000,
    tagline: 'Massive collector (r=32, 16×)',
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
    label: '1 / 8t',
    intervalTicks: 8,
    cellsPerBurst: 1,
    upgradeCost: 0,
    tagline: '1 cell every 8 ticks (1×)',
  },
  {
    level: 1,
    label: '1 / 4t',
    intervalTicks: 4,
    cellsPerBurst: 1,
    upgradeCost: 1_000_000_000,
    tagline: '1 cell every 4 ticks (2×)',
  },
  {
    level: 2,
    label: '1 / 2t',
    intervalTicks: 2,
    cellsPerBurst: 1,
    upgradeCost: 2_000_000_000,
    tagline: '1 cell every 2 ticks (4×)',
  },
  {
    level: 3,
    label: '1 / tick',
    intervalTicks: 1,
    cellsPerBurst: 1,
    upgradeCost: 4_000_000_000,
    tagline: '1 cell every tick (8×)',
  },
  {
    level: 4,
    label: '2 / tick',
    intervalTicks: 1,
    cellsPerBurst: 2,
    upgradeCost: 8_000_000_000,
    tagline: '2 cells every tick (16×)',
  },
  {
    level: 5,
    label: '4 / tick',
    intervalTicks: 1,
    cellsPerBurst: 4,
    upgradeCost: 16_000_000_000,
    tagline: '4 cells every tick (32×)',
  },
  {
    level: 6,
    label: '8 / tick',
    intervalTicks: 1,
    cellsPerBurst: 8,
    upgradeCost: 32_000_000_000,
    tagline: '8 cells every tick (64×)',
  },
];

export interface DrainNode {
  id: number;
  x: number;
  y: number;
  sizeLevel: number;
  filter: HardwareFilter;
  /** When set, collects ONLY these exact material IDs instead of using category `filter` */
  materialFilter?: CellMaterialId[];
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
