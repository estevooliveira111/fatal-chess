import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { SessionStore } from '../../core/session-store';
import { fakeState } from '../../core/testing';
import { Home } from './home';

describe('Home', () => {
  it('criar partida online envia apelido e cor e abre a partida', async () => {
    sessionStorage.clear();
    localStorage.clear();
    const api = { createGame: vi.fn().mockResolvedValue({ gameId: 'on1', token: 'tk', role: 'black', state: fakeState() }) };
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const input = el.querySelector('[data-test="nickname"]') as HTMLInputElement;
    input.value = '  Ana ';
    input.dispatchEvent(new Event('input'));
    const black = el.querySelector('input[value="black"]') as HTMLInputElement;
    black.click();
    await fixture.whenStable();
    (el.querySelector('[data-test="play-online"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createGame).toHaveBeenCalledWith({ mode: 'online', nickname: 'Ana', color: 'black' });
    expect(TestBed.inject(SessionStore).getSeat('on1')).toEqual({ token: 'tk', role: 'black' });
    expect(navigate).toHaveBeenCalledWith(['/game', 'on1']);
    expect(localStorage.getItem('fatal-chess:nickname')).toBe('Ana');
  });

  it('controle de tempo escolhido vai para a criação da partida', async () => {
    sessionStorage.clear();
    const api = { createGame: vi.fn().mockResolvedValue({ gameId: 'c1', token: 't', role: 'both', state: fakeState() }) };
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const select = el.querySelector('[data-test="time-control"]') as HTMLSelectElement;
    select.value = '3+2';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    (el.querySelector('[data-test="play-local"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createGame).toHaveBeenCalledWith({ mode: 'local', minutes: 3, incrementSeconds: 2 });
  });

  it('preenche o apelido salvo', async () => {
    localStorage.setItem('fatal-chess:nickname', 'Carla');
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: {} }],
    }).compileComponents();
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const input = fixture.nativeElement.querySelector('[data-test="nickname"]') as HTMLInputElement;
    expect(input.value).toBe('Carla');
    localStorage.clear();
  });

  it('jogar local cria a partida, guarda o token e abre a partida', async () => {
    sessionStorage.clear();
    const api = { createGame: vi.fn().mockResolvedValue({ gameId: 'abc', token: 'tok', role: 'both', state: fakeState() }) };
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    (fixture.nativeElement.querySelector('[data-test="play-local"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createGame).toHaveBeenCalledWith({ mode: 'local' });
    expect(TestBed.inject(SessionStore).getSeat('abc')).toEqual({ token: 'tok', role: 'both' });
    expect(navigate).toHaveBeenCalledWith(['/game', 'abc']);
  });

  it('jogar contra o computador envia nível, cor e apelido', async () => {
    sessionStorage.clear();
    localStorage.clear();
    const api = { createGame: vi.fn().mockResolvedValue({ gameId: 'b1', token: 'tb', role: 'black', state: fakeState() }) };
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;

    const input = el.querySelector('[data-test="nickname"]') as HTMLInputElement;
    input.value = 'Ana';
    input.dispatchEvent(new Event('input'));
    (el.querySelector('[data-test="bot-level-hard"]') as HTMLInputElement).click();
    (el.querySelector('[data-test="bot-color-black"]') as HTMLInputElement).click();
    await fixture.whenStable();
    (el.querySelector('[data-test="play-bot"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createGame).toHaveBeenCalledWith({ mode: 'bot', nickname: 'Ana', color: 'black', level: 'hard' });
    expect(TestBed.inject(SessionStore).getSeat('b1')).toEqual({ token: 'tb', role: 'black' });
    expect(navigate).toHaveBeenCalledWith(['/game', 'b1']);
  });

  it('contra o computador: padrão é médio, de brancas', async () => {
    const api = { createGame: vi.fn().mockResolvedValue({ gameId: 'b2', token: 't', role: 'white', state: fakeState() }) };
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    }).compileComponents();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    localStorage.clear();
    const fixture = TestBed.createComponent(Home);
    await fixture.whenStable();

    (fixture.nativeElement.querySelector('[data-test="play-bot"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(api.createGame).toHaveBeenCalledWith({ mode: 'bot', color: 'white', level: 'medium' });
  });
});
