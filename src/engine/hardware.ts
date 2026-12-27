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
    label: 'S',
    radius: 1,
    upgradeCost: 0,
    tagline: 'Compact collector (r=1)',
  },
  {
    level: 1,
    label: 'M',
    radius: 2,
    upgradeCost: 150_000_000,
    tagline: 'Medium collector (r=2)',
  },
  {
    level: 2,
    label: 'L',
    radius: 4,
    upgradeCost: 500_000_000,
    tagline: 'Wide collector (r=4)',
  },
  {
    level: 3,
    label: 'XL',
    radius: 7,
    upgradeCost: 2_000_000_000,
    tagline: 'Massive collector (r=7)',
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
}
