import { describe, expect, it } from 'vitest';
import {
  applyBlueprint,
  canLoadBlueprint,
  captureBlueprint,
  computeHardwareRefundValue,
  decodeUint8Base64,
  encodeUint8Base64,
} from './blueprints';
import {
  DEFAULT_DRAIN_FILTER,
  DEFAULT_RIFT_FILTER,
  DRAIN_BASE_COST,
  DRAIN_SIZE_TIERS,
  GLASS_WALL_COST,
  GRATE_COST,
  GRATE_UNLOCK_PHASE,
  MAGIC_WALL_COST,
  MAGIC_WALL_META,
  RIFT_BASE_COST,
  RIFT_SIZE_TIERS,
  SPOUT_BASE_COST,
  SPOUT_THROUGHPUT_TIERS,
  TIMBER_WALL_COST,
  WALL_COST,
  WALL_UNLOCK_PHASE,
  WallType,
  getWallCellCost,
} from './hardware';
import { BASE_MATERIAL_IDS, MATERIALS, MaterialId } from './materials';
import { REACTIONS } from './reactions';
import { formatEta } from '../utils/format';
import { ALL_ERASER_FILTER, DustSimulation } from './simulation';
import { SoundBits } from './soundEvents';
import {
  FIXED_STEP_MS,
  MAX_STEPS_PER_FRAME,
  TARGET_TPS,
  advanceFixedTimestep,
  createFixedTimestep,
} from './timestep';
import {
  BRUSH_TIERS,
  HARDWARE_UNLOCK_PHASE,
  PHASE_TIERS,
  WORKSPACE_TIERS,
  getUnlockedMaterialsForPhase,
} from './upgrades';
import { WORLD_1_DEF } from './world1';
import { W2MaterialId, WORLD_2_DEF } from './world2';
import { W3MaterialId, WORLD_3_DEF } from './world3';
import { DEFAULT_WORLD_ID, WORLDS, WORLD_ORDER, isWorldId } from './worldRegistry';
import { SunlightBits, WORLD_2_PORTAL_COST, WORLD_3_PORTAL_COST } from './worlds';
import {
  createAllEmptyWorldStates,
  exportSavedGameJson,
  inferLegacyPhase,
  loadGame,
  loadMultiWorldGame,
  parseSavedAppStateJson,
  saveMultiWorldGame,
} from '../state/persistence';

describe('dust economy rules (README compliance)', () => {
  it('makes dust free to place while all buyable base materials sell for their exact buy price', () => {
    expect(MATERIALS[MaterialId.DUST].buyCost).toBe(0);
    expect(MATERIALS[MaterialId.DUST].sellValue).toBeGreaterThan(0);

    for (const id of BASE_MATERIAL_IDS) {
      if (id === MaterialId.DUST) continue;
      const mat = MATERIALS[id];
      expect(mat.buyCost).not.toBeNull();
      expect(mat.sellValue).toBe(mat.buyCost);
      expect(mat.costSum).toBe(mat.buyCost);
    }
  });

  it('prices intermediates at exact sum of ingredient costs and keystones at cost sum * multiplier', () => {
    for (const rule of REACTIONS) {
      const a = MATERIALS[rule.a];
      const b = MATERIALS[rule.b];
      const product = MATERIALS[rule.product];

      if (rule.transformOnly) {
        const fromMat = MATERIALS[rule.transformOnly.from];
        const toMat = MATERIALS[rule.transformOnly.to];
        expect(toMat.sellValue).toBeGreaterThanOrEqual(fromMat.sellValue);
        continue;
      }

      const expectedCostSum = a.costSum + b.costSum;
      expect(product.costSum).toBe(expectedCostSum);

      if (product.category === 'intermediate') {
        expect(product.multiplier).toBe(1);
        expect(product.sellValue).toBe(expectedCostSum);
      } else if (product.category === 'keystone') {
        expect(product.multiplier).toBeGreaterThan(1);
        expect(product.sellValue).toBe(expectedCostSum * product.multiplier);
      }

      // Interactions are always strictly non-negative (never destroy value)
      expect(product.sellValue).toBeGreaterThanOrEqual(a.sellValue + b.sellValue);
    }
  });
});

describe('DustSimulation physics & reactions', () => {
  it('simulates falling dust and keeps counts exact', () => {
    const sim = new DustSimulation(16, 16);
    sim.setCell(sim.index(8, 2), MaterialId.DUST);

    for (let i = 0; i < 20; i++) {
      sim.step();
    }

    expect(sim.getCount(MaterialId.DUST)).toBe(1);
    expect(sim.cells[sim.index(8, 15)]).toBe(MaterialId.DUST);
  });

  it('reacts Dust + Water into Clay and increases workspace value', () => {
    const sim = new DustSimulation(12, 12);
    sim.setCell(sim.index(5, 11), MaterialId.DUST);
    sim.setCell(sim.index(5, 10), MaterialId.WATER);

    const beforeValue = sim.getSummary().totalValue;
    expect(beforeValue).toBe(MATERIALS[MaterialId.DUST].sellValue + MATERIALS[MaterialId.WATER].sellValue);

    let reacted = false;
    for (let i = 0; i < 40; i++) {
      sim.step();
      if (sim.getCount(MaterialId.CLAY) > 0) {
        reacted = true;
        break;
      }
    }

    expect(reacted).toBe(true);
    expect(sim.getCount(MaterialId.CLAY)).toBe(1);
    expect(sim.getSummary().totalValue).toBe(MATERIALS[MaterialId.CLAY].sellValue);
    expect(sim.getSummary().totalValue).toBeGreaterThan(beforeValue);
  });

  it('sends Steam rising to the top of the workspace', () => {
    const sim = new DustSimulation(12, 12);
    sim.setCell(sim.index(6, 11), MaterialId.STEAM);

    for (let i = 0; i < 40; i++) {
      sim.step();
    }

    expect(sim.getCount(MaterialId.STEAM)).toBe(1);
    // Should be near the top row
    let foundNearTop = false;
    for (let y = 0; y <= 2; y++) {
      for (let x = 0; x < 12; x++) {
        if (sim.cells[sim.index(x, y)] === MaterialId.STEAM) {
          foundNearTop = true;
        }
      }
    }
    expect(foundNearTop).toBe(true);
  });

  it('respects available funds when painting paid materials and refunds exact value on erase', () => {
    const sim = new DustSimulation(16, 16);
    const waterCost = MATERIALS[MaterialId.WATER].buyCost!;
    // Only enough money for 2 Water particles
    const painted = sim.paintDisc(8, 8, 2, MaterialId.WATER, waterCost * 2);
    expect(painted.placed).toBe(2);
    expect(painted.spent).toBe(waterCost * 2);

    const erased = sim.eraseDisc(8, 8, 3);
    expect(erased.removed).toBe(2);
    expect(erased.refunded).toBe(waterCost * 2);
  });

  it('preserves particles when upgrading workspace size and cashes out cleanly on sellAll', () => {
    const sim = new DustSimulation(12, 12);
    sim.setCell(sim.index(5, 11), MaterialId.OBSIDIAN);
    sim.setCell(sim.index(6, 11), MaterialId.GEODE);

    sim.resize(24, 24);
    expect(sim.width).toBe(24);
    expect(sim.height).toBe(24);
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(1);
    expect(sim.getCount(MaterialId.GEODE)).toBe(1);

    const sold = sim.sellAll();
    expect(sold.particlesSold).toBe(2);
    expect(sold.totalValue).toBe(
      MATERIALS[MaterialId.OBSIDIAN].sellValue + MATERIALS[MaterialId.GEODE].sellValue
    );
    expect(sim.getSummary().totalParticles).toBe(0);
  });

  it('spawns exactly 1 pixel when painting with starter brush radius 0', () => {
    const sim = new DustSimulation(16, 16);
    const painted = sim.paintDisc(8, 8, 0, MaterialId.DUST, 0);
    expect(painted.placed).toBe(1);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);
  });

  it('filters erased materials by category and refunds exact sell values', () => {
    const sim = new DustSimulation(16, 16);
    sim.setCell(sim.index(7, 8), MaterialId.DUST); // base
    sim.setCell(sim.index(8, 8), MaterialId.SLAG); // intermediate
    sim.setCell(sim.index(9, 8), MaterialId.CLAY); // keystone

    // Erase only intermediate materials
    const res1 = sim.eraseDisc(8, 8, 2, {
      base: false,
      intermediate: true,
      keystone: false,
    });
    expect(res1.removed).toBe(1);
    expect(res1.refunded).toBe(MATERIALS[MaterialId.SLAG].sellValue);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);
    expect(sim.getCount(MaterialId.SLAG)).toBe(0);
    expect(sim.getCount(MaterialId.CLAY)).toBe(1);

    // Erase basic + keystone materials
    const res2 = sim.eraseDisc(8, 8, 2, {
      base: true,
      intermediate: false,
      keystone: true,
    });
    expect(res2.removed).toBe(2);
    expect(res2.refunded).toBe(
      MATERIALS[MaterialId.DUST].sellValue + MATERIALS[MaterialId.CLAY].sellValue
    );
    expect(sim.getSummary().totalParticles).toBe(0);
  });

  it('buoys Ion Mist above Steam and diffuses standard gases horizontally past 1px films without clogging', () => {
    expect(MATERIALS[MaterialId.MIST].density).toBeLessThan(
      MATERIALS[MaterialId.STEAM].density
    );

    // 1) Ion Mist trapped beneath Steam rises above Steam cleanly
    const buoySim = new DustSimulation(12, 12, WORLD_1_DEF);
    buoySim.paintWallLine(4, 2, 8, 2, 0, WALL_COST * 10, WallType.STONE);
    buoySim.paintWallLine(4, 2, 4, 8, 0, WALL_COST * 10, WallType.STONE);
    buoySim.paintWallLine(8, 2, 8, 8, 0, WALL_COST * 10, WallType.STONE);
    for (let x = 5; x <= 7; x++) {
      buoySim.setCell(buoySim.index(x, 3), MaterialId.STEAM);
      buoySim.setCell(buoySim.index(x, 4), MaterialId.MIST);
    }
    for (let t = 0; t < 20; t++) {
      buoySim.step(0);
    }
    let mistYSum = 0;
    let steamYSum = 0;
    for (let y = 0; y < buoySim.height; y++) {
      for (let x = 0; x < buoySim.width; x++) {
        const m = buoySim.cells[buoySim.index(x, y)];
        if (m === MaterialId.MIST) mistYSum += y;
        if (m === MaterialId.STEAM) steamYSum += y;
      }
    }
    expect(mistYSum).toBeLessThan(steamYSum);

    // 2) A 1px vertical film of Ion Mist between Steam and Salt does NOT wall off Steam
    const diffSim = new DustSimulation(12, 10, WORLD_1_DEF);
    // Horizontal tunnel sealed top & bottom: Salt on right, 1px Ion Mist curtain, Steam on left
    diffSim.paintWallLine(1, 4, 10, 4, 0, WALL_COST * 20, WallType.STONE);
    diffSim.paintWallLine(1, 6, 10, 6, 0, WALL_COST * 20, WallType.STONE);
    diffSim.paintWallLine(1, 5, 1, 5, 0, WALL_COST * 2, WallType.STONE);
    diffSim.paintWallLine(10, 5, 10, 5, 0, WALL_COST * 2, WallType.STONE);
    diffSim.setCell(diffSim.index(2, 5), MaterialId.STEAM);
    diffSim.setCell(diffSim.index(3, 5), MaterialId.STEAM);
    diffSim.setCell(diffSim.index(4, 5), MaterialId.STEAM);
    diffSim.setCell(diffSim.index(5, 5), MaterialId.MIST); // 1px film
    diffSim.setCell(diffSim.index(6, 5), MaterialId.SALT);
    diffSim.setCell(diffSim.index(7, 5), MaterialId.SALT);
    diffSim.setCell(diffSim.index(8, 5), MaterialId.SALT);

    for (let t = 0; t < 80; t++) {
      diffSim.step(0);
    }
    // Steam must diffuse past the 1px Ion Mist film and react with Salt
    expect(diffSim.getCount(MaterialId.MIST)).toBeGreaterThan(1);
    expect(diffSim.getCount(MaterialId.SALT)).toBeLessThan(3);
  });
});

describe('Phase 0–4 progression & gating', () => {
  it('defines Phases 0 through 4 with exact unlock prices and material unlocks', () => {
    expect(PHASE_TIERS.map((p) => p.phase)).toEqual([0, 1, 2, 3, 4]);
    expect(PHASE_TIERS.map((p) => p.cost)).toEqual([
      0,
      3_500,
      180_000,
      5_500_000,
      1_000_000_000,
    ]);
    expect(WORLD_2_DEF.phases.map((p) => p.cost)).toEqual([
      0,
      3_500,
      180_000,
      5_500_000,
      1_000_000_000,
    ]);
    expect(MATERIALS[MaterialId.QUARTZ].multiplier).toBe(4);
    expect(MATERIALS[MaterialId.QUARTZ].sellValue).toBe(50_920);
    expect(WORLD_2_DEF.materials[W2MaterialId.LEY_RUNE].multiplier).toBe(4);
    expect(WORLD_2_DEF.materials[W2MaterialId.LEY_RUNE].sellValue).toBe(2_804);
    expect(WORLD_2_DEF.materials[W2MaterialId.STARSTONE].multiplier).toBe(4);
    expect(WORLD_2_DEF.materials[W2MaterialId.STARSTONE].sellValue).toBe(50_920);

    expect(Array.from(getUnlockedMaterialsForPhase(0))).toEqual([MaterialId.DUST]);
    expect(getUnlockedMaterialsForPhase(1).has(MaterialId.WATER)).toBe(true);
    expect(getUnlockedMaterialsForPhase(1).has(MaterialId.MAGMA)).toBe(false);

    const phase2 = getUnlockedMaterialsForPhase(2);
    expect(phase2.has(MaterialId.MAGMA)).toBe(true);
    expect(phase2.has(MaterialId.SALT)).toBe(false);
    expect(WALL_UNLOCK_PHASE).toBe(2);
    expect(WALL_COST).toBe(100);
    expect(GRATE_UNLOCK_PHASE).toBe(3);
    expect(GRATE_COST).toBe(100);

    expect(getUnlockedMaterialsForPhase(3).has(MaterialId.SALT)).toBe(true);
    expect(getUnlockedMaterialsForPhase(3).has(MaterialId.CARBON)).toBe(false);
    expect(getUnlockedMaterialsForPhase(4).has(MaterialId.CARBON)).toBe(true);
    expect(HARDWARE_UNLOCK_PHASE).toBe(3);
  });

  it('gates Brush and Workspace upgrades behind their required Phases', () => {
    expect(BRUSH_TIERS.map((b) => b.requiredPhase)).toEqual([0, 1, 2, 3, 4]);
    expect(WORKSPACE_TIERS.map((w) => w.requiredPhase)).toEqual([0, 1, 2, 3, 4, 4]);
    expect(BRUSH_TIERS[4].cost).toBe(5_000_000_000);
    expect(WORKSPACE_TIERS[4].cost).toBe(5_000_000_000);
  });

  it('migrates legacy saves without a phase field accurately', () => {
    expect(inferLegacyPhase([MaterialId.DUST], 0, 0)).toBe(0);
    expect(inferLegacyPhase([MaterialId.DUST, MaterialId.WATER], 1, 0)).toBe(1);
    expect(inferLegacyPhase([MaterialId.DUST, MaterialId.MAGMA], 1, 1)).toBe(2);
    expect(inferLegacyPhase([MaterialId.DUST, MaterialId.SALT], 2, 2)).toBe(3);
    expect(inferLegacyPhase([MaterialId.DUST, MaterialId.CARBON], 4, 3)).toBe(4);
  });
});

describe('Phase 1B hardware (Walls, Drains, Spouts, Hardware Eraser)', () => {
  it('builds permanent non-melting Walls that survive sellAll and refund exact value via Hardware Eraser', () => {
    const sim = new DustSimulation(16, 16);
    // Place Dust where wall will go to verify exact displacement refund
    sim.setCell(sim.index(8, 10), MaterialId.DUST);

    const wallRes = sim.paintWallDisc(8, 10, 0, WALL_COST);
    expect(wallRes.placed).toBe(1);
    expect(wallRes.spent).toBe(WALL_COST);
    expect(wallRes.refunded).toBe(MATERIALS[MaterialId.DUST].sellValue);
    expect(sim.getWallCount()).toBe(1);

    // Put Magma directly above the Wall — wall must block it and never melt
    sim.paintWallDisc(7, 10, 0, WALL_COST);
    sim.paintWallDisc(9, 10, 0, WALL_COST);
    sim.setCell(sim.index(8, 9), MaterialId.MAGMA);
    for (let i = 0; i < 10; i++) {
      sim.step(0);
    }
    expect(sim.getWallCount()).toBe(3);

    // Material eraser never removes walls
    sim.eraseDisc(8, 10, 2);
    expect(sim.getWallCount()).toBe(3);

    // sellAll clears loose particles while preserving walls
    sim.setCell(sim.index(2, 2), MaterialId.DUST);
    const sold = sim.sellAll();
    expect(sold.particlesSold).toBeGreaterThanOrEqual(1);
    expect(sim.getWallCount()).toBe(3);

    // Hardware eraser removes walls for exact WALL_COST refund and leaves loose Dust intact
    sim.setCell(sim.index(8, 8), MaterialId.DUST);
    const hwErase = sim.eraseHardwareDisc(8, 10, 1);
    expect(hwErase.removedWalls).toBe(3);
    expect(hwErase.refunded).toBe(WALL_COST * 3);
    expect(sim.getWallCount()).toBe(0);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);
  });

  it('runs Filtered Drains instantly every tick, upgrades independently, and refunds exact investment', () => {
    expect(DEFAULT_DRAIN_FILTER).toEqual({
      base: true,
      intermediate: true,
      keystone: true,
    });
    const sim = new DustSimulation(20, 20);
    const placed = sim.placeDrain(
      10,
      10,
      { base: false, intermediate: false, keystone: true },
      DRAIN_BASE_COST
    );
    expect(placed).not.toBeNull();
    const drainId = placed!.node.id;

    // Place Dust (base) and Obsidian (keystone) inside drain radius r=1
    sim.setCell(sim.index(10, 10), MaterialId.OBSIDIAN);
    sim.setCell(sim.index(11, 10), MaterialId.DUST);

    // Single tick immediately collects Obsidian while leaving Dust alone
    const tickRes = sim.step(0);
    expect(tickRes.autoSoldParticles).toBe(1);
    expect(tickRes.autoSoldValue).toBe(MATERIALS[MaterialId.OBSIDIAN].sellValue);
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(0);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);

    // Independent size upgrade increases radius and investedCost (doubles radius & cost)
    expect(DRAIN_SIZE_TIERS.map((t) => t.radius)).toEqual([2, 4, 8, 16, 32]);
    const nextSize = DRAIN_SIZE_TIERS[1];
    expect(nextSize.upgradeCost).toBe(DRAIN_BASE_COST);
    const upg = sim.upgradeDrainSize(drainId, nextSize.upgradeCost);
    expect(upg).not.toBeNull();
    expect(upg!.spent).toBe(nextSize.upgradeCost);
    expect(upg!.node.investedCost).toBe(DRAIN_BASE_COST + nextSize.upgradeCost);

    // Survives sellAll and resize, then downgrades cleanly before exact refund on erase
    const downDrain = sim.downgradeDrainSize(drainId);
    expect(downDrain).not.toBeNull();
    expect(downDrain!.refunded).toBe(nextSize.upgradeCost);
    expect(downDrain!.node.sizeLevel).toBe(0);
    expect(downDrain!.node.investedCost).toBe(DRAIN_BASE_COST);
    expect(sim.downgradeDrainSize(drainId)).toBeNull();

    sim.sellAll();
    sim.resize(30, 30);
    expect(sim.drains.length).toBe(1);
    const d = sim.drains[0];
    const hwErase = sim.eraseHardwareDisc(d.x, d.y, 0);
    expect(hwErase.removedDrains).toBe(1);
    expect(hwErase.refunded).toBe(DRAIN_BASE_COST);
  });

  it('emits from Material Spouts at 1 cell / 4 ticks base rate, respects funds, and doubles on each upgrade', () => {
    const sim = new DustSimulation(20, 20);
    const placed = sim.placeSpout(10, 4, MaterialId.WATER, SPOUT_BASE_COST);
    expect(placed).not.toBeNull();
    const spoutId = placed!.node.id;
    const waterCost = MATERIALS[MaterialId.WATER].buyCost!;

    // First 3 ticks: no emission yet
    for (let i = 0; i < 3; i++) {
      const r = sim.step(waterCost * 10);
      expect(r.autoSpentValue).toBe(0);
    }
    expect(sim.getCount(MaterialId.WATER)).toBe(0);

    // 4th tick: emits 1 Water and spends exact unit cost
    const tick4 = sim.step(waterCost * 10);
    expect(tick4.autoSpentValue).toBe(waterCost);
    expect(sim.getCount(MaterialId.WATER)).toBe(1);

    // Out of funds: skips emission without going negative
    for (let i = 0; i < 4; i++) {
      const r = sim.step(0);
      expect(r.autoSpentValue).toBe(0);
    }
    expect(sim.getCount(MaterialId.WATER)).toBe(1);

    // Independent throughput upgrade (Lv 1: 1 cell every 2 ticks — 2×)
    const nextRate = SPOUT_THROUGHPUT_TIERS[1];
    const upg = sim.upgradeSpoutThroughput(spoutId, nextRate.upgradeCost);
    expect(upg).not.toBeNull();
    let totalSpent = 0;
    for (let i = 0; i < 2; i++) {
      totalSpent += sim.step(waterCost * 10).autoSpentValue;
    }
    expect(totalSpent).toBe(waterCost);
    expect(sim.getCount(MaterialId.WATER)).toBe(2);

    // Verify base costs, upgrade costs, and all 6 tiers doubling throughput strictly
    expect(DRAIN_BASE_COST).toBe(50_000_000);
    expect(DRAIN_SIZE_TIERS.map((t) => t.upgradeCost)).toEqual([
      0,
      50_000_000,
      100_000_000,
      200_000_000,
      400_000_000,
    ]);
    expect(SPOUT_BASE_COST).toBe(500_000_000);
    expect(SPOUT_THROUGHPUT_TIERS.map((t) => t.upgradeCost)).toEqual([
      0,
      500_000_000,
      1_000_000_000,
      2_000_000_000,
      4_000_000_000,
      8_000_000_000,
    ]);
    expect(SPOUT_THROUGHPUT_TIERS.map((t) => t.label)).toEqual([
      '1 / 4t',
      '1 / 2t',
      '1 / tick',
      '2 / tick',
      '4 / tick',
      '8 / tick',
    ]);

    // Exact refund on removal
    const refunded = sim.removeSpout(spoutId);
    expect(refunded).toBe(SPOUT_BASE_COST + nextRate.upgradeCost);
    expect(sim.spouts.length).toBe(0);

    // upgradeAllSpoutsThroughput upgrades all non-maxed spouts by 1 tier atomically with exact investedCost
    const s1 = sim.placeSpout(6, 4, MaterialId.DUST, SPOUT_BASE_COST)!.node;
    const s2 = sim.placeSpout(12, 4, MaterialId.WATER, SPOUT_BASE_COST)!.node;
    sim.upgradeSpoutThroughput(s1.id, SPOUT_THROUGHPUT_TIERS[1].upgradeCost); // s1 lv1, s2 lv0
    const expectedAllCost =
      SPOUT_THROUGHPUT_TIERS[2].upgradeCost + SPOUT_THROUGHPUT_TIERS[1].upgradeCost;
    // Insufficient funds -> no partial mutation
    expect(sim.upgradeAllSpoutsThroughput(expectedAllCost - 1)).toBeNull();
    expect(s1.throughputLevel).toBe(1);
    expect(s2.throughputLevel).toBe(0);
    // Sufficient funds -> both advance by 1 tier with exact investedCost
    const allRes = sim.upgradeAllSpoutsThroughput(expectedAllCost);
    expect(allRes).toEqual({ upgraded: 2, spent: expectedAllCost });
    expect(s1.throughputLevel).toBe(2);
    expect(s2.throughputLevel).toBe(1);
    expect(s1.investedCost).toBe(
      SPOUT_BASE_COST +
        SPOUT_THROUGHPUT_TIERS[1].upgradeCost +
        SPOUT_THROUGHPUT_TIERS[2].upgradeCost
    );
    expect(s2.investedCost).toBe(
      SPOUT_BASE_COST + SPOUT_THROUGHPUT_TIERS[1].upgradeCost
    );
  });

  it('filters hardware erasing by Drain / Spout / Wall and supports moving placed devices', () => {
    const sim = new DustSimulation(24, 24);
    sim.paintWallDisc(10, 10, 0, WALL_COST);
    const drain = sim.placeDrain(
      10,
      10,
      { base: false, intermediate: false, keystone: true },
      DRAIN_BASE_COST
    )!;
    const spout = sim.placeSpout(14, 10, MaterialId.DUST, SPOUT_BASE_COST)!;

    // Move drain & spout to valid empty locations
    expect(sim.moveDrain(drain.node.id, 6, 6)).toBe(true);
    expect(sim.moveSpout(spout.node.id, 18, 6)).toBe(true);
    expect(sim.drains[0].x).toBe(6);
    expect(sim.drains[0].y).toBe(6);
    expect(sim.spouts[0].x).toBe(18);
    expect(sim.spouts[0].y).toBe(6);

    // Hardware erase filter with wall-only removes wall but keeps drain & spout
    const resWall = sim.eraseHardwareDisc(10, 10, 10, {
      drain: false,
      spout: false,
      wall: true,
      rift: false,
    });
    expect(resWall.removedWalls).toBe(1);
    expect(resWall.removedDrains).toBe(0);
    expect(resWall.removedSpouts).toBe(0);
    expect(sim.drains.length).toBe(1);
    expect(sim.spouts.length).toBe(1);

    // Drain-only removes drain and leaves spout
    const resDrain = sim.eraseHardwareDisc(6, 6, 2, {
      drain: true,
      spout: false,
      wall: false,
      rift: false,
    });
    expect(resDrain.removedDrains).toBe(1);
    expect(sim.drains.length).toBe(0);
    expect(sim.spouts.length).toBe(1);
  });

  it('sells only matching categories when sellAll receives a filter', () => {
    const sim = new DustSimulation(12, 12);
    sim.setCell(sim.index(2, 11), MaterialId.DUST); // base
    sim.setCell(sim.index(3, 11), MaterialId.SLAG); // intermediate
    sim.setCell(sim.index(4, 11), MaterialId.OBSIDIAN); // keystone

    // Sell only keystones
    const soldKeystone = sim.sellAll({
      base: false,
      intermediate: false,
      keystone: true,
    });
    expect(soldKeystone.particlesSold).toBe(1);
    expect(soldKeystone.totalValue).toBe(MATERIALS[MaterialId.OBSIDIAN].sellValue);
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(0);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);
    expect(sim.getCount(MaterialId.SLAG)).toBe(1);

    // Sell basic + intermediate
    const soldRest = sim.sellAll({
      base: true,
      intermediate: true,
      keystone: false,
    });
    expect(soldRest.particlesSold).toBe(2);
    expect(soldRest.totalValue).toBe(
      MATERIALS[MaterialId.DUST].sellValue + MATERIALS[MaterialId.SLAG].sellValue
    );
    expect(sim.getSummary().totalParticles).toBe(0);
  });

  it('sells only matching hardware types via sellHardware with exact refund', () => {
    const sim = new DustSimulation(20, 20);
    sim.paintWallDisc(4, 4, 0, WALL_COST);
    sim.placeDrain(8, 8, { base: false, intermediate: false, keystone: true }, DRAIN_BASE_COST);
    sim.placeSpout(12, 8, MaterialId.DUST, SPOUT_BASE_COST);

    const wallOnly = sim.sellHardware({ drain: false, spout: false, wall: true, rift: false });
    expect(wallOnly.removedWalls).toBe(1);
    expect(wallOnly.removedDrains).toBe(0);
    expect(wallOnly.removedSpouts).toBe(0);
    expect(wallOnly.refunded).toBe(WALL_COST);
    expect(sim.drains.length).toBe(1);
    expect(sim.spouts.length).toBe(1);

    const rest = sim.sellHardware({ drain: true, spout: true, wall: false, rift: false });
    expect(rest.removedDrains).toBe(1);
    expect(rest.removedSpouts).toBe(1);
    expect(rest.refunded).toBe(DRAIN_BASE_COST + SPOUT_BASE_COST);
    expect(sim.drains.length).toBe(0);
    expect(sim.spouts.length).toBe(0);
  });
});

describe('Phase 1C Reactor Blueprints (economy-safe save/load)', () => {
  it('captures the entire grid along with Walls, Drains, Spouts, and prices every cell at exact sellValue', () => {
    const sim = new DustSimulation(56, 56);
    sim.paintWallDisc(10, 20, 0, WALL_COST);
    sim.paintWallDisc(11, 20, 0, WALL_COST);
    sim.setCell(sim.index(20, 20), MaterialId.WATER);
    sim.setCell(sim.index(21, 20), MaterialId.DIAMOND);
    sim.setCell(sim.index(22, 20), MaterialId.DUST);

    const drain = sim.placeDrain(
      15,
      15,
      { base: false, intermediate: false, keystone: true },
      DRAIN_BASE_COST
    )!;
    sim.upgradeDrainSize(drain.node.id, DRAIN_SIZE_TIERS[1].upgradeCost);

    const spout = sim.placeSpout(30, 10, MaterialId.CARBON, SPOUT_BASE_COST)!;
    sim.upgradeSpoutThroughput(spout.node.id, SPOUT_THROUGHPUT_TIERS[1].upgradeCost);

    const bp = captureBlueprint(sim, 1, 0, 'Diamond Funnel');
    expect(bp.name).toBe('Diamond Funnel');
    expect(bp.size).toBe(56);
    expect(bp.wallCount).toBe(2);
    expect(bp.cellCount).toBe(3);
    expect(bp.gridBase64).toBeTruthy();
    expect(bp.drains.length).toBe(1);
    expect(bp.drains[0].sizeLevel).toBe(1);
    expect(bp.spouts.length).toBe(1);
    expect(bp.spouts[0].throughputLevel).toBe(1);
    expect(bp.spouts[0].materialId).toBe(MaterialId.CARBON);

    const expectedCellValue =
      MATERIALS[MaterialId.WATER].sellValue +
      MATERIALS[MaterialId.DIAMOND].sellValue +
      MATERIALS[MaterialId.DUST].sellValue;
    expect(bp.cellValue).toBe(expectedCellValue);

    const expectedCost =
      2 * WALL_COST +
      expectedCellValue +
      DRAIN_BASE_COST +
      DRAIN_SIZE_TIERS[1].upgradeCost +
      SPOUT_BASE_COST +
      SPOUT_THROUGHPUT_TIERS[1].upgradeCost;
    expect(bp.totalCost).toBe(expectedCost);

    // Loading restores ALL cells (including Diamond and Dust) and conserves exact net worth
    const target = new DustSimulation(56, 56);
    const startingMoney = expectedCost + 1000;
    const applied = applyBlueprint(target, bp);
    expect(target.getCount(MaterialId.WATER)).toBe(1);
    expect(target.getCount(MaterialId.DIAMOND)).toBe(1);
    expect(target.getCount(MaterialId.DUST)).toBe(1);
    expect(
      startingMoney +
        applied.netMoneyDelta +
        target.getSummary().totalValue +
        computeHardwareRefundValue(target)
    ).toBe(startingMoney);
  });

  it('handles legacy iceBase64-only blueprints safely after Ice retirement', () => {
    const ws0Len = WORKSPACE_TIERS[0].size * WORKSPACE_TIERS[0].size;
    const iceMask = new Uint8Array(ws0Len);
    iceMask[5] = 1;
    const legacyBp = {
      slotIndex: 0,
      name: 'Legacy Ice',
      workspaceLevel: 0,
      size: WORKSPACE_TIERS[0].size,
      wallsBase64: '',
      iceBase64: encodeUint8Base64(iceMask),
      wallCount: 0,
      iceCount: 0,
      drains: [],
      spouts: [],
      totalCost: 0,
      savedAt: 0,
    };

    const target = new DustSimulation(WORKSPACE_TIERS[0].size, WORKSPACE_TIERS[0].size);
    const applied = applyBlueprint(target, legacyBp);
    expect(applied.blueprintCost).toBe(0);
    expect(target.getSummary().totalParticles).toBe(0);
  });

  it('validates phase, workspace size, and funds and conserves exact net worth on load', () => {
    const source = new DustSimulation(56, 56);
    source.paintWallDisc(10, 20, 0, WALL_COST);
    source.setCell(source.index(20, 20), MaterialId.WATER);
    const drain = source.placeDrain(
      15,
      15,
      { base: false, intermediate: true, keystone: true },
      DRAIN_BASE_COST
    )!;
    source.upgradeDrainSize(drain.node.id, DRAIN_SIZE_TIERS[1].upgradeCost);
    const bp = captureBlueprint(source, 1, 0, 'Test Reactor');

    // Target workspace is smaller (36x36) with some existing loose Diamond and cash
    const target = new DustSimulation(36, 36);
    target.setCell(target.index(5, 5), MaterialId.DIAMOND);

    // Blocked if maxWorkspaceLevel < bp.workspaceLevel
    expect(
      canLoadBlueprint(bp, {
        phase: 4,
        maxWorkspaceLevel: 0,
        money: bp.totalCost,
        sim: target,
      }).ok
    ).toBe(false);

    // Blocked if phase too low for Drains (Phase 3)
    expect(
      canLoadBlueprint(bp, {
        phase: 2,
        maxWorkspaceLevel: 1,
        money: bp.totalCost,
        sim: target,
      }).ok
    ).toBe(false);

    // Blocked if projected funds < bp.totalCost
    expect(
      canLoadBlueprint(bp, {
        phase: 4,
        maxWorkspaceLevel: 1,
        money: 0,
        sim: target,
      }).ok
    ).toBe(false);

    // Succeeds when funds + current loose value >= bp.totalCost
    const startingMoney = bp.totalCost + 500;
    const netWorthBefore =
      startingMoney +
      target.getSummary().totalValue +
      computeHardwareRefundValue(target);

    expect(
      canLoadBlueprint(bp, {
        phase: 4,
        maxWorkspaceLevel: 1,
        money: startingMoney,
        sim: target,
      }).ok
    ).toBe(true);

    const applied = applyBlueprint(target, bp);
    const moneyAfter = startingMoney + applied.netMoneyDelta;
    const netWorthAfter =
      moneyAfter +
      target.getSummary().totalValue +
      computeHardwareRefundValue(target);

    // Exact conservation of net worth (zero dollars created or destroyed)
    expect(netWorthAfter).toBe(netWorthBefore);
    expect(target.width).toBe(WORKSPACE_TIERS[1].size);
    expect(target.getWallCount()).toBe(1);
    expect(target.getCount(MaterialId.WATER)).toBe(1);
    expect(target.getCount(MaterialId.DIAMOND)).toBe(0);
    expect(target.drains.length).toBe(1);
    expect(target.drains[0].sizeLevel).toBe(1);
    expect(target.drains[0].filter).toEqual({
      base: false,
      intermediate: true,
      keystone: true,
    });
  });

  it('supports wall undo/redo, clearDevices preserving walls, lowest ID reuse, and gentle snapping', () => {
    const sim = new DustSimulation(40, 40);

    // Wall undo / redo with exact refund and cost
    sim.pushWallHistory();
    sim.paintWallDisc(10, 10, 0, WALL_COST * 2);
    expect(sim.getWallCount()).toBe(1);
    expect(sim.canUndoWalls).toBe(true);

    const undoRes = sim.undoWalls(WALL_COST * 2);
    expect(undoRes.changed).toBe(true);
    expect(undoRes.refunded).toBe(WALL_COST);
    expect(undoRes.spent).toBe(0);
    expect(sim.getWallCount()).toBe(0);
    expect(sim.canRedoWalls).toBe(true);

    const redoRes = sim.redoWalls(WALL_COST * 2);
    expect(redoRes.changed).toBe(true);
    expect(redoRes.spent).toBe(WALL_COST);
    expect(sim.getWallCount()).toBe(1);

    // Lowest available ID reuse for drains & spouts
    const d1 = sim.placeDrain(10, 20, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST)!;
    const d2 = sim.placeDrain(20, 20, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST)!;
    expect(d1.node.id).toBe(1);
    expect(d2.node.id).toBe(2);
    sim.removeDrain(d1.node.id);
    const dReused = sim.placeDrain(30, 20, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST)!;
    expect(dReused.node.id).toBe(1);

    const s1 = sim.placeSpout(10, 5, MaterialId.DUST, SPOUT_BASE_COST)!;
    expect(s1.node.id).toBe(1);

    // Gentle snapping aligns within 1 cell on small grids and ignores distant positions
    const snapped = sim.snapHardwarePosition(11, 21);
    expect(snapped.x).toBe(10);
    expect(snapped.y).toBe(20);
    const notSnapped = sim.snapHardwarePosition(14, 24);
    expect(notSnapped.x).toBe(14);
    expect(notSnapped.y).toBe(24);

    // clearDevices removes drains & spouts while leaving walls intact
    const refunded = sim.clearDevices();
    expect(refunded).toBe(DRAIN_BASE_COST * 2 + SPOUT_BASE_COST);
    expect(sim.drains.length).toBe(0);
    expect(sim.spouts.length).toBe(0);
    expect(sim.getWallCount()).toBe(1);
  });

  it('supports per-spout pause, 1px hardware nudging, and #1-based spout IDs on blueprint load', () => {
    const sim = new DustSimulation(36, 36);
    const drain = sim.placeDrain(10, 20, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST)!;
    const spout = sim.placeSpout(18, 6, MaterialId.DUST, SPOUT_BASE_COST)!;

    // 1px nudge
    expect(sim.nudgeHardware('drain', drain.node.id, 1, -1)).toBe(true);
    expect(sim.drains[0].x).toBe(11);
    expect(sim.drains[0].y).toBe(19);
    expect(sim.nudgeHardware('spout', spout.node.id, -1, 1)).toBe(true);
    expect(sim.spouts[0].x).toBe(17);
    expect(sim.spouts[0].y).toBe(7);

    // Pause spout: must not emit over 16 ticks
    expect(sim.toggleSpoutPaused(spout.node.id)).toBe(true);
    for (let i = 0; i < 16; i++) {
      sim.step(0);
    }
    expect(sim.getCount(MaterialId.DUST)).toBe(0);

    // Resume spout: emits on 4th tick
    expect(sim.toggleSpoutPaused(spout.node.id)).toBe(false);
    for (let i = 0; i < 4; i++) {
      sim.step(0);
    }
    expect(sim.getCount(MaterialId.DUST)).toBe(1);

    // Blueprint apply assigns spout ID starting at #1 (not offset by drain count)
    const bp = captureBlueprint(sim, 0, 0, 'ID Check');
    const target = new DustSimulation(36, 36);
    applyBlueprint(target, bp);
    expect(target.drains[0].id).toBe(1);
    expect(target.spouts[0].id).toBe(1);
  });

  it('supports optional specific-material filtering on Drains and preserves it in blueprints', () => {
    const sim = new DustSimulation(20, 20);
    const placed = sim.placeDrain(10, 10, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST)!;
    const drainId = placed.node.id;
    // Upgrade to r=4 so Steam's max 1-tick horizontal drift (dispersion 4) stays inside the drain
    expect(sim.upgradeDrainSize(drainId, Infinity)).not.toBeNull();

    // Restrict drain to Steam only (even though Ion Mist is also an Intermediate)
    expect(sim.setDrainMaterialFilter(drainId, [MaterialId.STEAM])).toBe(true);
    sim.setCell(sim.index(10, 10), MaterialId.STEAM);
    sim.setCell(sim.index(11, 10), MaterialId.MIST);
    sim.setCell(sim.index(9, 10), MaterialId.DUST);

    const res = sim.step(0);
    expect(res.autoSoldParticles).toBe(1);
    expect(res.autoSoldValue).toBe(MATERIALS[MaterialId.STEAM].sellValue);
    expect(sim.getCount(MaterialId.STEAM)).toBe(0);
    expect(sim.getCount(MaterialId.MIST)).toBe(1);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);

    // Empty specific list collects nothing
    expect(sim.setDrainMaterialFilter(drainId, [])).toBe(true);
    sim.setCell(sim.index(10, 10), MaterialId.STEAM);
    const emptyRes = sim.step(0);
    expect(emptyRes.autoSoldParticles).toBe(0);

    // Blueprint capture & load preserves specific materialFilter
    expect(
      sim.setDrainMaterialFilter(drainId, [MaterialId.STEAM, MaterialId.DIAMOND])
    ).toBe(true);
    const bp = captureBlueprint(sim, 0, 0, 'Steam Vent');
    expect(bp.drains[0].materialFilter).toEqual([
      MaterialId.STEAM,
      MaterialId.DIAMOND,
    ]);

    const target = new DustSimulation(20, 20);
    applyBlueprint(target, bp);
    expect(target.drains[0].materialFilter).toEqual([
      MaterialId.STEAM,
      MaterialId.DIAMOND,
    ]);

    // Clearing back to undefined restores category filtering
    expect(sim.setDrainMaterialFilter(drainId, undefined)).toBe(true);
    expect(sim.drains[0].materialFilter).toBeUndefined();
    sim.setCell(sim.index(10, 10), MaterialId.DUST);
    const restoredRes = sim.step(0);
    expect(restoredRes.autoSoldParticles).toBeGreaterThanOrEqual(1);
  });

  it('supports specific-material filtering in eraseDisc/eraseLine and sellAll (plus empty list)', () => {
    const sim = new DustSimulation(20, 20);
    sim.setCell(sim.index(5, 5), MaterialId.OBSIDIAN);
    sim.setCell(sim.index(6, 5), MaterialId.DIAMOND);
    sim.setCell(sim.index(7, 5), MaterialId.DUST);

    // Empty specific filter erases nothing
    const emptyErase = sim.eraseLine(5, 5, 7, 5, 1, ALL_ERASER_FILTER, []);
    expect(emptyErase).toEqual({ removed: 0, refunded: 0 });
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(1);
    expect(sim.getCount(MaterialId.DIAMOND)).toBe(1);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);

    // Erase only Diamond while keeping Obsidian (same keystone category) and Dust
    const onlyDiamond = sim.eraseLine(
      5,
      5,
      7,
      5,
      1,
      ALL_ERASER_FILTER,
      [MaterialId.DIAMOND]
    );
    expect(onlyDiamond.removed).toBe(1);
    expect(onlyDiamond.refunded).toBe(MATERIALS[MaterialId.DIAMOND].sellValue);
    expect(sim.getCount(MaterialId.DIAMOND)).toBe(0);
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(1);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);

    // Empty specific sell filter sells nothing
    const emptySell = sim.sellAll(ALL_ERASER_FILTER, []);
    expect(emptySell).toEqual({ totalValue: 0, particlesSold: 0, breakdown: [] });

    // Sell only Obsidian while keeping Dust (and another keystone if present)
    sim.setCell(sim.index(8, 5), MaterialId.GEODE);
    const onlyObsidian = sim.sellAll(ALL_ERASER_FILTER, [MaterialId.OBSIDIAN]);
    expect(onlyObsidian.particlesSold).toBe(1);
    expect(onlyObsidian.totalValue).toBe(MATERIALS[MaterialId.OBSIDIAN].sellValue);
    expect(sim.getCount(MaterialId.OBSIDIAN)).toBe(0);
    expect(sim.getCount(MaterialId.GEODE)).toBe(1);
    expect(sim.getCount(MaterialId.DUST)).toBe(1);
  });

  it('preserves wall undo stack when funds are too low and records wall sells in undo history', () => {
    const sim = new DustSimulation(20, 20);
    sim.pushWallHistory();
    sim.paintWallDisc(10, 10, 0, WALL_COST);
    expect(sim.getWallCount()).toBe(1);

    // Selling walls via Sell Filter records undo history
    const sold = sim.sellHardware({ drain: false, spout: false, wall: true, rift: false });
    expect(sold.removedWalls).toBe(1);
    expect(sold.refunded).toBe(WALL_COST);
    expect(sim.getWallCount()).toBe(0);
    expect(sim.canUndoWalls).toBe(true);

    // Attempting undo without enough funds must fail gracefully AND preserve the undo stack
    const failedUndo = sim.undoWalls(0);
    expect(failedUndo.changed).toBe(false);
    expect(sim.canUndoWalls).toBe(true);
    expect(sim.canRedoWalls).toBe(false);

    // Once funds are available, undo succeeds and restores the wall
    const okUndo = sim.undoWalls(WALL_COST);
    expect(okUndo.changed).toBe(true);
    expect(okUndo.spent).toBe(WALL_COST);
    expect(sim.getWallCount()).toBe(1);
  });

  it('keeps keystone recipe tips in sync with multipliers and handles corrupt base64/saves safely', () => {
    for (const rule of REACTIONS) {
      const prod = MATERIALS[rule.product];
      if (!rule.transformOnly && prod.category === 'keystone') {
        expect(rule.tip).toContain(`${prod.multiplier}×`);
      }
    }

    // Corrupt base64 returns empty buffer instead of throwing
    expect(decodeUint8Base64('!!!not-valid-base64!!!')).toEqual(new Uint8Array(0));

    // Persistence sanitization: rejects non-base/Ice spout materials, normalizes investedCost,
    // and recomputes blueprint wall/ice counts & totalCost from actual masks
    const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      } as Storage,
    });

    try {
      const ws0Len = WORKSPACE_TIERS[0].size * WORKSPACE_TIERS[0].size;
      const wallMask = new Uint8Array(ws0Len);
      wallMask[0] = 1;
      wallMask[1] = 1;
      const legacyGrid = new Uint8Array(ws0Len);
      legacyGrid[4] = 17; // retired legacy Ice cell -> refunded $30 and cleared
      legacyGrid[5] = 17; // retired legacy Ice cell -> refunded $30 and cleared
      legacyGrid[6] = MaterialId.DUST;

      store.set(
        'dust_game_save_v1',
        JSON.stringify({
          version: 1,
          money: 1000,
          phase: 4,
          workspaceLevel: 0,
          gridBase64: encodeUint8Base64(legacyGrid),
          discoveredRecipes: ['clay', 'melt-ice', 'melt-ice-magma'],
          drains: [
            {
              id: 1,
              x: 5,
              y: 5,
              sizeLevel: 1,
              filter: DEFAULT_DRAIN_FILTER,
              investedCost: 999_999_999_999,
            },
          ],
          spouts: [
            {
              id: 1,
              x: 10,
              y: 5,
              materialId: 17, // retired legacy Ice -> falls back to Dust
              throughputLevel: 0,
              investedCost: 1,
            },
          ],
          blueprints: [
            {
              slotIndex: 0,
              name: 'Tampered',
              workspaceLevel: 0,
              wallsBase64: encodeUint8Base64(wallMask),
              wallCount: 0, // lied in JSON
              drains: [],
              spouts: [
                { id: 1, x: 10, y: 5, materialId: MaterialId.DIAMOND, throughputLevel: 0 },
              ],
            },
            null,
            null,
          ],
        })
      );

      const loaded = loadGame();
      expect(loaded).not.toBeNull();
      expect(loaded!.money).toBe(1000 + 2 * 30);
      expect(loaded!.discoveredRecipes).toEqual(['clay']);
      const decodedGrid = decodeUint8Base64(loaded!.gridBase64);
      expect(decodedGrid[4]).toBe(0);
      expect(decodedGrid[5]).toBe(0);
      expect(decodedGrid[6]).toBe(MaterialId.DUST);
      expect(loaded!.drains[0].investedCost).toBe(
        DRAIN_BASE_COST + DRAIN_SIZE_TIERS[1].upgradeCost
      );
      expect(loaded!.spouts[0].materialId).toBe(MaterialId.DUST);
      expect(loaded!.spouts[0].investedCost).toBe(SPOUT_BASE_COST);

      const bp = loaded!.blueprints[0]!;
      expect(bp.wallCount).toBe(2);
      expect(bp.iceCount).toBe(0);
      expect(bp.spouts[0].materialId).toBe(MaterialId.DUST);
      expect(bp.totalCost).toBe(2 * WALL_COST + SPOUT_BASE_COST);
    } finally {
      if (prevDesc) {
        Object.defineProperty(globalThis, 'localStorage', prevDesc);
      } else {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });
});

describe('Phase 2: Multi-World Engine & World 2 (Fantasy & Magic)', () => {
  it('upholds all GEMINI.md economy invariants for World 2 materials and reactions', () => {
    expect(WORLD_2_PORTAL_COST).toBe(1_000_000_000_000);
    const starter = WORLD_2_DEF.materials[WORLD_2_DEF.starterMaterialId];
    expect(starter.buyCost).toBe(0);
    expect(starter.sellValue).toBeGreaterThan(0);

    for (const id of WORLD_2_DEF.baseMaterialIds) {
      if (id === WORLD_2_DEF.starterMaterialId) continue;
      const mat = WORLD_2_DEF.materials[id];
      expect(mat.buyCost).not.toBeNull();
      expect(mat.sellValue).toBe(mat.buyCost);
      expect(mat.costSum).toBe(mat.buyCost);
    }

    for (const rule of WORLD_2_DEF.reactions) {
      const a = WORLD_2_DEF.materials[rule.a];
      const b = WORLD_2_DEF.materials[rule.b];
      const product = WORLD_2_DEF.materials[rule.product];

      if (rule.kind === 'drop-charge' || rule.kind === 'aura') {
        expect(product.multiplier).toBe(1);
        expect(product.costSum).toBe(a.costSum);
        expect(product.sellValue).toBe(product.costSum);
        expect(product.sellValue).toBeGreaterThanOrEqual(a.sellValue);
        continue;
      }

      const expectedCostSum = a.costSum + b.costSum;
      expect(product.costSum).toBe(expectedCostSum);

      if (product.category === 'intermediate') {
        expect(product.multiplier).toBe(1);
        expect(product.sellValue).toBe(expectedCostSum);
      } else if (product.category === 'keystone') {
        expect(product.multiplier).toBeGreaterThan(1);
        expect(product.sellValue).toBe(expectedCostSum * product.multiplier);
        expect(rule.tip).toContain(`${product.multiplier}×`);
      }

      expect(product.sellValue).toBeGreaterThanOrEqual(a.sellValue + b.sellValue);
    }
  });

  it('drop-charges Moonstone into Comet after falling 14+ cells and Void Ash into Singularity after 35+ cells', () => {
    const sim = new DustSimulation(20, 42, WORLD_2_DEF);
    sim.setCell(sim.index(10, 2), W2MaterialId.MOONSTONE);
    sim.setCell(sim.index(14, 2), W2MaterialId.VOID_ASH);

    // After 10 ticks, neither has fallen past its threshold
    for (let i = 0; i < 10; i++) {
      sim.step(0);
    }
    expect(sim.getCount(W2MaterialId.COMET)).toBe(0);
    expect(sim.getCount(W2MaterialId.SINGULARITY)).toBe(0);

    // After 10 more ticks (20 total), Moonstone -> Comet (14+), Void Ash still charging (< 35)
    let cometDiscovered = false;
    let singularityDiscovered = false;
    for (let i = 0; i < 10; i++) {
      const res = sim.step(0);
      if (res.triggeredRecipes.includes('w2-comet')) cometDiscovered = true;
      if (res.triggeredRecipes.includes('w2-singularity')) singularityDiscovered = true;
    }
    expect(sim.getCount(W2MaterialId.COMET)).toBe(1);
    expect(sim.getCount(W2MaterialId.SINGULARITY)).toBe(0);
    expect(cometDiscovered).toBe(true);
    expect(singularityDiscovered).toBe(false);

    // After 18 more ticks (38 total), Void Ash has dropped 35+ cells -> Singularity
    for (let i = 0; i < 18; i++) {
      const res = sim.step(0);
      if (res.triggeredRecipes.includes('w2-singularity')) singularityDiscovered = true;
    }
    expect(sim.getCount(W2MaterialId.SINGULARITY)).toBe(1);
    expect(singularityDiscovered).toBe(true);
  });

  it('drives Zephyr rightward and Astral Wind leftward via bidirectional leyline drift', () => {
    const sim = new DustSimulation(36, 20, WORLD_2_DEF);
    sim.setCell(sim.index(4, 10), W2MaterialId.ZEPHYR);
    sim.setCell(sim.index(31, 10), W2MaterialId.ASTRAL_WIND);

    for (let i = 0; i < 20; i++) {
      sim.step(0);
    }

    let zephyrX = -1;
    let astralX = -1;
    for (let y = 0; y < sim.height; y++) {
      for (let x = 0; x < sim.width; x++) {
        const m = sim.cells[sim.index(x, y)];
        if (m === W2MaterialId.ZEPHYR) zephyrX = x;
        if (m === W2MaterialId.ASTRAL_WIND) astralX = x;
      }
    }
    expect(zephyrX).toBeGreaterThan(10);
    expect(astralX).toBeLessThan(25);
  });

  it('transmutes nearby Elixir into Aetherium via Ley Rune catalytic aura without consuming the Rune', () => {
    const sim = new DustSimulation(16, 16, WORLD_2_DEF);
    // Solid Ley Rune at (8, 14) with a Magic Wall basin of Elixir directly beneath it (inside r=3)
    sim.paintWallLine(5, 13, 5, 15, 0, MAGIC_WALL_COST * 10, WallType.MAGIC_RED);
    sim.paintWallLine(11, 13, 11, 15, 0, MAGIC_WALL_COST * 10, WallType.MAGIC_RED);
    sim.setCell(sim.index(8, 14), W2MaterialId.LEY_RUNE);
    for (let x = 6; x <= 10; x++) {
      sim.setCell(sim.index(x, 15), W2MaterialId.ELIXIR);
    }

    let auraTriggered = false;
    for (let i = 0; i < 200; i++) {
      const res = sim.step(0);
      if (res.triggeredRecipes.includes('w2-aetherium')) {
        auraTriggered = true;
        break;
      }
    }

    expect(auraTriggered).toBe(true);
    expect(sim.getCount(W2MaterialId.LEY_RUNE)).toBe(1);
    expect(sim.getCount(W2MaterialId.AETHERIUM)).toBeGreaterThan(0);
  });

  it('supports 3-color Magic Walls with manual toggles, lossless stasis, normalized costs, and exact blueprint/refund accounting', () => {
    const sim = new DustSimulation(20, 20, WORLD_2_DEF);

    // Paint a Red Magic Wall shelf at y=10 (3 cells) costing 3 * MAGIC_WALL_COST
    const painted = sim.paintWallLine(8, 10, 10, 10, 0, MAGIC_WALL_COST * 10, WallType.MAGIC_RED);
    expect(painted.placed).toBe(3);
    expect(painted.spent).toBe(3 * MAGIC_WALL_COST);
    expect(sim.getWallValue()).toBe(3 * MAGIC_WALL_COST);

    // Default gate is CLOSED: Moonstone placed above sits on the Magic Wall
    sim.setCell(sim.index(9, 9), W2MaterialId.MOONSTONE);
    for (let i = 0; i < 6; i++) sim.step(0);
    expect(sim.cells[sim.index(9, 9)]).toBe(W2MaterialId.MOONSTONE);

    // Open Red gate -> Moonstone falls straight through!
    sim.toggleMagicGate(0);
    expect(sim.isMagicGateClosed(0)).toBe(false);
    for (let i = 0; i < 12; i++) sim.step(0);
    expect(sim.cells[sim.index(9, 19)]).toBe(W2MaterialId.MOONSTONE);

    // Lossless stasis: particle inside a closed Magic Wall is frozen (never deleted!)
    sim.setCell(sim.index(9, 10), W2MaterialId.VOID_ASH);
    sim.setMagicGateConfig(0, { mode: 'closed' });
    for (let i = 0; i < 5; i++) sim.step(0);
    expect(sim.cells[sim.index(9, 10)]).toBe(W2MaterialId.VOID_ASH);
    expect(sim.getCount(W2MaterialId.VOID_ASH)).toBe(1);

    // Blue gate toggles independently between open and closed
    sim.setMagicGateConfig(1, { mode: 'open' });
    expect(sim.isMagicGateClosed(1)).toBe(false);
    sim.toggleMagicGate(1);
    expect(sim.isMagicGateClosed(1)).toBe(true);

    // Blueprint capture/apply conserves exact net worth for Magic Walls + cells + gate configs
    sim.setMagicGateConfig(1, { mode: 'open' });
    const bp = captureBlueprint(sim, 0, 0, 'Gate Shutter');
    expect(bp.magicWallCount).toBe(3);
    const expectedCellValue =
      WORLD_2_DEF.materials[W2MaterialId.MOONSTONE].sellValue +
      WORLD_2_DEF.materials[W2MaterialId.VOID_ASH].sellValue;
    expect(bp.totalCost).toBe(3 * MAGIC_WALL_COST + expectedCellValue);

    const target = new DustSimulation(20, 20, WORLD_2_DEF);
    const applied = applyBlueprint(target, bp);
    expect(applied.blueprintCost).toBe(3 * MAGIC_WALL_COST + expectedCellValue);
    expect(target.getWallValue()).toBe(3 * MAGIC_WALL_COST);
    expect(target.getCount(W2MaterialId.VOID_ASH)).toBe(1);
    expect(target.magicGates[1].mode).toBe('open');
    expect(target.clearHardware()).toBe(3 * MAGIC_WALL_COST);
  });

  it('migrates legacy v1 saves cleanly into isolated multi-world v2 storage', () => {
    const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      } as Storage,
    });

    try {
      store.set(
        'dust_game_save_v1',
        JSON.stringify({
          version: 1,
          money: 300_000_000_000,
          phase: 4,
          workspaceLevel: 2,
          maxWorkspaceLevel: 2,
          brushLevel: 2,
        })
      );

      const migrated = loadMultiWorldGame();
      expect(migrated).not.toBeNull();
      expect(migrated!.version).toBe(2);
      expect(migrated!.activeWorld).toBe('world1');
      expect(migrated!.unlockedWorlds).toEqual(['world1']);
      expect(migrated!.worlds.world1.money).toBe(300_000_000_000);
      expect(migrated!.worlds.world1.phase).toBe(4);
      // World 2 starts completely isolated at 0
      expect(migrated!.worlds.world2.money).toBe(0);
      expect(migrated!.worlds.world2.phase).toBe(0);

      // Saving v2 with World 2 unlocked preserves both worlds independently
      migrated!.unlockedWorlds = ['world1', 'world2'];
      migrated!.activeWorld = 'world2';
      migrated!.worlds.world2.money = 42_000;
      migrated!.worlds.world2.phase = 2;
      saveMultiWorldGame(migrated!);

      const reloaded = loadMultiWorldGame();
      expect(reloaded!.activeWorld).toBe('world2');
      expect(reloaded!.unlockedWorlds).toEqual(['world1', 'world2']);
      expect(reloaded!.worlds.world1.money).toBe(300_000_000_000);
      expect(reloaded!.worlds.world2.money).toBe(42_000);
      expect(reloaded!.worlds.world2.phase).toBe(2);
    } finally {
      if (prevDesc) {
        Object.defineProperty(globalThis, 'localStorage', prevDesc);
      } else {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });

  it('disables regular Stone Walls in World 2, distinguishes Aether vs Aetherium, and keeps shared upgrade labels world-neutral', () => {
    expect(WORLD_1_DEF.supportsStoneWalls).toBe(true);
    expect(WORLD_2_DEF.supportsStoneWalls).toBe(false);
    expect(WORLD_2_DEF.supportsMagicWalls).toBe(true);

    // World 2 rejects Stone Walls while allowing Magic Walls
    const sim = new DustSimulation(20, 20, WORLD_2_DEF);
    const stoneRes = sim.paintWallDisc(10, 10, 0, WALL_COST * 5, WallType.STONE);
    expect(stoneRes.placed).toBe(0);
    expect(stoneRes.spent).toBe(0);
    expect(sim.getWallCount()).toBe(0);

    const magicRes = sim.paintWallDisc(10, 10, 0, getWallCellCost(WallType.MAGIC_BLUE) * 5, WallType.MAGIC_BLUE);
    expect(magicRes.placed).toBe(1);
    expect(magicRes.spent).toBe(getWallCellCost(WallType.MAGIC_BLUE));
    expect(sim.getWallCount()).toBe(1);

    // World 1 rejects Magic Walls
    const w1Sim = new DustSimulation(20, 20, WORLD_1_DEF);
    const w1Magic = w1Sim.paintWallDisc(10, 10, 0, MAGIC_WALL_COST * 5, WallType.MAGIC_RED);
    expect(w1Magic.placed).toBe(0);
    expect(w1Sim.getWallCount()).toBe(0);

    // Aether and Aetherium must be visually distinct (far apart in RGB space)
    const aetherColor = WORLD_2_DEF.materials[W2MaterialId.AETHER].color;
    const aetheriumColor = WORLD_2_DEF.materials[W2MaterialId.AETHERIUM].color;
    const colorDist = Math.hypot(
      aetherColor[0] - aetheriumColor[0],
      aetherColor[1] - aetheriumColor[1],
      aetherColor[2] - aetheriumColor[2]
    );
    expect(colorDist).toBeGreaterThan(120);

    // Shared Workspace & Brush labels avoid World 1-specific terminology
    const forbidden = /\b(Dust|Steam|Geode|Geodes|Diamond|Lab|Industrial|Nozzle|Flood Gate)\b/i;
    for (const tier of WORKSPACE_TIERS) {
      expect(tier.name).not.toMatch(forbidden);
      expect(tier.tagline).not.toMatch(forbidden);
    }
    for (const tier of BRUSH_TIERS) {
      expect(tier.name).not.toMatch(forbidden);
      expect(tier.tagline).not.toMatch(forbidden);
    }
  });

  it('refunds legacy Stone Walls cleanly if present in an older World 2 save', () => {
    const prevDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: (i: number) => Array.from(store.keys())[i] ?? null,
        get length() {
          return store.size;
        },
      } as Storage,
    });

    try {
      const ws0Len = WORKSPACE_TIERS[0].size * WORKSPACE_TIERS[0].size;
      const wallMask = new Uint8Array(ws0Len);
      wallMask[0] = WallType.STONE;
      wallMask[1] = WallType.STONE;
      wallMask[2] = WallType.MAGIC_RED;

      store.set(
        'dust_game_save_v2',
        JSON.stringify({
          version: 2,
          activeWorld: 'world2',
          unlockedWorlds: ['world1', 'world2'],
          wideMode: true,
          worlds: {
            world1: { money: 0, phase: 4, workspaceLevel: 0 },
            world2: {
              money: 500,
              phase: 4,
              workspaceLevel: 0,
              wallsBase64: encodeUint8Base64(wallMask),
            },
          },
        })
      );

      const loaded = loadMultiWorldGame();
      expect(loaded).not.toBeNull();
      expect(loaded!.worlds.world2.money).toBe(500 + 2 * WALL_COST);
      const decoded = decodeUint8Base64(loaded!.worlds.world2.wallsBase64);
      expect(decoded[0]).toBe(WallType.NONE);
      expect(decoded[1]).toBe(WallType.NONE);
      expect(decoded[2]).toBe(WallType.MAGIC_RED);
    } finally {
      if (prevDesc) {
        Object.defineProperty(globalThis, 'localStorage', prevDesc);
      } else {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      }
    }
  });

  it('gently snaps lines to horizontal/vertical axes and existing line endpoints', () => {
    const sim = new DustSimulation(84, 84, WORLD_2_DEF);

    // Nearly horizontal line snaps cleanly to y0
    const horiz = sim.snapLineEnd(10, 30, 40, 32);
    expect(horiz.x).toBe(40);
    expect(horiz.y).toBe(30);
    expect(horiz.axis).toBe('horizontal');

    // Nearly vertical line snaps cleanly to x0
    const vert = sim.snapLineEnd(25, 10, 23, 45);
    expect(vert.x).toBe(25);
    expect(vert.y).toBe(45);
    expect(vert.axis).toBe('vertical');

    // Deliberate diagonal (45 deg) snaps to diagonal axis cleanly
    const diag = sim.snapLineEnd(10, 10, 30, 30);
    expect(diag.x).toBe(30);
    expect(diag.y).toBe(30);
    expect(diag.axis).toBe('diagonal');

    // Nearly diagonal line snaps gently to exact 45 deg (all quadrants)
    const nearDiag = sim.snapLineEnd(10, 10, 31, 29);
    expect(Math.abs(nearDiag.x - 10)).toBe(Math.abs(nearDiag.y - 10));
    expect(nearDiag.axis).toBe('diagonal');
    const nearDiagNeg = sim.snapLineEnd(40, 40, 20, 58);
    expect(Math.abs(nearDiagNeg.x - 40)).toBe(Math.abs(nearDiagNeg.y - 40));
    expect(nearDiagNeg.axis).toBe('diagonal');

    // Deliberate gentle ramp (~20 deg) does NOT snap
    const ramp = sim.snapLineEnd(10, 20, 40, 31);
    expect(ramp.x).toBe(40);
    expect(ramp.y).toBe(31);
    expect(ramp.axis).toBeNull();

    // Draw a Magic Wall line and record its endpoints
    sim.pushWallHistory();
    sim.paintWallLine(10, 40, 35, 40, 0, MAGIC_WALL_COST * 100, WallType.MAGIC_RED);
    sim.recordLineEndpoints(10, 40, 35, 40);

    // Starting a new line near either endpoint gently snaps to exact start/end
    const nearStart = sim.snapLineStart(11, 41);
    expect(nearStart.snapped).toBe(true);
    expect(nearStart.x).toBe(10);
    expect(nearStart.y).toBe(40);

    const nearEnd = sim.snapLineStart(36, 39);
    expect(nearEnd.snapped).toBe(true);
    expect(nearEnd.x).toBe(35);
    expect(nearEnd.y).toBe(40);

    // Distant start does NOT snap
    const farAway = sim.snapLineStart(50, 50);
    expect(farAway.snapped).toBe(false);
    expect(farAway.x).toBe(50);
    expect(farAway.y).toBe(50);

    // Undoing the wall removes the snap anchor; redoing restores it
    sim.undoWalls(MAGIC_WALL_COST * 100);
    expect(sim.snapLineStart(36, 39).snapped).toBe(false);
    sim.redoWalls(MAGIC_WALL_COST * 100);
    expect(sim.snapLineStart(36, 39)).toEqual({ x: 35, y: 40, snapped: true });

    // Geometric wall endpoint detection works after loadHardware (e.g. blueprint/save load)
    const loadedSim = new DustSimulation(84, 84, WORLD_2_DEF);
    loadedSim.loadHardware(sim.walls, [], []);
    const detectedSnap = loadedSim.snapLineStart(36, 41);
    expect(detectedSnap.snapped).toBe(true);
    expect(detectedSnap.x).toBe(35);
    expect(detectedSnap.y).toBe(40);
  });
});

describe('Fixed 60 TPS timestep accumulator', () => {
  it('maintains 60 TPS across 30Hz, 60Hz, 90Hz, 120Hz, 144Hz, and 300Hz refresh rates', () => {
    for (const hz of [30, 60, 90, 120, 144, 300]) {
      const state = createFixedTimestep();
      const frameMs = 1000 / hz;
      let t = 0;
      advanceFixedTimestep(state, t); // initial mount frame

      let totalSteps = 0;
      for (let f = 1; f <= hz; f++) {
        t += frameMs;
        totalSteps += advanceFixedTimestep(state, t).steps;
      }

      expect(totalSteps).toBe(TARGET_TPS);
    }
  });

  it('bumps renderVersion on visual mutations so high-Hz idle frames can skip redraws safely', () => {
    const sim = new DustSimulation(20, 20, WORLD_2_DEF);
    const v0 = sim.renderVersion;

    // Reading summary does not dirty renderVersion
    sim.getSummary();
    expect(sim.renderVersion).toBe(v0);

    // Painting, stepping, toggling Magic Gates, selling, and resizing all bump renderVersion
    sim.setCell(sim.index(5, 5), W2MaterialId.MOONSTONE);
    const v1 = sim.renderVersion;
    expect(v1).toBeGreaterThan(v0);

    sim.step(0);
    const v2 = sim.renderVersion;
    expect(v2).toBeGreaterThan(v1);

    sim.toggleMagicGate(0);
    const v3 = sim.renderVersion;
    expect(v3).toBeGreaterThan(v2);

    sim.sellAll();
    const v4 = sim.renderVersion;
    expect(v4).toBeGreaterThan(v3);

    // Selling when already empty does not bump renderVersion unnecessarily
    sim.sellAll();
    expect(sim.renderVersion).toBe(v4);

    sim.resize(36, 36);
    expect(sim.renderVersion).toBeGreaterThan(v4);
  });

  it('avoids 0/2 micro-stutter under slight 60Hz frame jitter', () => {
    const state = createFixedTimestep();
    let t = 0;
    advanceFixedTimestep(state, t);

    for (let f = 0; f < 60; f++) {
      t += f % 2 === 0 ? 16.5 : 16.8;
      expect(advanceFixedTimestep(state, t).steps).toBe(1);
    }
  });

  it('clamps huge background-tab deltas and handles non-monotonic timestamps safely', () => {
    const state = createFixedTimestep();
    advanceFixedTimestep(state, 1000);

    // 10-second background tab pause must not spiral beyond MAX_STEPS_PER_FRAME
    const resumed = advanceFixedTimestep(state, 11_000);
    expect(resumed.steps).toBe(MAX_STEPS_PER_FRAME);
    expect(resumed.dtMs).toBeCloseTo(FIXED_STEP_MS * MAX_STEPS_PER_FRAME, 5);
    expect(state.accumulatorMs).toBeLessThan(FIXED_STEP_MS);

    // Non-monotonic (backwards) timestamp runs 0 steps without breaking state
    const skewed = advanceFixedTimestep(state, 10_950);
    expect(skewed.steps).toBe(0);
    expect(skewed.dtMs).toBe(0);
  });

  it('keeps multi-world registry, metadata, portals, and empty save initialization fully data-driven', () => {
    expect(WORLD_ORDER.length).toBeGreaterThanOrEqual(2);
    expect(isWorldId(DEFAULT_WORLD_ID)).toBe(true);
    expect(isWorldId('unknown-world')).toBe(false);

    const emptyWorlds = createAllEmptyWorldStates();
    for (const id of WORLD_ORDER) {
      const def = WORLDS[id];
      expect(def.id).toBe(id);
      expect(def.badgeLabel.length).toBeGreaterThan(0);
      expect(def.themeClass.length).toBeGreaterThan(0);
      expect(def.accentColor).toMatch(/^#/);
      expect(def.canvasBg.even).toHaveLength(3);
      expect(def.canvasBg.odd).toHaveLength(3);
      if (def.portalTo) {
        expect(isWorldId(def.portalTo.targetWorldId)).toBe(true);
        expect(def.portalTo.cost).toBeGreaterThan(0);
      }
      expect(emptyWorlds[id]).toBeDefined();
      expect(emptyWorlds[id].unlockedMaterials).toEqual([def.starterMaterialId]);
    }
  });

  it('aligns background grid box lines (9x9 interior), side midpoints, subtle center dots, and workspace sizes', () => {
    const sim = new DustSimulation(21, 21, WORLD_1_DEF);
    const data = new Uint8ClampedArray(21 * 21 * 4);
    const imageData = { data, width: 21, height: 21 } as unknown as ImageData;
    sim.renderToImageData(imageData);

    const pixelRgb = (x: number, y: number): [number, number, number] => {
      const o = (y * 21 + x) * 4;
      return [data[o], data[o + 1], data[o + 2]];
    };

    const even = WORLD_1_DEF.canvasBg.even;
    const odd = WORLD_1_DEF.canvasBg.odd;

    // Corners sit on exact multiples of 10 (1-cell shared border around 9x9 interiors)
    expect(pixelRgb(0, 0)).toEqual(even);
    expect(pixelRgb(10, 0)).toEqual(even);
    expect(pixelRgb(0, 10)).toEqual(even);
    expect(pixelRgb(10, 10)).toEqual(even);
    expect(pixelRgb(20, 20)).toEqual(even);

    // Side midpoints sit on exact +5 offsets along grid lines (4 interior cells per side)
    expect(pixelRgb(5, 0)).toEqual(even);
    expect(pixelRgb(0, 5)).toEqual(even);
    expect(pixelRgb(5, 10)).toEqual(even);
    expect(pixelRgb(10, 5)).toEqual(even);

    // Center dot sits on exact (+5, +5) cell and is much dimmer than grid lines
    const center = pixelRgb(5, 5);
    expect(center).toEqual(pixelRgb(15, 15));
    expect(center).not.toEqual(odd);
    expect(center).not.toEqual(even);
    expect(center[0] - odd[0]).toBeLessThan(even[0] - odd[0]);
    expect(center[1] - odd[1]).toBeLessThan(even[1] - odd[1]);
    expect(center[2] - odd[2]).toBeLessThan(even[2] - odd[2]);

    // Interior non-center cells stay background odd
    expect(pixelRgb(1, 1)).toEqual(odd);
    expect(pixelRgb(4, 5)).toEqual(odd);
    expect(pixelRgb(5, 4)).toEqual(odd);
    expect(pixelRgb(9, 9)).toEqual(odd);

    // Every workspace upgrade size ends cleanly on a grid border (10k + 1)
    for (const tier of WORKSPACE_TIERS) {
      expect((tier.size - 1) % 10).toBe(0);
      const areaFormatted = (tier.size * tier.size).toLocaleString('en-US');
      expect(tier.tagline).toContain(`${areaFormatted} cells`);
    }
  });

  it('formats live upgrade ETAs cleanly and hides invalid/non-positive rates', () => {
    expect(formatEta(0, 100)).toBeNull();
    expect(formatEta(-50, 100)).toBeNull();
    expect(formatEta(100, 0)).toBeNull();
    expect(formatEta(100, -10)).toBeNull();
    expect(formatEta(50, 100)).toBe('<1s');
    expect(formatEta(12_000, 1_000)).toBe('~12s');
    expect(formatEta(100_000, 1_000)).toBe('~1m 40s');
    expect(formatEta(120_000, 1_000)).toBe('~2m');
    expect(formatEta(3_900_000, 1_000)).toBe('~1h 5m');
    expect(formatEta(90_000_000, 1_000)).toBe('~1d 1h');
  });

  it('unlocks Magic Walls incrementally (Red P2, Blue P3, Gold P4) with normalized exact-refund costs', () => {
    expect(MAGIC_WALL_META.map((m) => m.unlockPhase)).toEqual([2, 3, 4]);
    expect(getWallCellCost(WallType.MAGIC_RED)).toBe(100);
    expect(getWallCellCost(WallType.MAGIC_BLUE)).toBe(100);
    expect(getWallCellCost(WallType.MAGIC_GOLD)).toBe(100);

    const sim = new DustSimulation(21, 21, WORLD_2_DEF);
    sim.paintWallDisc(1, 1, 0, 100, WallType.MAGIC_RED);
    sim.paintWallDisc(2, 1, 0, 100, WallType.MAGIC_BLUE);
    sim.paintWallDisc(3, 1, 0, 100, WallType.MAGIC_GOLD);
    expect(sim.getWallValue()).toBe(300);

    const bp = captureBlueprint(sim, 0, 0, 'Tri-Gate');
    expect(bp.totalCost).toBe(300);

    expect(
      canLoadBlueprint(bp, { phase: 2, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(false);
    expect(
      canLoadBlueprint(bp, { phase: 3, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(false);
    expect(
      canLoadBlueprint(bp, { phase: 4, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(true);

    expect(sim.clearHardware()).toBe(300);
  });

  it('brightens and tints falling drop-chargeable particles as dropDist builds', () => {
    const sim = new DustSimulation(11, 11, WORLD_2_DEF);
    const restIdx = sim.index(2, 2);
    const fallIdx = sim.index(8, 2);
    sim.setCell(restIdx, W2MaterialId.MOONSTONE, 128);
    sim.setCell(fallIdx, W2MaterialId.MOONSTONE, 128);
    sim.dropDist[fallIdx] = 10;

    const data = new Uint8ClampedArray(11 * 11 * 4);
    const imageData = { data, width: 11, height: 11 } as unknown as ImageData;
    sim.renderToImageData(imageData);

    const restO = restIdx * 4;
    const fallO = fallIdx * 4;
    const restSum = data[restO] + data[restO + 1] + data[restO + 2];
    const fallSum = data[fallO] + data[fallO + 1] + data[fallO + 2];
    expect(fallSum).toBeGreaterThan(restSum);
    // Warm shift toward amber Comet: red climbs more relative to blue
    expect(data[fallO] - data[fallO + 2]).toBeGreaterThan(data[restO] - data[restO + 2]);
  });

  it('prevents liquids from leaking through 1px diagonal walls while allowing funnel sliding', () => {
    // Sealed diagonal pocket holding Water strictly above/left of x + y = 14
    const pocketSim = new DustSimulation(16, 16, WORLD_1_DEF);
    pocketSim.paintWallLine(4, 10, 10, 4, 0, WALL_COST * 20, WallType.STONE);
    pocketSim.paintWallLine(4, 4, 4, 10, 0, WALL_COST * 20, WallType.STONE);
    pocketSim.paintWallLine(4, 4, 10, 4, 0, WALL_COST * 20, WallType.STONE);

    pocketSim.setCell(pocketSim.index(5, 5), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(6, 5), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(5, 6), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(6, 6), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(7, 5), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(5, 7), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(6, 7), MaterialId.WATER);
    pocketSim.setCell(pocketSim.index(7, 6), MaterialId.WATER);

    for (let i = 0; i < 60; i++) {
      pocketSim.step(0);
    }

    // Zero Water cells may leak past the diagonal wall (x + y > 14)
    let leaked = 0;
    for (let y = 0; y < pocketSim.height; y++) {
      for (let x = 0; x < pocketSim.width; x++) {
        if (x + y > 14 && pocketSim.cells[pocketSim.index(x, y)] === MaterialId.WATER) {
          leaked++;
        }
      }
    }
    expect(leaked).toBe(0);
    expect(pocketSim.getCount(MaterialId.WATER)).toBe(8);

    // Liquid sliding down an open 1px diagonal ramp still reaches the bottom
    const rampSim = new DustSimulation(16, 16, WORLD_1_DEF);
    rampSim.paintWallLine(3, 6, 8, 11, 0, WALL_COST * 20, WallType.STONE);
    rampSim.setCell(rampSim.index(4, 5), MaterialId.WATER);
    for (let i = 0; i < 40; i++) {
      rampSim.step(0);
    }
    let atBottom = false;
    for (let x = 0; x < rampSim.width; x++) {
      if (rampSim.cells[rampSim.index(x, 15)] === MaterialId.WATER) {
        atBottom = true;
        break;
      }
    }
    expect(atBottom).toBe(true);

    // Powder also cannot leak through a sealed 1px diagonal corner
    const powderSim = new DustSimulation(16, 16, WORLD_1_DEF);
    powderSim.paintWallLine(4, 10, 10, 4, 0, WALL_COST * 20, WallType.STONE);
    powderSim.paintWallLine(4, 4, 4, 10, 0, WALL_COST * 20, WallType.STONE);
    powderSim.paintWallLine(4, 4, 10, 4, 0, WALL_COST * 20, WallType.STONE);
    powderSim.setCell(powderSim.index(5, 8), MaterialId.DUST);
    powderSim.setCell(powderSim.index(6, 7), MaterialId.DUST);
    powderSim.setCell(powderSim.index(7, 6), MaterialId.DUST);
    for (let i = 0; i < 60; i++) powderSim.step(0);
    let powderLeaked = 0;
    for (let y = 0; y < powderSim.height; y++) {
      for (let x = 0; x < powderSim.width; x++) {
        if (x + y > 14 && powderSim.cells[powderSim.index(x, y)] === MaterialId.DUST) {
          powderLeaked++;
        }
      }
    }
    expect(powderLeaked).toBe(0);

    // Gas (standard buoyant & leyline) cannot leak upward through a sealed 1px diagonal cap
    const gasSim = new DustSimulation(16, 16, WORLD_1_DEF);
    gasSim.paintWallLine(4, 10, 10, 4, 0, WALL_COST * 20, WallType.STONE);
    gasSim.paintWallLine(10, 4, 10, 10, 0, WALL_COST * 20, WallType.STONE);
    gasSim.paintWallLine(4, 10, 10, 10, 0, WALL_COST * 20, WallType.STONE);
    gasSim.setCell(gasSim.index(9, 5), MaterialId.STEAM);
    gasSim.setCell(gasSim.index(8, 6), MaterialId.STEAM);
    gasSim.setCell(gasSim.index(7, 7), MaterialId.STEAM);
    for (let i = 0; i < 60; i++) gasSim.step(0);
    let gasLeaked = 0;
    for (let y = 0; y < gasSim.height; y++) {
      for (let x = 0; x < gasSim.width; x++) {
        if (x + y < 14 && gasSim.cells[gasSim.index(x, y)] === MaterialId.STEAM) {
          gasLeaked++;
        }
      }
    }
    expect(gasLeaked).toBe(0);

    // Solid materials (e.g., Obsidian keystone crust) also block 1px diagonal leaks
    const solidSim = new DustSimulation(16, 16, WORLD_1_DEF);
    solidSim.paintLine(4, 10, 10, 4, 0, MaterialId.OBSIDIAN, 100_000);
    solidSim.paintLine(4, 4, 4, 10, 0, MaterialId.OBSIDIAN, 100_000);
    solidSim.paintLine(4, 4, 10, 4, 0, MaterialId.OBSIDIAN, 100_000);
    solidSim.setCell(solidSim.index(5, 8), MaterialId.WATER);
    solidSim.setCell(solidSim.index(6, 7), MaterialId.WATER);
    solidSim.setCell(solidSim.index(7, 6), MaterialId.WATER);
    solidSim.setCell(solidSim.index(5, 7), MaterialId.DUST);
    for (let i = 0; i < 60; i++) solidSim.step(0);
    let solidLeaked = 0;
    for (let y = 0; y < solidSim.height; y++) {
      for (let x = 0; x < solidSim.width; x++) {
        if (x + y > 14 && solidSim.cells[solidSim.index(x, y)] !== 0) {
          solidLeaked++;
        }
      }
    }
    expect(solidLeaked).toBe(0);
  });

  it('sifts heavy powders into density layers without stalling reactions while moderating upward stream launch', () => {
    // 1) Continuous tall stream of heavy powder (Void Ash -> Singularity) onto light powder (Moonstone)
    const sim = new DustSimulation(61, 91, WORLD_2_DEF);
    const pileTopY = 58;
    for (let y = pileTopY; y < sim.height; y++) {
      for (let x = 0; x < sim.width; x++) {
        sim.setCell(sim.index(x, y), W2MaterialId.MOONSTONE);
      }
    }

    // Pour a continuous 7-wide stream from high above (y=8) for 120 ticks
    let highestLightY = pileTopY;
    for (let t = 0; t < 120; t++) {
      sim.paintDisc(30, 8, 3, W2MaterialId.VOID_ASH, 1e12);
      sim.step(0);
      for (let y = 0; y < highestLightY; y++) {
        for (let x = 0; x < sim.width; x++) {
          if (sim.cells[sim.index(x, y)] === W2MaterialId.MOONSTONE) {
            highestLightY = y;
          }
        }
      }
    }

    // Light powder may rise gently within the growing pile, but must NOT shoot up
    // the mid-air falling column into the upper stream (y < 26)
    expect(highestLightY).toBeGreaterThanOrEqual(26);

    // 2) Thick layer of heavy powder (Comet, d=86) sifts down through light powder (Moonstone, d=60)
    // and settles into density layers (Comet on bottom, Moonstone on top)
    const layerSim = new DustSimulation(21, 30, WORLD_2_DEF);
    for (let y = 16; y < 30; y++) {
      for (let x = 0; x < layerSim.width; x++) {
        layerSim.setCell(layerSim.index(x, y), W2MaterialId.MOONSTONE);
      }
    }
    for (let y = 8; y < 16; y++) {
      for (let x = 0; x < layerSim.width; x++) {
        layerSim.setCell(layerSim.index(x, y), W2MaterialId.COMET);
      }
    }
    for (let t = 0; t < 240; t++) {
      layerSim.step(0);
    }
    let cometYSum = 0;
    let cometCount = 0;
    let lightYSum = 0;
    let lightCount = 0;
    for (let y = 0; y < layerSim.height; y++) {
      for (let x = 0; x < layerSim.width; x++) {
        const m = layerSim.cells[layerSim.index(x, y)];
        if (m === W2MaterialId.COMET) {
          cometYSum += y;
          cometCount++;
        } else if (m === W2MaterialId.MOONSTONE) {
          lightYSum += y;
          lightCount++;
        }
      }
    }
    // Average Y of Comet must be significantly deeper (larger Y) than Moonstone
    expect(cometYSum / cometCount).toBeGreaterThan(lightYSum / lightCount + 6);

    // 3) Magma on Dust keeps reacting cleanly: intermediate Slag (d=78) sifts through Dust (d=60)
    // instead of forming a blocking crust at the boundary
    const reactSim = new DustSimulation(21, 30, WORLD_1_DEF);
    for (let y = 16; y < 30; y++) {
      for (let x = 0; x < reactSim.width; x++) {
        reactSim.setCell(reactSim.index(x, y), MaterialId.DUST);
      }
    }
    for (let y = 8; y < 16; y++) {
      for (let x = 0; x < reactSim.width; x++) {
        reactSim.setCell(reactSim.index(x, y), MaterialId.MAGMA);
      }
    }
    const initialMagma = reactSim.getCount(MaterialId.MAGMA);
    for (let t = 0; t < 240; t++) {
      reactSim.step(0);
    }
    // Most Magma should have reacted into Slag rather than stalling on a 2px crust
    expect(reactSim.getCount(MaterialId.SLAG)).toBeGreaterThan(initialMagma * 0.6);

    // 4) Heavy powder (Salt, d=74) still sinks cleanly through liquid (Water, d=30)
    const sinkSim = new DustSimulation(12, 20, WORLD_1_DEF);
    for (let y = 5; y < 20; y++) {
      sinkSim.setCell(sinkSim.index(6, y), MaterialId.WATER);
    }
    sinkSim.setCell(sinkSim.index(6, 4), MaterialId.SALT);
    for (let t = 0; t < 20; t++) {
      sinkSim.step(0);
    }
    expect(sinkSim.cells[sinkSim.index(6, 4)]).not.toBe(MaterialId.SALT);
  });

  it('prevents liquids from climbing falling powder towers via same-tick upward displacement chains', () => {
    for (const gap of [1, 3]) {
      const sim = new DustSimulation(61, 81, WORLD_1_DEF);
      for (let y = 75; y < 81; y++) {
        for (let x = 0; x < 61; x++) {
          sim.setCell(sim.index(x, y), MaterialId.WATER);
        }
      }
      const leftEnd = 30 - Math.ceil(gap / 2);
      const rightEnd = leftEnd + gap + 1;
      sim.paintWallLine(leftEnd - 10, 19, leftEnd, 29, 0, 1e9, WallType.STONE);
      sim.paintWallLine(rightEnd + 10, 19, rightEnd, 29, 0, 1e9, WallType.STONE);

      let highestLiquidY = 81;
      for (let t = 0; t < 180; t++) {
        sim.paintDisc(30, 18, 3, MaterialId.SALT, 1e9);
        sim.step(0);
        for (let y = 0; y < highestLiquidY; y++) {
          for (let x = 0; x < 61; x++) {
            const m = sim.cells[sim.index(x, y)];
            if (m === MaterialId.BRINE || m === MaterialId.WATER) {
              highestLiquidY = y;
            }
          }
        }
      }

      // Liquid (Water/Brine) must stay near the pool surface (well below the throat at y=29)
      expect(highestLiquidY).toBeGreaterThanOrEqual(55);
      expect(sim.getCount(MaterialId.BRINE)).toBeGreaterThan(50);
    }
  });

  it('prevents reactions across sealed 1px diagonal barriers (walls and solids) while keeping orthogonal melting', () => {
    // 1) Steam trapped under a shallow 1px diagonal Stone Wall must NOT react with Salt atop it
    const sim = new DustSimulation(24, 24, WORLD_1_DEF);
    // Shallow diagonal barrier spanning the full width (like the V funnel slope)
    sim.paintWallLine(0, 6, 23, 17, 0, 1e9, WallType.STONE);
    // Place Salt directly above the wall and Steam directly underneath it
    for (let x = 2; x <= 20; x++) {
      let wallY = -1;
      for (let y = 0; y < 24; y++) {
        if (sim.walls[sim.index(x, y)] === WallType.STONE) {
          wallY = y;
          break;
        }
      }
      if (wallY > 1 && wallY < 22) {
        sim.setCell(sim.index(x, wallY - 1), MaterialId.SALT);
        sim.setCell(sim.index(x, wallY + 1), MaterialId.STEAM);
      }
    }
    for (let t = 0; t < 60; t++) {
      sim.step(0);
    }
    expect(sim.getCount(MaterialId.MIST)).toBe(0);

    // 2) Dust above a 1px 45-degree solid (Obsidian) barrier must NOT react with Water below it
    const solidSim = new DustSimulation(16, 16, WORLD_1_DEF);
    for (let i = 0; i < 16; i++) {
      solidSim.setCell(solidSim.index(i, i), MaterialId.OBSIDIAN);
    }
    for (let i = 2; i < 14; i++) {
      solidSim.setCell(solidSim.index(i, i - 1), MaterialId.DUST);
      solidSim.setCell(solidSim.index(i - 1, i), MaterialId.WATER);
    }
    for (let t = 0; t < 40; t++) {
      solidSim.step(0);
    }
    expect(solidSim.getCount(MaterialId.CLAY)).toBe(0);
  });

  it('supports World 1 Permeable Grates blocking powders while passing liquids & gases cleanly', () => {
    expect(WORLD_1_DEF.supportsGrates).toBe(true);
    expect(WORLD_2_DEF.supportsGrates).toBe(false);

    // World 2 rejects Grates
    const w2Sim = new DustSimulation(16, 16, WORLD_2_DEF);
    expect(w2Sim.paintWallDisc(8, 8, 0, GRATE_COST * 5, WallType.GRATE).placed).toBe(0);

    // 1) Grate blocks powders (Salt) while letting liquids (Water) fall straight through
    const sim = new DustSimulation(16, 16, WORLD_1_DEF);
    const painted = sim.paintWallLine(4, 8, 12, 8, 0, GRATE_COST * 20, WallType.GRATE);
    expect(painted.placed).toBe(9);
    expect(painted.spent).toBe(9 * GRATE_COST);
    expect(sim.getWallValue()).toBe(9 * GRATE_COST);
    // Side walls (above the Grate row) so Water hits the Grate
    sim.paintWallLine(4, 4, 4, 7, 0, WALL_COST * 10, WallType.STONE);
    sim.paintWallLine(12, 4, 12, 7, 0, WALL_COST * 10, WallType.STONE);

    sim.setCell(sim.index(6, 7), MaterialId.SALT);
    sim.setCell(sim.index(10, 7), MaterialId.WATER);
    for (let t = 0; t < 20; t++) {
      sim.step(0);
    }
    // Salt must stay strictly above y=8; Water must pass through to the floor (y=15)
    let waterBelow = false;
    for (let y = 9; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const m = sim.cells[sim.index(x, y)];
        expect(m).not.toBe(MaterialId.SALT);
        if (m === MaterialId.WATER) waterBelow = true;
      }
    }
    expect(waterBelow).toBe(true);
    expect(sim.getCount(MaterialId.SALT)).toBe(1);

    // 2) Rising Steam passes straight UP through the Grate to react with Salt sitting atop it
    const mistSim = new DustSimulation(16, 16, WORLD_1_DEF);
    mistSim.paintWallLine(4, 8, 10, 8, 0, GRATE_COST * 20, WallType.GRATE);
    mistSim.paintWallLine(4, 2, 4, 7, 0, WALL_COST * 20, WallType.STONE);
    mistSim.paintWallLine(4, 9, 4, 14, 0, WALL_COST * 20, WallType.STONE);
    mistSim.paintWallLine(10, 2, 10, 7, 0, WALL_COST * 20, WallType.STONE);
    mistSim.paintWallLine(10, 9, 10, 14, 0, WALL_COST * 20, WallType.STONE);
    mistSim.paintWallLine(4, 2, 10, 2, 0, WALL_COST * 20, WallType.STONE);
    for (let x = 5; x <= 9; x++) {
      mistSim.setCell(mistSim.index(x, 7), MaterialId.SALT);
      mistSim.setCell(mistSim.index(x, 12), MaterialId.STEAM);
    }
    for (let t = 0; t < 60; t++) {
      mistSim.step(0);
    }
    expect(mistSim.getCount(MaterialId.MIST)).toBeGreaterThan(0);

    // 3) Solid keystone (Geode) formed across a Grate spawns OUTSIDE the Grate cell so gas keeps flowing
    const geodeSim = new DustSimulation(12, 12, WORLD_1_DEF);
    geodeSim.paintWallLine(3, 6, 8, 6, 0, GRATE_COST * 20, WallType.GRATE);
    geodeSim.paintWallLine(3, 2, 3, 5, 0, WALL_COST * 20, WallType.STONE);
    geodeSim.paintWallLine(3, 7, 3, 10, 0, WALL_COST * 20, WallType.STONE);
    geodeSim.paintWallLine(8, 2, 8, 5, 0, WALL_COST * 20, WallType.STONE);
    geodeSim.paintWallLine(8, 7, 8, 10, 0, WALL_COST * 20, WallType.STONE);
    for (let x = 4; x <= 7; x++) {
      geodeSim.setCell(geodeSim.index(x, 5), MaterialId.SLAG);
      geodeSim.setCell(geodeSim.index(x, 9), MaterialId.MIST);
    }
    for (let t = 0; t < 60; t++) {
      geodeSim.step(0);
    }
    expect(geodeSim.getCount(MaterialId.GEODE)).toBeGreaterThan(0);
    for (let x = 4; x <= 7; x++) {
      expect(geodeSim.cells[geodeSim.index(x, 6)]).not.toBe(MaterialId.GEODE);
    }

    // 4) Blueprint capture/load validates Phase 3 Grate gating and exact cost refund
    const bp = captureBlueprint(sim, 0, 0, 'Grate Tray');
    expect(bp.grateWallCount).toBe(9);
    expect(
      canLoadBlueprint(bp, { phase: 2, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(false);
    expect(
      canLoadBlueprint(bp, { phase: 3, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(true);
    const expectedRefund = 9 * GRATE_COST + 8 * WALL_COST;
    expect(sim.getWallValue()).toBe(expectedRefund);
    expect(sim.clearHardware()).toBe(expectedRefund);
  });

  it('exports and imports v2 and legacy v1 save JSON safely', () => {
    const worlds = createAllEmptyWorldStates();
    worlds.world1.money = 123_456;
    worlds.world1.phase = 3;
    worlds.world1.sellMaterialFilter = [MaterialId.GEODE, MaterialId.GEODE, 999, 0];

    const exported = exportSavedGameJson({
      version: 2,
      activeWorld: 'world1',
      unlockedWorlds: ['world1', 'world2'],
      wideMode: false,
      showGrid: false,
      snappingEnabled: false,
      leftyMode: true,
      worlds,
    });

    const imported = parseSavedAppStateJson(exported);
    expect(imported).not.toBeNull();
    expect(imported!.version).toBe(2);
    expect(imported!.unlockedWorlds).toEqual(['world1', 'world2']);
    expect(imported!.wideMode).toBe(false);
    expect(imported!.showGrid).toBe(false);
    expect(imported!.snappingEnabled).toBe(false);
    expect(imported!.leftyMode).toBe(true);
    expect(imported!.worlds.world1.money).toBe(123_456);
    expect(imported!.worlds.world1.phase).toBe(3);
    expect(imported!.worlds.world1.sellMaterialFilter).toEqual([MaterialId.GEODE]);

    // Legacy v1 JSON migrates cleanly to v2
    const v1Imported = parseSavedAppStateJson(
      JSON.stringify({ version: 1, wideMode: true, money: 5000, phase: 2 })
    );
    expect(v1Imported).not.toBeNull();
    expect(v1Imported!.version).toBe(2);
    expect(v1Imported!.activeWorld).toBe('world1');
    expect(v1Imported!.leftyMode).toBe(false);
    expect(v1Imported!.worlds.world1.money).toBe(5000);
    expect(v1Imported!.worlds.world1.phase).toBe(2);

    // Malformed or unknown version returns null
    expect(parseSavedAppStateJson('{bad json')).toBeNull();
    expect(parseSavedAppStateJson(JSON.stringify({ version: 99 }))).toBeNull();
  });
});

describe('Phase 2.3: Rebalanced World 2 & Arcane Rifts', () => {
  it('promotes Moonstone to Phase 0 starter, adds Quicksilver in Phase 2, and paces one mechanic per phase', () => {
    expect(WORLD_2_DEF.starterMaterialId).toBe(W2MaterialId.MOONSTONE);
    expect(WORLD_2_DEF.materials[W2MaterialId.MOONSTONE].buyCost).toBe(0);
    expect(WORLD_2_DEF.materials[W2MaterialId.MOONSTONE].costSum).toBe(1);
    expect(WORLD_2_DEF.materials[W2MaterialId.MOONSTONE].sellValue).toBe(1);

    expect(WORLD_2_DEF.materials[W2MaterialId.QUICKSILVER].buyCost).toBe(700);
    expect(WORLD_2_DEF.materials[W2MaterialId.QUICKSILVER].sellValue).toBe(700);
    expect(WORLD_2_DEF.materials[W2MaterialId.QUICKSILVER].behavior).toBe('liquid');

    // Phase 0..4 reaction counts: 1 -> 2 -> 3 -> 3 -> 3
    const byTier = [0, 1, 2, 3, 4].map(
      (t) => WORLD_2_DEF.reactions.filter((r) => r.tier === t).length
    );
    expect(byTier).toEqual([1, 2, 3, 3, 3]);

    // Verify new Phase 2/3 reactions work in simulation
    const sim = new DustSimulation(16, 16, WORLD_2_DEF);
    sim.setCell(sim.index(8, 15), W2MaterialId.QUICKSILVER);
    sim.setCell(sim.index(8, 14), W2MaterialId.MOONSTONE);
    let formedRune = false;
    for (let i = 0; i < 40; i++) {
      sim.step(0);
      if (sim.getCount(W2MaterialId.LEY_RUNE) > 0) {
        formedRune = true;
        break;
      }
    }
    expect(formedRune).toBe(true);

    const starSim = new DustSimulation(16, 16, WORLD_2_DEF);
    starSim.setCell(starSim.index(8, 15), W2MaterialId.AETHERIUM);
    starSim.setCell(starSim.index(8, 14), W2MaterialId.FLUX);
    let formedStar = false;
    for (let i = 0; i < 40; i++) {
      starSim.step(0);
      if (starSim.getCount(W2MaterialId.STARSTONE) > 0) {
        formedStar = true;
        break;
      }
    }
    expect(formedStar).toBe(true);
  });

  it('teleports matching particles via Arcane Rifts while preserving dropDist for compact acceleration loops', () => {
    expect(RIFT_BASE_COST).toBe(500_000_000);
    expect(RIFT_SIZE_TIERS.map((t) => t.radius)).toEqual([1, 2, 4, 8, 16]);
    expect(RIFT_SIZE_TIERS.map((t) => t.upgradeCost)).toEqual([
      0,
      500_000_000,
      1_000_000_000,
      2_000_000_000,
      4_000_000_000,
    ]);

    // World 1 rejects Rifts
    const w1Sim = new DustSimulation(24, 24, WORLD_1_DEF);
    expect(w1Sim.placeRift(5, 10, 5, 2, DEFAULT_RIFT_FILTER, 1e12)).toBeNull();

    // Compact vertical portal acceleration loop: 8-cell drop (< 14 minDrop) loops Moonstone
    // until dropDist reaches 14 -> Comet, then filtered Rift (Basic only) lets Comet drop out!
    const sim = new DustSimulation(24, 24, WORLD_2_DEF);
    const placed = sim.placeRift(
      12,
      10, // In
      12,
      2, // Out
      { base: true, intermediate: false, keystone: false },
      RIFT_BASE_COST
    );
    expect(placed).not.toBeNull();
    const riftId = placed!.node.id;

    sim.setCell(sim.index(12, 2), W2MaterialId.MOONSTONE);
    const valueBefore = sim.getSummary().totalValue;

    let cometFormed = false;
    for (let t = 0; t < 40; t++) {
      sim.step(0);
      if (sim.getCount(W2MaterialId.COMET) === 1) {
        cometFormed = true;
      }
    }
    expect(cometFormed).toBe(true);
    expect(sim.getCount(W2MaterialId.COMET)).toBe(1);
    expect(sim.getCount(W2MaterialId.MOONSTONE)).toBe(0);
    // Comet (Intermediate) bypassed the Basic-only Rift and fell to the bottom row!
    expect(sim.cells[sim.index(12, 23)]).toBe(W2MaterialId.COMET);
    expect(sim.getSummary().totalValue).toBe(valueBefore);

    // Specific-material filter works identically to Drains
    expect(sim.setRiftMaterialFilter(riftId, [W2MaterialId.VOID_ASH])).toBe(true);
    sim.setCell(sim.index(12, 10), W2MaterialId.AETHER);
    sim.step(0);
    // Aether is NOT in specific filter -> stays near bottom/in, not teleported to y=2
    expect(sim.cells[sim.index(12, 2)]).toBe(0);

    // Upgrade, downgrade, nudge, pause, blueprint conservation & exact refund
    const upg = sim.upgradeRiftSize(riftId, RIFT_SIZE_TIERS[1].upgradeCost);
    expect(upg).not.toBeNull();
    expect(upg!.node.sizeLevel).toBe(1);
    expect(upg!.node.investedCost).toBe(RIFT_BASE_COST + RIFT_SIZE_TIERS[1].upgradeCost);

    expect(sim.nudgeHardware('rift', riftId, 1, 0, 'out')).toBe(true);
    expect(sim.rifts[0].outX).toBe(13);
    expect(sim.toggleRiftPaused(riftId)).toBe(true);

    const bp = captureBlueprint(sim, 0, 0, 'Accelerator');
    expect(bp.rifts?.length).toBe(1);
    expect(bp.rifts![0].sizeLevel).toBe(1);
    expect(bp.rifts![0].materialFilter).toEqual([W2MaterialId.VOID_ASH]);
    const expectedRiftCellsValue =
      WORLD_2_DEF.materials[W2MaterialId.COMET].sellValue +
      WORLD_2_DEF.materials[W2MaterialId.AETHER].sellValue;
    expect(bp.totalCost).toBe(
      RIFT_BASE_COST + RIFT_SIZE_TIERS[1].upgradeCost + expectedRiftCellsValue
    );

    expect(
      canLoadBlueprint(bp, { phase: 3, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(false);
    expect(
      canLoadBlueprint(bp, { phase: 4, maxWorkspaceLevel: 0, money: bp.totalCost, sim }).ok
    ).toBe(true);

    const target = new DustSimulation(24, 24, WORLD_2_DEF);
    const applied = applyBlueprint(target, bp);
    expect(applied.blueprintCost).toBe(bp.totalCost);
    expect(target.rifts.length).toBe(1);
    expect(target.rifts[0].outX).toBe(13);
    expect(target.rifts[0].paused).toBe(true);

    const down = target.downgradeRiftSize(target.rifts[0].id);
    expect(down).not.toBeNull();
    expect(down!.refunded).toBe(RIFT_SIZE_TIERS[1].upgradeCost);
    expect(target.rifts[0].investedCost).toBe(RIFT_BASE_COST);

    // Hardware erase & sellHardware honor rift filter with exact refund
    const eraseNone = target.eraseHardwareDisc(12, 10, 2, {
      drain: true,
      spout: true,
      wall: true,
      rift: false,
    });
    expect(eraseNone.removedRifts).toBe(0);
    expect(target.rifts.length).toBe(1);

    const eraseRift = target.eraseHardwareDisc(13, 2, 2, {
      drain: false,
      spout: false,
      wall: false,
      rift: true,
    });
    expect(eraseRift.removedRifts).toBe(1);
    expect(eraseRift.refunded).toBe(RIFT_BASE_COST);
    expect(target.rifts.length).toBe(0);
  });

  it('sanitizes legacy timer magicGates and missing rifts cleanly when loading older saves', () => {
    const legacy = {
      version: 2,
      activeWorld: 'world2',
      unlockedWorlds: ['world1', 'world2'],
      wideMode: true,
      worlds: {
        world1: { money: 0, phase: 4, workspaceLevel: 0 },
        world2: {
          money: 1000,
          phase: 4,
          workspaceLevel: 0,
          magicGates: [
            { mode: 'timer', closedTicks: 60, openTicks: 60, phaseOffset: 0 },
            { mode: 'open', closedTicks: 30, openTicks: 30, phaseOffset: 0 },
            { mode: 'closed' },
          ],
          sellHardwareFilter: { drain: false, spout: false, wall: true },
        },
      },
    };
    const parsed = parseSavedAppStateJson(JSON.stringify(legacy));
    expect(parsed).not.toBeNull();
    expect(parsed!.worlds.world2.magicGates).toEqual([
      { mode: 'closed' },
      { mode: 'open' },
      { mode: 'closed' },
    ]);
    expect(parsed!.worlds.world2.rifts).toEqual([]);
    expect(parsed!.worlds.world2.sellHardwareFilter).toEqual({
      drain: false,
      spout: false,
      wall: true,
      rift: false,
    });
  });
});

describe('Sound event bitmask and sound settings persistence', () => {
  it('emits zero sound flags for resting powder piles and resting liquid pools', () => {
    const sim = new DustSimulation(12, 12, WORLD_1_DEF);
    // Flat bottom rows of Dust and Water already settled
    for (let x = 0; x < 6; x++) {
      sim.setCell(sim.index(x, 11), MaterialId.DUST);
    }
    sim.paintWallLine(6, 10, 6, 11, 0, WALL_COST * 4, WallType.STONE);
    for (let x = 7; x < 12; x++) {
      sim.setCell(sim.index(x, 11), MaterialId.WATER);
    }
    // Let any initial horizontal leveling settle
    for (let i = 0; i < 10; i++) sim.step(0);
    const res = sim.step(0);
    expect(res.soundMask).toBe(0);
  });

  it('emits distinct powder fall, landing (solid/powder/liquid), and sifting flags', () => {
    // 1) Powder falling and landing on floor (solid)
    const solidSim = new DustSimulation(8, 8, WORLD_1_DEF);
    solidSim.setCell(solidSim.index(4, 5), MaterialId.DUST);
    const s1 = solidSim.step(0);
    expect(s1.soundMask & SoundBits.POWDER_FALL).not.toBe(0);
    const s2 = solidSim.step(0); // reaches y=7 (floor)
    expect(s2.soundMask & SoundBits.POWDER_FALL).not.toBe(0);
    const s3 = solidSim.step(0); // hits floor with dropDist > 0
    expect(s3.soundMask & SoundBits.POWDER_LAND_SOLID).not.toBe(0);
    const s4 = solidSim.step(0); // resting now
    expect(s4.soundMask).toBe(0);

    // 2) Powder landing on resting powder
    const powSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 0; x < 8; x++) {
      powSim.setCell(powSim.index(x, 7), MaterialId.DUST);
    }
    powSim.setCell(powSim.index(4, 4), MaterialId.DUST);
    let sawPowLand = false;
    for (let i = 0; i < 6; i++) {
      const r = powSim.step(0);
      if (r.soundMask & SoundBits.POWDER_LAND_POWDER) sawPowLand = true;
    }
    expect(sawPowLand).toBe(true);

    // 3) Powder landing into liquid (non-reacting: Carbon onto Water)
    const liqSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 0; x < 8; x++) {
      liqSim.setCell(liqSim.index(x, 7), MaterialId.WATER);
    }
    liqSim.setCell(liqSim.index(4, 4), MaterialId.CARBON);
    let sawLiqLand = false;
    for (let i = 0; i < 8; i++) {
      const r = liqSim.step(0);
      if (r.soundMask & SoundBits.POWDER_LAND_LIQUID) sawLiqLand = true;
    }
    expect(sawLiqLand).toBe(true);

    // 4) Heavy powder sifting through lighter powder (Comet through Moonstone)
    const siftSim = new DustSimulation(9, 10, WORLD_2_DEF);
    for (let y = 6; y < 10; y++) {
      for (let x = 0; x < 9; x++) {
        siftSim.setCell(siftSim.index(x, y), W2MaterialId.MOONSTONE);
      }
    }
    for (let x = 0; x < 9; x++) {
      siftSim.setCell(siftSim.index(x, 5), W2MaterialId.COMET);
    }
    let sawSift = false;
    for (let i = 0; i < 30; i++) {
      const r = siftSim.step(0);
      if (r.soundMask & SoundBits.POWDER_SIFT_POWDER) {
        sawSift = true;
        break;
      }
    }
    expect(sawSift).toBe(true);
  });

  it('emits distinct liquid fall and landing (solid/liquid/powder) flags', () => {
    // 1) Liquid falling and landing on floor (solid)
    const solidSim = new DustSimulation(8, 8, WORLD_1_DEF);
    solidSim.setCell(solidSim.index(4, 5), MaterialId.WATER);
    let sawFall = false;
    let sawSolidLand = false;
    for (let i = 0; i < 5; i++) {
      const r = solidSim.step(0);
      if (r.soundMask & SoundBits.LIQUID_FALL) sawFall = true;
      if (r.soundMask & SoundBits.LIQUID_LAND_SOLID) sawSolidLand = true;
    }
    expect(sawFall).toBe(true);
    expect(sawSolidLand).toBe(true);

    // 2) Liquid landing on liquid pool
    const poolSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 0; x < 8; x++) {
      poolSim.setCell(poolSim.index(x, 7), MaterialId.WATER);
    }
    poolSim.setCell(poolSim.index(4, 4), MaterialId.WATER);
    let sawLiqLand = false;
    for (let i = 0; i < 6; i++) {
      const r = poolSim.step(0);
      if (r.soundMask & SoundBits.LIQUID_LAND_LIQUID) sawLiqLand = true;
    }
    expect(sawLiqLand).toBe(true);

    // 3) Liquid landing on non-reacting powder (Water onto Carbon)
    const powSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 0; x < 8; x++) {
      powSim.setCell(powSim.index(x, 7), MaterialId.CARBON);
    }
    powSim.setCell(powSim.index(4, 4), MaterialId.WATER);
    let sawPowLand = false;
    for (let i = 0; i < 6; i++) {
      const r = powSim.step(0);
      if (r.soundMask & SoundBits.LIQUID_LAND_POWDER) sawPowLand = true;
    }
    expect(sawPowLand).toBe(true);
  });

  it('emits phase-change reaction sound flags and World 2 special flags', () => {
    const runUntilBit = (sim: DustSimulation, bit: number, maxTicks = 40): boolean => {
      for (let i = 0; i < maxTicks; i++) {
        if ((sim.step(0).soundMask & bit) !== 0) return true;
      }
      return false;
    };

    // Liquid + Liquid -> Gas (Water + Magma -> Steam)
    const gasSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 1; x <= 6; x += 2) {
      gasSim.setCell(gasSim.index(x, 7), MaterialId.WATER);
      gasSim.setCell(gasSim.index(x + 1, 7), MaterialId.MAGMA);
    }
    expect(runUntilBit(gasSim, SoundBits.REACT_LIQ_LIQ_GAS)).toBe(true);

    // Gas + Powder/Liquid -> Gas (Steam + Salt -> Ion Mist)
    const ionSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 1; x <= 6; x += 2) {
      ionSim.setCell(ionSim.index(x, 5), MaterialId.STEAM);
      ionSim.setCell(ionSim.index(x + 1, 5), MaterialId.SALT);
    }
    expect(runUntilBit(ionSim, SoundBits.REACT_GAS_GAS)).toBe(true);

    // Reaction -> Liquid (Salt + Water -> Brine)
    const brineSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 1; x <= 6; x += 2) {
      brineSim.setCell(brineSim.index(x, 7), MaterialId.SALT);
      brineSim.setCell(brineSim.index(x + 1, 7), MaterialId.WATER);
    }
    expect(runUntilBit(brineSim, SoundBits.REACT_TO_LIQUID)).toBe(true);

    // Reaction -> Powder (Dust + Water -> Clay)
    const claySim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 1; x <= 6; x += 2) {
      claySim.setCell(claySim.index(x, 7), MaterialId.DUST);
      claySim.setCell(claySim.index(x + 1, 7), MaterialId.WATER);
    }
    expect(runUntilBit(claySim, SoundBits.REACT_TO_POWDER)).toBe(true);

    // Reaction -> Solid (Slag + Water -> Obsidian)
    const obsSim = new DustSimulation(8, 8, WORLD_1_DEF);
    for (let x = 1; x <= 6; x += 2) {
      obsSim.setCell(obsSim.index(x, 7), MaterialId.SLAG);
      obsSim.setCell(obsSim.index(x + 1, 7), MaterialId.WATER);
    }
    expect(runUntilBit(obsSim, SoundBits.REACT_TO_SOLID)).toBe(true);

    // World 2: Drop-charge (Moonstone dropping 14+ cells -> Comet)
    const dropSim = new DustSimulation(8, 20, WORLD_2_DEF);
    dropSim.setCell(dropSim.index(4, 1), W2MaterialId.MOONSTONE);
    expect(runUntilBit(dropSim, SoundBits.DROP_CHARGE, 20)).toBe(true);

    // World 2: Catalytic aura transmute (Ley Rune aura turning Elixir -> Aetherium)
    const auraSim = new DustSimulation(7, 7, WORLD_2_DEF);
    for (let y = 1; y <= 5; y++) {
      for (let x = 1; x <= 5; x++) {
        auraSim.setCell(auraSim.index(x, y), W2MaterialId.ELIXIR);
      }
    }
    auraSim.setCell(auraSim.index(3, 3), W2MaterialId.LEY_RUNE);
    expect(runUntilBit(auraSim, SoundBits.AURA_TRANSMUTE, 80)).toBe(true);

    // World 2: Arcane Rift teleport
    const riftSim = new DustSimulation(16, 16, WORLD_2_DEF);
    riftSim.placeRift(4, 10, 12, 4, DEFAULT_RIFT_FILTER, RIFT_BASE_COST);
    riftSim.setCell(riftSim.index(4, 10), W2MaterialId.MOONSTONE);
    expect((riftSim.step(0).soundMask & SoundBits.RIFT_TELEPORT) !== 0).toBe(true);
  });

  it('defaults and clamps soundEnabled and soundVolume across legacy and v2 saves', () => {
    const legacy = {
      version: 2,
      activeWorld: 'world1',
      unlockedWorlds: ['world1'],
      wideMode: true,
      worlds: createAllEmptyWorldStates(),
    };
    const parsedLegacy = parseSavedAppStateJson(JSON.stringify(legacy));
    expect(parsedLegacy).not.toBeNull();
    expect(parsedLegacy!.soundEnabled).toBe(true);
    expect(parsedLegacy!.soundVolume).toBe(0.7);

    const exported = exportSavedGameJson({
      ...parsedLegacy!,
      soundEnabled: false,
      soundVolume: 0.45,
    });
    const reimported = parseSavedAppStateJson(exported);
    expect(reimported).not.toBeNull();
    expect(reimported!.soundEnabled).toBe(false);
    expect(reimported!.soundVolume).toBe(0.45);

    const clamped = parseSavedAppStateJson(
      JSON.stringify({ ...legacy, soundEnabled: true, soundVolume: 2.5 })
    );
    expect(clamped!.soundVolume).toBe(1);
  });
});

describe('World 3 — Verdant Conservatory (Botany)', () => {
  it('upholds all GEMINI.md economy invariants and portal configuration', () => {
    expect(WORLD_ORDER).toContain('world3');
    expect(isWorldId('world3')).toBe(true);
    expect(WORLD_2_DEF.portalTo).toBeDefined();
    expect(WORLD_2_DEF.portalTo!.targetWorldId).toBe('world3');
    expect(WORLD_2_DEF.portalTo!.cost).toBe(WORLD_3_PORTAL_COST);

    // Free starter Wild Seed
    const starter = WORLD_3_DEF.materials[WORLD_3_DEF.starterMaterialId];
    expect(starter.buyCost).toBe(0);
    expect(starter.costSum).toBe(1);
    expect(starter.sellValue).toBe(1);

    // Buyables, intermediates, and keystones
    for (const mat of WORLD_3_DEF.allNonEmptyMaterials) {
      if (mat.category === 'base') {
        if (mat.id === WORLD_3_DEF.starterMaterialId) continue;
        expect(mat.buyCost).toBeGreaterThan(0);
        expect(mat.sellValue).toBe(mat.buyCost);
        expect(mat.costSum).toBe(mat.buyCost);
        expect(mat.multiplier).toBe(1);
      } else if (mat.category === 'intermediate') {
        expect(mat.multiplier).toBe(1);
        expect(mat.sellValue).toBe(mat.costSum);
      } else if (mat.category === 'keystone') {
        expect(mat.multiplier).toBeGreaterThan(1);
        expect(mat.sellValue).toBeCloseTo(mat.costSum * mat.multiplier, 6);
      }
    }

    // All pairwise, aura, sunlight, and living growth rules are strictly non-negative
    for (const rule of WORLD_3_DEF.reactions) {
      const a = WORLD_3_DEF.materials[rule.a];
      const b = WORLD_3_DEF.materials[rule.b];
      const prod = WORLD_3_DEF.materials[rule.product];
      if (rule.kind === 'sunlight' || rule.kind === 'aura') {
        expect(prod.costSum).toBe(a.costSum);
        expect(prod.sellValue).toBeGreaterThanOrEqual(a.sellValue);
      } else if (rule.kind === 'growth') {
        // Living plant cell is preserved; nutrient b is consumed to produce prod
        expect(prod.costSum).toBe(b.costSum);
        expect(prod.sellValue).toBeGreaterThanOrEqual(b.sellValue);
      } else {
        expect(prod.costSum).toBe(a.costSum + b.costSum);
        expect(prod.sellValue).toBeGreaterThanOrEqual(a.sellValue + b.sellValue);
      }
    }

    // Chained multi-liquid distillery: Grove Elixir (4x) -> Royal Wine (15x) -> Ambrosia (35x)
    const grove = WORLD_3_DEF.materials[W3MaterialId.GROVE_ELIXIR];
    const wine = WORLD_3_DEF.materials[W3MaterialId.ROYAL_WINE];
    const ambrosia = WORLD_3_DEF.materials[W3MaterialId.AMBROSIA];
    expect(grove.behavior).toBe('liquid');
    expect(wine.behavior).toBe('liquid');
    expect(ambrosia.behavior).toBe('liquid');
    expect(grove.density).toBeGreaterThan(wine.density);
    expect(wine.density).toBeGreaterThan(ambrosia.density);
    expect(ambrosia.multiplier).toBe(35);
    expect(ambrosia.costSum).toBe(
      WORLD_3_DEF.materials[W3MaterialId.WORLDFRUIT].costSum + wine.costSum
    );
    expect(ambrosia.sellValue).toBe(ambrosia.costSum * 35);
    // Heartwood Sap is denser than Vital Sap (buoyant overflow + sinking sunlit decay)
    expect(WORLD_3_DEF.materials[W3MaterialId.HEARTWOOD_SAP].density).toBeGreaterThan(
      WORLD_3_DEF.materials[W3MaterialId.VITAL_SAP].density
    );
    // Mooncap is lighter than Humus so it bubbles up through Humus beds
    expect(WORLD_3_DEF.materials[W3MaterialId.MOONCAP].density).toBeLessThan(
      WORLD_3_DEF.materials[W3MaterialId.HUMUS].density
    );
  });

  it('propagates top-down Sunlight through Glass & clear liquids while Timber casts Roof Shade and opaque Nectar/solids cast particle Shade', () => {
    const sim = new DustSimulation(14, 14, WORLD_3_DEF);

    // Timber wall at (3, 4) casts structural ROOF_SHADE on (3, 4..13)
    const timberRes = sim.paintWallDisc(3, 4, 0, 1_000, WallType.TIMBER);
    expect(timberRes.placed).toBe(1);
    expect(timberRes.spent).toBe(TIMBER_WALL_COST);

    // Glass wall at (7, 4) lets Sunlight straight through to (7, 5..13)
    const glassRes = sim.paintWallDisc(7, 4, 0, 1_000, WallType.GLASS);
    expect(glassRes.placed).toBe(1);
    expect(glassRes.spent).toBe(GLASS_WALL_COST);

    // Transparent Rainwater at (7, 6) keeps Sunlight passing below
    sim.setCell(sim.index(7, 6), W3MaterialId.RAINWATER);
    // Powders (e.g. Humus) are light-permeable and pass Sunlight straight through
    sim.setCell(sim.index(5, 6), W3MaterialId.HUMUS);
    // Opaque Sun Vine at (9, 6) receives Sunlight at (9, 6) and casts particle Shade (not Roof Shade) below
    sim.setCell(sim.index(9, 6), W3MaterialId.SUN_VINE);
    // Opaque Nectar Dew at (11, 6) receives Sunlight at (11, 6) and casts particle Shade below
    sim.setCell(sim.index(11, 6), W3MaterialId.NECTAR_DEW);

    sim.recomputeSunlight();
    expect(sim.sunlight[sim.index(3, 3)]).toBe(SunlightBits.LIT);
    expect(sim.isLit(sim.index(3, 4))).toBe(false);
    expect(sim.isRoofShaded(sim.index(3, 4))).toBe(true);
    expect(sim.isLit(sim.index(3, 8))).toBe(false);
    expect(sim.isRoofShaded(sim.index(3, 8))).toBe(true);

    expect(sim.isLit(sim.index(5, 6))).toBe(true);
    expect(sim.isLit(sim.index(5, 8))).toBe(true);
    expect(sim.isRoofShaded(sim.index(5, 8))).toBe(false);

    expect(sim.isLit(sim.index(7, 4))).toBe(true);
    expect(sim.isLit(sim.index(7, 6))).toBe(true);
    expect(sim.isLit(sim.index(7, 10))).toBe(true);
    expect(sim.isRoofShaded(sim.index(7, 10))).toBe(false);

    expect(sim.isLit(sim.index(9, 6))).toBe(true);
    expect(sim.isLit(sim.index(9, 7))).toBe(false);
    expect(sim.isRoofShaded(sim.index(9, 7))).toBe(false);

    expect(sim.isLit(sim.index(11, 6))).toBe(true);
    expect(sim.isLit(sim.index(11, 7))).toBe(false);
    expect(sim.isRoofShaded(sim.index(11, 7))).toBe(false);

    // Timber & Glass walls are rejected in Worlds 1 & 2
    const w1 = new DustSimulation(10, 10, WORLD_1_DEF);
    expect(w1.paintWallDisc(5, 5, 0, 1_000, WallType.TIMBER).placed).toBe(0);
    expect(w1.paintWallDisc(5, 5, 0, 1_000, WallType.GLASS).placed).toBe(0);
    const w2 = new DustSimulation(10, 10, WORLD_2_DEF);
    expect(w2.paintWallDisc(5, 5, 0, 1_000, WallType.TIMBER).placed).toBe(0);
    expect(w2.paintWallDisc(5, 5, 0, 1_000, WallType.GLASS).placed).toBe(0);
  });

  it('germinates Wild Seed only on solid support (never floating on liquids) and grows Sun Vine, Sunberry & Starfruit', () => {
    const sim = new DustSimulation(16, 16, WORLD_3_DEF);
    // Shaded Wild Seed under Timber roof must NOT germinate
    sim.paintWallLine(1, 3, 5, 3, 0, 10_000, WallType.TIMBER);
    sim.setCell(sim.index(3, 15), W3MaterialId.WILD_SEED);
    // Sunlit Wild Seed on floor (11, 15) and on 3px Greenhouse Glass shelf (12..14, 10) germinate into Sprout
    sim.setCell(sim.index(11, 15), W3MaterialId.WILD_SEED);
    sim.paintWallLine(12, 10, 14, 10, 0, 10_000, WallType.GLASS);
    sim.setCell(sim.index(13, 9), W3MaterialId.WILD_SEED);

    let sawGrowBit = false;
    for (let t = 0; t < 60; t++) {
      const res = sim.step(0);
      if ((res.soundMask & SoundBits.PLANT_GROW) !== 0) sawGrowBit = true;
    }
    expect(sim.cells[sim.index(3, 15)]).toBe(W3MaterialId.WILD_SEED);
    expect(sim.cells[sim.index(11, 15)]).toBe(W3MaterialId.SPROUT);
    expect(sim.cells[sim.index(13, 9)]).toBe(W3MaterialId.SPROUT);
    expect(sawGrowBit).toBe(true);

    // Regression: Wild Seed dropped onto a deep liquid pool must NEVER germinate while floating on liquid
    const poolSim = new DustSimulation(12, 16, WORLD_3_DEF);
    for (let y = 4; y < 16; y++) {
      for (let x = 0; x < 12; x++) {
        poolSim.setCell(poolSim.index(x, y), W3MaterialId.RAINWATER);
      }
    }
    poolSim.setCell(poolSim.index(6, 3), W3MaterialId.WILD_SEED);
    for (let t = 0; t < 6; t++) {
      poolSim.step(0);
      // While still above the floor, no floating Sprout may exist
      for (let y = 0; y < 15; y++) {
        expect(poolSim.cells[poolSim.index(6, y)]).not.toBe(W3MaterialId.SPROUT);
      }
    }
    // Eventually reaches the floor and germinates grounded at y = 15
    for (let t = 0; t < 80; t++) poolSim.step(0);
    let groundedSprout = false;
    for (let x = 0; x < 12; x++) {
      if (poolSim.cells[poolSim.index(x, 15)] === W3MaterialId.SPROUT) {
        groundedSprout = true;
      }
      for (let y = 0; y < 15; y++) {
        expect(poolSim.cells[poolSim.index(x, y)]).not.toBe(W3MaterialId.SPROUT);
      }
    }
    expect(groundedSprout).toBe(true);

    // Resting Sprout with no nutrients emits silent soundMask === 0
    const restRes = sim.step(0);
    expect(restRes.soundMask).toBe(SoundBits.NONE);

    // Regression: pouring Wild Seed in open space strictly enforces maxStemHeight (3) for Sprouts
    const capSim = new DustSimulation(12, 14, WORLD_3_DEF);
    for (let x = 2; x <= 9; x++) {
      for (let y = 9; y <= 13; y++) {
        capSim.setCell(capSim.index(x, y), W3MaterialId.WILD_SEED);
      }
    }
    for (let t = 0; t < 160; t++) capSim.step(0);
    let minSproutY = capSim.height;
    for (let y = 0; y < capSim.height; y++) {
      for (let x = 0; x < capSim.width; x++) {
        if (capSim.cells[capSim.index(x, y)] === W3MaterialId.SPROUT && y < minSproutY) {
          minSproutY = y;
        }
      }
    }
    expect(capSim.getCount(W3MaterialId.SPROUT)).toBeGreaterThanOrEqual(1);
    expect(minSproutY).toBeGreaterThanOrEqual(capSim.height - 3);

    // Regression: floor Sprout submerged in shallow Rainwater grows Sun Vines up through water into open air
    const puddleSim = new DustSimulation(10, 12, WORLD_3_DEF);
    puddleSim.setCell(puddleSim.index(5, 11), W3MaterialId.SPROUT);
    for (let x = 0; x < 10; x++) {
      for (let y = 9; y <= 11; y++) {
        if (puddleSim.cells[puddleSim.index(x, y)] === 0) {
          puddleSim.setCell(puddleSim.index(x, y), W3MaterialId.RAINWATER);
        }
      }
    }
    for (let t = 0; t < 140; t++) puddleSim.step(0);
    expect(puddleSim.getCount(W3MaterialId.SUN_VINE)).toBeGreaterThanOrEqual(2);
    expect(puddleSim.getCount(W3MaterialId.SUNBERRY)).toBeGreaterThan(0);

    // Regression: a distant mature Sun Vine connected via a floor Sprout carpet must NOT
    // prevent other Sprouts on the carpet from drinking Rainwater and growing their own Sun Vines
    const carpetSim = new DustSimulation(20, 12, WORLD_3_DEF);
    for (let x = 0; x < 20; x++) {
      carpetSim.setCell(carpetSim.index(x, 11), W3MaterialId.SPROUT);
    }
    // Mature 5-tall Sun Vine on the right at x = 14
    for (let y = 6; y <= 10; y++) {
      carpetSim.setCell(carpetSim.index(14, y), W3MaterialId.SUN_VINE);
    }
    // Rainwater pooled on far-left Sprouts (x = 1..5)
    carpetSim.paintWallLine(6, 9, 6, 10, 0, 10_000, WallType.GLASS);
    for (let x = 1; x <= 5; x++) {
      carpetSim.setCell(carpetSim.index(x, 10), W3MaterialId.RAINWATER);
      carpetSim.setCell(carpetSim.index(x, 9), W3MaterialId.RAINWATER);
    }
    for (let t = 0; t < 100; t++) carpetSim.step(0);
    let leftVines = 0;
    for (let y = 0; y < 11; y++) {
      for (let x = 0; x <= 5; x++) {
        if (carpetSim.cells[carpetSim.index(x, y)] === W3MaterialId.SUN_VINE) leftVines++;
      }
    }
    expect(leftVines).toBeGreaterThanOrEqual(3);

    // Regression: submerged Sun Vines must NOT spawn Sunberries into temporary air pockets
    // left behind right after selling/removing berries under a Rainwater tank.
    const floodedSim = new DustSimulation(10, 12, WORLD_3_DEF);
    floodedSim.setCell(floodedSim.index(5, 11), W3MaterialId.SPROUT);
    for (let y = 6; y <= 10; y++) {
      floodedSim.setCell(floodedSim.index(5, y), W3MaterialId.SUN_VINE);
    }
    for (let x = 0; x < 10; x++) {
      for (let y = 2; y <= 11; y++) {
        if (floodedSim.cells[floodedSim.index(x, y)] === 0) {
          floodedSim.setCell(floodedSim.index(x, y), W3MaterialId.RAINWATER);
        }
      }
    }
    // Simulate a Sell clearing empty pockets right around the submerged vine canopy
    floodedSim.setCell(floodedSim.index(4, 6), 0);
    floodedSim.setCell(floodedSim.index(6, 6), 0);
    floodedSim.setCell(floodedSim.index(4, 7), 0);
    floodedSim.setCell(floodedSim.index(6, 7), 0);
    floodedSim.setCell(floodedSim.index(5, 5), 0);
    // Also create a pocket tucked directly under a submerged Sun Vine overhang
    floodedSim.setCell(floodedSim.index(4, 5), W3MaterialId.SUN_VINE);
    floodedSim.setCell(floodedSim.index(4, 6), 0);
    for (let t = 0; t < 20; t++) floodedSim.step(0);
    expect(floodedSim.getCount(W3MaterialId.SUNBERRY)).toBe(0);

    // Mature Sun Vine (height >= 5) still has a slow indefinite overgrowth chance (1/200 = 0.5%) in open air
    const rainRule = WORLD_3_DEF.materials[W3MaterialId.SUN_VINE].plantGrowth?.find(
      (r) => r.nutrientId === W3MaterialId.RAINWATER
    );
    expect(rainRule?.stemChanceBetween).toBe(1);
    expect(rainRule?.stemChanceAboveMax).toBe(0.005);
    const tallVineSim = new DustSimulation(10, 14, WORLD_3_DEF);
    tallVineSim.setCell(tallVineSim.index(5, 13), W3MaterialId.SPROUT);
    for (let y = 8; y <= 12; y++) {
      tallVineSim.setCell(tallVineSim.index(5, y), W3MaterialId.SUN_VINE);
    }
    tallVineSim.setCell(tallVineSim.index(4, 13), W3MaterialId.RAINWATER);
    const origRandom = Math.random;
    Math.random = () => 0; // deterministically triggers overgrowth roll
    try {
      tallVineSim.step(0);
    } finally {
      Math.random = origRandom;
    }
    expect(tallVineSim.getCount(W3MaterialId.SUN_VINE)).toBe(6);

    // Regression: a diagonally leaning mature Sun Vine (height 6, spanning > 3px horizontally)
    // watered at the top must NOT falsely misreport height < 5 and force overgrowth.
    const leanSim = new DustSimulation(14, 14, WORLD_3_DEF);
    leanSim.setCell(leanSim.index(2, 13), W3MaterialId.SPROUT);
    leanSim.setCell(leanSim.index(2, 12), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(3, 11), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(4, 10), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(5, 9), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(6, 8), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(7, 7), W3MaterialId.SUN_VINE);
    leanSim.setCell(leanSim.index(8, 7), W3MaterialId.RAINWATER);
    const origRand2 = Math.random;
    Math.random = () => 0.5; // well above 0.005 overgrowth chance -> must fruit, not overgrow
    try {
      leanSim.step(0);
    } finally {
      Math.random = origRand2;
    }
    expect(leanSim.getCount(W3MaterialId.SUN_VINE)).toBe(6);
    expect(leanSim.getCount(W3MaterialId.SUNBERRY)).toBe(1);

    // Regression: a mature vine whose fruiting canopy is blocked (submerged in water or
    // surrounded so bestFruitSpot === -1) must NOT get free overgrowth rolls every tick.
    const chokedSim = new DustSimulation(10, 14, WORLD_3_DEF);
    chokedSim.setCell(chokedSim.index(5, 13), W3MaterialId.SPROUT);
    for (let y = 8; y <= 12; y++) {
      chokedSim.setCell(chokedSim.index(5, y), W3MaterialId.SUN_VINE);
    }
    for (let x = 0; x < 10; x++) {
      for (let y = 6; y <= 13; y++) {
        if (chokedSim.cells[chokedSim.index(x, y)] === 0) {
          chokedSim.setCell(chokedSim.index(x, y), W3MaterialId.RAINWATER);
        }
      }
    }
    const berryChokedSim = new DustSimulation(10, 14, WORLD_3_DEF);
    berryChokedSim.setCell(berryChokedSim.index(5, 13), W3MaterialId.SPROUT);
    for (let y = 8; y <= 12; y++) {
      berryChokedSim.setCell(berryChokedSim.index(5, y), W3MaterialId.SUN_VINE);
    }
    for (let y = 7; y <= 11; y++) {
      berryChokedSim.setCell(berryChokedSim.index(4, y), W3MaterialId.RAINWATER);
      berryChokedSim.setCell(berryChokedSim.index(6, y), W3MaterialId.RAINWATER);
    }
    berryChokedSim.setCell(berryChokedSim.index(5, 7), W3MaterialId.RAINWATER);
    const origRand3 = Math.random;
    Math.random = () => 0; // would trigger overgrowth if free re-rolls existed
    try {
      chokedSim.step(0);
      berryChokedSim.step(0);
    } finally {
      Math.random = origRand3;
    }
    expect(chokedSim.getCount(W3MaterialId.SUN_VINE)).toBe(5);
    expect(berryChokedSim.getCount(W3MaterialId.SUN_VINE)).toBe(5);

    // Irrigate the sunlit Sprout with Rainwater -> grows Sun Vine upward and blossoms Sunberries
    for (let x = 9; x <= 13; x++) {
      for (let y = 13; y <= 15; y++) {
        if (sim.cells[sim.index(x, y)] === 0) {
          sim.setCell(sim.index(x, y), W3MaterialId.RAINWATER);
        }
      }
    }
    for (let t = 0; t < 160; t++) {
      sim.step(0);
    }
    expect(sim.getCount(W3MaterialId.SUN_VINE)).toBeGreaterThanOrEqual(5);
    expect(sim.getCount(W3MaterialId.SUNBERRY)).toBeGreaterThan(0);

    // Regression: tall pure-Sprout stack grows Sun Vines first, and Starfruit requires height >= 3 Sun Vines
    const tallSproutSim = new DustSimulation(16, 16, WORLD_3_DEF);
    tallSproutSim.paintWallLine(6, 14, 6, 15, 0, 10_000, WallType.GLASS);
    for (let y = 11; y <= 15; y++) {
      tallSproutSim.setCell(tallSproutSim.index(8, y), W3MaterialId.SPROUT);
    }
    // 1st Rainwater -> Sun Vine (never Sunberry from pure Sprouts)
    tallSproutSim.setCell(tallSproutSim.index(7, 15), W3MaterialId.RAINWATER);
    for (let t = 0; t < 40; t++) tallSproutSim.step(0);
    expect(tallSproutSim.getCount(W3MaterialId.SUN_VINE)).toBe(1);
    expect(tallSproutSim.getCount(W3MaterialId.SUNBERRY)).toBe(0);

    // Grow 2 more Sun Vines (total 3 Sun Vines) so Starfruit can blossom from Nectar Dew
    tallSproutSim.setCell(tallSproutSim.index(8, 10), W3MaterialId.SUN_VINE);
    tallSproutSim.setCell(tallSproutSim.index(8, 9), W3MaterialId.SUN_VINE);
    tallSproutSim.setCell(tallSproutSim.index(8, 8), W3MaterialId.SUN_VINE);
    tallSproutSim.setCell(tallSproutSim.index(7, 15), W3MaterialId.NECTAR_DEW);
    for (let t = 0; t < 50; t++) tallSproutSim.step(0);
    expect(tallSproutSim.getCount(W3MaterialId.STARFRUIT)).toBe(1);
  });

  it('erupts Mooncaps in-place through buried Humus beds and runs chained Timber-roof Royal Wine -> Sunlit Ambrosia', () => {
    const sim = new DustSimulation(20, 16, WORLD_3_DEF);
    // Build an opaque Timber roof across left half (x = 1..8, y = 2)
    sim.paintWallLine(1, 2, 8, 2, 0, 10_000, WallType.TIMBER);

    // Shaded Wild Seed + Rainwater -> Mulch
    sim.setCell(sim.index(4, 15), W3MaterialId.WILD_SEED);
    sim.setCell(sim.index(4, 14), W3MaterialId.RAINWATER);
    for (let t = 0; t < 40; t++) sim.step(0);
    expect(sim.getCount(W3MaterialId.MULCH)).toBe(1);

    // Shaded Mulch + Humus -> Mycelium
    sim.setCell(sim.index(4, 13), W3MaterialId.HUMUS);
    for (let t = 0; t < 50; t++) sim.step(0);
    expect(sim.getCount(W3MaterialId.MYCELIUM)).toBe(1);

    // Buried Mycelium bed with zero adjacent empty cells still erupts Mooncaps upward through Humus
    const mushSim = new DustSimulation(12, 12, WORLD_3_DEF);
    mushSim.paintWallLine(0, 1, 11, 1, 0, 10_000, WallType.TIMBER);
    for (let x = 0; x < 12; x++) {
      mushSim.setCell(mushSim.index(x, 11), W3MaterialId.MYCELIUM);
      for (let y = 7; y <= 10; y++) {
        mushSim.setCell(mushSim.index(x, y), W3MaterialId.HUMUS);
      }
    }
    for (let t = 0; t < 100; t++) mushSim.step(0);
    expect(mushSim.getCount(W3MaterialId.MOONCAP)).toBeGreaterThan(10);
    // Lighter Mooncaps bubble up above heavier Humus toward the surface
    let mooncapYSum = 0;
    let mooncapN = 0;
    let humusYSum = 0;
    let humusN = 0;
    for (let y = 0; y < 12; y++) {
      for (let x = 0; x < 12; x++) {
        const m = mushSim.cells[mushSim.index(x, y)];
        if (m === W3MaterialId.MOONCAP) {
          mooncapYSum += y;
          mooncapN++;
        } else if (m === W3MaterialId.HUMUS) {
          humusYSum += y;
          humusN++;
        }
      }
    }
    if (mooncapN > 0 && humusN > 0) {
      expect(mooncapYSum / mooncapN).toBeLessThan(humusYSum / humusN);
    }

    // Open-sky Mycelium covered in Humus must NOT self-shade or grow Mooncaps (powders pass Sunlight)
    const sunlitMushSim = new DustSimulation(12, 12, WORLD_3_DEF);
    for (let x = 0; x < 12; x++) {
      sunlitMushSim.setCell(sunlitMushSim.index(x, 11), W3MaterialId.MYCELIUM);
      for (let y = 7; y <= 10; y++) {
        sunlitMushSim.setCell(sunlitMushSim.index(x, y), W3MaterialId.HUMUS);
      }
    }
    for (let t = 0; t < 80; t++) sunlitMushSim.step(0);
    expect(sunlitMushSim.getCount(W3MaterialId.MOONCAP)).toBe(0);

    // Chained Distillery:
    // 1) Royal Wine (Starfruit + Grove Elixir) requires a true Timber roof (canopy particle shade is NOT enough!)
    const wineSim = new DustSimulation(20, 12, WORLD_3_DEF);
    wineSim.paintWallLine(1, 2, 8, 2, 0, 10_000, WallType.TIMBER);
    // Contained Timber-roofed cellar vat (x = 2..5)
    wineSim.paintWallLine(1, 8, 1, 11, 0, 10_000, WallType.TIMBER);
    wineSim.paintWallLine(6, 8, 6, 11, 0, 10_000, WallType.TIMBER);
    wineSim.setCell(wineSim.index(3, 11), W3MaterialId.STARFRUIT);
    wineSim.setCell(wineSim.index(4, 11), W3MaterialId.GROVE_ELIXIR);
    // Open-sky vat shaded by solid Sun Vines above (particle shade, NO Timber roof) -> must NOT brew Royal Wine
    wineSim.paintWallLine(11, 8, 11, 11, 0, 10_000, WallType.GLASS);
    wineSim.paintWallLine(16, 8, 16, 11, 0, 10_000, WallType.GLASS);
    for (let x = 12; x <= 15; x++) {
      wineSim.setCell(wineSim.index(x, 4), W3MaterialId.SUN_VINE);
    }
    wineSim.setCell(wineSim.index(13, 11), W3MaterialId.STARFRUIT);
    wineSim.setCell(wineSim.index(14, 11), W3MaterialId.GROVE_ELIXIR);

    for (let t = 0; t < 40; t++) wineSim.step(0);
    expect(wineSim.getCount(W3MaterialId.ROYAL_WINE)).toBe(1);
    expect(wineSim.getCount(W3MaterialId.GROVE_ELIXIR)).toBe(1);

    // 2) Ambrosia (Worldfruit + Royal Wine) requires Sunlight (must NOT brew under a Timber roof)
    const ambSim = new DustSimulation(20, 12, WORLD_3_DEF);
    ambSim.paintWallLine(1, 2, 8, 2, 0, 10_000, WallType.TIMBER);
    ambSim.paintWallLine(1, 8, 1, 11, 0, 10_000, WallType.TIMBER);
    ambSim.paintWallLine(6, 8, 6, 11, 0, 10_000, WallType.TIMBER);
    ambSim.setCell(ambSim.index(3, 11), W3MaterialId.WORLDFRUIT);
    ambSim.setCell(ambSim.index(4, 11), W3MaterialId.ROYAL_WINE);

    ambSim.paintWallLine(11, 8, 11, 11, 0, 10_000, WallType.GLASS);
    ambSim.paintWallLine(16, 8, 16, 11, 0, 10_000, WallType.GLASS);
    ambSim.setCell(ambSim.index(13, 11), W3MaterialId.WORLDFRUIT);
    ambSim.setCell(ambSim.index(14, 11), W3MaterialId.ROYAL_WINE);

    for (let t = 0; t < 40; t++) ambSim.step(0);
    expect(ambSim.getCount(W3MaterialId.AMBROSIA)).toBe(1);
    expect(ambSim.getCount(W3MaterialId.ROYAL_WINE)).toBe(1);
  });

  it('enriches Heartwood Sap -> Vital Sap under Timber-roofed Mycelium, decays Vital Sap in Sunlight, and grows tall-vine Worldfruit', () => {
    // 1) Mycorrhizal enrichment requires Timber roof; open-sky Mycelium does not enrich
    const mycSim = new DustSimulation(20, 12, WORLD_3_DEF);
    mycSim.paintWallLine(1, 2, 8, 2, 0, 10_000, WallType.TIMBER);
    mycSim.paintWallLine(1, 9, 1, 11, 0, 10_000, WallType.TIMBER);
    mycSim.paintWallLine(6, 9, 6, 11, 0, 10_000, WallType.TIMBER);
    mycSim.setCell(mycSim.index(3, 11), W3MaterialId.MYCELIUM);
    mycSim.setCell(mycSim.index(4, 11), W3MaterialId.HEARTWOOD_SAP);

    mycSim.paintWallLine(11, 9, 11, 11, 0, 10_000, WallType.GLASS);
    mycSim.paintWallLine(16, 9, 16, 11, 0, 10_000, WallType.GLASS);
    mycSim.setCell(mycSim.index(13, 11), W3MaterialId.MYCELIUM);
    mycSim.setCell(mycSim.index(14, 11), W3MaterialId.HEARTWOOD_SAP);

    for (let t = 0; t < 80; t++) mycSim.step(0);
    expect(mycSim.getCount(W3MaterialId.VITAL_SAP)).toBe(1);
    expect(mycSim.getCount(W3MaterialId.HEARTWOOD_SAP)).toBe(1);
    expect(mycSim.getCount(W3MaterialId.MYCELIUM)).toBe(2);

    // 2) Vital Sap exposed to Sunlight losslessly reverts back to Heartwood Sap
    const decaySim = new DustSimulation(12, 12, WORLD_3_DEF);
    decaySim.paintWallLine(0, 2, 5, 2, 0, 10_000, WallType.TIMBER);
    decaySim.paintWallLine(5, 8, 5, 11, 0, 10_000, WallType.TIMBER);
    decaySim.setCell(decaySim.index(3, 11), W3MaterialId.VITAL_SAP); // Shaded -> preserved
    decaySim.setCell(decaySim.index(8, 11), W3MaterialId.VITAL_SAP); // Sunlit -> decays to Heartwood Sap
    const beforeVal = decaySim.getSummary().totalValue;
    for (let t = 0; t < 160; t++) decaySim.step(0);
    expect(decaySim.getCount(W3MaterialId.VITAL_SAP)).toBe(1);
    expect(decaySim.getCount(W3MaterialId.HEARTWOOD_SAP)).toBe(1);
    expect(decaySim.getSummary().totalValue).toBe(beforeVal);

    // 3) Tall sunlit Sun Vine (height >= 5) fed shielded Vital Sap blossoms Worldfruit (short vine does not)
    const sim = new DustSimulation(20, 16, WORLD_3_DEF);
    sim.paintWallLine(9, 10, 9, 15, 0, 10_000, WallType.TIMBER);
    // Shaded, contained Vital Sap root troughs right beside the sunlit vine bases
    sim.paintWallLine(5, 12, 8, 12, 0, 10_000, WallType.TIMBER);
    sim.paintWallLine(7, 13, 7, 15, 0, 10_000, WallType.TIMBER);
    sim.paintWallLine(15, 12, 18, 12, 0, 10_000, WallType.TIMBER);
    sim.paintWallLine(17, 13, 17, 15, 0, 10_000, WallType.TIMBER);

    // Short Sun Vine (height 3) at x = 4
    sim.setCell(sim.index(4, 15), W3MaterialId.SPROUT);
    sim.setCell(sim.index(4, 14), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(4, 13), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(5, 15), W3MaterialId.VITAL_SAP);

    for (let t = 0; t < 40; t++) sim.step(0);
    expect(sim.getCount(W3MaterialId.WORLDFRUIT)).toBe(0);

    // Tall Sun Vine (height 5) at x = 14
    sim.setCell(sim.index(14, 15), W3MaterialId.SPROUT);
    sim.setCell(sim.index(14, 14), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(14, 13), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(14, 12), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(14, 11), W3MaterialId.SUN_VINE);
    sim.setCell(sim.index(15, 15), W3MaterialId.VITAL_SAP);

    for (let t = 0; t < 60; t++) sim.step(0);
    expect(sim.getCount(W3MaterialId.WORLDFRUIT)).toBe(1);
  });

  it('conserves exact net worth across Unified Sell/Harvest, Paint, Erase, Drains-only Stockpiling & Dispenser Spouts', () => {
    const sim = new DustSimulation(24, 24, WORLD_3_DEF);
    sim.setCell(sim.index(4, 23), W3MaterialId.SUNBERRY);
    sim.setCell(sim.index(5, 23), W3MaterialId.STARFRUIT);
    sim.setCell(sim.index(6, 23), W3MaterialId.AMBROSIA); // Brewed keystone: sold directly, not stockpiled

    const initialNetWorth = sim.getSummary().totalValue + sim.getTotalStockpileValue();
    // Unified Sell routes Layer-1 crops to Stockpile and sells Ambrosia for exact cash
    const sellRes = sim.sellAll(undefined, undefined, { harvestStockpileCrops: true });
    expect(sellRes.harvestedCrops).toBe(2);
    expect(sellRes.particlesSold).toBe(1);
    expect(sellRes.totalValue).toBe(WORLD_3_DEF.materials[W3MaterialId.AMBROSIA].sellValue);
    expect(sim.getStockpileCount(W3MaterialId.SUNBERRY)).toBe(1);
    expect(sim.getStockpileCount(W3MaterialId.STARFRUIT)).toBe(1);
    expect(sim.getCount(W3MaterialId.AMBROSIA)).toBe(0);
    expect(
      sellRes.totalValue + sim.getSummary().totalValue + sim.getTotalStockpileValue()
    ).toBe(initialNetWorth);

    // Painting from Stockpile spends 0 wallet currency and decrements Stockpile
    const paintRes = sim.paintDisc(10, 23, 0, W3MaterialId.STARFRUIT, 0);
    expect(paintRes.placed).toBe(1);
    expect(paintRes.spent).toBe(0);
    expect(sim.getStockpileCount(W3MaterialId.STARFRUIT)).toBe(0);
    expect(
      sellRes.totalValue + sim.getSummary().totalValue + sim.getTotalStockpileValue()
    ).toBe(initialNetWorth);

    // Erasing the dispensed crop refunds exact sellValue to wallet (net worth conserved)
    const eraseRes = sim.eraseDisc(10, 23, 0, ALL_ERASER_FILTER);
    expect(eraseRes.removed).toBe(1);
    expect(eraseRes.refunded).toBe(WORLD_3_DEF.materials[W3MaterialId.STARFRUIT].sellValue);
    expect(
      sellRes.totalValue +
        eraseRes.refunded +
        sim.getSummary().totalValue +
        sim.getTotalStockpileValue()
    ).toBe(initialNetWorth);

    // Liquidating remaining Stockpile yields exact sellValue
    const sellStockRes = sim.sellStockpile();
    expect(sellStockRes.particlesSold).toBe(1);
    expect(sellStockRes.totalValue).toBe(WORLD_3_DEF.materials[W3MaterialId.SUNBERRY].sellValue);
    expect(sim.getTotalStockpileCount()).toBe(0);

    // Unified Drain automatically stockpiles Layer-1 crops AND sells non-crop matches in one pass
    const autoSim = new DustSimulation(24, 24, WORLD_3_DEF);
    const drainPlaced = autoSim.placeDrain(
      5,
      12,
      DEFAULT_DRAIN_FILTER,
      DRAIN_BASE_COST
    );
    expect(drainPlaced).not.toBeNull();

    const spoutPlaced = autoSim.placeSpout(
      16,
      10,
      W3MaterialId.STARFRUIT,
      SPOUT_BASE_COST
    );
    expect(spoutPlaced).not.toBeNull();

    // Place 1 Starfruit (stockpile crop) and 1 Ambrosia (liquid keystone) in Drain footprint
    autoSim.setCell(autoSim.index(5, 12), W3MaterialId.STARFRUIT);
    autoSim.setCell(autoSim.index(6, 12), W3MaterialId.AMBROSIA);
    const step1 = autoSim.step(0);
    expect(step1.autoSoldParticles).toBe(1);
    expect(step1.autoSoldValue).toBe(WORLD_3_DEF.materials[W3MaterialId.AMBROSIA].sellValue);
    expect(step1.autoStockpiledParticles).toBe(1);
    expect(autoSim.getStockpileCount(W3MaterialId.STARFRUIT)).toBe(1);
    expect(autoSim.getCount(W3MaterialId.AMBROSIA)).toBe(0);

    // Step until Dispenser Spout fires (interval = 4 ticks) with 0 wallet funds -> emits free from Stockpile
    let spentTotal = 0;
    for (let t = 0; t < 4; t++) {
      spentTotal += autoSim.step(0).autoSpentValue;
    }
    expect(spentTotal).toBe(0);
    expect(autoSim.getStockpileCount(W3MaterialId.STARFRUIT)).toBe(0);
    expect(autoSim.getCount(W3MaterialId.STARFRUIT)).toBe(1);
  });

  it('persists World 3 Blueprints, Timber/Glass walls, Stockpile and migrates legacy v1 World 3 saves cleanly', () => {
    const sim = new DustSimulation(41, 41, WORLD_3_DEF);
    sim.paintWallLine(5, 10, 12, 10, 0, 100_000, WallType.TIMBER);
    sim.paintWallLine(15, 10, 22, 10, 0, 100_000, WallType.GLASS);
    sim.setCell(sim.index(18, 40), W3MaterialId.SUN_VINE);
    sim.placeDrain(8, 20, DEFAULT_DRAIN_FILTER, DRAIN_BASE_COST);
    sim.placeSpout(20, 20, W3MaterialId.STARFRUIT, SPOUT_BASE_COST);

    const bp = captureBlueprint(sim, 0, 0, 'Botany Test');
    expect(bp.timberWallCount).toBe(8);
    expect(bp.glassWallCount).toBe(8);
    expect(bp.drains.length).toBe(1);

    const check = canLoadBlueprint(bp, {
      phase: 4,
      maxWorkspaceLevel: 0,
      money: 1_000_000_000,
      sim,
    });
    expect(check.ok).toBe(true);

    const target = new DustSimulation(41, 41, WORLD_3_DEF);
    const startMoney = 2_000_000_000;
    const applied = applyBlueprint(target, bp);
    const endMoney = startMoney + applied.netMoneyDelta;
    const endAssets = target.getSummary().totalValue + computeHardwareRefundValue(target);
    expect(endMoney + endAssets).toBe(startMoney);
    expect(target.drains.length).toBe(1);
    expect(target.spouts[0].materialId).toBe(W3MaterialId.STARFRUIT);
    expect(target.cells[target.index(18, 40)]).toBe(W3MaterialId.SUN_VINE);

    // Save export/import preserves World 3 stockpile, Timber/Glass, and schemaVersion 2
    const worlds = createAllEmptyWorldStates();
    worlds.world3.phase = 4;
    worlds.world3.wallsBase64 = encodeUint8Base64(target.walls);
    worlds.world3.drains = target.drains;
    worlds.world3.spouts = target.spouts;
    worlds.world3.stockpile = {
      [W3MaterialId.SUNBERRY]: 12,
      [W3MaterialId.STARFRUIT]: 5,
    };
    const exported = exportSavedGameJson({
      version: 2,
      activeWorld: 'world3',
      unlockedWorlds: ['world1', 'world2', 'world3'],
      wideMode: true,
      worlds,
    });
    const parsed = parseSavedAppStateJson(exported);
    expect(parsed).not.toBeNull();
    expect(parsed!.activeWorld).toBe('world3');
    expect(parsed!.worlds.world3.schemaVersion).toBe(2);
    expect(parsed!.worlds.world3.stockpile).toEqual({
      [W3MaterialId.SUNBERRY]: 12,
      [W3MaterialId.STARFRUIT]: 5,
    });
    const decodedW3Walls = decodeUint8Base64(parsed!.worlds.world3.wallsBase64);
    expect(decodedW3Walls[target.index(6, 10)]).toBe(WallType.TIMBER);
    expect(decodedW3Walls[target.index(16, 10)]).toBe(WallType.GLASS);

    // Legacy World 3 v1 save (without schemaVersion, with retired ANCIENT_SAP = 10 & shifted IDs 11..18)
    const legacyCells = new Uint8Array(41 * 41);
    legacyCells[0] = 10; // legacy ANCIENT_SAP -> VITAL_SAP (10)
    legacyCells[1] = 12; // legacy SUNBERRY -> SUNBERRY (11)
    legacyCells[2] = 18; // legacy AMBROSIA -> AMBROSIA (17)
    const legacyW3Save = {
      version: 2,
      activeWorld: 'world3',
      unlockedWorlds: ['world1', 'world2', 'world3'],
      wideMode: true,
      worlds: {
        world1: worlds.world1,
        world2: worlds.world2,
        world3: {
          ...worlds.world3,
          schemaVersion: undefined,
          gridBase64: encodeUint8Base64(legacyCells),
          stockpile: { 12: 25, 14: 7 }, // legacy SUNBERRY (12), STARFRUIT (14)
          drains: [
            {
              id: 1,
              x: 8,
              y: 20,
              sizeLevel: 0,
              filter: DEFAULT_DRAIN_FILTER,
              materialFilter: [18], // legacy AMBROSIA
              mode: 'stockpile',
              investedCost: DRAIN_BASE_COST,
            },
          ],
          spouts: [
            {
              id: 1,
              x: 20,
              y: 20,
              materialId: 14, // legacy STARFRUIT
              throughputLevel: 0,
              cooldown: 0,
              investedCost: SPOUT_BASE_COST,
            },
          ],
          discoveredRecipes: ['w3-ancient-sap', 'w3-ambrosia'],
        },
      },
    };
    const remapped = parseSavedAppStateJson(JSON.stringify(legacyW3Save));
    expect(remapped).not.toBeNull();
    expect(remapped!.worlds.world3.schemaVersion).toBe(2);
    expect(remapped!.worlds.world3.stockpile).toEqual({
      [W3MaterialId.SUNBERRY]: 25,
      [W3MaterialId.STARFRUIT]: 7,
    });
    expect(remapped!.worlds.world3.drains[0].materialFilter).toEqual([W3MaterialId.AMBROSIA]);
    expect(remapped!.worlds.world3.spouts[0].materialId).toBe(W3MaterialId.STARFRUIT);
    expect(remapped!.worlds.world3.discoveredRecipes).toEqual(['w3-ambrosia']);
    const remappedGrid = decodeUint8Base64(remapped!.worlds.world3.gridBase64);
    expect(remappedGrid[0]).toBe(W3MaterialId.VITAL_SAP);
    expect(remappedGrid[1]).toBe(W3MaterialId.SUNBERRY);
    expect(remappedGrid[2]).toBe(W3MaterialId.AMBROSIA);

    // Legacy 2-world save without `world3` migrates cleanly with empty World 3 state
    const legacy2World = {
      version: 2,
      activeWorld: 'world2',
      unlockedWorlds: ['world1', 'world2'],
      wideMode: true,
      worlds: {
        world1: worlds.world1,
        world2: worlds.world2,
      },
    };
    const migrated = parseSavedAppStateJson(JSON.stringify(legacy2World));
    expect(migrated).not.toBeNull();
    expect(migrated!.worlds.world3.money).toBe(0);
    expect(migrated!.worlds.world3.phase).toBe(0);
    expect(migrated!.worlds.world3.stockpile).toEqual({});
  });
});
