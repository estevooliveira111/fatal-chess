import { PieceType } from '../core/models';
import { pieceHeight, pieceProfile } from '../board3d/geometry';
import { ATTACK_STYLES, planDuel } from './duel';
import { cutHeight, deathBursts, deathFrame, DeathStyle, deathStyle, splitProfile } from './gore';

const TYPES: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const STYLES: DeathStyle[] = ['impaled', 'crushed', 'trampled', 'burned', 'sliced', 'beheaded', 'knockout'];

describe('deathStyle', () => {
  it('cada golpe mata de um jeito', () => {
    expect(deathStyle('thrust', true)).toBe('impaled');
    expect(deathStyle('smash', true)).toBe('crushed');
    expect(deathStyle('charge', true)).toBe('trampled');
    expect(deathStyle('spell', true)).toBe('burned');
    expect(deathStyle('combo', true)).toBe('sliced');
    expect(deathStyle('cleave', true)).toBe('beheaded');
  });

  it('sem sangue, todo mundo só leva nocaute', () => {
    for (const style of Object.values(ATTACK_STYLES)) expect(deathStyle(style, false)).toBe('knockout');
  });
});

describe('deathBursts', () => {
  it('cada golpe espirra sangue, e o golpe final espirra mais', () => {
    const bursts = deathBursts([100, 300], 300, 1000, 'crushed', true);
    const hits = bursts.filter((b) => b.origin === 'body' && b.kind === 'blood');
    expect(hits.map((b) => b.at)).toEqual([100, 300]);
    expect(hits[1].count).toBeGreaterThan(hits[0].count);
  });

  it('sem sangue: nenhuma gota vermelha em nenhum duelo, só faíscas e poeira', () => {
    const victims: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];
    for (const attacker of TYPES) {
      for (const victim of victims) {
        const duel = planDuel({ from: 'd4', to: 'e5', piece: attacker, captured: victim }, 'full', false)!;
        expect(duel.bursts.some((b) => b.kind === 'blood')).toBe(false);
        expect(duel.bursts.some((b) => b.kind === 'spark')).toBe(true);
        expect(cutHeight(victim, duel.death)).toBeNull();
      }
    }
  });

  it('corte e decapitação esguicham do toco; queimado solta brasas e fumaça', () => {
    for (const style of ['sliced', 'beheaded'] as const) {
      expect(deathBursts([0], 0, 1000, style, true).filter((b) => b.origin === 'cut').length).toBeGreaterThanOrEqual(2);
    }
    const burned = deathBursts([0], 0, 1000, 'burned', true).map((b) => b.kind);
    expect(burned).toContain('ember');
    expect(burned).toContain('smoke');
  });

  it('vêm em ordem de tempo e todos dentro do duelo', () => {
    for (const style of STYLES) {
      const bursts = deathBursts([50, 200], 200, 1000, style, true);
      for (let i = 1; i < bursts.length; i++) expect(bursts[i].at).toBeGreaterThanOrEqual(bursts[i - 1].at);
      expect(bursts.at(-1)!.at).toBeLessThanOrEqual(1200);
    }
  });

  it('o plano do duelo já leva a morte e os jatos, conforme o sangue ligado ou não', () => {
    const bloody = planDuel({ from: 'e1', to: 'e2', piece: 'king', captured: 'bishop' })!;
    expect(bloody.death).toBe('beheaded');
    expect(bloody.bursts.some((b) => b.kind === 'blood')).toBe(true);
    const clean = planDuel({ from: 'e1', to: 'e2', piece: 'king', captured: 'bishop' }, 'full', false)!;
    expect(clean.blood).toBe(false);
    expect(clean.death).toBe('knockout');
    expect(clean.bursts.some((b) => b.kind === 'blood')).toBe(false);
  });
});

describe('desmembramento', () => {
  it('o corte fica dentro do corpo: pescoço acima da cintura', () => {
    for (const type of TYPES) {
      const neck = cutHeight(type, 'beheaded')!;
      const waist = cutHeight(type, 'sliced')!;
      expect(waist).toBeGreaterThan(0);
      expect(neck).toBeGreaterThan(waist);
      expect(neck).toBeLessThan(type === 'knight' ? 0.28 : pieceHeight(type));
    }
    expect(cutHeight('pawn', 'crushed')).toBeNull();
  });

  it('splitProfile divide o perfil em duas metades que se encaixam no corte', () => {
    for (const type of TYPES) {
      const profile = pieceProfile(type);
      const cut = cutHeight(type, 'sliced')!;
      const { bottom, top } = splitProfile(profile, cut);
      expect(top.length).toBeGreaterThan(2);
      expect(bottom.every(([, y]) => y <= cut + 1e-9)).toBe(true);
      expect(top.every(([, y]) => y >= cut - 1e-9)).toBe(true);
      // As duas fecham no eixo, na altura do corte, com o mesmo raio na borda.
      expect(bottom.at(-1)).toEqual([0, cut]);
      expect(top[0]).toEqual([0, cut]);
      expect(bottom.at(-2)![0]).toBeCloseTo(top[1][0], 9);
      expect(top.at(-1)).toEqual(profile.at(-1));
    }
  });

  it('corte fora do corpo não divide nada', () => {
    const profile = pieceProfile('pawn');
    expect(splitProfile(profile, 5).top).toEqual([]);
  });
});

describe('deathFrame', () => {
  it('toda morte termina com o alvo sumido', () => {
    for (const style of STYLES) {
      const end = deathFrame(style, 1);
      expect(end.scale).toBeCloseTo(0, 6);
    }
  });

  it('esmagado fica achatado; queimado fica preto; arremessado voa longe', () => {
    expect(deathFrame('crushed', 0.3).squash).toBeLessThan(0.3);
    expect(deathFrame('burned', 0.5).char).toBeGreaterThan(0.95);
    expect(deathFrame('trampled', 0.6).knock).toBeGreaterThan(1);
    expect(deathFrame('trampled', 0.27).lift).toBeGreaterThan(0.5);
  });

  it('só corte e decapitação separam a parte de cima, que voa e gira', () => {
    for (const style of STYLES) {
      const mid = deathFrame(style, 0.3);
      if (style === 'sliced' || style === 'beheaded') {
        expect(mid.severed!.rise).toBeGreaterThan(0);
        expect(mid.severed!.spin).toBeGreaterThan(0);
      } else {
        expect(mid.severed).toBeNull();
      }
    }
    expect(deathFrame('beheaded', 0.35).severed!.rise).toBeGreaterThan(deathFrame('sliced', 0.35).severed!.rise);
  });
});
