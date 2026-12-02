import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { Clock, Color } from '../core/models';

/** "5:00", "0:42", e abaixo de 10 s com décimos: "9.4". */
export function formatClock(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) return (Math.floor(safe / 100) / 10).toFixed(1);
  const totalSeconds = Math.floor(safe / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
}

/**
 * Mostra o tempo de um lado. O servidor manda o tempo restante; aqui só descontamos
 * localmente o tempo desde que o estado chegou, para o relógio "andar" na tela.
 */
@Component({
  selector: 'fc-clock',
  template: `<span class="clock" [class.running]="running()" [class.low]="low()" [attr.data-color]="color()">{{
    text()
  }}</span>`,
  styles: `
    .clock {
      font-variant-numeric: tabular-nums;
      font-weight: 700;
      padding: 0.15rem 0.6rem;
      border-radius: 4px;
      background: rgb(0 0 0 / 35%);
      min-width: 4.5rem;
      display: inline-block;
      text-align: right;
    }
    .running { background: #f2c14e; color: #111; }
    .low.running { background: #e0533d; color: #fff; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClockView {
  readonly clock = input.required<Clock>();
  readonly color = input.required<Color>();
  /** performance.now() de quando o estado chegou do servidor. */
  readonly receivedAt = input.required<number>();

  private readonly now = signal(performance.now());

  protected readonly running = computed(() => this.clock().running === this.color());

  protected readonly remaining = computed(() => {
    const clock = this.clock();
    const base = this.color() === 'white' ? clock.whiteMs : clock.blackMs;
    if (!this.running()) return base;
    return Math.max(0, base - (this.now() - this.receivedAt()));
  });

  protected readonly text = computed(() => formatClock(this.remaining()));
  protected readonly low = computed(() => this.remaining() < 20_000);

  constructor() {
    let timer: ReturnType<typeof setInterval> | null = null;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    effect(() => {
      this.now.set(performance.now());
      if (this.running()) {
        if (!timer) timer = setInterval(() => this.now.set(performance.now()), 100);
      } else {
        stop();
      }
    });
    inject(DestroyRef).onDestroy(stop);
  }
}
