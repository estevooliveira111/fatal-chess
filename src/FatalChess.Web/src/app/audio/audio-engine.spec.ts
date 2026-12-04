import { AudioEngine } from './audio-engine';
import { Sound } from './sfx';
import { asContext, FakeContext } from './testing';

const beep: Sound = {
  name: 'bip',
  layers: [
    { source: 'sine', at: 0, ms: 100, gain: 0.5, from: 440, to: 220, vibrato: { rate: 5, depth: 10 } },
    { source: 'noise', at: 50, ms: 200, gain: 0.3, from: 1000, to: 200, filter: 'bandpass' },
  ],
};

describe('AudioEngine', () => {
  it('agenda cada camada no instante certo (atraso + posição no duelo)', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));

    engine.schedule([{ at: 500, sound: beep }], 1000);

    const osc = ctx.oscillators.find((o) => o.type === 'sine' && o.frequency.events[0]?.value === 440)!;
    // currentTime 10 + 0,02 de folga + 1 s de atraso + 0,5 s no duelo.
    expect(osc.startedAt).toBeCloseTo(11.52, 6);
    expect(osc.stoppedAt).toBeCloseTo(11.52 + 0.1 + 0.02, 6);
    const noise = ctx.buffers[0];
    expect(noise.startedAt).toBeCloseTo(11.57, 6);
    expect(noise.loop).toBe(true);
    expect(ctx.filters.some((f) => f.type === 'bandpass')).toBe(true);
    expect(ctx.resumed).toBe(1);
  });

  it('a altura desliza do início ao fim e o volume tem ataque e queda', () => {
    const ctx = new FakeContext();
    new AudioEngine(asContext(ctx)).schedule([{ at: 0, sound: beep }]);
    const osc = ctx.oscillators.find((o) => o.frequency.events[0]?.value === 440)!;
    expect(osc.frequency.events.map((e) => e.value)).toEqual([440, 220]);
    const envelope = ctx.gains.find((g) => g.gain.events.some((e) => e.kind === 'linear' && e.value === 0.5))!;
    expect(envelope.gain.events.at(-1)).toEqual(expect.objectContaining({ kind: 'exp', value: 0.0001 }));
  });

  it('parar os efeitos corta tudo que estava agendado', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));
    engine.schedule([{ at: 0, sound: beep }, { at: 2000, sound: beep }]);
    const before = ctx.sources.map((s) => s.stopCalls);

    engine.stopEffects();

    ctx.sources.forEach((source, i) => expect(source.stopCalls).toBe(before[i] + 1));
  });

  it('volumes separados para efeitos e música, com curva (meio controle = 25%)', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));
    engine.setVolumes(0.5, 0);
    expect(engine.sfxBus.gain.value).toBeCloseTo(0.25, 6);
    expect(engine.musicBus.gain.value).toBe(0);
    engine.setVolumes(2, -1);
    expect(engine.sfxBus.gain.value).toBe(1);
    expect(engine.musicBus.gain.value).toBe(0);
  });
});
