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

### Base Materials
| Material | Unlock Cost | Buy / Sell | Behavior |
| :--- | ---: | ---: | :--- |
| **Dust** | Free | Free / `$1` | Powder |
| **Water** | `$3,500` | `$30` | Liquid |
| **Ice** | `$1M` *(requires Salt)* | `$30` | Solid (divider) |
| **Magma** | `$180,000` | `$700` | Viscous liquid |
| **Salt** | `$5.5M` | `$12,000` | Heavy powder |
| **Carbon** | `$200M` | `$250,000` | Powder |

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

### Upgrades
- **Workspace Sizes:** `36×36` (Free) → `56×56` (`$30k`) → `84×84` (`$1.25M`) → `120×120` (`$42.5M`) → `168×168` (`$1.4B`) → `224×224` (`$42.5B`)
- **Brush Sizes:** `1px` (Free) → `S` (`$30k`) → `M` (`$1.25M`) → `L` (`$42.5M`) → `XL` (`$1.4B`)

---

## Project Structure

```text
src/
├── engine/
│   ├── materials.ts        # Material definitions, physics properties, and pricing
│   ├── reactions.ts        # O(1) symmetric pairwise reaction lookup table
│   ├── upgrades.ts         # Workspace, brush, and material unlock tiers
│   ├── simulation.ts       # Flat Uint8Array cellular automata engine & pixel renderer
│   └── simulation.test.ts  # Vitest suite covering economy invariants & physics
├── state/
│   └── persistence.ts      # localStorage autosave / load (base64 grid + progression)
├── components/
│   ├── SandboxCanvas.tsx   # 60 FPS Canvas renderer with touch/mouse Pointer Events
│   ├── MaterialPalette.tsx # Material & brush selector dock
│   ├── ShopPanel.tsx       # Workspace, brush, and material unlock shop
│   ├── RecipeCodex.tsx     # Reaction reference & discovery tracker
│   └── WorkspaceContents.tsx # Live workspace breakdown & lifetime stats
├── utils/
│   └── format.ts           # Money and count formatting
├── App.tsx                 # Main layout, state orchestration, shortcuts, autosave
└── index.css               # Responsive desktop + mobile dark laboratory theme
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

1. Push this repo to GitHub on branch `main`.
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
- **Click / Touch & Drag:** Pour selected material (hold to pour continuously)
- **Erase Tool (`E`):** Removes particles and refunds their exact sell value
- **`1`–`6`:** Select unlocked base materials
- **`Space`:** Pause / resume simulation (staging mode)
