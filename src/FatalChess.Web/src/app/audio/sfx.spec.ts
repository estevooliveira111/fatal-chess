import { PieceType } from '../core/models';
import { ATTACK_STYLES, planDuel, planFinisher } from '../combat/duel';
import { deathSound, duelSounds, impactSound, soundLength, strikeSound, VOICES } from './sfx';

const TYPES: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

describe('efeitos sonoros', () => {
  it('cada estilo de golpe tem um som diferente e curto', () => {
    const names = new Set(Object.values(ATTACK_STYLES).map((style) => strikeSound(style).name));
    expect(names.size).toBe(6);
    for (const style of Object.values(ATTACK_STYLES)) {
      expect(soundLength(strikeSound(style))).toBeLessThan(700);
      for (const layer of strikeSound(style).layers) {
        expect(layer.gain).toBeGreaterThan(0);
        expect(layer.gain).toBeLessThanOrEqual(1);
      }
    }
  });

  it('cada personagem tem a sua voz: o golem é o mais grave, o cavalo o mais agudo', () => {
    for (const type of TYPES) {
      expect(VOICES.rook.pitch).toBeLessThanOrEqual(VOICES[type].pitch);
      expect(VOICES.knight.pitch).toBeGreaterThanOrEqual(VOICES[type].pitch);
    }
    expect(new Set(TYPES.map((t) => VOICES[t].pitch)).size).toBe(6);
  });

  it('o grito de morte cai de tom; o golem desmorona com pedras rolando', () => {
    const scream = deathSound('pawn', true).layers[0];
    expect(scream.to).toBeLessThan(scream.from);
    expect(deathSound('rook', true).layers.length).toBeGreaterThan(deathSound('pawn', true).layers.length);
  });

  it('sem sangue: impacto de metal e nocaute, sem grito de dor', () => {
    expect(impactSound(false).name).toBe('impacto de metal');
    expect(deathSound('queen', false).name).toBe('nocaute');
    expect(deathSound('queen', false).layers.some((l) => l.vibrato)).toBe(false);
  });

  it('o som do duelo acompanha a animação: golpes, impactos e morte nos mesmos instantes', () => {
    const plan = planDuel({ from: 'e4', to: 'd5', piece: 'pawn', captured: 'rook' })!;
    const sounds = duelSounds(plan);
    const impacts = sounds.filter((s) => s.sound.name.startsWith('impacto')).map((s) => s.at);
    expect(impacts).toEqual(plan.impacts);
    expect(sounds.find((s) => s.sound.name.startsWith('morte'))!.at).toBe(plan.deathStart);
    expect(sounds.filter((s) => s.sound.name === 'estocada').length).toBe(plan.hits);
    for (let i = 1; i < sounds.length; i++) expect(sounds[i].at).toBeGreaterThanOrEqual(sounds[i - 1].at);
  });

  it('a guerreira usa um único som com os três golpes do combo', () => {
    const plan = planDuel({ from: 'd1', to: 'd5', piece: 'queen', captured: 'pawn' })!;
    expect(duelSounds(plan).filter((s) => s.sound.name === 'combo de espada').length).toBe(1);
    expect(strikeSound('combo').layers.length).toBe(6);
  });

  it('a execução do rei termina com o urro do rei', () => {
    const plan = planFinisher({ square: 'a8', piece: 'rook' }, 'g8')!;
    expect(duelSounds(plan).at(-1)!.sound.name).toBe('morte do king');
  });
});
