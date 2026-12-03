import { blendPose, ExpressionContext, expressionFor, idleGaze, POSES } from './expressions';

const base: ExpressionContext = { selected: null, threatened: new Set(), check: null, celebrating: null };

describe('expressões dos personagens', () => {
  it('parada, a peça fica neutra', () => {
    expect(expressionFor('e2', base)).toBe('neutral');
  });

  it('peça escolhida fica orgulhosa; se puder capturar, fica brava', () => {
    expect(expressionFor('e2', { ...base, selected: 'e2' })).toBe('proud');
    expect(expressionFor('e4', { ...base, selected: 'e4', threatened: new Set(['d5']) })).toBe('fierce');
  });

  it('peça que pode ser capturada fica com medo', () => {
    expect(expressionFor('d5', { ...base, selected: 'e4', threatened: new Set(['d5']) })).toBe('scared');
  });

  it('rei em xeque entra em pânico, mesmo se estiver ameaçado ou escolhido', () => {
    const context = { ...base, selected: 'e1', check: 'e1', threatened: new Set(['e1']) };
    expect(expressionFor('e1', context)).toBe('panic');
  });

  it('quem acabou de jogar comemora', () => {
    expect(expressionFor('e4', { ...base, celebrating: 'e4' })).toBe('happy');
  });

  it('cada expressão tem cara própria', () => {
    expect(POSES.scared.eyeScale).toBeGreaterThan(POSES.neutral.eyeScale);
    expect(POSES.scared.pupilScale).toBeLessThan(POSES.neutral.pupilScale);
    expect(POSES.scared.mouth).toBe('open');
    expect(POSES.fierce.browTilt).toBeLessThan(0);
    expect(POSES.sad.browTilt).toBeGreaterThan(0);
    expect(POSES.sad.mouth).toBe('frown');
    expect(POSES.happy.hop).toBeGreaterThan(0);
    expect(POSES.panic.shake).toBeGreaterThan(POSES.scared.shake);
  });

  it('mistura de poses vai de uma à outra', () => {
    const half = blendPose(POSES.neutral, POSES.scared, 0.5);
    expect(half.eyeScale).toBeCloseTo((POSES.neutral.eyeScale + POSES.scared.eyeScale) / 2);
    expect(blendPose(POSES.neutral, POSES.scared, 0)).toEqual(POSES.neutral);
    expect(blendPose(POSES.neutral, POSES.scared, 1)).toEqual(POSES.scared);
  });

  it('olhar à toa fica dentro do olho e muda com o tempo', () => {
    for (let t = 0; t < 20000; t += 777) {
      const gaze = idleGaze(t, 3);
      expect(Math.abs(gaze.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(gaze.y)).toBeLessThanOrEqual(1);
    }
    expect(idleGaze(0, 3)).not.toEqual(idleGaze(1500, 3));
  });

  it('cara de vilão por padrão: sobrancelha em V, olho apertado e sorriso maligno', () => {
    expect(POSES.neutral.browTilt).toBeLessThan(-0.3);
    expect(POSES.neutral.lid).toBeGreaterThan(0.3);
    expect(POSES.neutral.lidTilt).toBeGreaterThan(0);
    expect(POSES.neutral.mouth).toBe('evil');
  });

  it('ao atacar a arma sobe e golpeia; com medo a pálpebra abre', () => {
    expect(POSES.fierce.weaponRaise).toBeGreaterThan(POSES.neutral.weaponRaise);
    expect(POSES.fierce.weaponSwing).toBeGreaterThan(POSES.neutral.weaponSwing);
    expect(POSES.scared.lid).toBe(0);
    expect(POSES.sad.weaponRaise).toBeLessThan(0);
  });
});
