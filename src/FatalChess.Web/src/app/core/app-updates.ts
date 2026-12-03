import { DOCUMENT, Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';

/**
 * Webapp instalado: quando sai uma versão nova, recarrega para usá-la — mas nunca no meio
 * de uma partida. Se o jogador estiver numa partida, espera ele voltar ao início.
 */
@Injectable({ providedIn: 'root' })
export class AppUpdates {
  private readonly updates = inject(SwUpdate, { optional: true });
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private pending = false;

  start(): void {
    if (!this.updates?.isEnabled) return;

    const updates = this.updates;
    updates.versionUpdates
      .pipe(filter((event) => event.type === 'VERSION_READY'))
      .subscribe(() => {
        this.pending = true;
        this.reloadIfSafe(this.router.url);
      });

    // O cache do app ficou inconsistente (ex.: arquivos apagados do servidor): só recarregar resolve.
    updates.unrecoverable.subscribe(() => this.reload());

    this.router.events
      .pipe(filter((event): event is NavigationEnd => event instanceof NavigationEnd))
      .subscribe((event) => this.reloadIfSafe(event.urlAfterRedirects));
  }

  private reloadIfSafe(url: string): void {
    if (this.pending && !url.startsWith('/game/')) this.reload();
  }

  /** Separado para os testes (o jsdom não deixa trocar o location). */
  protected reload(): void {
    this.document.location.reload();
  }
}
