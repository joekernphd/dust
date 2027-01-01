import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { soundEngine } from '../audio/soundEngine';
import { SoundBits } from '../engine/soundEvents';

interface SoundTestItem {
  label: string;
  bit: number;
  hint: string;
}

const SOUND_GROUPS: Array<{ title: string; items: SoundTestItem[] }> = [
  {
    title: 'Powders',
    items: [
      { label: 'Falling', bit: SoundBits.POWDER_FALL, hint: '4400 Hz BP · ducks -6 dB' },
      { label: 'Land: Solid', bit: SoundBits.POWDER_LAND_SOLID, hint: '3400 Hz BP granular' },
      { label: 'Land: Powder', bit: SoundBits.POWDER_LAND_POWDER, hint: '1750 Hz BP granular' },
      { label: 'Land: Liquid', bit: SoundBits.POWDER_LAND_LIQUID, hint: '1150 Hz BP subtle splash · 0.036' },
      { label: 'Sift Powder', bit: SoundBits.POWDER_SIFT_POWDER, hint: '2450 Hz BP granular' },
    ],
  },
  {
    title: 'Liquids',
    items: [
      { label: 'Falling', bit: SoundBits.LIQUID_FALL, hint: '700 Hz BP · 0.03 · ducks -6 dB' },
      { label: 'Land: Solid', bit: SoundBits.LIQUID_LAND_SOLID, hint: '960 Hz BP fluid · 0.045' },
      { label: 'Land: Liquid', bit: SoundBits.LIQUID_LAND_LIQUID, hint: '520 Hz BP fluid · 0.042' },
      { label: 'Land: Powder', bit: SoundBits.LIQUID_LAND_POWDER, hint: '440 Hz LP pink · 0.038' },
    ],
  },
  {
    title: 'Phase Changes',
    items: [
      { label: 'Liq+Liq → Gas', bit: SoundBits.REACT_LIQ_LIQ_GAS, hint: '3200 Hz BP steam hiss' },
      { label: 'Gas/Pow → Gas', bit: SoundBits.REACT_GAS_GAS, hint: '2650 Hz BP shimmer fizz' },
      { label: '→ Liquid', bit: SoundBits.REACT_TO_LIQUID, hint: '620 Hz BP subtle simmer · 0.034' },
      { label: '→ Powder', bit: SoundBits.REACT_TO_POWDER, hint: '1450 Hz BP crumble' },
      { label: '→ Solid', bit: SoundBits.REACT_TO_SOLID, hint: '4200 Hz BP ice crackle bed' },
    ],
  },
  {
    title: 'World 2 Specials',
    items: [
      { label: 'Drop Charge', bit: SoundBits.DROP_CHARGE, hint: 'Intensifies Falling Powder (×1.85, 5800 Hz)' },
      { label: 'Aura Transmute', bit: SoundBits.AURA_TRANSMUTE, hint: '2850 Hz BP foil crinkle bed' },
      { label: 'Rift Wind', bit: SoundBits.RIFT_TELEPORT, hint: 'Slow LFO distant-wind whoosh · 0.026' },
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
  const [mutedBits, setMutedBits] = useState<number>(() => soundEngine.getMutedBits());
  const timerRef = useRef<number | null>(null);

  const toggleMuteBit = (bit: number) => {
    setMutedBits((prev) => {
      const next = (prev & bit) !== 0 ? prev & ~bit : prev | bit;
      soundEngine.setMutedBits(next);
      return next;
    });
  };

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
                const isMuted = (mutedBits & item.bit) !== 0;
                return (
                  <div
                    key={item.bit}
                    className={`sound-debug-item ${isMuted ? 'muted' : ''}`}
                  >
                    <button
                      type="button"
                      className={`sound-debug-btn bed ${isHeld ? 'active' : ''}`}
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
                    </button>
                    <button
                      type="button"
                      className={`sound-mute-btn ${isMuted ? 'muted' : ''}`}
                      aria-label={isMuted ? `Unmute ${item.label}` : `Mute ${item.label}`}
                      aria-pressed={isMuted}
                      title={isMuted ? `Unmute ${item.label}` : `Mute ${item.label}`}
                      onClick={() => toggleMuteBit(item.bit)}
                    >
                      {isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                    </button>
                  </div>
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
        <span><span className="sound-kind-dot bed" /> All physics sounds use unified RMS-normalized continuous beds</span>
        {mutedBits !== 0 && (
          <button
            type="button"
            className="sound-unmute-all-btn"
            onClick={() => {
              setMutedBits(0);
              soundEngine.setMutedBits(0);
            }}
          >
            Unmute all
          </button>
        )}
      </div>
    </div>
  );
};
