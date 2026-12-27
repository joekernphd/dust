# dust — Development Roadmap

This document outlines the next major milestones for **dust** following the completion and playtest of World 1 ([world1.md](./world1.md)).

All additions must continue to uphold the core invariants in [GEMINI.md](../GEMINI.md):
- Free starter material so the player can never soft-lock.
- Buyable materials sell for exact buy cost; intermediates sell for exact cost sum; keystones sell for `costSum × multiplier`.
- All material interactions remain non-negative; erasing/removing materials or hardware refunds exact invested value.
- Pure TypeScript simulation in `src/engine/` with flat `TypedArray` buffers (zero per-cell heap allocations in `step()` / `renderToImageData()`).
- Desktop + Android mobile/PWA first-class support and backwards-compatible `localStorage` saves.

---

## Phase 1: Phase Progression, Hardware & Reactor Blueprints (World 1 Completion)

**Goal:** Reorganize World 1 unlocks into clear **Phases 0–4**, add independently upgradeable **Drains**, **Spouts**, and **Walls** so solved manual reactors become automated machines, and add **Reactor Blueprints** to save/load layouts cleanly on the climb toward the **\$100B** World 2 portal.

### 1.1 Phase Progression System (Replaces Individual Material Unlocks)
Players start in **Phase 0** (**Dust**, `36×36` workspace, `1px` brush) and purchase Phases sequentially using existing unlock price points:

- **Phase 1 — \$3,500**
  - Unlocks **Water** material
  - Makes **Brush Lv 1 (`S`)** and **Workspace Lv 1 (`56×56`)** upgrades available for purchase
- **Phase 2 — \$180,000**
  - Unlocks **Magma** material
  - Unlocks **Ice** material
  - Makes **Brush Lv 2 (`M`)** and **Workspace Lv 2 (`84×84`)** upgrades available for purchase
- **Phase 3 — \$5,500,000**
  - Unlocks **Salt** material
  - Makes **Brush Lv 3 (`L`)** and **Workspace Lv 3 (`120×120`)** upgrades available for purchase
  - Unlocks the **Hardware** tab
  - Unlocks the **Hardware Eraser** (separate from the material eraser)
  - Unlocks **Drains** for purchase (**\$100M** each)
- **Phase 4 — \$200,000,000**
  - Unlocks **Carbon** material
  - Makes **Brush Lv 4 (`XL`)** and **Workspace Lv 4 (`168×168`) & Lv 5 (`224×224`)** upgrades available for purchase
  - Unlocks **Wall** hardware (**\$100k** per cell)
  - Unlocks **Spouts** for purchase (**\$1B** each)

### 1.2 Hardware Details

#### Hardware Eraser *(Phase 3)*
- Separate tool from the material eraser so players never accidentally delete their factory while trimming materials (and vice versa).
- Removes Walls, Drains, and Spouts and refunds their exact total invested cost (base cost + any per-device upgrades).
- Clicking **Sell** cashes out loose materials only, leaving all placed hardware intact.

#### Filtered Drains *(Phase 3 — \$100M each)*
- **No count limit / no count upgrades** — buy and place as many as you can afford.
- **No throughput upgrades** — drains always collect and auto-sell matching particles immediately every tick (as fast as the eraser).
- **Per-drain category filter:** Each drain can be configured with **Basic / Intermediate / Keystone** filters (reusing `EraserFilter`).
- **Per-drain size upgrades:** Each placed drain is upgraded **independently** to increase its collection radius/footprint (e.g., `1px → S → M → L → XL` area).

#### Permanent Walls *(Phase 4 — \$100k per cell)*
- Solid, non-melting structural divider for permanent factory plumbing (keeping **Ice** distinct as a timed/meltable cascade gate).
- Preserved across **Sell**; removable with **Hardware Eraser** for exact `$100k/cell` refund.

#### Material Spouts *(Phase 4 — \$1B each)*
- **No count limit / no count upgrades** — buy and place as many as you can afford.
- **Per-spout material config:** Each placed spout can be assigned any unlocked base material (Dust, Water, Ice, Magma, Salt, Carbon). Deducts the material's exact `buyCost` from wallet when emitting (free for Dust; pauses automatically if out of funds or blocked).
- **Per-spout throughput upgrades:** Each placed spout is upgraded **independently** (separate from Brush Size), starting at **1 cell every 10 ticks** and upgrading to faster emission intervals (e.g., `10 → 6 → 4 → 2 → 1` ticks per cell).

### 1.3 Engine Architecture for Hardware
- Keep per-cell buffers zero-allocation inside `step()` and `renderToImageData()`:
  - `walls: Uint8Array` (`0 = none`, `1 = wall` — flat per-cell layer alongside `cells`)
  - Discrete placed hardware node lists (`DrainNode[]`, `SpoutNode[]`) storing position, independent upgrade level, filter/material config, total invested cost (for exact refund), and per-spout tick cooldown — iterated directly each tick with zero per-tick allocations.
- `sellAll()` clears loose `cells` while preserving `walls`, `drains`, and `spouts`.
- Extend `StepResult` with `autoSoldValue`, `autoSoldParticles`, and `autoSpentValue` so `App.tsx` updates wallet and lifetime stats seamlessly.
- Resizing the workspace shifts placed `walls`, `drains`, and `spouts` using the exact same bottom-center anchor offset as `cells`.

### 1.4 Reactor Blueprints (Save Slots)
- **Purpose:** Let players save working reactor designs (2–3 named slots) before experimenting with new layouts.
- **Economy-safe rules:**
  - Blueprints store hardware layout (`walls`, `drains` with size/filter, `spouts` with throughput/material) and optionally solid Ice dividers — never duplicating loose reaction products for free.
  - Loading a blueprint sells/refunds current loose materials and hardware cleanly, then purchases/restores the saved blueprint's exact hardware (checking available funds so money is never created or lost).
  - Stored in `localStorage` with safe defaults in `src/state/persistence.ts` for full backwards compatibility with older saves.
- **UI:** Accessible from a **Blueprints** section (in the **Space** tab) with Save, Load, Rename, and Delete actions sized comfortably for touchscreens.

---

## Phase 2: Multi-World Engine Refactor & World 2 (Fantasy / Magic)

**Goal:** Refactor the engine to support multiple self-contained worlds, then launch **World 2** as a **\$100B** endgame unlock from World 1.

### 2.1 Multi-World Architecture Refactor
- Extract world-specific definitions into modular `WorldDef` packages (`src/worlds/world1.ts`, `src/worlds/world2.ts`, ...):
  - Per-world phase ladder, material registry, reaction table, upgrade curves, and custom physics hooks.
- **Currency & Progression Isolation:**
  - Unlocking World 2 costs **\$100B** in World 1 (one-time portal purchase).
  - World 2 uses its **own independent currency** (starting at `0`) so World 1's late-game balance doesn't trivially bypass World 2's early discovery loop.
  - Each world maintains its own saved grid, hardware, blueprints, phases, and discovered recipes in `persistence.ts` (automatically migrating existing World 1 saves).
- **World Switcher UI:** Clean top-level world selector once World 2 is unlocked.

### 2.2 World 2 — Fantasy & Magic Mechanics
Introduce **new cellular automata physics** rather than reskinning World 1's `A + B → C`:
- **Drop-Charging / Kinetic Energy:** e.g., raw magical dust/orbs charge up while falling through open air, rewarding tall vertical chambers and drop-towers.
- **Directional Arcane Currents / Leylines:** Lateral or hovering forces that push materials horizontally across the chamber.
- **Aura / Catalytic Runes:** Placeable or formed magical solids that transmute nearby particles within a small radius without being consumed.
- Full 4-phase discovery tree with locked mystery recipes, intermediates, and escalating keystone multipliers.

---

## Phase 3: World 3 (Botany & Living Ecosystems)

**Goal:** Introduce cellular growth and harvesting mechanics that showcase living cellular automata.

- **Sunlight Rays:** Free top-down light propagating downward through empty/transparent cells (blocked by opaque solids).
- **Living Growth:** *Seeds* + *Soil* + *Water* + *Sunlight* grow branching **Stems** and **Leaves** upward through the workspace.
- **Harvestable Keystone Fruits:** Mature plants blossom into high-value **Fruits** that ripen, detach, and fall under gravity—pairing naturally with **Water Spouts** for irrigation and **Keystone Drains** below for automated harvesting.

---

## Current Milestone Checklist

- [x] **World 1 Core** — Base materials, Ice dividers & melt cascades, Eraser category filters, Recipe pinning, Exponential economy, Android APK & GitHub Pages PWA
- [x] **Phase 1A — Phase Progression** — Replace individual material unlocks with Phases 0–4 gating materials, Brush/Workspace upgrade levels, and Hardware tab
- [x] **Phase 1B — Hardware Engine & UI** — Flat `walls` layer (\$100k/cell), Hardware Eraser, independently upgradeable Drains (\$100M each, instant collection, size & filter upgrades), independently upgradeable Spouts (\$1B each, 1 cell/10 ticks base throughput & material config)
- [x] **Phase 1C — Reactor Blueprints & Verification** — Economy-safe save/load blueprint slots, backwards-compatible save migration, comprehensive Vitest tests, and playtest tuning toward \$100B
- [ ] **Phase 2** — Multi-world engine refactor + World 2 (Fantasy & Magic, \$100B portal)
- [ ] **Phase 3** — World 3 (Botany & Living Growth)
