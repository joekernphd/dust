---
description: Core architecture, economy invariants, and verification rules for the dust incremental particle physics game.
---

# dust — Project Rules

## Game Economy Invariants
Never violate these rules when adding or tuning materials, reactions, or tools:
- **Dust is always free** to place (`buyCost: 0`) so the player can never soft-lock.
- **Buyable base materials** must satisfy `sellValue === buyCost` and `costSum === buyCost`.
- **Intermediate materials** must satisfy `multiplier === 1` and `sellValue === costSum`, where `costSum` equals the exact sum of its two input materials' `costSum` values.
- **Keystone materials** must satisfy `multiplier > 1` and `sellValue === costSum * multiplier`.
- **All interactions must be non-negative:** `product.sellValue >= a.sellValue + b.sellValue`.
- **Erasing** must refund the exact `sellValue` of removed cells.
- **Hardware & Blueprints:** Removing, erasing, or downgrading hardware (Drains, Spouts, Walls), undoing/redoing walls, or loading a Reactor Blueprint must refund exact `investedCost` and conserve exact net worth (zero dollars created or destroyed).

## Simulation & Architecture
- Keep the simulation engine in `src/engine/` pure TypeScript with **zero React/DOM dependencies**.
- Store per-cell grid state in flat `TypedArray` buffers (`Uint8Array` / `Uint32Array`) — never allocate objects per cell or per tick inside `step()` or `renderToImageData()`.
- Mutate grid cells only through `setCell` / `swapCells` so incremental material `counts` stay exact.
- Keep `src/state/persistence.ts` backwards-compatible: any new saved field must have a safe default when loading older saves, and loaded hardware/blueprint costs must be normalized from canonical tier tables and masks.
- Update synchronous refs (`moneyRef`, `lifetimeEarnedRef`, `totalSoldParticlesRef`) directly before `setState` (never mutate refs inside React state updaters), and keep periodic autosave decoupled from per-tick React state updates (via `persistNowRef`) so active Drains never starve autosave.

## Platform & UI
- Support both desktop (mouse/keyboard) and Android mobile (touch/PWA) in every UI change.
- Keep `touch-action: none` and Pointer Events on the simulation canvas so touch painting never triggers page scroll or zoom.
- Never call `scrollIntoView()` from side-panel components (it scrolls mobile users away from the play area); only scroll `.panel-scroll` internally on desktop side-by-side layouts (`min-width: 901px`).

## Design Reference (World 1 Learnings)
When designing new worlds, materials, reactions, progression tiers, hardware, or puzzle mechanics, read these references first so new content builds on what made World 1 fun:
- `docs/design/world1-spec.json` — Machine-readable specification of World 1 phases, physics primitives, reaction graph, canonical player puzzle solves, fun principles, and solved UX friction.
- `docs/design/world-design-playbook.md` — Concise design heuristics and pre-implementation checklist distilled from World 1 playtesting (`docs/world1.md` and `docs/world-1-solves/`).
- `docs/roadmap.md` — Multi-world architecture plan (World 2 Fantasy/Magic, World 3 Botany).

## Verification
- After changing engine logic, materials, upgrades, or UI, run tests and a production build before finishing (and `npx.cmd cap sync android` when updating the native Android assets):
  - `npm.cmd test`
  - `npm.cmd run build`
- Update `src/engine/simulation.test.ts` whenever adding or modifying economy rules, physics behaviors, or reactions.
