import { MaterialCategory, MaterialId } from './materials';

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
export const DRAIN_BASE_COST = 100_000_000;
export const SPOUT_BASE_COST = 1_000_000_000;

export const WALL_UNLOCK_PHASE = 4;
export const DRAIN_UNLOCK_PHASE = 3;
export const SPOUT_UNLOCK_PHASE = 4;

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
  /** When set, collects ONLY these exact MaterialIds instead of using category `filter` */
  materialFilter?: MaterialId[];
  investedCost: number;
}

export interface SpoutNode {
  id: number;
  x: number;
  y: number;
  materialId: MaterialId;
  throughputLevel: number;
  cooldown: number;
  investedCost: number;
  paused?: boolean;
}
