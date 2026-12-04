import { AudioEngine } from './audio-engine';
import { BAR } from './music';
import { MusicPlayer, Timers } from './music-player';
import { asContext, FakeContext } from './testing';

function fakeTimers() {
  const callbacks = new Map<number, () => void>();
  let next = 1;
  const timers: Timers = {
    setInterval: (callback) => {
      callbacks.set(next, callback);
      return next++;
    },
    clearInterval: (id) => callbacks.delete(id as number),
  };
  return { timers, tick: () => callbacks.forEach((cb) => cb()), active: () => callbacks.size };
}

describe('MusicPlayer', () => {
  it('agenda os compassos à frente, um depois do outro, no canal da música', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));
    const playMusic = vi.spyOn(engine, 'playMusic');
    const { timers, tick } = fakeTimers();
    const player = new MusicPlayer(engine, timers);

    player.start();
    const first = playMusic.mock.calls.map((c) => c[1]);
    expect(first.length).toBeGreaterThan(0);
    expect(first[0]).toBeCloseTo(10.1, 6);
    for (let i = 1; i < first.length; i++) expect(first[i] - first[i - 1]).toBeCloseTo(BAR, 6);

    // O tempo passa: novos compassos entram na fila.
    ctx.currentTime += BAR * 2;
    tick();
    expect(playMusic.mock.calls.length).toBeGreaterThan(first.length);
    expect(player.playing).toBe(true);
  });

  it('parar cancela o timer e corta a música (efeitos continuam)', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));
    const stopMusic = vi.spyOn(engine, 'stopMusic');
    const stopEffects = vi.spyOn(engine, 'stopEffects');
    const { timers, active } = fakeTimers();
    const player = new MusicPlayer(engine, timers);
    player.start();

    player.stop();

    expect(active()).toBe(0);
    expect(stopMusic).toHaveBeenCalled();
    expect(stopEffects).not.toHaveBeenCalled();
  });

  it('tema do fim para o ciclo e toca uma vez', () => {
    const ctx = new FakeContext();
    const engine = new AudioEngine(asContext(ctx));
    const playMusic = vi.spyOn(engine, 'playMusic');
    const { timers, active } = fakeTimers();
    const player = new MusicPlayer(engine, timers);
    player.start();
    playMusic.mockClear();

    player.playJingle('victory');

    expect(active()).toBe(0);
    expect(playMusic).toHaveBeenCalledTimes(1);
    expect(playMusic.mock.calls[0][0].name).toBe('victory');
  });
});
