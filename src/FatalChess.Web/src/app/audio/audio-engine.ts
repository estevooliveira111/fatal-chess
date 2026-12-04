import { Sound, SoundLayer, TimedSound } from './sfx';

/**
 * Motor de áudio em cima do Web Audio. Toca as receitas de `sfx.ts` (e, depois, a música) com
 * volumes separados para efeitos e música. Carregado sob demanda: só existe depois do primeiro
 * duelo (ou quando a música liga).
 */
export class AudioEngine {
  private readonly master: GainNode;
  readonly sfxBus: GainNode;
  readonly musicBus: GainNode;
  private readonly noise: AudioBuffer;
  /** Fontes tocando (ou agendadas) de efeitos: "Pular" corta todas. */
  private readonly live = new Set<AudioScheduledSourceNode>();
  /** Fontes da música (paradas separadamente: "Pular" não corta a trilha). */
  private readonly musicLive = new Set<AudioScheduledSourceNode>();

  constructor(readonly context: AudioContext) {
    this.master = context.createGain();
    this.master.connect(context.destination);
    this.sfxBus = context.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus = context.createGain();
    this.musicBus.connect(this.master);
    this.noise = whiteNoise(context);
  }

  /** Volumes de 0 a 1 (curva quadrática: o meio do controle soa como "meio volume"). */
  setVolumes(sfx: number, music: number): void {
    const now = this.context.currentTime;
    this.sfxBus.gain.setTargetAtTime(curve(sfx), now, 0.02);
    this.musicBus.gain.setTargetAtTime(curve(music), now, 0.05);
  }

  /** Agenda vários sons; `delayMs` é somado a todos (ex.: execução depois do lance). */
  schedule(sounds: readonly TimedSound[], delayMs = 0): void {
    void this.context.resume?.().catch(() => undefined);
    const start = this.context.currentTime + 0.02 + delayMs / 1000;
    for (const { at, sound } of sounds) this.play(sound, start + at / 1000, this.sfxBus);
  }

  /** Para na hora todos os efeitos (a música continua). */
  stopEffects(): void {
    stopAll(this.live);
  }

  play(sound: Sound, when: number, bus: AudioNode = this.sfxBus): void {
    for (const layer of sound.layers) this.playLayer(layer, when + layer.at / 1000, bus, this.live);
  }

  /** Toca um trecho de música no canal da música (`when` em segundos do contexto). */
  playMusic(sound: Sound, when: number): void {
    void this.context.resume?.().catch(() => undefined);
    for (const layer of sound.layers) this.playLayer(layer, when + layer.at / 1000, this.musicBus, this.musicLive);
  }

  stopMusic(): void {
    stopAll(this.musicLive);
  }

  private playLayer(layer: SoundLayer, when: number, bus: AudioNode, live: Set<AudioScheduledSourceNode>): void {
    const ctx = this.context;
    const end = when + layer.ms / 1000;
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, when);
    envelope.gain.linearRampToValueAtTime(layer.gain, when + Math.min(0.012, layer.ms / 4000));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    envelope.connect(bus);

    let source: AudioScheduledSourceNode;
    let target: AudioNode = envelope;
    if (layer.filter || layer.source === 'noise') {
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filter ?? 'lowpass';
      if (layer.source === 'noise') {
        filter.frequency.setValueAtTime(layer.from, when);
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, layer.to), end);
      } else {
        filter.frequency.setValueAtTime(2600, when);
      }
      filter.connect(envelope);
      target = filter;
    }

    if (layer.source === 'noise') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noise;
      noise.loop = true;
      source = noise;
    } else {
      const osc = ctx.createOscillator();
      osc.type = layer.source;
      osc.frequency.setValueAtTime(layer.from, when);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, layer.to), end);
      if (layer.vibrato) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.setValueAtTime(layer.vibrato.rate, when);
        depth.gain.setValueAtTime(layer.vibrato.depth, when);
        lfo.connect(depth);
        depth.connect(osc.frequency);
        this.track(lfo, when, end, live);
      }
      source = osc;
    }
    source.connect(target);
    this.track(source, when, end, live);
  }

  private track(source: AudioScheduledSourceNode, when: number, end: number, live: Set<AudioScheduledSourceNode>): void {
    source.start(when);
    source.stop(end + 0.02);
    live.add(source);
    source.onended = () => live.delete(source);
  }
}

function stopAll(sources: Set<AudioScheduledSourceNode>): void {
  for (const source of sources) {
    try {
      source.stop();
    } catch {
      // já tinha parado
    }
  }
  sources.clear();
}

function curve(volume: number): number {
  const v = Math.min(1, Math.max(0, volume));
  return v * v;
}

function whiteNoise(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}
