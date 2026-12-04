/**
 * Qualidade gráfica adaptativa: mede o tempo dos quadros e, se o aparelho não aguenta 60 fps,
 * desce um degrau (menos pixels, sombras mais simples, menos partículas). Se sobrar fôlego por
 * bastante tempo, sobe de volta — mas, depois de cair duas vezes, para de tentar subir
 * (evita ficar oscilando).
 */
export type QualityLevel = 'high' | 'medium' | 'low';

export interface QualitySettings {
  /** Teto da densidade de pixels (o real é o menor entre este e o do aparelho). */
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Fração das partículas de sangue/faíscas. */
  particles: number;
  /** Lado máximo das texturas desenhadas no navegador (moldura com coordenadas). */
  maxTexture: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  high: { pixelRatio: 2, shadows: true, shadowMapSize: 2048, particles: 1, maxTexture: 2048 },
  medium: { pixelRatio: 1.5, shadows: true, shadowMapSize: 1024, particles: 0.6, maxTexture: 1024 },
  low: { pixelRatio: 1, shadows: false, shadowMapSize: 512, particles: 0.35, maxTexture: 1024 },
};

const ORDER: QualityLevel[] = ['high', 'medium', 'low'];

/** Abaixo disso (média dos últimos quadros), desce um degrau. */
export const MIN_FPS = 52;
/** Acima disso por bastante tempo, tenta subir. */
export const GOOD_FPS = 58;
const WINDOW = 90;
const DOWN_AFTER_MS = 2000;
const UP_AFTER_MS = 10000;

/** Nível inicial pelo aparelho: celular/aparelho modesto começa no médio. */
export function initialQuality(device: { pixelRatio: number; cores?: number; mobile: boolean }): QualityLevel {
  if (device.mobile || (device.cores !== undefined && device.cores <= 4) || device.pixelRatio > 2) return 'medium';
  return 'high';
}

export class QualityGovernor {
  private frames: number[] = [];
  private slowSince: number | null = null;
  private fastSince: number | null = null;
  private drops = 0;
  private elapsed = 0;

  constructor(public level: QualityLevel = 'high') {}

  /** Média de fps dos últimos quadros (null enquanto não há amostra suficiente). */
  get fps(): number | null {
    if (this.frames.length < 30) return null;
    const total = this.frames.reduce((sum, ms) => sum + ms, 0);
    return (1000 * this.frames.length) / total;
  }

  /**
   * Registra a duração de um quadro (ms). Devolve o novo nível se mudou, senão null.
   * Quadros muito longos (aba em segundo plano, travada do navegador) são ignorados.
   */
  frame(ms: number): QualityLevel | null {
    if (!(ms > 0) || ms > 250) return null;
    this.elapsed += ms;
    this.frames.push(ms);
    if (this.frames.length > WINDOW) this.frames.shift();
    const fps = this.fps;
    if (fps === null) return null;

    if (fps < MIN_FPS) {
      this.fastSince = null;
      this.slowSince ??= this.elapsed;
      if (this.elapsed - this.slowSince >= DOWN_AFTER_MS) return this.step(1);
    } else if (fps > GOOD_FPS) {
      this.slowSince = null;
      this.fastSince ??= this.elapsed;
      if (this.drops < 2 && this.elapsed - this.fastSince >= UP_AFTER_MS) return this.step(-1);
    } else {
      this.slowSince = null;
      this.fastSince = null;
    }
    return null;
  }

  private step(direction: 1 | -1): QualityLevel | null {
    const index = ORDER.indexOf(this.level) + direction;
    this.slowSince = null;
    this.fastSince = null;
    if (index < 0 || index >= ORDER.length) return null;
    if (direction === 1) this.drops++;
    this.level = ORDER[index];
    // Recomeça a medição: o nível novo precisa provar seu próprio desempenho.
    this.frames = [];
    return this.level;
  }
}
