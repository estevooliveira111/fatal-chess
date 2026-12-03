import { Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { AppUpdates } from './core/app-updates';
import { InstallGuide } from './install/install-guide';
import { InstallService } from './install/install-service';
import { PrefsStore } from './core/prefs-store';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, InstallGuide],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  private readonly prefs = inject(PrefsStore);
  private readonly router = inject(Router);
  protected readonly cleared = signal(false);
  protected readonly install = inject(InstallService);

  constructor() {
    inject(AppUpdates).start();
  }

  /** Apaga apelido, preferências e tokens de partidas deste navegador. */
  protected async clearData(): Promise<void> {
    this.prefs.clearAll();
    this.cleared.set(true);
    await this.router.navigateByUrl('/');
  }
}
