---
title: dust — World Design Playbook (Lessons from Worlds 1 & 2)
scope: world-design, mechanics, reactions, progression, puzzle-solves
machine_readable_sources: docs/design/world1-spec.json, docs/design/world2-spec.json
playtest_notes: docs/world1.md, docs/world2.md, docs/archive/world2.md
---

# World Design Playbook (Lessons from Worlds 1 & 2)

Use this playbook alongside [world1-spec.json](./world1-spec.json) and [world2-spec.json](./world2-spec.json) whenever designing new worlds (World 3+, materials, reactions, hardware, or progression curves). It distills **why Worlds 1 and 2 felt fun to play**—and what our **World 2 Phase 2.3 rebalance** taught us—based on real player solves in [world1.md](../world1.md), [archive/world2.md](../archive/world2.md), [world2.md](../world2.md), `docs/world-1-solves/`, and `docs/world-2-solves/`.

---

## 1. The World 1 Fun Loop (Real-World Thermal Chemistry)

World 1 isn't fun because of a long recipe list—it's fun because **every phase adds a new spatial/physical problem** that the player solves by inventing clever geometry and process order:

| Phase | Target Keystone | Core Spatial / Mechanical Puzzle | Player "Aha!" Moment |
| :---: | :--- | :--- | :--- |
| **0** | Dust (free) | Sandbox basics | Risk-free pouring, selling, space management |
| **1** | **Clay** (`1.5×`) | First reaction & scale | Brush + workspace upgrades speed up throughput |
| **2** | **Obsidian** (`4×`) | Reaction order + **self-choking solid crust** + `$100/cell` **Walls** | Convert Magma→Slag *before* adding Water; harvest crusts cleanly with `Sell: Keystone` (`S`) or `Erase: Keystone` |
| **3** | **Quartz** (`4×`) | Familiar bridge | Reuses Phase 2 layering + keystone harvesting for quick capital |
| **3** | **Geode** (`15×`) | **Gravity vs. buoyancy counter-flow** + **Permeable Grates** | Stack a 3-tier **Grate distillation column** (Slag over Salt over Steam boiler): Steam rises through the middle Grate into Salt → lighter **Ion Mist (`d=4`)** floats up into Slag cleanly |
| **4** | **Diamond** (`35×`) | **3-chamber staging + stoichiometric hygiene** | Combine Graphite + Brine → Catalyst above rising Ion Mist, harvesting solid `35×` crusts cleanly |
| **4+** | **Diamond Factory** | **Continuous-flow automation (`+$1.22B/s`)** | Pair **Grate** Salt boilers with angled **Wall** gas/Catalyst conduits, ratio-matched **Spouts**, and **Drains** acting as harvesters & overflow vents |

### Key Lessons from the World 1 Rebalance (Grates & Gas Physics)
* **Product buoyancy must clear—not trap—the reaction boundary:** Initially `Ion Mist (d=8) > Steam (d=5)` pinned Ion Mist *under* Steam, and standard `stepGas()` blocked 1-cell gas-on-gas horizontal diffusion, letting a 1px Ion Mist film wall off Salt. Flipping `Ion Mist (4) < Steam (7)` + enabling 1-cell gas diffusion made Ion Mist self-clearing in both manual and factory builds.
* **Give each world its own clean structural primitive instead of fragile workarounds:** Withholding Walls until Phase 4 (`$100K/cell`) forced Ice to act as a leaky, hazard-prone substitute wall. Unlocking `$100/cell` **Stone Walls** in Phase 2, adding Phase 3 fluid-permeable **Grates** (blocking powders/solids while letting liquids & gases pass), and retiring Ice turned Geodes and Diamond factories into crisp real-world distillation engineering.

---

## 2. The World 2 Fun Loop & Rebalance Lessons (Arcane Spire)

World 2 proved that new cellular automata forces (kinetic drop-charging, catalytic auras, bidirectional leylines, Magic Walls, and Arcane Rifts) create totally different spatial geometries—and our before/after playtest ([archive/world2.md](../archive/world2.md) vs. [world2.md](../world2.md)) crystallized how to pace a multi-mechanic world:

| Phase | Target Keystone | Core Spatial / Mechanical Puzzle | Player "Aha!" Moment |
| :---: | :--- | :--- | :--- |
| **0** | Moonstone → **Comet** | **Kinetic drop-charging** from minute one | Free starter material immediately teaches `14+` cell open-air charging & Phase 0 discovery |
| **1** | **Glint** (`1.5×`) | Drop-charge before contact + inverted powder density | Uncharged Moonstone vents rightward **Zephyr (`→`)**; **Glint (`d=80`)** is lighter than **Comet (`d=86`)**, flipping World 1's Dust/Clay behavior |
| **2** | **Ley Rune** (`4×`) | **Catalytic auras** + multi-liquid density stratification | Sculpt solid Ley Rune bowls/beds; **Elixir (`d=42`)** separates **Aether (`30`)** & **Quicksilver (`50`)** until Ley Rune aura turns it into denser **Aetherium (`54`)**, which sinks and drives self-clearing convection |
| **3** | **Starstone** (`4×`) | Multi-liquid bridge | Pour **Flux (`48`)** atop pure **Aetherium (`54`)** for a crisp top-surface harvest |
| **3** | **Spellgem** (`15×`) | **Bidirectional S-curve airlock** | Replace World 1's vertical `X` with a 3-tier Z-flow chamber: lower-right **Blue valve** feeds `Zephyr →` into Flux → `Astral Wind ←` sweeps under upper-left **Blue valve** dropping Comets |
| **4+** | **Philosopher's Stone** (`35×`) | **All-5-base automation + 35-cell kinetic Rift accelerator** | Unite all 5 base materials, pre-baked Ley Rune beds/curtains, Drain governors/skimmers/blacklist membranes, and optional `dropDist`-preserving **Arcane Rifts** splitting Void Ash's 35-cell drop across chambers |

### Key Lessons from the World 2 Rebalance (Before vs. After)
* **Don't clone World 1 in Phases 0–1:** Initially, `Mana Dust + Aether → Glint` mirrored `Dust + Water → Clay` and left `Mana Dust` completely orphaned after Phase 1. Promoting **Moonstone** to Phase 0 and adding **Quicksilver** in Phase 2 gave World 2 an unmistakable identity from minute one and made **all 5 base materials** active in the Phase 4 endgame.
* **One major mechanic per phase beats back-loading:** Initially, Phase 3 dumped 5 Flux reactions, 2 new mechanics (Auras + Reversed Wind), and 2 dead-end intermediates (`Elixir`, `Aetherium`) that didn't pay off until Phase 4. Moving Quicksilver + Catalytic Auras to Phase 2 cut Phase 3 to 3 focused recipes with zero dead-end intermediates.
* **Cut unused hardware complexity & avoid channel taxes:** Per-channel Magic Wall tick timers went unused (players preferred manual `Shut / Open` toggles in Phases 2–3 and continuous steady-state Spouts in Phase 4), and escalating channel costs (`100 / 2.5K / 100K`) penalized using Blue/Gold. Removing timers and normalizing all 3 channels to `✦100/cell` made the UI cleaner and encouraged color-coding.
* **Tune thresholds so endgame hardware is *encouraged*, not *forced*:** At `18` cells, Void Ash didn't need teleportation; at `35` cells, `dropDist`-preserving **Arcane Rifts** became an exciting space-saving tool (splitting the drop across chambers) while non-Rift vertical towers remained viable.
* **Save the full grid in Blueprints:** Once keystones act as permanent infrastructure (like sculpted Ley Rune beds/curtains), hardware-only blueprints force tedious rebuilding. Full-grid blueprints (pricing every cell at exact `sellValue`) preserve catalytic infrastructure while strictly conserving net worth.

---

## 3. Design Principles to Replicate in World 3+

1. **Front-Load World Identity in Phases 0–1**
   - Give Phase 0 or Phase 1 a signature mechanical twist (e.g., Phase 0 drop-charging in World 2, top-down Sunlight + living growth in World 3) instead of repeating World 1's `free powder + liquid → 1.5×`.

2. **Physics Conflict & Density Ladders > Recipe Complexity**
   - A reaction chain is only interesting if its ingredients *resist* meeting cleanly (rising gas vs. sinking powder, solid crust blocking flow, stratified liquid barriers, horizontal current drift).
   - Design **intentional relative densities** across powders, liquids, *and* gases (e.g., `Ion Mist 4 < Steam 7` so product gas rises *away* from reactant gas; `Aether 30 < Elixir 42 < Flux 48 < Quicksilver 50 < Aetherium 54` and `Glint 80 < Comet 86`)—density ordering determines whether reactions self-clear or self-choke.

3. **One Major Mechanic Per Phase & Zero Orphaned Base Materials**
   - Spread new forces evenly across Phases 0–4 so no single phase dumps two mechanics plus unused dead-end intermediates.
   - Ensure every base material stays relevant into the late game and contributes to the grand Phase 4 synthesis.

4. **Make Side-Effects Dual-Edged (Avoid Pure Hazards)**
   - **Clay** (W1) is your Phase 1 moneymaker and your Phase 2 insulating obstacle.
   - **Steam** (W1) / **Zephyr** (W2) are accidental early side-effects that become essential gas fuel in Phases 3–4.
   - **Ley Rune** (W2) is both a `4×` sellable keystone and permanent catalytic architecture.
   - Avoid mechanics whose side-effects become pure annoyance once better hardware exists (e.g., Ice melting in World 1 felt like a worse Wall once permanent Walls existed, whereas Phase-Selective **Grates** became an evergreen tool from Phase 3 straight through endgame factories).

5. **Pair Every Conceptual Leap with a Familiar Bridge**
   - Phase 3 offers **Quartz** (W1) or **Starstone** (W2) (`4×` bridge) alongside **Geode** / **Spellgem** (`15×` leap), giving players capital and breathing room while solving the harder spatial puzzle.

6. **Design for Both Manual Batch Solves AND Continuous Hardware Factories**
   - Early-to-mid phases shine as **tactile manual staging puzzles** (Pause + temporary dividers/Magic Walls + `Sell` quick filter (`S`) + filtered `Erase`).
   - Late phases shine when **permanent Walls, Spouts, Drains, and world-specific hardware (like Arcane Rifts)** turn those same physics into continuous-flow equilibrium machines where Drains double as harvesters, overflow/height governors, purity skimmers, and blacklist membranes.
   - Always verify every endgame keystone can be automated continuously without manual clog-clearing, and account for `Sell: Keystone` (`S`) when keystones also serve as permanent infrastructure (e.g., Ley Runes).

7. **Keep Hardware Simple, Fairly Priced & Tuned to Real Constraints**
   - Favor clean, composable primitives (manual toggles, Category/Specific filters, `dropDist`-preserving Rifts) over speculative knobs (like timers) that steady-state factories ignore.
   - Avoid penalizing cosmetic/organizational variants (normalize multi-channel costs) and tune endgame thresholds so signature Phase 4 hardware unlocks creative space-saving layouts without forcing a single rigid solve.

8. **Steep Exponential Multipliers & 100% Lossless Experimentation**
   - World multipliers (`1.5× → 4× → 4× bridge / 15× → 35×`) ensure mastering the next spatial puzzle beats mass-farming the previous tier.
   - Exact refunds on base materials, Erase, Hardware removal/downgrades, Wall Undo/Redo, and full-grid Blueprints eliminate fear of failure and fuel wild architectural iteration.

---

## 4. Checklist When Designing a New World or Reaction Tier

Before adding new materials, reactions, or physics rules, check every item against [world1-spec.json](./world1-spec.json), [world2-spec.json](./world2-spec.json), and [GEMINI.md](../../GEMINI.md):

- [ ] **Economy invariants hold:** Free starter material, exact `buyCost === sellValue === costSum` on buyables, exact sum on intermediates, `costSum * multiplier` on keystones, all reactions non-negative.
- [ ] **Immediate Phase 0–1 identity:** Do Phases 0–1 feel mechanically distinct from previous worlds rather than reskinning `Dust + Water → Clay`?
- [ ] **One mechanic per phase & zero orphaned bases:** Does each phase introduce at most one new physics system, avoid dead-end Phase 3 intermediates, and weave every base material into the Phase 4 endgame?
- [ ] **Distinct physics tension & intentional densities:** Does each tier force a new *spatial geometry* or *process order*, with relative densities checked for stratification/sinking behavior?
- [ ] **Self-limiting or management hook:** Does the keystone or intermediate introduce a physical constraint (solidification, buoyancy, stratification, shading, decay, current drift, drop height) that rewards layout engineering?
- [ ] **Manual solve viability:** Can a player solve it comfortably on both desktop and mobile touchscreen using Pause, dividers/gates, Sell quick filter (`S`), and Erase filters?
- [ ] **Continuous factory & hardware constraint fit:** Can Walls + Spouts + Drains + world-exclusive hardware sustain it jam-free at steady state, with thresholds tuned so new hardware is rewarded without being mandatory?
- [ ] **Zero-allocation engine & full-grid blueprint fit:** Does any new physics rule run cleanly on flat `TypedArray` buffers inside `step()` with zero per-cell/per-tick heap allocations, and does full-grid Blueprint capture/load conserve exact net worth?
- [ ] **Spoiler-free progression & show-don't-tell cues:** Keep locked-phase recipes hidden, keep Phase perks and Portal cards free of mechanic spoilers, and prefer diegetic canvas cues (e.g., drop-charge glow, hover aura rings) over explanatory UI text.
- [ ] **Clean, fairly priced incremental hardware:** Unlock multi-channel or advanced world hardware incrementally across phases without artificial channel price taxes or speculative UI clutter.
