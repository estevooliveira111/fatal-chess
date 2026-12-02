import { TestBed } from '@angular/core/testing';
import { ClockView, formatClock } from './clock';

describe('formatClock', () => {
  it('formata minutos e segundos', () => {
    expect(formatClock(300_000)).toBe('5:00');
    expect(formatClock(42_000)).toBe('0:42');
    expect(formatClock(61_999)).toBe('1:01');
  });

  it('mostra décimos abaixo de 10 s', () => {
    expect(formatClock(9_450)).toBe('9.4');
    expect(formatClock(0)).toBe('0.0');
  });

  it('nunca mostra negativo', () => {
    expect(formatClock(-500)).toBe('0.0');
  });

  it('mostra horas quando passa de 60 min', () => {
    expect(formatClock(3_725_000)).toBe('1:02:05');
  });
});

describe('ClockView', () => {
  afterEach(() => vi.useRealTimers());

  it('mostra o tempo do lado parado sem descontar', async () => {
    await TestBed.configureTestingModule({ imports: [ClockView] }).compileComponents();
    const fixture = TestBed.createComponent(ClockView);
    fixture.componentRef.setInput('clock', { whiteMs: 300_000, blackMs: 120_000, running: 'white', incrementMs: 0 });
    fixture.componentRef.setInput('color', 'black');
    fixture.componentRef.setInput('receivedAt', performance.now() - 5_000);
    await fixture.whenStable();

    const el = fixture.nativeElement.querySelector('.clock') as HTMLElement;
    expect(el.textContent?.trim()).toBe('2:00');
    expect(el.classList).not.toContain('running');
  });

  it('desconta o tempo de quem está jogando', async () => {
    await TestBed.configureTestingModule({ imports: [ClockView] }).compileComponents();
    const fixture = TestBed.createComponent(ClockView);
    fixture.componentRef.setInput('clock', { whiteMs: 300_000, blackMs: 120_000, running: 'white', incrementMs: 0 });
    fixture.componentRef.setInput('color', 'white');
    fixture.componentRef.setInput('receivedAt', performance.now() - 4_500);
    await fixture.whenStable();

    const el = fixture.nativeElement.querySelector('.clock') as HTMLElement;
    expect(el.textContent?.trim()).toBe('4:55');
    expect(el.classList).toContain('running');
  });

  it('pouco tempo fica vermelho', async () => {
    await TestBed.configureTestingModule({ imports: [ClockView] }).compileComponents();
    const fixture = TestBed.createComponent(ClockView);
    fixture.componentRef.setInput('clock', { whiteMs: 15_000, blackMs: 120_000, running: 'white', incrementMs: 0 });
    fixture.componentRef.setInput('color', 'white');
    fixture.componentRef.setInput('receivedAt', performance.now());
    await fixture.whenStable();

    expect((fixture.nativeElement.querySelector('.clock') as HTMLElement).classList).toContain('low');
  });
});
