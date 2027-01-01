import React, { useEffect, useRef, useState } from 'react';
import { Volume2, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { SoundBits } from '../engine/soundEvents';

interface SoundTestItem {
  label: string;
  bit: number;
  kind: 'bed' | 'accent';
  hint: string;
}

const SOUND_GROUPS: Array<{ title: string; items: SoundTestItem[] }> = [
  {
    title: 'Powders',
    items: [
      { label: 'Falling', bit: SoundBits.POWDER_FALL, kind: 'bed', hint: '1800 Hz BP · ducks -6 dB' },
      { label: 'Land: Solid', bit: SoundBits.POWDER_LAND_SOLID, kind: 'bed', hint: '950 Hz BP granular' },
      { label: 'Land: Powder', bit: SoundBits.POWDER_LAND_POWDER, kind: 'bed', hint: '680 Hz BP granular' },
      { label: 'Land: Liquid', bit: SoundBits.POWDER_LAND_LIQUID, kind: 'accent', hint: 'Soft plink · 0.022 gain · 200 ms cd' },
      { label: 'Sift Powder', bit: SoundBits.POWDER_SIFT_POWDER, kind: 'bed', hint: '280 Hz LP pink rumble' },
    ],
  },
  {
    title: 'Liquids',
    items: [
      { label: 'Falling', bit: SoundBits.LIQUID_FALL, kind: 'bed', hint: '520 Hz BP · ducks -6 dB' },
      { label: 'Land: Solid', bit: SoundBits.LIQUID_LAND_SOLID, kind: 'bed', hint: '1250 Hz BP fluid' },
      { label: 'Land: Liquid', bit: SoundBits.LIQUID_LAND_LIQUID, kind: 'bed', hint: '780 Hz BP fluid' },
      { label: 'Land: Powder', bit: SoundBits.LIQUID_LAND_POWDER, kind: 'bed', hint: '420 Hz BP fluid' },
    ],
  },
  {
    title: 'Phase Changes',
    items: [
      { label: 'Liq+Liq → Gas', bit: SoundBits.REACT_LIQ_LIQ_GAS, kind: 'bed', hint: '2900 Hz BP steam hiss' },
      { label: 'Gas/Pow → Gas', bit: SoundBits.REACT_GAS_GAS, kind: 'bed', hint: '4400 Hz BP shimmer fizz' },
      { label: '→ Liquid', bit: SoundBits.REACT_TO_LIQUID, kind: 'accent', hint: 'Soft bubble · 0.022 gain · 260 ms cd' },
      { label: '→ Powder', bit: SoundBits.REACT_TO_POWDER, kind: 'bed', hint: '1450 Hz BP crumble' },
      { label: '→ Solid', bit: SoundBits.REACT_TO_SOLID, kind: 'accent', hint: 'Soft crystal · 0.018 gain · 340 ms cd' },
    ],
  },
  {
    title: 'World 2 Specials',
    items: [
      { label: 'Drop Charge', bit: SoundBits.DROP_CHARGE, kind: 'accent', hint: 'High spark · 240 ms cd' },
      { label: 'Aura Transmute', bit: SoundBits.AURA_TRANSMUTE, kind: 'accent', hint: 'Soft bell · 320 ms cd' },
      { label: 'Rift Wind', bit: SoundBits.RIFT_TELEPORT, kind: 'bed', hint: 'Slow LFO distant-wind whoosh · 0.026' },
    ],
  },
];

interface SoundDebugPanelProps {
  soundEnabled: boolean;
  onEnableSound: () => void;
  onClose: () => void;
}

export const SoundDebugPanel: React.FC<SoundDebugPanelProps> = ({
  soundEnabled,
  onEnableSound,
  onClose,
}) => {
  const [activeBit, setActiveBit] = useState<number>(0);
  const timerRef = useRef<number | null>(null);

  const stopHold = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setActiveBit(0);
    soundEngine.setDebugMask(0);
  };

  const startHold = (bit: number) => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
    }
    if (!soundEnabled) {
      onEnableSound();
    }
    setActiveBit(bit);
    soundEngine.setDebugMask(bit);
    // Re-feed every 60 ms to mirror SandboxCanvas tick cadence for accents & continuous beds
    timerRef.current = window.setInterval(() => {
      soundEngine.setDebugMask(bit);
    }, 60);
  };

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
      }
      soundEngine.setDebugMask(0);
    };
  }, []);

  return (
    <div
      className="sound-debug-panel"
      role="dialog"
      aria-label="Sound debug panel"
    >
      <div className="sell-popover-header">
        <div className="sound-debug-title">
          <Volume2 size={14} />
          <span className="brush-label">Sound Test</span>
          <span className="sound-debug-sub">Hold to loop</span>
        </div>
        <button
          type="button"
          className="bp-icon-btn subtle"
          aria-label="Close sound test panel"
          onClick={() => {
            stopHold();
            onClose();
          }}
        >
          <X size={13} />
        </button>
      </div>

      {!soundEnabled && (
        <div className="sound-debug-muted">
          <span>Sound is muted.</span>
          <button
            type="button"
            className="filter-pill filter-intermediate active"
            onClick={onEnableSound}
          >
            Unmute
          </button>
        </div>
      )}

      <div className="sound-debug-groups">
        {SOUND_GROUPS.map((group) => (
          <div key={group.title} className="sound-debug-group">
            <span className="sound-debug-group-label">{group.title}</span>
            <div className="sound-debug-grid">
              {group.items.map((item) => {
                const isHeld = activeBit === item.bit;
                return (
                  <button
                    key={item.bit}
                    type="button"
                    className={`sound-debug-btn ${item.kind} ${isHeld ? 'active' : ''}`}
                    title={item.hint}
                    aria-pressed={isHeld}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      e.currentTarget.setPointerCapture(e.pointerId);
                      startHold(item.bit);
                    }}
                    onPointerUp={stopHold}
                    onPointerCancel={stopHold}
                    onContextMenu={(e) => e.preventDefault()}
                  >
                    <span>{item.label}</span>
                    <span className={`sound-kind-dot ${item.kind}`} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div className="sound-debug-group">
          <span className="sound-debug-group-label">UI Cues (tap)</span>
          <div className="sound-debug-grid ui-cues">
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playSell()}
              title="Spammable soft tick · 0.022 gain · 150 ms cd"
            >
              Sell
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playUpgrade()}
            >
              Upgrade
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playDiscovery()}
            >
              Discovery
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playGateToggle(true)}
            >
              Gate Close
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playGateToggle(false)}
            >
              Gate Open
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playHardwarePlace()}
            >
              HW Place
            </button>
            <button
              type="button"
              className="sound-debug-btn ui"
              onClick={() => soundEngine.playHardwareRemove()}
            >
              HW Remove
            </button>
          </div>
        </div>
      </div>

      <div className="sound-debug-legend">
        <span><span className="sound-kind-dot bed" /> Continuous bed</span>
        <span><span className="sound-kind-dot accent" /> Cooldown accent</span>
      </div>
    </div>
  );
};
