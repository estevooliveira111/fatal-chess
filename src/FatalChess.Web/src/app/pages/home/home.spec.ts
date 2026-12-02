import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { SessionStore } from '../../core/session-store';
import { fakeState } from '../../core/game-client.spec';
import { Home } from './home';

describe('Home', () => {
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
});
