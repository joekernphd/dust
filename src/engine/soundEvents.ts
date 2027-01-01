/**
 * Zero-allocation bitmask flags emitted per simulation tick by DustSimulation.step().
 * Each bit signals that at least one cell performed that action on this tick
 * (quantity-independent — 1 cell or 10,000 cells sets the exact same bit).
 */
export const SoundBits = {
  NONE: 0,
  // Powder motion
  POWDER_FALL: 1 << 0,
  POWDER_LAND_SOLID: 1 << 1,
  POWDER_LAND_POWDER: 1 << 2,
  POWDER_LAND_LIQUID: 1 << 3,
  POWDER_SIFT_POWDER: 1 << 4,
  // Liquid motion
  LIQUID_FALL: 1 << 5,
  LIQUID_LAND_SOLID: 1 << 6,
  LIQUID_LAND_LIQUID: 1 << 7,
  LIQUID_LAND_POWDER: 1 << 8,
  // Phase-change reactions
  REACT_LIQ_LIQ_GAS: 1 << 9,
  REACT_GAS_GAS: 1 << 10,
  REACT_TO_LIQUID: 1 << 11,
  REACT_TO_POWDER: 1 << 12,
  REACT_TO_SOLID: 1 << 13,
  // World 2+ special mechanics
  DROP_CHARGE: 1 << 14,
  AURA_TRANSMUTE: 1 << 15,
  RIFT_TELEPORT: 1 << 16,
  PLANT_GROW: 1 << 17,
} as const;
