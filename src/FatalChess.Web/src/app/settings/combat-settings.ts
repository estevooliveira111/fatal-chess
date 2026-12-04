import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { AnimationSpeed } from '../combat/motion';
import { PrefsStore } from '../core/prefs-store';

/**
 * Configurações dos duelos (ficam só neste navegador): velocidade das animações, sangue e volumes.
 */
@Component({
  selector: 'fc-combat-settings',
  templateUrl: './combat-settings.html',
  styleUrl: './combat-settings.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CombatSettings {
  protected readonly prefs = inject(PrefsStore);

  protected readonly speeds: { value: AnimationSpeed; label: string }[] = [
    { value: 'full', label: 'Completas' },
    { value: 'fast', label: 'Rápidas' },
    { value: 'off', label: 'Desligadas' },
  ];

  protected setAnimations(value: AnimationSpeed): void {
    this.prefs.updatePrefs({ animations: value });
  }

  protected setBlood(value: boolean): void {
    this.prefs.updatePrefs({ blood: value });
  }

  /** O controle vai de 0 a 100; a preferência guarda de 0 a 1. */
  protected setVolume(kind: 'sfxVolume' | 'musicVolume', value: string): void {
    this.prefs.updatePrefs({ [kind]: Math.min(100, Math.max(0, Number(value) || 0)) / 100 });
  }

  protected percent(value: number): number {
    return Math.round(value * 100);
  }
}
