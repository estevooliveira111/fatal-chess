import { PieceType } from '../core/models';
import { ATTACK_STYLES, attackFrame, DuelPlan, planDuel, planFinisher, victimFrame } from './duel';

const ATTACKERS: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
const TARGETS: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen'];

/** Um lance de captura plausível para cada atacante. */
const MOVES: Record<PieceType, { from: string; to: string }> = {
  pawn: { from: 'e4', to: 'd5' },
  knight: { from: 'g1', to: 'f3' },
  bishop: { from: 'c1', to: 'g5' },
  rook: { from: 'a1', to: 'a7' },
  queen: { from: 'd1', to: 'h5' },
  king: { from: 'e1', to: 'e2' },
};

function plan(attacker: PieceType, victim: PieceType, speed: 'full' | 'fast' | 'off' = 'full'): DuelPlan | null {
  return planDuel({ ...MOVES[attacker], piece: attacker, captured: victim }, speed);
}

describe('planDuel', () => {
  it('cobre a matriz inteira: 6 atacantes × 5 alvos, cada um com o estilo do atacante', () => {
    let count = 0;
    for (const attacker of ATTACKERS) {
      for (const victim of TARGETS) {
        const duel = plan(attacker, victim)!;
        expect(duel).not.toBeNull();
        expect(duel.attacker).toBe(attacker);
        expect(duel.victim).toBe(victim);
        expect(duel.style).toBe(ATTACK_STYLES[attacker]);
        count++;
      }
    }
    expect(count).toBe(30);
  });

  it('cada personagem luta do seu jeito', () => {
    expect(ATTACK_STYLES).toEqual({
      pawn: 'thrust',
      rook: 'smash',
      knight: 'charge',
      bishop: 'spell',
      queen: 'combo',
      king: 'cleave',
    });
  });

  it('lance sem captura não vira duelo; animações desligadas também não', () => {
    expect(planDuel({ from: 'e2', to: 'e4', piece: 'pawn', captured: null })).toBeNull();
    expect(plan('queen', 'rook', 'off')).toBeNull();
  });

  it('a linha do tempo é coerente: aproxima, prepara, acerta, o alvo morre no último golpe e o atacante ocupa a casa', () => {
    for (const attacker of ATTACKERS) {
      for (const victim of TARGETS) {
        const d = plan(attacker, victim)!;
        const strikeStart = d.approachMs + d.windupMs;
        expect(d.impacts.length).toBe(d.hits);
        expect(d.impacts[0]).toBeGreaterThanOrEqual(strikeStart);
        for (let i = 1; i < d.impacts.length; i++) expect(d.impacts[i]).toBeGreaterThan(d.impacts[i - 1]);
        expect(d.impacts[d.hits - 1]).toBeLessThanOrEqual(strikeStart + d.hits * d.strikeMs);
        expect(d.deathStart).toBe(d.impacts[d.hits - 1]);
        expect(d.advanceStart).toBeGreaterThanOrEqual(d.impacts[d.hits - 1]);
        expect(d.totalMs).toBeGreaterThanOrEqual(d.advanceStart + d.advanceMs);
        expect(d.totalMs).toBeGreaterThanOrEqual(d.deathStart + d.deathMs);
      }
    }
  });

  it('cabe no ritmo do jogo: nenhum duelo passa de 4 s, e no modo rápido fica bem mais curto', () => {
    for (const attacker of ATTACKERS) {
      for (const victim of TARGETS) {
        const full = plan(attacker, victim)!;
        const fast = plan(attacker, victim, 'fast')!;
        expect(full.totalMs).toBeLessThan(4000);
        expect(fast.totalMs).toBeLessThan(full.totalMs * 0.5);
        expect(fast.hits).toBe(full.hits);
      }
    }
  });

  it('variação por alvo: torre e dama aguentam mais golpes que o peão', () => {
    for (const attacker of ATTACKERS) {
      expect(plan(attacker, 'rook')!.hits).toBeGreaterThan(plan(attacker, 'pawn')!.hits);
      expect(plan(attacker, 'queen')!.hits).toBeGreaterThan(plan(attacker, 'knight')!.hits);
    }
  });

  it('a guerreira dá um combo de vários golpes; os outros, um golpe no alvo frágil', () => {
    expect(plan('queen', 'pawn')!.hits).toBe(3);
    for (const attacker of ATTACKERS.filter((a) => a !== 'queen')) expect(plan(attacker, 'pawn')!.hits).toBe(1);
  });

  it('o feiticeiro ataca à distância: não precisa encostar no alvo', () => {
    const near = planDuel({ from: 'c1', to: 'e3', piece: 'bishop', captured: 'pawn' })!;
    expect(near.approachMs).toBe(0);
    expect(near.strikeDistance).toBeCloseTo(Math.hypot(2, 2), 6);
    const far = planDuel({ from: 'a1', to: 'h8', piece: 'bishop', captured: 'pawn' })!;
    expect(far.approachMs).toBeGreaterThan(0);
    expect(far.strikeDistance).toBeGreaterThan(2);
    // Corpo a corpo: para colado no alvo.
    expect(plan('rook', 'pawn')!.strikeDistance).toBeLessThan(1);
  });

  it('en passant: o golpe vai no peão ao lado, não na casa vazia de destino', () => {
    const d = planDuel({ from: 'e5', to: 'd6', piece: 'pawn', captured: 'pawn', enPassant: true })!;
    expect(d.victimSquare).toBe('d5');
    expect(plan('pawn', 'pawn')!.victimSquare).toBe('d5');
    expect(planDuel({ from: 'e4', to: 'd5', piece: 'pawn', captured: 'pawn' })!.victimSquare).toBe('d5');
  });
});

describe('attackFrame', () => {
  it('passa pelas fases na ordem certa até terminar', () => {
    for (const attacker of ATTACKERS) {
      const d = plan(attacker, 'rook')!;
      const order = ['approach', 'windup', 'strike', 'recover', 'advance', 'done'];
      let last = 0;
      for (let ms = 0; ms <= d.totalMs + 50; ms += 5) {
        const index = order.indexOf(attackFrame(d, ms).phase);
        expect(index).toBeGreaterThanOrEqual(last);
        last = index;
      }
      expect(attackFrame(d, d.totalMs + 1).phase).toBe('done');
    }
  });

  it('golpes pesados levantam a arma para trás e descem com tudo', () => {
    for (const attacker of ['rook', 'king'] as const) {
      const d = plan(attacker, 'pawn')!;
      const windupEnd = attackFrame(d, d.approachMs + d.windupMs - 1);
      expect(windupEnd.weapon).toBeLessThan(0);
      expect(attackFrame(d, d.impacts[0]).weapon).toBeGreaterThan(1);
    }
  });

  it('estocada e investida avançam o corpo no momento do golpe', () => {
    for (const attacker of ['pawn', 'knight'] as const) {
      const d = plan(attacker, 'bishop')!;
      expect(attackFrame(d, d.impacts[0]).lunge).toBeGreaterThan(0.2);
    }
  });

  it('a bola de fogo sai do cajado e chega no alvo exatamente no impacto', () => {
    const d = plan('bishop', 'knight')!;
    const strikeStart = d.approachMs + d.windupMs;
    expect(attackFrame(d, strikeStart - 1).projectile).toBeNull();
    expect(attackFrame(d, strikeStart - 1).glow).toBeGreaterThan(0.9);
    expect(attackFrame(d, strikeStart + 1).projectile).toBeCloseTo(0, 1);
    expect(attackFrame(d, d.impacts[0] - 1).projectile).toBeGreaterThan(0.95);
    expect(attackFrame(d, d.impacts[0] + d.recoverMs).projectile).toBeNull();
  });

  it('o combo alterna golpes de cima e de baixo', () => {
    const d = plan('queen', 'pawn')!;
    const strikeStart = d.approachMs + d.windupMs;
    const first = attackFrame(d, strikeStart + d.strikeMs * 0.5).sway;
    const second = attackFrame(d, strikeStart + d.strikeMs * 1.5).sway;
    expect(Math.sign(first)).not.toBe(Math.sign(second));
  });
});

describe('victimFrame', () => {
  it('espera o golpe, recua a cada impacto, morre no último e some', () => {
    const d = plan('pawn', 'rook')!; // torre aguenta 2 golpes
    expect(victimFrame(d, d.impacts[0] - 1).phase).toBe('braced');
    const hit = victimFrame(d, d.impacts[0] + 5);
    expect(hit.phase).toBe('hit');
    expect(hit.hitsTaken).toBe(1);
    expect(hit.flinch).toBeGreaterThan(0.1);
    expect(victimFrame(d, d.impacts[0] + 400).flinch).toBeLessThan(hit.flinch);
    const dying = victimFrame(d, d.deathStart + d.deathMs / 2);
    expect(dying.phase).toBe('dying');
    expect(dying.hitsTaken).toBe(2);
    expect(dying.death).toBeCloseTo(0.5, 5);
    expect(victimFrame(d, d.deathStart + d.deathMs).phase).toBe('gone');
  });
});

describe('planFinisher (xeque-mate)', () => {
  it('a peça que deu o mate vai até o rei, executa e volta para a casa dela', () => {
    const d = planFinisher({ square: 'h7', piece: 'queen' }, 'g8')!;
    expect(d.finisher).toBe(true);
    expect(d.attacker).toBe('queen');
    expect(d.victim).toBe('king');
    expect(d.from).toBe('h7');
    expect(d.to).toBe('h7');
    expect(d.victimSquare).toBe('g8');
    expect(d.advanceMs).toBeGreaterThan(0);
    expect(attackFrame(d, d.totalMs + 1).phase).toBe('done');
  });

  it('o rei é decapitado, com mais sangue e mais devagar que num duelo comum', () => {
    const finisher = planFinisher({ square: 'e5', piece: 'rook' }, 'e8')!;
    const duel = planDuel({ from: 'e5', to: 'e8', piece: 'rook', captured: 'queen' })!;
    expect(finisher.death).toBe('beheaded');
    expect(finisher.deathMs).toBeGreaterThan(duel.deathMs);
    const blood = (d: DuelPlan) => d.bursts.filter((b) => b.kind === 'blood').reduce((sum, b) => sum + b.count, 0);
    expect(blood(finisher)).toBeGreaterThan(blood(duel) * 1.5);
  });

  it('sem sangue, o rei só tomba; com animação desligada, não há execução', () => {
    const clean = planFinisher({ square: 'e5', piece: 'rook' }, 'e8', 'full', false)!;
    expect(clean.death).toBe('knockout');
    expect(clean.bursts.some((b) => b.kind === 'blood')).toBe(false);
    expect(planFinisher({ square: 'e5', piece: 'rook' }, 'e8', 'off')).toBeNull();
  });

  it('qualquer peça pode dar o mate (até o peão)', () => {
    for (const piece of ATTACKERS.filter((p) => p !== 'king')) {
      const d = planFinisher({ square: 'f7', piece }, 'g8')!;
      expect(d.style).toBe(ATTACK_STYLES[piece]);
      expect(d.hits).toBeGreaterThanOrEqual(2);
    }
  });
});
