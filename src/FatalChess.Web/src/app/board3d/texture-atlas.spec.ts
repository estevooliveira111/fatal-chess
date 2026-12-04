import { atlasLayout, frameTextureSize, textureMemoryBytes } from './texture-atlas';

describe('atlas de texturas', () => {
  it('4 veios de madeira viram uma grade 2×2 sem sobreposição', () => {
    const { cols, rows, cells } = atlasLayout(4);
    expect([cols, rows]).toEqual([2, 2]);
    const keys = new Set(cells.map((c) => `${c.offsetX},${c.offsetY}`));
    expect(keys.size).toBe(4);
    for (const cell of cells) {
      expect(cell.offsetX + cell.repeatX).toBeLessThanOrEqual(1);
      expect(cell.offsetY + cell.repeatY).toBeLessThanOrEqual(1);
      expect(cell.repeatX).toBe(0.5);
    }
  });

  it('a primeira textura fica no canto de cima à esquerda (y da textura cresce para cima)', () => {
    expect(atlasLayout(4).cells[0]).toEqual({ offsetX: 0, offsetY: 0.5, repeatX: 0.5, repeatY: 0.5 });
  });

  it('quantidades que não fecham a grade também cabem', () => {
    const { cols, rows, cells } = atlasLayout(5);
    expect(cols * rows).toBeGreaterThanOrEqual(5);
    expect(cells.length).toBe(5);
  });
});

describe('tamanho das texturas por qualidade', () => {
  it('a moldura cai de 2048 para 1024 fora do degrau alto (4× menos memória de vídeo)', () => {
    expect(frameTextureSize('high')).toBe(2048);
    expect(frameTextureSize('medium')).toBe(1024);
    expect(frameTextureSize('low')).toBe(1024);
    expect(textureMemoryBytes([2048]) / textureMemoryBytes([1024])).toBeCloseTo(4, 6);
  });

  it('no celular, moldura menor + atlas das casas cabem em bem menos memória que antes', () => {
    // Antes: moldura 2048 + 4 veios separados 256. Agora no médio: moldura 1024 + 1 atlas 512.
    const before = textureMemoryBytes([2048, 256, 256, 256, 256]);
    const after = textureMemoryBytes([frameTextureSize('medium'), 512]);
    expect(after).toBeLessThan(before / 3);
  });
});
