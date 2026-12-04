import { TestBed } from '@angular/core/testing';
import { planDuel } from '../combat/duel';
import { AUDIO_CONTEXT_FACTORY, CombatAudio } from './combat-audio';
import { asContext, FakeContext } from './testing';

function setup(available = true) {
  const contexts: FakeContext[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AUDIO_CONTEXT_FACTORY,
        useValue: () => {
          if (!available) return null;
          const ctx = new FakeContext();
          contexts.push(ctx);
          return asContext(ctx);
        },
      },
    ],
  });
  return { audio: TestBed.inject(CombatAudio), contexts };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const duel = planDuel({ from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' })!;

describe('CombatAudio', () => {
  it('só cria o áudio no primeiro duelo (nada é carregado antes)', async () => {
    const { audio, contexts } = setup();
    await flush();
    expect(contexts.length).toBe(0);

    audio.playDuel(duel);
    await audio.load();
    await flush();

    expect(contexts.length).toBe(1);
    expect(contexts[0].sources.length).toBeGreaterThan(5);
  });

  it('parar antes do som carregar: o duelo antigo não toca', async () => {
    const { audio, contexts } = setup();
    audio.playDuel(duel);
    audio.stop();
    await audio.load();
    await flush();

    expect(contexts[0].sources.length).toBe(0);
  });

  it('navegador sem Web Audio: tudo vira silêncio, sem erro', async () => {
    const { audio } = setup(false);
    audio.playDuel(duel);
    audio.setVolumes(0.2, 0.2);
    audio.stop();
    expect(await audio.load()).toBeNull();
  });
});
