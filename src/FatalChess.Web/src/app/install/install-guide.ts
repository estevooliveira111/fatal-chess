import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, take } from 'rxjs';
import { InstallService } from './install-service';
import { Platform } from './platform';

/**
 * Convite para instalar o Fatal Chess como app, com o passo a passo de cada aparelho.
 * Abre sozinho na primeira visita (fora de uma partida); depois, pelo botão "Instalar app".
 */
@Component({
  selector: 'fc-install-guide',
  templateUrl: './install-guide.html',
  styleUrl: './install-guide.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InstallGuide {
  protected readonly install = inject(InstallService);
  /** Aparelho detectado: mostra só o tutorial dele. Sem detecção, a pessoa escolhe nas abas. */
  protected readonly detected = this.install.platform !== 'unknown';
  protected readonly tab = signal<Platform>(this.install.platform);
  protected readonly tabs: { id: Platform; label: string }[] = [
    { id: 'android', label: 'Android' },
    { id: 'ios', label: 'iPhone' },
    { id: 'desktop', label: 'PC' },
  ];

  constructor() {
    this.install.start();
    // Primeira página que a pessoa abriu: convida (mas não no meio de uma partida).
    const subscription = inject(Router)
      .events.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        take(1),
      )
      .subscribe((event) => {
        if (!event.urlAfterRedirects.startsWith('/game/') && this.install.shouldAsk()) this.install.openGuide();
      });
    inject(DestroyRef).onDestroy(() => subscription.unsubscribe());
  }

  protected async installNow(): Promise<void> {
    const accepted = await this.install.prompt();
    if (accepted) this.install.guideOpen.set(false);
  }

  protected later(): void {
    this.install.dismiss();
  }
}
