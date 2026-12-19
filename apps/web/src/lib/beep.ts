export interface Beeper {
  /** A short tone; longer and higher for the shutter. */
  beep(kind: "tick" | "shutter"): void;
  dispose(): void;
}

/**
 * Timer beeps made with Web Audio, so no sound file is fetched. Create it in a tap handler: browsers
 * only start audio after a user gesture. Null where Web Audio is missing.
 */
export function createBeeper(): Beeper | null {
  if (typeof AudioContext === "undefined") return null;
  const ctx = new AudioContext();
  return {
    beep(kind) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = ctx.currentTime;
      const ms = kind === "shutter" ? 160 : 60;
      osc.frequency.value = kind === "shutter" ? 1320 : 880;
      gain.gain.setValueAtTime(0.15, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + ms / 1000);
    },
    dispose: () => void ctx.close().catch(() => {}),
  };
}
