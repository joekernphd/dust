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

**Goal:** Reorganize World 1 unlocks into clear **Phases 0–4**, add independently upgradeable **Drains**, **Spouts**, and **Walls** so solved manual reactors become automated machines, and add **Reactor Blueprints** to save/load layouts cleanly on the climb toward the **\$1T** World 2 portal.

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
  - Unlocks Hardware erase/sell filters (integrated into unified **Erase** & **Sell**)
  - Unlocks **Drains** for purchase (**\$50M** each)
- **Phase 4 — \$1,000,000,000**
  - Unlocks **Carbon** material
  - Makes **Brush Lv 4 (`XL`)** and **Workspace Lv 4 (`171×171`) & Lv 5 (`221×221`)** upgrades available for purchase
  - Unlocks **Wall** hardware (**\$100k** per cell)
  - Unlocks **Spouts** for purchase (**\$500M** each)

### 1.2 Hardware Details

#### Unified Erase & Sell Hardware Filters *(Phase 3+)*
- Separate Material (`Basic / Intermediate / Keystone`) and Hardware (`Drain / Spout / Wall`) filter groups inside both the **Erase** tool and the **Sell** popover so players never accidentally delete their factory while trimming materials (or vice versa).
- Removing Walls, Drains, or Spouts refunds their exact total invested cost (base cost + any per-device upgrades).
- Clicking **Sell** with default filters cashes out loose materials only, leaving all placed hardware intact.

#### Filtered Drains *(Phase 3 — \$50M each)*
- **No count limit / no count upgrades** — buy and place as many as you can afford.
- **No throughput upgrades** — drains always collect and auto-sell matching particles immediately every tick (as fast as the eraser).
- **Per-drain filter modes:** Defaults to **Categories** (`Basic / Intermediate / Keystone`, all ON by default), with an optional **Specific** mode to collect only chosen discovered materials.
- **Per-drain size upgrades & downgrades:** Each placed drain is upgraded or downgraded **independently** with doubling radius and cost (`r=2 → 4 → 8 → 16 → 32`), refunding exact tier cost on downgrade.

#### Permanent Walls *(Phase 4 — \$100k per cell)*
- Solid, non-melting structural divider for permanent factory plumbing (keeping **Ice** distinct as a timed/meltable cascade gate).
- Preserved across **Sell**; removable via the Wall erase/sell filter for exact `$100k/cell` refund, with 30-step Undo/Redo (`Ctrl+Z` / `Ctrl+Y`).

#### Material Spouts *(Phase 4 — \$500M each)*
- **No count limit / no count upgrades** — buy and place as many as you can afford.
- **Per-spout material config & pause:** Each placed spout can be assigned any unlocked base material except **Ice** (Dust, Water, Magma, Salt, Carbon) and individually paused/resumed. Deducts the material's exact `buyCost` from wallet when emitting (free for Dust; skips automatically if out of funds or blocked).
- **Per-spout throughput upgrades & downgrades:** Each placed spout is upgraded or downgraded **independently** (separate from Brush Size), doubling rate and total cost each tier (`1/4t → 1/2t → 1/t → 2/t → 4/t → 8/t`).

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

**Goal:** Refactor the engine to support multiple self-contained worlds, then launch **World 2** as a **\$1T** endgame unlock from World 1.

### 2.1 Multi-World Architecture Refactor
- Extract world-specific definitions into modular `WorldDef` packages (`src/worlds/world1.ts`, `src/worlds/world2.ts`, ...):
  - Per-world phase ladder, material registry, reaction table, upgrade curves, and custom physics hooks.
- **Currency & Progression Isolation:**
  - Unlocking World 2 costs **\$1T** in World 1 (one-time portal purchase).
  - World 2 uses its **own independent currency** (starting at `0`) so World 1's late-game balance doesn't trivially bypass World 2's early discovery loop.
  - Each world maintains its own saved grid, hardware, blueprints, phases, and discovered recipes in `persistence.ts` (automatically migrating existing World 1 saves).
- **World Switcher UI:** Clean top-level world selector once World 2 is unlocked.

### 2.2 World 2 — Fantasy & Magic Mechanics
Introduce **new cellular automata physics** rather than reskinning World 1's `A + B → C`:
- **Magic Walls (3-Color Toggled & Timed Gates):**
  - Three independent color-coded wall channels (e.g., Red / Blue / Gold) that can be toggled `Open / Closed` manually or placed on repeating tick timers (supporting alternating airlocks, batch staging, and synchronized wave releases).
  - Bridges World 1's manual Ice-valve playstyle into continuous hardware automation.
  - Stored directly in the flat `walls: Uint8Array` (`0 = none, 1 = permanent, 2–4 = magic gate colors`) with zero extra per-cell allocations; particles already occupying a cell when a gate closes freeze losslessly in stasis until reopened (never deleted).
- **Drop-Charging / Kinetic Energy:** e.g., raw magical dust/orbs charge up while falling through open air, rewarding tall vertical chambers, drop-towers, and timed Magic Wall wave releases.
- **Directional Arcane Currents / Leylines:** Lateral or hovering forces that push materials horizontally across the chamber.
- **Aura / Catalytic Runes:** Placeable or formed magical solids that transmute nearby particles within a small radius without being consumed.
- Full 4-phase discovery tree with locked mystery recipes, intermediates, and escalating keystone multipliers.

### 2.3 World 2 Iteration & Refinement *(Post-Playtest Polish)*
Informed by full World 2 playtesting ([world2.md](./world2.md) and `docs/world-2-solves/`), iterate on World 2's progression curve, Magic Walls, and endgame hardware before starting World 3:

#### Rebalanced Phase 0–4 Progression & Material Roster
Smooth out the early-game similarity to World 1 and the Phase 3 complexity spike so **each phase introduces one distinct physics mechanic** and **all 5 base materials stay relevant through Phase 4**:
- **Phase 0 — Moonstone (Drop-Charging from Minute One):**
  - Remove `Mana Dust` and promote **Moonstone** to the free Phase 0 starter material (`buyCost: 0`, `costSum: 1`, `sellValue: 1`) so drop-charging (`14+` cells → **Comet**, `costSum: 1`, `sellValue: 1`) immediately distinguishes World 2 from World 1 while keeping Phase 0 simple and soft-lock-proof.
- **Phase 1 — Aether (`✦30`):**
  - `Comet (1) + Aether (30) → Glint` (`1.5×`, `✦46.5`) — requires drop-charging Moonstone *before* liquid contact.
  - Uncharged `Moonstone (1) + Aether (30) → Zephyr (→)` (`1×`, `✦31`) — dual-edged side effect in Phase 1 that becomes essential rightward gas fuel in Phase 3.
- **Phase 2 — Quicksilver (`✦700`) & Catalytic Auras:**
  - Introduce **Quicksilver** (`✦700` dense metallic liquid) alongside Crimson Magic Walls.
  - Move **Ley Rune** (`Moonstone + Quicksilver → 4× solid, ✦2,804`, catalytic aura `r=3`), **Elixir** (`Aether + Quicksilver → ✦730`), and **Aetherium** (`Elixir` in `Ley Rune` aura → `✦730`) into Phase 2 so Catalytic Auras get their own dedicated phase.
- **Phase 3 — Flux (`✦12,000`) & Reversed Leylines:**
  - Focus Phase 3 cleanly on `Flux` + bidirectional wind with zero unused dead-end intermediates (reducing Phase 3 from 5 reactions to 3):
    - Familiar `4×` bridge: **Starstone** = `Aetherium (730) + Flux (12,000)` (`✦50,920`).
    - Conceptual `15×` leap: `Zephyr (31) + Flux (12,000) → Astral Wind (←)` (`✦12,031`), then `Astral Wind + Comet (1) → Spellgem` (`15×`, `✦180,480`).
- **Phase 4 — Void Ash (`✦250,000`) & Grand Synthesis:**
  - `Void Ash` (`35+` cell drop) → **Singularity** (`✦250,000`) → `+ Aetherium (730)` → **Arcana** (`✦250,730`) → `+ Astral Wind (12,031)` → **Philosopher's Stone** (`35×`, `✦9,196,635`), uniting **all 5 base materials** and every World 2 mechanic in the endgame factory.
  - **Full-Grid Blueprints:** Blueprints now save and restore the entire grid (all cells priced at exact `sellValue` alongside hardware) so sculpted solid infrastructure like Ley Rune beds/curtains survives blueprint swaps while strictly conserving net worth.

#### Magic Wall Simplification
- **Normalized pricing:** Standardize wall cell cost across all three Magic Wall channels (`Red`, `Blue`, `Gold`, e.g., flat `✦100/cell` each with exact refund on erase/sell) so players freely color-code builds without paying a 1,000× penalty for secondary channels.
- **Remove timers:** Drop per-channel tick timer automation (`closedTicks` / `openTicks` / `phaseOffset`) in favor of clean manual `Shut / Open` toggles (`Z` / `X` / `C`), simplifying both the Hardware UI and engine state while preserving multi-channel manual valve staging.

#### Arcane Rifts (Linked Teleporters — World 2 Phase 4 Hardware)
- **Unlock & cost:** Unlocks in **Phase 4** (alongside Spouts) at **`✦500M`** starting cost per linked `In → Out` pair (no count limit; exact invested-cost refund on removal, downgrade, or Blueprint swap).
- **Per-pair size upgrades & downgrades:** Independently upgradeable/downgradeable per pair, starting at **`r = 1`** and doubling in both radius and total cost each tier up to **`r = 16`** (`r=1 → 2 → 4 → 8 → 16`, total cost `✦500M → ✦1B → ✦2B → ✦4B → ✦8B`).
- **Drop-charge preservation (`dropDist`):** Teleporting a particle from `In` to an open cell in `Out` **preserves its accumulated `dropDist`**, enabling compact multi-pass "portal acceleration" loops for drop-charging (`Moonstone → Comet`, `Void Ash → Singularity`), planar stream crossings, and overflow recycling.
- **Filtered teleportation:** Supports the same per-device **Categories** (`Basic / Intermediate / Keystone`) and **Specific** material filters as Drains, plus per-pair Pause/Resume and 1px endpoint nudging.
- **Engine & economy invariants:** Stored as a compact `RiftNode[]` list alongside `drains`/`spouts` (zero per-cell/per-tick allocations in `step()`), strictly conserving particle counts and net worth; integrated with Hardware Erase/Sell filters, Inspect/nudge, Blueprints, and backwards-compatible saves.

---

## Phase 3: World 3 (Botany & Living Ecosystems)

**Goal:** Introduce cellular growth, harvesting/stockpiling, and 2-layer multiplicative processing in a **dual-purpose single workspace** where Farm space and Processing space compete for the same grid.

- **Sunlight Rays:** Free top-down light propagating downward through empty/transparent cells (blocked by opaque solids).
- **Living Growth:** *Seeds* + *Soil* + *Water* + *Sunlight* grow branching **Stems** and **Leaves** upward through the workspace.
- **Harvestable Keystone Fruits:** Mature plants blossom into movable, high-value **Fruits** (`Layer 1` Keystones, multiplier $M_1$) that ripen, detach, and fall under gravity—pairing naturally with **Water Spouts** for irrigation.
- **Collect & Replace (Harvester → Stockpile → Dispenser):**
  - Harvester Drains collect a small, curated set of ripe Fruits (3–4 crop types) into a **Stockpile** instead of selling immediately.
  - Dispenser Spouts (and manual placement) re-emit stockpiled Fruits into a separate processing/brewery zone inside the **same workspace**, creating a spatial optimization puzzle balancing Farm area vs. Processing area.
  - Stockpiled items can be sold anytime at exact `sellValue` (and erasing dispensed items conserves exact net worth) so the player can never soft-lock.
- **2-Layer Multiplicative Processing (`M1 × M2`):**
  - Combining two Layer-1 Keystone Fruits produces a Layer-2 infusion/elixir selling for `(costSumA + costSumB) × M1 × M2`, giving players a meaningful *sell-now vs. refine-for-compound-return* choice.
  - Capped at **2 multiplicative layers** to preserve tight upgrade pacing while strictly obeying `sellValue === costSum * multiplier` and non-negative interactions (`GEMINI.md`).

---

## Current Milestone Checklist

- [x] **World 1 Core** — Base materials, Ice dividers & melt cascades, Eraser category filters, Recipe pinning, Exponential economy, Android APK & GitHub Pages PWA
- [x] **Phase 1A — Phase Progression** — Replace individual material unlocks with Phases 0–4 gating materials, Brush/Workspace upgrade levels, and Hardware tab
- [x] **Phase 1B — Hardware Engine & UI** — Flat `walls` layer (\$100k/cell, Undo/Redo), unified Material/Hardware Erase & Sell filters, independently upgradeable/downgradeable Drains (\$50M each, `r=2→32`, category & specific-material filters), independently upgradeable/downgradeable Spouts (\$500M each, `1/4t→8/t`, per-spout pause, Ice excluded), alignment snapping, 1px nudge, straight-line drawing & `$/s` telemetry
- [x] **Phase 1C — Reactor Blueprints & Verification** — Economy-safe save/load blueprint slots, backwards-compatible save migration, comprehensive Vitest tests, and playtest tuning toward \$1T
- [x] **Phase 2** — Multi-world engine refactor + World 2 (Fantasy & Magic, \$1T portal, 3-color Magic Walls)
- [x] **Phase 2.3** — World 2 iteration (Moonstone Phase 0 starter + Quicksilver Phase 2 liquid, smoothed Phase 0–3 aura/leyline pacing, normalized timer-free Magic Walls, and Phase 4 filtered & upgradeable Arcane Rifts preserving `dropDist`)
- [ ] **Phase 3** — World 3 (Botany & Living Growth, Collect & Replace Stockpile, 2-Layer `M1 × M2` Processing)
