---
title: dust — Audio & Sound Design Guidelines
scope: procedural-audio, physics-sound-events, ui-cues, anti-clutter-mix
implementation: src/engine/soundEvents.ts, src/audio/soundEngine.ts, src/components/SoundDebugPanel.tsx
---

# Audio & Sound Design Guidelines

Use this reference whenever adding new world physics mechanics (World 3+), reactions, hardware, or UI sound cues. The goal of `dust` audio is **calm, tactile satisfaction** that reinforces physical state changes without ever turning late Phase 4 factories into harsh static or letting spammable UI clicks drown out gameplay.

---

## 1. Core Principles

1. **Quantity-Independent Physics (Action Bitmask, Never Per-Cell)**
   - The simulation engine (`src/engine/`) stays pure TypeScript with **zero Web Audio/DOM dependencies** and **zero per-cell or per-tick allocations**.
   - `DustSimulation.step()` emits a single 32-bit `soundMask` (`SoundBits` in `src/engine/soundEvents.ts`) where each bit marks whether an action occurred at least once during that tick.
   - 1 falling grain and 10,000 falling grains set the exact same bit — factories never get louder as they scale up.
   - `SandboxCanvas` ORs `soundMask` across ticks and feeds `soundEngine.updatePhysics(mask)` at ~16 Hz (~60 ms).

2. **Resting Silence & True Landing Detection**
   - Settled piles, pools, and idle hardware must emit `0` (`soundMask === 0`).
   - Powder and liquid landing bits (`*_LAND_*`) only fire when a moving particle (`dropDist[idx] > 0`) comes to rest or impacts another material — never on already-settled layers.

3. **Zero Audio Clutter in Busy Factories**
   - **Frequency-band separation:** Assign each continuous bed its own distinct filter band (low-mid liquid/wind textures, mid granular/crumble textures, upper-mid hiss/crackle) so simultaneous sounds blend into an ambient factory texture instead of clashing.
   - **Automatic RMS bus normalization:** `bedBus` scales by `1 / Math.sqrt(activeBeds)` whenever multiple beds run concurrently so total loudness stays level from Phase 0 through Phase 4.
   - **Smooth envelopes:** Continuous beds fade in smoothly (`~50 ms` time constant) and release gently (`~140 ms`) — never hard-cut on 1-tick gaps.
   - **Fall-bed ducking:** `POWDER_FALL` and `LIQUID_FALL` beds automatically duck (`-6 dB`, `×0.48`) whenever impacts or reactions are active so state transitions remain the star.
   - **Organic textures over machine drones:** Prefer filtered noise beds (and slow LFO wind sweeps like `RIFT_TELEPORT`) over static pitched oscillator drones for ambient/world effects.
   - **Modulate before adding a layer:** When a mechanic is an intensified state of an existing action (e.g., `DROP_CHARGE` on falling powder), modulate that existing bed's gain/filter instead of adding a separate competing sound.
   - **Master warmth & safety:** All physics beds route through `bedBus` → `7200 Hz` warmth lowpass → soft `DynamicsCompressorNode` → `masterGain`. Never emit harsh, unfiltered white noise or piercing highs (`> 4 kHz` pure tones).

4. **Unified Continuous-Bed Architecture (No Clashing Accents)**
   - Every physics & reaction sound is a continuous, frequency-separated bed routed through the single RMS-normalized `bedBus` (`1 / sqrt(activeBeds)`) so simultaneous factory layers blend cleanly without jarring accent spikes.
   - Keep liquid beds extra subtle (`0.03–0.045` base level) so pouring and splashing never dominate crisp granular and reaction textures.

---

## 2. UI Cue Loudness & Frequency Hierarchy

UI sounds must stay subservient to the physics soundscape and be scaled strictly by how frequently a player triggers them:

| Tier | Examples | Max Gain | Duration | Cooldown / Voice Rules |
| :--- | :--- | :---: | :---: | :--- |
| **Frequent / Spammable** | `playSell()` | `≤ 0.025` | `35–50 ms` | **Mandatory cooldown (`≥ 140 ms`)**, single soft low-mid tick/chirp with subtle ±3% pitch jitter. Never multi-note chimes. |
| **Occasional Tactile** | `playGateToggle()`, `playHardwarePlace()`, `playHardwareRemove()` | `0.045–0.07` | `50–70 ms` | Single short directional chirp/click (up = place/open, down = remove/close). |
| **Rare Milestone** | `playUpgrade()`, `playDiscovery()` | `0.05–0.065` | `180–340 ms` | Clean 2- or 3-note pentatonic motif; reserved strictly for non-spammable achievements (upgrades, phase advances, first-time discoveries). |

> **Rule of thumb:** If a player can plausibly tap a button 3+ times per second (e.g., Sell, tool switches, nudging), either leave it silent or use the **Frequent / Spammable** tier (single ultra-brief soft tick + cooldown).

---

## 3. Physics Sound Palette Reference

| Category | `SoundBits` Flag | Character & Band | Synthesis Mode |
| :--- | :--- | :--- | :--- |
| Powder motion | `POWDER_FALL` | Soft airy sand rustle (`4400 Hz` BP) | Continuous bed (ducks `-6 dB`) |
| Powder impact | `POWDER_LAND_SOLID` | Tactile dry patter (`3400 Hz` BP granular) | Continuous bed |
| Powder impact | `POWDER_LAND_POWDER` | Muted sand settle (`1750 Hz` BP granular) | Continuous bed |
| Powder impact | `POWDER_LAND_LIQUID` | Subtle muted splash (`1150 Hz` BP fluid, `0.036`) | Continuous bed |
| Powder sift | `POWDER_SIFT_POWDER` | Soft granular sift (`2450 Hz` BP granular) | Continuous bed |
| Liquid motion | `LIQUID_FALL` | Subtle gentle pour (`700 Hz` BP fluid, `0.03`) | Continuous bed (ducks `-6 dB`) |
| Liquid impact | `LIQUID_LAND_SOLID` | Subtle splash patter (`960 Hz` BP fluid, `0.045`) | Continuous bed |
| Liquid impact | `LIQUID_LAND_LIQUID` | Subtle lapping (`520 Hz` BP fluid, `0.042`) | Continuous bed |
| Liquid impact | `LIQUID_LAND_POWDER` | Subtle damp soak (`440 Hz` LP pink, `0.038`) | Continuous bed |
| Phase change | `REACT_LIQ_LIQ_GAS` | Steam hiss (`3200 Hz` BP pink) | Continuous bed |
| Phase change | `REACT_GAS_GAS` | Airy high shimmer fizz (`2650 Hz` BP pink) | Continuous bed |
| Phase change | `REACT_TO_LIQUID` | Subtle simmering bubble (`620 Hz` BP fluid, `0.034`) | Continuous bed |
| Phase change | `REACT_TO_POWDER` | Dry granular crumble (`1450 Hz` BP granular) | Continuous bed |
| Phase change | `REACT_TO_SOLID` | Fine ice-crackle bed (`4200 Hz` BP crackle, `0.052`) | Continuous bed |
| World 2 special | `DROP_CHARGE` | Intensifies `POWDER_FALL` (`×1.85` gain, `4400 → 5800 Hz` BP) | Modulates powder fall bed |
| World 2 special | `AURA_TRANSMUTE` | Subtle chip-bag crinkle (`2850 Hz` BP crackle, `0.038`) | Continuous bed |
| World 2 special | `RIFT_TELEPORT` | Subtle distant-wind whoosh (`360 ± 120 Hz` LFO pink BP, `0.026`) | Continuous bed |

---

## 4. Lifecycle, Controls & Persistence Rules

- **Zero external assets:** All sounds are synthesized procedurally via Web Audio API so offline PWA and Capacitor Android builds stay fast and self-contained.
- **Lazy user-gesture unlock:** Never construct/resume `AudioContext` at module import time; unlock lazily on `pointerdown` / `keydown` so desktop and mobile WebView autoplay policies are respected and Vitest/Node runs safely as a no-op.
- **Pause & background hygiene:** Always call `soundEngine.silencePhysics()` on Pause, world switch, reset, or save import, and `soundEngine.setPageHidden(true/false)` on `visibilitychange` so audio never lingers in backgrounded mobile tabs.
- **User controls:** Keep both the **1-tap Mute icon** in the top header bar and the **Sound On/Off + Volume slider** inside Settings in sync and persisted in `SavedAppState` (`soundEnabled: true`, `soundVolume: 0.7` defaults for legacy saves).
- **Sound Debug Panel & partial mutes:** Settings → **Sound Debug Panel** lets you hold-to-loop each continuous bed, tap each UI cue, and mute/unmute individual sounds (`mutedBits` / `mutedUiBits`). Global Mute/Unmute preserves partial per-sound mutes and only clears individual toggles when all sounds are muted (`unmuteAllIfAllMuted()`).

---

## 5. Checklist When Adding New Sounds (World 3+ or New UI)

- [ ] **Re-use existing `SoundBits` first:** New materials using standard powder/liquid/gas/reaction behaviors get audio automatically—only add a new bit for a genuinely distinct world mechanic (e.g., living plant growth or sunlight bloom in World 3).
- [ ] **Stay pure & allocation-free:** Emit only integer bit flags from `src/engine/`; keep all Web Audio logic inside `src/audio/soundEngine.ts`.
- [ ] **Verify idle silence & spam safety:** Add/update tests in `src/engine/simulation.test.ts` confirming resting states emit `0` and new mechanics emit their intended bit; gate any repeatable UI cue with a cooldown and keep its peak gain `≤ 0.025`.
- [ ] **Audit the Phase 4 mix:** Ensure any new continuous bed sits in a clean frequency pocket, stays quiet (`baseLevel ≤ 0.055`), and integrates into the `bedBus` `1 / sqrt(N)` normalizer.
