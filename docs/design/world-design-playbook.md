---
title: dust — World Design Playbook (Lessons from World 1)
scope: world-design, mechanics, reactions, progression, puzzle-solves
machine_readable_source: docs/design/world1-spec.json
playtest_notes: docs/world1.md
---

# World Design Playbook (Lessons from World 1)

Use this playbook alongside [world1-spec.json](./world1-spec.json) whenever designing new worlds (World 2+, materials, reactions, hardware, or progression curves). It distills **why World 1 felt fun to play** based on real player solves in [world1.md](../world1.md) and `docs/world-1-solves/`.

---

## 1. The World 1 Fun Loop (Why It Worked)

World 1 isn't fun because of a long recipe list—it's fun because **every phase adds a new spatial/physical problem** that the player solves by inventing clever geometry and process order:

| Phase | Target Keystone | Core Spatial / Mechanical Puzzle | Player "Aha!" Moment |
| :---: | :--- | :--- | :--- |
| **0** | Dust (free) | Sandbox basics | Risk-free pouring, selling, space management |
| **1** | **Clay** (`1.5×`) | First reaction & scale | Brush + workspace upgrades speed up throughput |
| **2** | **Obsidian** (`4×`) | Reaction order + **self-choking solid crust** | Convert Magma→Slag *before* adding Water; harvest crusts cleanly with `Sell: Keystone` (`S`) or `Erase: Keystone` to keep the reaction alive |
| **3** | **Quartz** (`4×`) | Familiar bridge | Reuses Phase 2 layering + keystone harvesting for quick capital |
| **3** | **Geode** (`15×`) | **Gravity vs. buoyancy counter-flow** | Build an **Ice `X` hourglass** (top `V` funnels Slag down; bottom `^` traps rising Ion Mist up), use **Salt on an Ice floor** as a slow melt-fuse, puncture center with `Erase: Basic` |
| **4** | **Diamond** (`35×`) | **3-chamber staging + stoichiometric hygiene** | Stack Graphite bowl above Brine above Ion Mist; meter Salt carefully so excess Salt doesn't sink and melt the Ice throat early |
| **4+** | **Diamond Factory** | **Continuous-flow automation** | Shift from batch Ice setups to diagonal **Wall** counter-current conduits, ratio-matched **Spouts**, and **Drains** acting as both harvesters and overflow/waste vents |

---

## 2. Design Principles to Replicate in World 2+

1. **Physics Conflict > Recipe Complexity**
   - A reaction chain is only interesting if its ingredients *resist* meeting cleanly (e.g., rising gas vs. sinking powder, solid crust blocking flow, fast-melting heat vs. fragile dividers).
   - For World 2+, introduce **genuinely new cellular automata forces** (drop-charging kinetic height, horizontal currents/leylines, catalytic auras, top-down sunlight rays, upward biological growth)—never just reskin `powder + liquid → solid`.

2. **Make Side-Effects Dual-Edged**
   - **Clay** is your Phase 1 moneymaker and your Phase 2 insulating obstacle.
   - **Steam** is an accidental waste product in Phase 2 and essential vapor fuel in Phases 3–4.
   - **Salt melts Ice** is a clever timed release fuse for Geodes and a precision hazard for Diamonds.
   - Reusing the *same* small set of rules in contradictory contexts creates huge puzzle depth without overwhelming the player with dozens of base materials.

3. **Pair Every Conceptual Leap with a Familiar Bridge**
   - Phase 3 offers **Quartz** (`4×`, familiar crust harvest) alongside **Geode** (`15×`, novel hourglass counter-flow). That gives players breathing room to earn upgrades while experimenting on the harder puzzle.

4. **Design for Both Manual Batch Solves AND Continuous Hardware Factories**
   - Early-to-mid phases shine as **tactile manual staging puzzles** (Pause + temporary dividers + **Sell quick filter** (`S`, e.g., `Sell: Keystone`) for fast global keystone harvesting, while filtered **Erase** clears localized clogs, temporary dividers, and walls).
   - Late phases shine when **permanent Walls, Spouts, and Drains** turn those same physics into continuous-flow equilibrium machines where blockage prevention and throughput ratios matter.
   - Always verify that every endgame keystone can be automated continuously without requiring manual clicks to clear clogs (e.g., via Keystone or Specific-Material Drains).
   - Account for `Sell: Keystone` (`S`) when balancing manual vs. automated loops (and be mindful of dual-role keystones like catalytic pylons that a global Keystone Sell would also clear).

5. **Steep Exponential Multipliers Reward Mastery**
   - World 1 multipliers (`1.5× → 4× → 4× bridge / 15× → 35×`) make solving the next spatial puzzle dramatically more profitable than grinding the previous tier.
   - If a harder reaction isn't drastically more rewarding per cell and per minute, players rationally stick to simpler farms.

6. **Keep Experimentation 100% Lossless**
   - Exact refunds on base materials, Erase, Hardware removal/downgrades, Wall Undo/Redo, and Blueprints eliminate fear of failure. Players invent wild contraptions (like the Ice `X` and diagonal counter-current reactor) because rebuilding costs nothing.

---

## 3. Checklist When Designing a New World or Reaction Tier

Before adding new materials, reactions, or physics rules, check every item against [world1-spec.json](./world1-spec.json) and [GEMINI.md](../../GEMINI.md):

- [ ] **Economy invariants hold:** Free starter material, exact `buyCost === sellValue === costSum` on buyables, exact sum on intermediates, `costSum * multiplier` on keystones, all reactions non-negative.
- [ ] **Distinct physics tension:** Does each new tier force a new *spatial geometry* or *process order*, not just a new color swap?
- [ ] **Self-limiting or management hook:** Does the keystone or intermediate introduce a physical constraint (solidification, buoyancy, shading, decay, current drift, stoichiometry) that rewards layout engineering?
- [ ] **Manual solve viability:** Can a player solve it comfortably on both desktop and mobile touchscreen using Pause, dividers, Sell quick filter (`S`), and Erase filters?
- [ ] **Continuous factory viability:** Can Walls + Spouts + Drains (Category or Specific-material) sustain it at steady state without permanent jams?
- [ ] **Zero-allocation engine fit:** Can any new physics rule run cleanly on flat `TypedArray` buffers inside `step()` with zero per-cell/per-tick heap allocations?
- [ ] **Spoiler-free progression & show-don't-tell cues:** Keep locked-phase recipes hidden, keep Phase perks and Portal cards free of mechanic spoilers, and prefer diegetic canvas cues (e.g., drop-charge glow, hover aura rings) over explanatory UI text.
- [ ] **Incremental hardware pacing:** Introduce multi-channel or advanced world hardware incrementally across phases with scaled costs rather than dumping all variants at once.
