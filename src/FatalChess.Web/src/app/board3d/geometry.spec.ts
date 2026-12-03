import { cameraPosition, easeInOutCubic, verticalFov, pieceHeight, pieceProfile, squareToWorld, worldToSquare } from './geometry';
import { PieceType } from '../core/models';

describe('geometria do tabuleiro 3D', () => {
  it('a1 fica no canto das brancas e h8 no das pretas', () => {
    expect(squareToWorld('a1')).toEqual({ x: -3.5, z: 3.5 });
    expect(squareToWorld('h8')).toEqual({ x: 3.5, z: -3.5 });
    expect(squareToWorld('e4')).toEqual({ x: 0.5, z: 0.5 });
  });

  it('ida e volta casa ↔ mundo para todas as 64 casas', () => {
    for (const file of 'abcdefgh') {
      for (let rank = 1; rank <= 8; rank++) {
        const name = file + rank;
        const { x, z } = squareToWorld(name);
        expect(worldToSquare(x, z)).toBe(name);
        expect(worldToSquare(x + 0.45, z - 0.45)).toBe(name);
      }
    }
  });

  it('fora do tabuleiro não tem casa', () => {
    expect(worldToSquare(-4.1, 0)).toBeNull();
    expect(worldToSquare(0, 4.2)).toBeNull();
    expect(worldToSquare(5, -5)).toBeNull();
  });

  it('câmera fica do lado de quem está embaixo', () => {
    expect(cameraPosition('white').z).toBeGreaterThan(0);
    expect(cameraPosition('black').z).toBeLessThan(0);
  });

  it('perfis começam no eixo e sobem', () => {
    const types: PieceType[] = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];
    for (const type of types) {
      const profile = pieceProfile(type);
      expect(profile[0]).toEqual([0, 0]);
      expect(profile.at(-1)![0]).toBe(0);
      expect(profile.every(([r]) => r >= 0 && r <= 0.4)).toBe(true);
    }
  });

  it('rei é a peça mais alta e o peão a mais baixa (sem contar a cabeça do cavalo)', () => {
    expect(pieceHeight('king')).toBeGreaterThan(pieceHeight('queen'));
    expect(pieceHeight('queen')).toBeGreaterThan(pieceHeight('bishop'));
    expect(pieceHeight('pawn')).toBeLessThan(pieceHeight('rook'));
  });

  it('peças (menos o cavalo) têm perfil detalhado, estilo Staunton', () => {
    const types: PieceType[] = ['pawn', 'bishop', 'rook', 'queen', 'king'];
    for (const type of types) expect(pieceProfile(type).length).toBeGreaterThanOrEqual(15);
  });

  it('suavização vai de 0 a 1, passa pelo meio e não sai do intervalo', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(-1)).toBe(0);
    expect(easeInOutCubic(2)).toBe(1);
    expect(easeInOutCubic(0.25)).toBeLessThan(0.25);
  });

  it('campo de visão abre em tela em pé para o tabuleiro caber', () => {
    expect(verticalFov(16 / 9)).toBe(36);
    expect(verticalFov(1)).toBe(36);
    expect(verticalFov(0.5)).toBeGreaterThan(60);
    expect(verticalFov(0.1)).toBe(80);
  });
});
