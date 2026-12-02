import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/errors';
import { ColorChoice, CreateGameRequest } from '../../core/models';
import { PrefsStore } from '../../core/prefs-store';
import { SessionStore } from '../../core/session-store';

@Component({
  selector: 'fc-home',
  templateUrl: './home.html',
  styleUrl: './home.scss',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly api = inject(ApiService);
  private readonly seats = inject(SessionStore);
  private readonly router = inject(Router);
  protected readonly prefsStore = inject(PrefsStore);

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected nickname = this.prefsStore.nickname();
  protected color: ColorChoice = 'random';

  playLocal(): Promise<void> {
    return this.create({ mode: 'local' });
  }

  playOnline(): Promise<void> {
    this.prefsStore.setNickname(this.nickname);
    return this.create({ mode: 'online', nickname: this.nickname.trim() || undefined, color: this.color });
  }

  private async create(request: CreateGameRequest): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const created = await this.api.createGame(request);
      this.seats.saveSeat(created.gameId, { token: created.token!, role: created.role });
      await this.router.navigate(['/game', created.gameId]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
