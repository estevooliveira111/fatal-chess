import { initialQuality, QUALITY, QualityGovernor, QualityLevel } from './quality';

/** Roda `seconds` segundos de quadros a `fps` e devolve as mudanças de nível. */
function run(governor: QualityGovernor, fps: number, seconds: number): QualityLevel[] {
  const changes: QualityLevel[] = [];
  const frames = Math.round(fps * seconds);
  for (let i = 0; i < frames; i++) {
    const change = governor.frame(1000 / fps);
    if (change) changes.push(change);
  }
  return changes;
}

describe('QualityGovernor', () => {
  it('a 60 fps fica onde está', () => {
    const governor = new QualityGovernor('high');
    expect(run(governor, 60, 30)).toEqual([]);
    expect(governor.fps).toBeCloseTo(60, 0);
  });

  it('caindo para 40 fps, desce um degrau depois de ~2 s, e outro se continuar ruim', () => {
    const governor = new QualityGovernor('high');
    expect(run(governor, 40, 1.5)).toEqual([]);
    expect(run(governor, 40, 2)).toEqual(['medium']);
    expect(run(governor, 40, 4)).toEqual(['low']);
    expect(run(governor, 40, 10)).toEqual([]);
    expect(governor.level).toBe('low');
  });

  it('uma travada isolada não derruba a qualidade', () => {
    const governor = new QualityGovernor('high');
    run(governor, 60, 3);
    for (let i = 0; i < 5; i++) governor.frame(120);
    expect(run(governor, 60, 5)).toEqual([]);
    expect(governor.level).toBe('high');
  });

  it('aba em segundo plano (quadros enormes) é ignorada', () => {
    const governor = new QualityGovernor('high');
    for (let i = 0; i < 100; i++) expect(governor.frame(1000)).toBeNull();
    expect(governor.level).toBe('high');
  });

  it('sobra fôlego por bastante tempo: sobe de volta', () => {
    const governor = new QualityGovernor('low');
    expect(run(governor, 60, 5)).toEqual([]);
    expect(run(governor, 60, 7)).toEqual(['medium']);
  });

  it('depois de cair duas vezes, não tenta subir de novo (não fica oscilando)', () => {
    const governor = new QualityGovernor('high');
    run(governor, 40, 10);
    expect(governor.level).toBe('low');
    expect(run(governor, 60, 60)).toEqual([]);
  });

  it('cada degrau é mais leve que o anterior', () => {
    expect(QUALITY.medium.pixelRatio).toBeLessThan(QUALITY.high.pixelRatio);
    expect(QUALITY.low.pixelRatio).toBeLessThan(QUALITY.medium.pixelRatio);
    expect(QUALITY.medium.shadowMapSize).toBeLessThan(QUALITY.high.shadowMapSize);
    expect(QUALITY.low.shadows).toBe(false);
    expect(QUALITY.low.particles).toBeLessThan(QUALITY.medium.particles);
  });
});

describe('initialQuality', () => {
  it('celular e aparelho modesto começam no médio; computador bom no alto', () => {
    expect(initialQuality({ pixelRatio: 3, mobile: true })).toBe('medium');
    expect(initialQuality({ pixelRatio: 1, cores: 4, mobile: false })).toBe('medium');
    expect(initialQuality({ pixelRatio: 2, cores: 8, mobile: false })).toBe('high');
  });
});
