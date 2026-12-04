import { computed, inject, Injectable, signal } from '@angular/core';
import type { AnimationSpeed } from '../combat/motion';
import { SessionStore } from './session-store';

export interface Preferences {
  /** Na partida local, o tabuleiro gira para quem vai jogar. */
  autoFlipLocal: boolean;
  /** Tabuleiro em 3D ou 2D. Sem escolha: 3D quando o aparelho suporta WebGL. */
  boardView?: '3d' | '2d';
  /** Animações dos duelos: completas, rápidas ou desligadas. */
  animations?: AnimationSpeed;
  /** Sangue e desmembramento (desligado: nocaute com faíscas e poeira — para classificação etária). */
  blood?: boolean;
  /** Volume dos efeitos e da música (0 a 1). */
  sfxVolume?: number;
  musicVolume?: number;
}

const ANIMATION_SPEEDS: readonly AnimationSpeed[] = ['full', 'fast', 'off'];

const NICKNAME_KEY = 'fatal-chess:nickname';
const PREFS_KEY = 'fatal-chess:prefs';
const DEFAULT_PREFS: Preferences = { autoFlipLocal: false };

/**
 * Apelido e preferências no localStorage do navegador. Nada disso vai para o servidor
 * (só o apelido, quando você cria ou entra numa partida).
 */
@Injectable({ providedIn: 'root' })
export class PrefsStore {
  private readonly seats = inject(SessionStore);

  readonly nickname = signal(read(NICKNAME_KEY) ?? '');
  readonly prefs = signal<Preferences>(readPrefs());

  /** Velocidade das animações (valor salvo inválido volta para "completas"). */
  readonly animations = computed<AnimationSpeed>(() => {
    const saved = this.prefs().animations;
    return saved && ANIMATION_SPEEDS.includes(saved) ? saved : 'full';
  });

  /** Sangue ligado? Padrão: sim (só desliga se o jogador escolher). */
  readonly blood = computed(() => this.prefs().blood !== false);

  readonly sfxVolume = computed(() => volume(this.prefs().sfxVolume, 0.8));
  readonly musicVolume = computed(() => volume(this.prefs().musicVolume, 0.35));

  setNickname(nickname: string): void {
    const clean = nickname.trim().slice(0, 20);
    this.nickname.set(clean);
    write(NICKNAME_KEY, clean || null);
  }

  updatePrefs(change: Partial<Preferences>): void {
    const next = { ...this.prefs(), ...change };
    this.prefs.set(next);
    write(PREFS_KEY, JSON.stringify(next));
  }

  /** Apaga tudo que o Fatal Chess guardou neste navegador. */
  clearAll(): void {
    write(NICKNAME_KEY, null);
    write(PREFS_KEY, null);
    write('fatal-chess:install-dismissed', null);
    this.seats.clearAll();
    this.nickname.set('');
    this.prefs.set({ ...DEFAULT_PREFS });
  }
}

/** Volume salvo válido (0 a 1) ou o padrão. */
function volume(saved: unknown, fallback: number): number {
  return typeof saved === 'number' && Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : fallback;
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // modo privado/armazenamento cheio: segue sem salvar
  }
}

function readPrefs(): Preferences {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(read(PREFS_KEY) ?? '{}') as Partial<Preferences>) };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}
