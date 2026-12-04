import { AnimationQueue, stageFor, StagedAnimation } from './animation-queue';
import { planDuel, planFinisher } from './duel';

/** Relógio de mentira: os timers só disparam quando o teste manda. */
function fakeClock() {
  let now = 0;
  let timers: { at: number; callback: () => void; id: number }[] = [];
  let nextId = 0;
  return {
    schedule: (callback: () => void, ms: number) => {
      const id = nextId++;
      timers.push({ at: now + ms, callback, id });
      return () => (timers = timers.filter((t) => t.id !== id));
    },
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((t) => t !== due);
        now = due.at;
        due.callback();
      }
      now = until;
    },
    pending: () => timers.length,
  };
}

const stage = (label: string, durationMs: number): StagedAnimation => ({ kind: 'duel', label, durationMs });

describe('AnimationQueue', () => {
  it('toca as cenas uma depois da outra e esvazia no fim', () => {
    const clock = fakeClock();
    const queue = new AnimationQueue(clock.schedule);
    queue.replace([stage('duelo', 1000), stage('execução', 2000)]);

    expect(queue.current()?.label).toBe('duelo');
    clock.advance(999);
    expect(queue.current()?.label).toBe('duelo');
    clock.advance(1);
    expect(queue.current()?.label).toBe('execução');
    clock.advance(2000);
    expect(queue.playing()).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  it('pular esvazia a fila na hora e cancela o timer', () => {
    const clock = fakeClock();
    const queue = new AnimationQueue(clock.schedule);
    queue.replace([stage('duelo', 1000), stage('execução', 2000)]);

    queue.skip();

    expect(queue.playing()).toBe(false);
    expect(clock.pending()).toBe(0);
  });

  it('posição nova passa na frente do que estava tocando', () => {
    const clock = fakeClock();
    const queue = new AnimationQueue(clock.schedule);
    queue.replace([stage('velho', 1000)]);
    clock.advance(500);

    queue.replace([stage('novo', 800)]);
    expect(queue.current()?.label).toBe('novo');
    clock.advance(600);
    expect(queue.current()?.label).toBe('novo');
    clock.advance(200);
    expect(queue.playing()).toBe(false);
  });

  it('cenas sem duração (animação desligada) nem entram', () => {
    const queue = new AnimationQueue(fakeClock().schedule);
    queue.replace([stage('nada', 0)]);
    expect(queue.playing()).toBe(false);
  });
});

describe('stageFor', () => {
  it('descreve o duelo e a execução para leitores de tela', () => {
    const duel = planDuel({ from: 'd1', to: 'd5', piece: 'queen', captured: 'rook' })!;
    expect(stageFor(duel)).toEqual({ kind: 'duel', label: 'Dama ataca Torre', durationMs: duel.totalMs });
    const finisher = planFinisher({ square: 'a8', piece: 'rook' }, 'g8')!;
    expect(stageFor(finisher)).toEqual({ kind: 'finisher', label: 'Torre executa o Rei', durationMs: finisher.totalMs });
  });
});
