---
description: Working principles, core architecture, economy invariants, and verification rules for the dust incremental particle physics game.
---

# dust — Project Rules

## Working Principles
Behavioral guidelines to reduce common coding mistakes (bias toward caution over speed; use judgment on trivial edits):

### 1. Think Before Coding
Don't assume, don't hide confusion, and surface tradeoffs before implementing:
- State assumptions explicitly; if a requirement is ambiguous or has multiple interpretations (e.g., gameplay mechanics, economy tuning, or UX behavior), present the options and ask rather than picking silently.
- If a simpler approach exists, say so and push back when warranted.
- If something is unclear, stop, name what is confusing, and ask.

### 2. Simplicity First
Write the minimum code that solves the problem — nothing speculative:
- Do not add features, flags, or configurability beyond what was asked.
- Do not introduce abstractions for single-use code or error handling for impossible scenarios.
- If an implementation feels overcomplicated (e.g., 200 lines where 50 would do), simplify it.

### 3. Surgical Changes
Touch only what you must, and clean up only your own mess:
- Every changed line should trace directly to the user's request.
- Do not reformat, refactor, or "improve" unrelated adjacent code, comments, or styling; match the existing style of each file.
- Remove imports, variables, or helpers made unused by *your* changes; mention pre-existing dead code instead of deleting it unprompted.

### 4. Goal-Driven Execution
Define verifiable success criteria and loop until verified:
- Turn tasks into concrete checks (e.g., reproduce a bug with a failing test in `src/engine/simulation.test.ts` before fixing it; verify tests pass before and after refactors).
- For multi-step changes, outline a brief step-by-step plan with a verification check per step before editing.

## Game Economy Invariants
Never violate these rules when adding or tuning materials, reactions, or tools:
- **Each world's starter material is always free** to place (`buyCost: 0`, e.g., Dust in World 1, Moonstone in World 2, Wild Seed in World 3) so the player can never soft-lock.
- **Buyable base materials** must satisfy `sellValue === buyCost` and `costSum === buyCost`.
- **Intermediate materials** must satisfy `multiplier === 1` and `sellValue === costSum`, where `costSum` equals the exact sum of its input materials' `costSum` values (or preserved `costSum` for 1-input transforms such as drop-charging or catalytic auras).
- **Keystone materials** must satisfy `multiplier > 1` and `sellValue === costSum * multiplier`.
- **All interactions must be non-negative:** `product.sellValue >= a.sellValue + b.sellValue` (and `>= a.sellValue` for 1-input transforms).
- **Erasing** must refund the exact `sellValue` of removed cells.
- **Hardware & Blueprints:** Removing, erasing, or downgrading hardware (Drains, Spouts, Rifts, Walls, Grates, Timber/Glass), undoing/redoing walls, or loading a full-grid Layout Blueprint (which prices every saved cell at exact `sellValue`) must refund exact `investedCost` and conserve exact net worth (zero dollars created or destroyed).
- **Unified Sell & Stockpile Worlds:** In Stockpile worlds (World 3), player `Sell` (`sellAll(..., { harvestStockpileCrops: true })`) and Drains automatically route Layer-1 Stockpile crops into the Stockpile and cash out everything else directly (no separate Harvest button or Harvester Drain mode); blueprint loading and workspace downsizing still call `sellAll()` with full cash liquidation (`harvestStockpileCrops: false`) so net-worth accounting stays exact.

## Simulation & Architecture
- Keep the simulation engine in `src/engine/` pure TypeScript with **zero React/DOM dependencies**.
- Store per-cell grid state in flat `TypedArray` buffers (`Uint8Array` / `Uint32Array`) — never allocate objects per cell or per tick inside `step()` or `renderToImageData()`.
- Mutate grid cells only through `setCell` / `swapCells` so incremental material `counts` stay exact (and transfer teleported Rift particles via `swapCells` + per-tick `teleported` stamp to preserve `dropDist` without double-teleporting), and bump `_renderVersion` on every visible grid, wall, or gate mutation so `SandboxCanvas` skips redundant redraws on high-refresh-rate displays.
- Run simulation steps and continuous brush pouring on the fixed **60 TPS** timestep accumulator (`src/engine/timestep.ts`).
- Enforce diagonal solid corner-blocking (`isSolidCell(belowIdx/aboveIdx, forFluid) && isSolidCell(idx ± d, forFluid)` covering walls, closed Magic Walls, Grates for non-fluids, and keystone crusts) on all diagonal powder, liquid, and gas moves as well as diagonal pairwise reactions in `tryReact()`, so 1px diagonal barriers never leak or react across corners (while Grates stay permeable to liquids & gases and spawn non-fluid reaction products outside Grate cells).
- In `stepPowder()`, `stepLiquid()`, and `stepGas()`, guard upward swaps with the per-tick `displaced` stamp so bottom-to-top scanning never teleports displaced liquids or light powders up an entire falling column in a single tick; prioritize empty/gas/lighter-liquid moves and lateral powder pushes before powder-on-powder swaps, gate vertical/diagonal powder-on-powder sifting on resting grains (`dropDist === 0`) with diagonal preference so heavy powders continuously stratify into density layers, and allow 1-cell horizontal & diagonal-up gas-on-gas swapping so product gases (e.g., Ion Mist on Steam) never form 1px blocking films.
- In Sunlight/Botany worlds (World 3), encode `SunlightBits.LIT` (bit 0) and `SunlightBits.ROOF_SHADE` (bit 1) in the single flat `sunlight: Uint8Array` buffer (zero extra buffers): powders (`behavior === 'powder'`), Greenhouse Glass, Grates, and `sunlightTransparent` liquids pass rays through, while only opaque walls (Timber/Stone) cast `ROOF_SHADE`. Keep `requireSupported` germination restricted to solid floor/walls/non-same-family solids (never liquids or same-plant stacking), enforce `maxStemHeight` as a hard cap with slow overgrowth (`stemChanceAboveMax`) rolled **only** after finding a valid open-air `bestFruitSpot` (zero free re-rolls when choked/drowned), scope sunlit BFS `Sprout` carpets to `|tx - x| <= 3` while tracing connected stem cells (`SUN_VINE`) freely, and scan upward past empty cells, same-plant overhangs, and powders (stopping at walls) to prevent fruiting inside underwater pockets.
- Keep worlds data-driven via `WorldDef` / `WORLD_ORDER` / `worldRegistry.ts` and use world-agnostic `CellMaterialId` (`number`) in shared engine, persistence, and UI code — do not hardcode `'world1'`/`'world2'` branches or `as MaterialId` casts outside world-definition files (except legacy save migrations in `persistence.ts`).
- Keep workspace tier sizes aligned to the `10`-cell background grid pitch (`10k + 1`: `41, 61, 81, 121, 171, 221`) so `9×9` interior boxes + `1`-cell shared borders align cleanly.
- Keep `src/state/persistence.ts` backwards-compatible: any new saved field must have a safe default when loading older saves, use per-world `schemaVersion` migrations when retiring/remapping material IDs, and normalize loaded hardware/blueprint costs from canonical tier tables and masks.
- Keep game audio procedural, quantity-independent, and clutter-free (see `docs/design/sound-design.md`): `src/engine/` emits only 32-bit `SoundBits` flags (`soundMask`) with zero Web Audio/DOM dependencies and `0` when resting; `src/audio/soundEngine.ts` uses unified RMS-normalized frequency-separated continuous beds (`1 / sqrt(N)`), subtle liquid beds (`0.03–0.045`), and keeps spammable UI cues (such as Sell) ultra-subtle (`gain <= 0.025`, `<= 50 ms`, cooldown-gated `>= 140 ms`) so they never compete with gameplay physics sounds.
- Update synchronous refs (`moneyRef`, `lifetimeEarnedRef`, `totalSoldParticlesRef`) directly before `setState` (never mutate refs inside React state updaters), and keep periodic autosave decoupled from per-tick React state updates (via `persistNowRef`) so active Drains never starve autosave.

## Platform & UI
- Support both desktop (mouse/keyboard) and Android mobile (touch/PWA) in every UI change.
- Keep `touch-action: none` and Pointer Events on the simulation canvas so touch painting never triggers page scroll or zoom.
- Never call `scrollIntoView()` from side-panel components (it scrolls mobile users away from the play area); only scroll `.panel-scroll` internally on desktop side-by-side layouts (`min-width: 901px`).
- Keep shared UI/upgrade labels (Workspace tiers, Brush tiers, Blueprints) world-neutral — never use terminology specific to one world in shared copy.
- Avoid blocking `.toast-banner` popups for frequent routine actions (such as harvesting or selling stockpiled crops); prefer non-blocking inline HUD feedback (`.stockpile-activity-pill` beside `Net/s`, Stockpile chip pulse/delta, and wallet `sellPop`).
- Keep progression spoiler-free: hide locked-phase recipes in `RecipeCodex`, list only new materials/upgrades/hardware in Phase perks (no mechanic hints), and keep unpurchased world portals hidden behind `???` (visible only after all prior upgrades are purchased, with no mechanic hints even after unlock).

## Design Reference (Worlds 1 & 2 Learnings)
When designing new worlds, materials, reactions, progression tiers, hardware, or puzzle mechanics, read these references first so new content builds on what made Worlds 1 and 2 fun:
- `docs/design/world1-spec.json` — Machine-readable specification of World 1 phases, physics primitives, reaction graph, canonical player puzzle solves, fun principles, and solved UX friction.
- `docs/design/world2-spec.json` — Machine-readable specification of World 2 phases, physics primitives (drop-charging, 5-liquid density ladder, catalytic auras, bidirectional leylines, Magic Walls, Arcane Rifts), before/after Phase 2.3 rebalance learnings, and canonical solves.
- `docs/design/world-design-playbook.md` — Concise design heuristics and pre-implementation checklist distilled from World 1 and World 2 playtesting (`docs/world1.md`, `docs/archive/world2.md`, `docs/world2.md`, and `docs/world-*-solves/`).
- `docs/design/sound-design.md` — Procedural Web Audio design rules, anti-clutter mix budget, `SoundBits` palette reference, UI cue loudness/cooldown tiers, and checklist for adding new world or UI sounds.
- `docs/roadmap.md` — Multi-world architecture plan (World 2 Fantasy/Magic, World 3 Botany).

## Verification
- After changing engine logic, materials, upgrades, or UI, run tests and a production build before finishing (and `npx.cmd cap sync android` when updating the native Android assets):
  - `npm test`
  - `npm run build`
- Update `src/engine/simulation.test.ts` whenever adding or modifying economy rules, physics behaviors, or reactions.
