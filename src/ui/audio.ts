import { assetUrl } from "./dom";

/**
 * Sound effects under public/assets/audio, with a gain for each: the generated files differ a lot
 * in loudness (see art/generated.json), so they are levelled here rather than re-rendered.
 */
const SFX = {
  sweep: { file: "audio/sfx_sweep.wav", gain: 0.5 },
  crack: { file: "audio/sfx_crack.wav", gain: 0.45 },
  buy: { file: "audio/sfx_buy.wav", gain: 2.6 },
  soil: { file: "audio/sfx_soil_up.wav", gain: 0.6 },
  function: { file: "audio/sfx_function.wav", gain: 0.7 },
  arrival: { file: "audio/sfx_arrival.wav", gain: 0.7 },
  rain: { file: "audio/sfx_rain.wav", gain: 0.6 },
  handover: { file: "audio/sfx_handover.wav", gain: 0.8 },
  animal: { file: "audio/sfx_animal.wav", gain: 0.6 },
  achievement: { file: "audio/sfx_achievement.wav", gain: 1.6 },
} as const;

/** Music plays its intro once, then repeats the section between the loop points (seconds). */
const MUSIC = {
  barren: { file: "audio/music_barren.mp3", loopStart: 49.482, loopEnd: 116.049 },
  alive: { file: "audio/music_alive.mp3", loopStart: 42.562, loopEnd: 117.015 },
  wild: { file: "audio/music_wild.mp3", loopStart: 62.671, loopEnd: 173.44 },
  // The Dry Country has its own barren and alive themes; the wild theme is shared.
  dryBarren: { file: "audio/music_dry_barren.mp3", loopStart: 83.685, loopEnd: 244.475 },
  dryAlive: { file: "audio/music_dry_alive.mp3", loopStart: 84.312, loopEnd: 236.021 },
} as const;

export type SfxId = keyof typeof SFX;
type MusicId = keyof typeof MUSIC;

/**
 * Plays effects through Web Audio and cross-fades the music: barren to alive for the region the
 * site is in, then both to the wild theme. Missing files are skipped,
 * and nothing plays until the first user gesture (browsers require one).
 */
export class AudioPlayer {
  private context: AudioContext | null = null;
  private output: AudioNode | null = null;
  private readonly buffers = new Map<SfxId, AudioBuffer>();
  private readonly music = new Map<MusicId, HTMLAudioElement>();
  private readonly lastPlayed = new Map<SfxId, number>();
  private sfxVolume = 0.6;
  private musicVolume = 0.4;
  private mix = 0;
  private wild = 0;
  private dry = 0;

  constructor() {
    for (const [id, track] of Object.entries(MUSIC) as [MusicId, (typeof MUSIC)[MusicId]][]) {
      const audio = new Audio(assetUrl(track.file));
      audio.loop = true; // only a fallback: update() normally jumps back before the file ends
      audio.volume = 0;
      audio.preload = "auto";
      audio.addEventListener("timeupdate", () => this.wrap(audio, track));
      this.music.set(id, audio);
    }
  }

  /**
   * Call from any click, tap or key handler. The first call loads the effects; every call retries
   * whatever the browser has not let start yet, which on touch devices takes more than one gesture.
   */
  unlock(): void {
    if (!this.context) {
      const Context = window.AudioContext;
      if (!Context) return;
      const context = new Context();
      // A limiter keeps stacked effects from clipping.
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.ratio.value = 12;
      limiter.connect(context.destination);
      this.context = context;
      this.output = limiter;
      for (const [id, sound] of Object.entries(SFX) as [SfxId, (typeof SFX)[SfxId]][]) void this.load(context, id, sound.file);
      this.applyMusic();
    }
    if (this.context.state === "suspended") void this.context.resume().catch(() => undefined);
    for (const audio of this.music.values()) {
      if (audio.paused) void audio.play().catch(() => undefined);
    }
  }

  private async load(context: AudioContext, id: SfxId, file: string): Promise<void> {
    try {
      const response = await fetch(assetUrl(file));
      if (!response.ok) return;
      this.buffers.set(id, await context.decodeAudioData(await response.arrayBuffer()));
    } catch {
      // A missing or undecodable file just stays silent.
    }
  }

  setVolumes(sfx: number, music: number): void {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.applyMusic();
  }

  /** 0 plays the barren theme, 1 the alive theme, values between cross-fade. */
  setLife(life: number): void {
    const next = Math.min(1, Math.max(0, life));
    if (Math.abs(next - this.mix) < 0.01) return;
    this.mix = next;
    this.applyMusic();
  }

  /** 0 to 1: how far the wild theme, for a site with a whole food chain, has taken over from the other two. */
  setWild(level: number): void {
    const next = Math.min(1, Math.max(0, level));
    const atEnd = next === 0 || next === 1;
    if (next === this.wild || (!atEnd && Math.abs(next - this.wild) < 0.01)) return;
    this.wild = next;
    this.applyMusic();
  }

  /** 0 plays the city's themes, 1 the Dry Country's, values between cross-fade. */
  setDry(level: number): void {
    const next = Math.min(1, Math.max(0, level));
    const atEnd = next === 0 || next === 1;
    if (next === this.dry || (!atEnd && Math.abs(next - this.dry) < 0.01)) return;
    this.dry = next;
    this.applyMusic();
  }

  /** Call every frame: keeps each track inside its loop section. */
  update(): void {
    for (const [id, audio] of this.music) this.wrap(audio, MUSIC[id]);
  }

  /** Plays an effect. `rate` shifts pitch; `minGap` (seconds) stops rapid repeats from stacking. */
  play(id: SfxId, options: { rate?: number; volume?: number; minGap?: number } = {}): void {
    const { context, output } = this;
    if (!context || !output || this.sfxVolume <= 0) return;
    const buffer = this.buffers.get(id);
    if (!buffer) return;
    const now = context.currentTime;
    if (now - (this.lastPlayed.get(id) ?? -Infinity) < (options.minGap ?? 0.04)) return;
    this.lastPlayed.set(id, now);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = options.rate ?? 1;
    const gain = context.createGain();
    gain.gain.value = this.sfxVolume * SFX[id].gain * (options.volume ?? 1);
    source.connect(gain).connect(output);
    source.start();
  }

  private wrap(audio: HTMLAudioElement, track: { loopStart: number; loopEnd: number }): void {
    if (audio.currentTime >= track.loopEnd) audio.currentTime = track.loopStart + (audio.currentTime - track.loopEnd);
  }

  private applyMusic(): void {
    // Equal-power cross-fades, so the mix does not dip in the middle: city to Dry Country, barren to
    // alive, then all of them to wild.
    const barren = this.music.get("barren");
    const alive = this.music.get("alive");
    const wild = this.music.get("wild");
    const under = this.musicVolume * Math.cos((this.wild * Math.PI) / 2);
    const city = Math.cos((this.dry * Math.PI) / 2);
    const dry = Math.sin((this.dry * Math.PI) / 2);
    const low = under * Math.cos((this.mix * Math.PI) / 2);
    const high = under * Math.sin((this.mix * Math.PI) / 2);
    if (barren) barren.volume = low * city;
    if (alive) alive.volume = high * city;
    const dryBarren = this.music.get("dryBarren");
    const dryAlive = this.music.get("dryAlive");
    if (dryBarren) dryBarren.volume = low * dry;
    if (dryAlive) dryAlive.volume = high * dry;
    if (wild) wild.volume = this.musicVolume * Math.sin((this.wild * Math.PI) / 2);
  }
}
