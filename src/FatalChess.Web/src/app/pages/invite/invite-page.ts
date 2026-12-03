import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/errors';
import { PrefsStore } from '../../core/prefs-store';
import { SessionStore } from '../../core/session-store';

/**
 * Link de convite secreto (/convite/:codigo). O código vale uma vez só: depois de entrar,
 * a URL troca para /game/:id sem deixar o código no histórico.
 */
@Component({
  selector: 'fc-invite-page',
  imports: [FormsModule, RouterLink],
  templateUrl: './invite-page.html',
  styleUrl: './invite-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvitePage {
  /** Vem da rota /convite/:codigo. */
  readonly codigo = input.required<string>();

  private readonly api = inject(ApiService);
  private readonly seats = inject(SessionStore);
  private readonly prefsStore = inject(PrefsStore);
  private readonly router = inject(Router);

  protected nickname = this.prefsStore.nickname();
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async join(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.prefsStore.setNickname(this.nickname);
    try {
      const joined = await this.api.joinInvite(this.codigo(), this.nickname.trim() || null);
      this.seats.saveSeat(joined.gameId, { token: joined.token, role: joined.role });
      // replaceUrl: o código some da barra de endereço e do histórico (voltar não reabre o convite).
      await this.router.navigate(['/game', joined.gameId], { replaceUrl: true });
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
