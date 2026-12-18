/* Pure Web Audio API tactical UI synthesizer — zero audio files, zero copyright risk. */

const SFX_KEY = "cmod_sfx_enabled";

export function createSfxEngine() {
  let ctx = null;
  let enabled = (() => {
    try {
      const saved = globalThis.localStorage?.getItem(SFX_KEY);
      return saved === null ? true : saved === "1";
    } catch {
      return true;
    }
  })();

  const ensureCtx = () => {
    if (!enabled) return null;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    return ctx;
  };

  const tone = (freqStart, freqEnd, duration, type = "triangle", gainPeak = 0.045, delay = 0) => {
    const audio = ensureCtx();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  };

  return {
    isEnabled: () => enabled,
    setEnabled(next) {
      enabled = Boolean(next);
      try { globalThis.localStorage?.setItem(SFX_KEY, enabled ? "1" : "0"); } catch { /* ignore */ }
      if (enabled) tone(880, 1180, 0.055, "triangle", 0.035);
      return enabled;
    },
    click() { tone(1240, 760, 0.032, "triangle", 0.032); },
    tab() { tone(920, 1120, 0.04, "sine", 0.028); },
    back() { tone(740, 410, 0.058, "triangle", 0.035); },
    confirm() {
      tone(660, 660, 0.055, "triangle", 0.038, 0);
      tone(990, 1040, 0.095, "triangle", 0.042, 0.05);
    },
    warn() {
      tone(340, 290, 0.065, "sawtooth", 0.025, 0);
      tone(300, 240, 0.08, "sawtooth", 0.025, 0.075);
    },
  };
}
