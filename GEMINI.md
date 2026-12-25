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

## Simulation & Architecture
- Keep the simulation engine in `src/engine/` pure TypeScript with **zero React/DOM dependencies**.
- Store per-cell grid state in flat `TypedArray` buffers (`Uint8Array` / `Uint32Array`) — never allocate objects per cell or per tick inside `step()` or `renderToImageData()`.
- Mutate grid cells only through `setCell` / `swapCells` so incremental material `counts` stay exact.
- Keep `src/state/persistence.ts` backwards-compatible: any new saved field must have a safe default when loading older saves.

## Platform & UI
- Support both desktop (mouse/keyboard) and Android mobile (touch/PWA) in every UI change.
- Keep `touch-action: none` and Pointer Events on the simulation canvas so touch painting never triggers page scroll or zoom.

## Verification
- After changing engine logic, materials, upgrades, or UI, run tests and a production build before finishing:
  - `npm.cmd test`
  - `npm.cmd run build`
- Update `src/engine/simulation.test.ts` whenever adding or modifying economy rules, physics behaviors, or reactions.
