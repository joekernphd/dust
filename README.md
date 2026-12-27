# dust

**dust** is an incremental falling-sand particle physics game built with **TypeScript, React, Vite, and HTML5 Canvas** (PC-first development with instant Android PWA play).

---

## Core Design & Economy Rules

- Start with a small workspace (`36×36`), a 1-pixel starter brush, and free **Dust** (sells for `$1`).
- Fill your workspace, run reactions, and **Sell** the workspace to earn money and clear space.
- Spend money on:
  - **Material unlocks** and per-particle material costs
  - **Workspace size upgrades** (larger grids unlock room for complex multi-stage reactions)
  - **Brush size upgrades** (faster pouring as workspaces grow)
- **Positive-only interactions:** Every material reaction preserves or multiplies value.
  - **Buyable base materials** sell for their exact buy price (experiment risk-free; erasing refunds exact sell value).
  - **Intermediate materials** sell for the exact sum of their ingredient costs while condensing space for further reactions.
  - **Keystone materials** sell for the sum of their ingredient costs multiplied by a keystone multiplier.

---

## Materials & Reactions

### Phases & Base Materials
Players start in **Phase 0** and advance through **Phases 1–4** to unlock new materials, Brush/Workspace upgrade tiers, and the Hardware tab:

| Phase | Cost | Unlocks Materials | Unlocks Upgrades / Features |
| :---: | ---: | :--- | :--- |
| **0** | Free | **Dust** (Free / `$1`, Powder) | `36×36` Workspace, `1px` Brush |
| **1** | `$3,500` | **Water** (`$30`, Liquid) | Brush Lv 1 (`S`), Workspace Lv 1 (`56×56`) |
| **2** | `$180k` | **Magma** (`$700`, Viscous liquid), **Ice** (`$30`, Solid divider) | Brush Lv 2 (`M`), Workspace Lv 2 (`84×84`) |
| **3** | `$5.5M` | **Salt** (`$12,000`, Heavy powder) | Brush Lv 3 (`L`), Workspace Lv 3 (`120×120`), Hardware tab |
| **4** | `$200M` | **Carbon** (`$250,000`, Powder) | Brush Lv 4 (`XL`), Workspace Lv 4–5 (`168×168`, `224×224`), Walls & Spouts |

### Reaction Chains
| Tier | Reaction | Role | Sell Value |
| :---: | :--- | :--- | ---: |
| 1 | `Dust + Water → Clay` | Keystone (`×1.5`) | `$46.5` |
| 2 | `Dust + Magma → Slag` | Intermediate (sum) | `$701` |
| 2 | `Ice + Magma → Water (+ Magma)` | Cascade (preserves value) | `$30` (+ `$700`) |
| 2 | `Water + Magma → Steam` | Intermediate (sum, rising gas) | `$730` |
| 2 | `Slag + Water → Obsidian` | Keystone (`×4.0`) | `$2,924` |
| 3 | `Ice + Salt → Water (+ Salt)` | Cascade (preserves value) | `$30` (+ `$12,000`) |
| 3 | `Salt + Water → Brine` | Intermediate (sum) | `$12,030` |
| 3 | `Brine + Magma → Quartz` | Keystone (`×8.0`) | `$101,840` |
| 3 | `Steam + Salt → Ion Mist` | Intermediate (sum, rising gas) | `$12,730` |
| 3 | `Ion Mist + Slag → Geode` | Keystone (`×15.0`) | `$201,465` |
| 4 | `Carbon + Magma → Graphite` | Intermediate (sum) | `$250,700` |
| 4 | `Graphite + Brine → Catalyst` | Intermediate (sum) | `$262,730` |
| 4 | `Catalyst + Ion Mist → Diamond` | Keystone (`×35.0`) | `$9.64M` |

### Upgrades & Automation
- **Workspace Sizes:** `36×36` (Free) → `56×56` (`$30k`, Phase 1) → `84×84` (`$1.25M`, Phase 2) → `120×120` (`$42.5M`, Phase 3) → `168×168` (`$1.4B`, Phase 4) → `224×224` (`$42.5B`, Phase 4). You can switch between any unlocked size in the Shop (downsizing prompts confirmation and refunds all materials & hardware).
- **Brush Sizes:** `1px` (Free) → `S` (`$30k`, Phase 1) → `M` (`$1.25M`, Phase 2) → `L` (`$42.5M`, Phase 3) → `XL` (`$1.4B`, Phase 4).
- **Hardware (Phase 3–4):**
  - **Filtered Drains** (`$100M` each, Phase 3) — instant collection with independent doubling size upgrades (`r=2 → 4 → 8 → 16 → 32`), **Categories** (`Basic / Intermediate / Keystone`) or **Specific-material** filters, and single-tier downgrade refunds.
  - **Permanent Walls** (`$100k`/cell, Phase 4) — non-melting dividers preserved across Sell, with 30-step Undo/Redo.
  - **Material Spouts** (`$1B` each, Phase 4) — emit any unlocked base material (except Ice), starting at `1 / 8t` and doubling each upgrade (`1/8t → 1/4t → 1/2t → 1/t → 2/t → 4/t → 8/t`), with per-spout Pause/Resume and single-tier downgrade refunds.
  - **Inspect, Nudge & Telemetry:** Tap or drag placed Drains/Spouts with gentle alignment snapping, nudge 1px via buttons or Arrow keys, draw straight lines via **Line** mode or `Shift+Drag`, view live rolling `$/s` throughput, and use unified **Erase** and **Sell** filters (separate Material and Hardware groups, 100% refund).
- **Reactor Blueprints:** Save up to 3 named layouts (Walls, Drains, Spouts & Ice dividers) in the **Space** tab and load them economy-safely anytime.

---

## Project Structure

```text
src/
├── engine/
│   ├── materials.ts        # Material definitions, physics properties, and pricing
│   ├── reactions.ts        # O(1) symmetric pairwise reaction lookup table
│   ├── upgrades.ts         # Phase 0–4, brush, and workspace unlock tiers
│   ├── hardware.ts         # Drain, Spout, Wall definitions and tier curves
│   ├── blueprints.ts       # Economy-safe Reactor Blueprint capture/load helpers
│   ├── simulation.ts       # Flat TypedArray cellular automata engine & pixel renderer
│   └── simulation.test.ts  # Vitest suite covering economy invariants, physics & saves
├── state/
│   └── persistence.ts      # localStorage autosave / load (base64 grid + progression)
├── components/
│   ├── SandboxCanvas.tsx   # 60 FPS Canvas renderer, zoom/pan, overlays & Pointer Events
│   ├── MaterialPalette.tsx # Material, brush, line mode, and hardware quick-select dock
│   ├── ShopPanel.tsx       # Phase, brush, and workspace upgrade/switch shop
│   ├── HardwarePanel.tsx   # Drain/Spout/Wall tools, inspector, filters & $/s telemetry
│   ├── RecipeCodex.tsx     # Reaction reference, discovery tracker & pinned recipes
│   └── WorkspaceContents.tsx # Live breakdown, lifetime stats & Reactor Blueprints
├── utils/
│   └── format.ts           # Money and count formatting
├── App.tsx                 # Main layout, state orchestration, shortcuts, autosave
└── index.css               # Responsive desktop (wide/split) + mobile dark theme
android/                    # Capacitor native Android project (APK build)
capacitor.config.ts         # Capacitor configuration (com.dust.game)
```

---

## Development & Running

Requires **Node.js (LTS)**.

```powershell
# Install dependencies
npm.cmd install

# Start dev server (binds LAN host for Android testing)
npm.cmd run dev

# Run unit tests
npm.cmd test

# Type-check and build for production
npm.cmd run build
```

> On Windows PowerShell, `npm.cmd` avoids script execution policy restrictions on `npm.ps1`.

### Playing on iPhone & Android (GitHub Pages Offline PWA)

The app is configured with `vite-plugin-pwa` (service worker caching) and a relative `base: './'` build so it works **100% offline** with no PC server running once opened on your phone.

1. Push this repo to GitHub on branch `main` or `master`.
2. In your GitHub repo, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. The workflow in `.github/workflows/deploy.yml` runs tests, builds `dist/`, and publishes automatically to `https://<username>.github.io/<repo>/`.
4. Open that URL once on your phone:
   - **iPhone (Safari):** Tap **Share → Add to Home Screen**.
   - **Android (Chrome):** Tap **Menu → Add to Home Screen** (or **Install app**).

### Playing on Android

#### Option A: Standalone Android APK (Capacitor — 100% Offline)

Requires **Android Studio** (or the Android SDK + JDK). No server needs to run on your PC.

```powershell
# 1. Build web assets and sync into the native Android project
npm.cmd run build
npx.cmd cap sync android

# 2. Compile the debug APK (using Android Studio's bundled JDK)
$env:JAVA_HOME = 'C:\Program Files\Android\Android Studio\jbr'
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
cd android
.\gradlew.bat assembleDebug
```

The APK is written to:
`android\app\build\outputs\apk\debug\app-debug.apk`

**Install on your phone:**
- **Copy & install:** Transfer `app-debug.apk` to your phone (USB, Google Drive, Quick Share, etc.), tap to open it, and allow *Install unknown apps* if prompted.
- **Direct via `adb` (USB debugging enabled):**
  ```powershell
  & "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r android\app\build\outputs\apk\debug\app-debug.apk
  ```

#### Option B: Local Dev PWA (Over Wi-Fi)
1. Start the dev server with `npm.cmd run dev`.
2. Open the **Network** URL printed by Vite in Chrome on an Android device on the same Wi-Fi.
3. Use Chrome's **Add to Home Screen** menu option to install it as a standalone full-screen PWA.

### Controls
- **Click / Touch & Drag:** Pour selected material or paint Walls (hold to pour continuously)
- **Line Mode (`Shift + Drag` or `Line` button):** Draw straight lines of materials, Walls, or Eraser
- **Zoom & Pan:** Scroll wheel + `Ctrl + Drag` (or middle-mouse drag) on desktop; two-finger pinch & swipe on mobile
- **Sell (`S`):** Sell materials (and any checked Hardware) matching your Sell filter
- **Erase Tool (`E`):** Removes filtered materials & hardware for 100% refund
- **`1`–`6`:** Select unlocked base materials
- **`Space`:** Pause / resume simulation (staging mode)
- **Arrow Keys:** Nudge selected Drain or Spout 1px (when using Inspect)
- **`Ctrl+Z` / `Ctrl+Y` (`Ctrl+Shift+Z`):** Undo / Redo wall changes
- **`Esc`:** Close the Sell filter popover
