import { describe, expect, it } from 'vitest';
import { BASE_MATERIAL_IDS, MATERIALS, MaterialId } from './materials';
import { REACTIONS } from './reactions';
import { DustSimulation } from './simulation';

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

  it('keeps Ice stationary as a solid divider and lets Salt melt it into Water without losing value', () => {
    const sim = new DustSimulation(12, 12);
    // Horizontal Ice divider in the middle
    sim.setCell(sim.index(4, 6), MaterialId.ICE);
    sim.setCell(sim.index(5, 6), MaterialId.ICE);
    sim.setCell(sim.index(6, 6), MaterialId.ICE);
    sim.setCell(sim.index(5, 5), MaterialId.DUST);

    for (let i = 0; i < 20; i++) {
      sim.step();
    }

    // Ice stays put and blocks Dust from falling through
    expect(sim.cells[sim.index(5, 6)]).toBe(MaterialId.ICE);
    expect(sim.cells[sim.index(5, 5)]).toBe(MaterialId.DUST);

    // Place Salt on an Ice shelf and check slow melting into Water
    const meltSim = new DustSimulation(12, 12);
    meltSim.setCell(meltSim.index(4, 6), MaterialId.ICE);
    meltSim.setCell(meltSim.index(5, 6), MaterialId.ICE);
    meltSim.setCell(meltSim.index(6, 6), MaterialId.ICE);
    meltSim.setCell(meltSim.index(5, 5), MaterialId.SALT);
    const valueBefore = meltSim.getSummary().totalValue;

    let melted = false;
    let sawMeltRecipe = false;
    for (let i = 0; i < 600; i++) {
      const res = meltSim.step();
      if (res.triggeredRecipes.includes('melt-ice')) {
        sawMeltRecipe = true;
      }
      if (meltSim.getCount(MaterialId.ICE) < 3) {
        melted = true;
        break;
      }
    }

    expect(melted).toBe(true);
    expect(sawMeltRecipe).toBe(true);
    expect(
      meltSim.getCount(MaterialId.WATER) + meltSim.getCount(MaterialId.BRINE)
    ).toBeGreaterThanOrEqual(1);
    expect(meltSim.getSummary().totalValue).toBeGreaterThanOrEqual(valueBefore);

    // Magma also melts Ice faster than Salt without losing value (and can cascade into Steam)
    const magmaMeltSim = new DustSimulation(12, 12);
    magmaMeltSim.setCell(magmaMeltSim.index(4, 6), MaterialId.ICE);
    magmaMeltSim.setCell(magmaMeltSim.index(5, 6), MaterialId.ICE);
    magmaMeltSim.setCell(magmaMeltSim.index(6, 6), MaterialId.ICE);
    magmaMeltSim.setCell(magmaMeltSim.index(4, 5), MaterialId.ICE);
    magmaMeltSim.setCell(magmaMeltSim.index(6, 5), MaterialId.ICE);
    magmaMeltSim.setCell(magmaMeltSim.index(5, 5), MaterialId.MAGMA);
    const magmaValueBefore = magmaMeltSim.getSummary().totalValue;

    let magmaMelted = false;
    for (let i = 0; i < 160; i++) {
      magmaMeltSim.step();
      if (magmaMeltSim.getCount(MaterialId.ICE) < 5) {
        magmaMelted = true;
        break;
      }
    }

    expect(magmaMelted).toBe(true);
    expect(
      magmaMeltSim.getCount(MaterialId.WATER) + magmaMeltSim.getCount(MaterialId.STEAM)
    ).toBeGreaterThanOrEqual(1);
    expect(magmaMeltSim.getSummary().totalValue).toBeGreaterThanOrEqual(magmaValueBefore);
  });
});
