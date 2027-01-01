import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, X } from 'lucide-react';
import { UiCueBits, soundEngine } from '../audio/soundEngine';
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
    title: 'World 2 & 3 Specials',
    items: [
      { label: 'Drop Charge', bit: SoundBits.DROP_CHARGE, hint: 'Intensifies Falling Powder (×1.85, 5800 Hz)' },
      { label: 'Aura Transmute', bit: SoundBits.AURA_TRANSMUTE, hint: '2850 Hz BP foil crinkle bed' },
      { label: 'Rift Wind', bit: SoundBits.RIFT_TELEPORT, hint: 'Slow LFO distant-wind whoosh · 0.026' },
      { label: 'Plant Growth', bit: SoundBits.PLANT_GROW, hint: '2100 Hz BP leafy rustle · 0.036' },
    ],
  },
];

const ALL_PHYSICS_MASK = SOUND_GROUPS.reduce(
  (acc, g) => acc | g.items.reduce((s, item) => s | item.bit, 0),
  0
);

interface UiCueTestItem {
  label: string;
  bit: number;
  hint?: string;
  play: () => void;
}

const UI_CUE_ITEMS: UiCueTestItem[] = [
  { label: 'Sell', bit: UiCueBits.SELL, hint: 'Spammable soft tick · 0.022 gain · 150 ms cd', play: () => soundEngine.playSell() },
  { label: 'Upgrade', bit: UiCueBits.UPGRADE, play: () => soundEngine.playUpgrade() },
  { label: 'Discovery', bit: UiCueBits.DISCOVERY, play: () => soundEngine.playDiscovery() },
  { label: 'Gate Close', bit: UiCueBits.GATE_CLOSE, play: () => soundEngine.playGateToggle(true) },
  { label: 'Gate Open', bit: UiCueBits.GATE_OPEN, play: () => soundEngine.playGateToggle(false) },
  { label: 'HW Place', bit: UiCueBits.HW_PLACE, play: () => soundEngine.playHardwarePlace() },
  { label: 'HW Remove', bit: UiCueBits.HW_REMOVE, play: () => soundEngine.playHardwareRemove() },
];

const ALL_UI_MASK = UI_CUE_ITEMS.reduce((acc, item) => acc | item.bit, 0);

interface SoundDebugPanelProps {
  soundEnabled: boolean;
  onEnableSound: () => void;
  onDisableSound: () => void;
  onClose: () => void;
}

export const SoundDebugPanel: React.FC<SoundDebugPanelProps> = ({
  soundEnabled,
  onEnableSound,
  onDisableSound,
  onClose,
}) => {
  const [activeBit, setActiveBit] = useState<number>(0);
  const [mutedBits, setMutedBits] = useState<number>(() => soundEngine.getMutedBits());
  const [mutedUiBits, setMutedUiBits] = useState<number>(() => soundEngine.getMutedUiBits());
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setMutedBits(soundEngine.getMutedBits());
    setMutedUiBits(soundEngine.getMutedUiBits());
  }, [soundEnabled]);

  const syncGlobalMute = (nextPhys: number, nextUi: number) => {
    const nowAllMuted =
      (nextPhys & ALL_PHYSICS_MASK) === ALL_PHYSICS_MASK &&
      (nextUi & ALL_UI_MASK) === ALL_UI_MASK;
    if (nowAllMuted && soundEnabled) {
      onDisableSound();
    } else if (!nowAllMuted && !soundEnabled) {
      onEnableSound();
    }
  };

  const toggleMuteBit = (bit: number) => {
    if (!soundEnabled) {
      const nextPhys = ALL_PHYSICS_MASK & ~bit;
      setMutedBits(nextPhys);
      setMutedUiBits(ALL_UI_MASK);
      soundEngine.setMutedBits(nextPhys);
      soundEngine.setMutedUiBits(ALL_UI_MASK);
      onEnableSound();
      return;
    }
    const next = (mutedBits & bit) !== 0 ? mutedBits & ~bit : mutedBits | bit;
    setMutedBits(next);
    soundEngine.setMutedBits(next);
    syncGlobalMute(next, mutedUiBits);
  };

  const toggleMuteUiBit = (bit: number) => {
    if (!soundEnabled) {
      const nextUi = ALL_UI_MASK & ~bit;
      setMutedBits(ALL_PHYSICS_MASK);
      setMutedUiBits(nextUi);
      soundEngine.setMutedBits(ALL_PHYSICS_MASK);
      soundEngine.setMutedUiBits(nextUi);
      onEnableSound();
      return;
    }
    const next = (mutedUiBits & bit) !== 0 ? mutedUiBits & ~bit : mutedUiBits | bit;
    setMutedUiBits(next);
    soundEngine.setMutedUiBits(next);
    syncGlobalMute(mutedBits, next);
  };

  const allMuted =
    !soundEnabled ||
    ((mutedBits & ALL_PHYSICS_MASK) === ALL_PHYSICS_MASK &&
      (mutedUiBits & ALL_UI_MASK) === ALL_UI_MASK);
  const anyMuted = !soundEnabled || mutedBits !== 0 || mutedUiBits !== 0;

  const muteAllIndividual = () => {
    setMutedBits(ALL_PHYSICS_MASK);
    setMutedUiBits(ALL_UI_MASK);
    soundEngine.setMutedBits(ALL_PHYSICS_MASK);
    soundEngine.setMutedUiBits(ALL_UI_MASK);
    onDisableSound();
  };

  const unmuteAllIndividual = () => {
    setMutedBits(0);
    setMutedUiBits(0);
    soundEngine.setMutedBits(0);
    soundEngine.setMutedUiBits(0);
    onEnableSound();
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

      <div className="sound-debug-groups">
        {SOUND_GROUPS.map((group) => (
          <div key={group.title} className="sound-debug-group">
            <span className="sound-debug-group-label">{group.title}</span>
            <div className="sound-debug-grid">
              {group.items.map((item) => {
                const isHeld = activeBit === item.bit;
                const isMuted = !soundEnabled || (mutedBits & item.bit) !== 0;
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
          <div className="sound-debug-grid">
            {UI_CUE_ITEMS.map((item) => {
              const isMuted = !soundEnabled || (mutedUiBits & item.bit) !== 0;
              return (
                <div
                  key={item.bit}
                  className={`sound-debug-item ${isMuted ? 'muted' : ''}`}
                >
                  <button
                    type="button"
                    className="sound-debug-btn ui"
                    onClick={item.play}
                    title={item.hint}
                  >
                    {item.label}
                  </button>
                  <button
                    type="button"
                    className={`sound-mute-btn ${isMuted ? 'muted' : ''}`}
                    aria-label={isMuted ? `Unmute ${item.label}` : `Mute ${item.label}`}
                    aria-pressed={isMuted}
                    title={isMuted ? `Unmute ${item.label}` : `Mute ${item.label}`}
                    onClick={() => toggleMuteUiBit(item.bit)}
                  >
                    {isMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="sound-debug-legend">
        <span><span className="sound-kind-dot bed" /> Continuous beds (RMS-normalized)</span>
        <div className="sound-debug-bulk">
          {!allMuted && (
            <button
              type="button"
              className="sound-unmute-all-btn"
              onClick={muteAllIndividual}
            >
              Mute all
            </button>
          )}
          {anyMuted && (
            <button
              type="button"
              className="sound-unmute-all-btn"
              onClick={unmuteAllIndividual}
            >
              Unmute all
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
