import { QUALITY, QualityLevel } from '../combat/quality';

/** Pedaço do atlas que uma textura usa (no formato offset/repeat das texturas do Three.js). */
export interface AtlasCell {
  offsetX: number;
  offsetY: number;
  repeatX: number;
  repeatY: number;
}

/**
 * Organiza `count` texturas quadradas numa grade (atlas): uma imagem só, enviada uma vez para
 * a placa de vídeo, e cada casa do tabuleiro usa o seu pedaço.
 */
export function atlasLayout(count: number): { cols: number; rows: number; cells: AtlasCell[] } {
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  const rows = Math.max(1, Math.ceil(count / cols));
  const cells = Array.from({ length: count }, (_, i) => {
    const col = i % cols;
    // Na textura, y = 0 é embaixo: a primeira linha do desenho fica no topo.
    const row = rows - 1 - Math.floor(i / cols);
    return { offsetX: col / cols, offsetY: row / rows, repeatX: 1 / cols, repeatY: 1 / rows };
  });
  return { cols, rows, cells };
}

/** Lado da textura da moldura (coordenadas a–h / 1–8) para cada degrau de qualidade. */
export function frameTextureSize(level: QualityLevel): number {
  return Math.min(2048, QUALITY[level].maxTexture);
}

/** Memória de vídeo de texturas RGBA quadradas com mipmaps (~4/3 do nível base). */
export function textureMemoryBytes(sizes: readonly number[]): number {
  return sizes.reduce((total, size) => total + Math.round(size * size * 4 * (4 / 3)), 0);
}
