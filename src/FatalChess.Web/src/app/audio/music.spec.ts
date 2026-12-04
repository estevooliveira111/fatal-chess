import { BAR, BEAT, hz, jingle, musicBar, notesToSound, PROGRESSION, resultJingle, SCALE } from './music';

describe('trilha', () => {
  it('hz: Lá 440 e oitavas', () => {
    expect(hz(69)).toBeCloseTo(440, 6);
    expect(hz(57)).toBeCloseTo(220, 6);
  });

  it('cada compasso cabe no compasso e usa só notas de Ré menor (com o Dó# da dominante)', () => {
    for (let bar = 0; bar < 8; bar++) {
      for (const note of musicBar(bar)) {
        expect(note.at).toBeGreaterThanOrEqual(0);
        expect(note.at + note.dur).toBeLessThanOrEqual(BAR + 1e-9);
        if (note.voice !== 'drum') expect(SCALE.has(note.midi % 12)).toBe(true);
      }
    }
  });

  it('o ciclo tem 4 acordes (i – VI – iv – V) e repete', () => {
    const roots = [0, 1, 2, 3, 4].map((bar) => musicBar(bar).find((n) => n.voice === 'bass')!.midi + 12);
    expect(roots.slice(0, 4)).toEqual(PROGRESSION.map((chord) => chord[0]));
    expect(roots[4]).toBe(roots[0]);
  });

  it('tambor de guerra nos tempos 1 e 3, com repique no fim do ciclo', () => {
    expect(musicBar(0).filter((n) => n.voice === 'drum').map((n) => n.at)).toEqual([0, BEAT * 2]);
    expect(musicBar(3).filter((n) => n.voice === 'drum').length).toBe(3);
  });

  it('vira som com camadas para o motor', () => {
    const sound = notesToSound(musicBar(0));
    expect(sound.layers.length).toBe(musicBar(0).length);
    expect(sound.layers.every((l) => l.gain > 0 && l.gain < 1)).toBe(true);
  });
});

describe('temas do fim', () => {
  it('vitória sobe, derrota desce', () => {
    const melody = (kind: 'victory' | 'defeat') => jingle(kind).filter((n) => n.voice === 'arp').map((n) => n.midi);
    const up = melody('victory');
    const down = melody('defeat');
    expect(up).toEqual([...up].sort((a, b) => a - b));
    expect(down).toEqual([...down].sort((a, b) => b - a));
    expect(jingle('draw').length).toBeGreaterThan(0);
  });

  it('escolhe o tema do ponto de vista de quem joga', () => {
    expect(resultJingle('ongoing', 'white')).toBeNull();
    expect(resultJingle('draw', 'white')).toBe('draw');
    expect(resultJingle('whiteWins', 'white')).toBe('victory');
    expect(resultJingle('whiteWins', 'black')).toBe('defeat');
    expect(resultJingle('blackWins', 'black')).toBe('victory');
    expect(resultJingle('blackWins', 'both')).toBe('victory');
  });
});
