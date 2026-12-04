import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { errorMessage } from '../../core/errors';
import { BotLevel, ColorChoice, CreateGameRequest } from '../../core/models';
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
  /** "" = sem relógio; senão "minutos+incremento". */
  protected timeControl = '';
  protected readonly timeControls = [
    { value: '', label: 'Sem relógio' },
    { value: '3+2', label: '3 min + 2 s' },
    { value: '5+0', label: '5 min' },
    { value: '10+0', label: '10 min' },
    { value: '15+10', label: '15 min + 10 s' },
  ];
  protected color: ColorChoice = 'random';
  protected botColor: ColorChoice = 'white';
  protected botLevel: BotLevel = 'medium';
  protected readonly botLevels: { value: BotLevel; label: string }[] = [
    { value: 'easy', label: 'Fácil' },
    { value: 'medium', label: 'Médio' },
    { value: 'hard', label: 'Difícil' },
  ];

  playLocal(): Promise<void> {
    return this.create({ mode: 'local', ...this.clock() });
  }

  playBot(): Promise<void> {
    this.prefsStore.setNickname(this.nickname);
    return this.create({
      mode: 'bot',
      nickname: this.nickname.trim() || undefined,
      color: this.botColor,
      level: this.botLevel,
      ...this.clock(),
    });
  }

  playOnline(): Promise<void> {
    this.prefsStore.setNickname(this.nickname);
    return this.create({
      mode: 'online',
      nickname: this.nickname.trim() || undefined,
      color: this.color,
      ...this.clock(),
    });
  }

  private clock(): Pick<CreateGameRequest, 'minutes' | 'incrementSeconds'> {
    if (!this.timeControl) return {};
    const [minutes, increment] = this.timeControl.split('+').map(Number);
    return { minutes, incrementSeconds: increment };
  }

  private async create(request: CreateGameRequest): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const created = await this.api.createGame(request);
      this.seats.saveSeat(created.gameId, { token: created.token, role: created.role });
      await this.router.navigate(['/game', created.gameId]);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
