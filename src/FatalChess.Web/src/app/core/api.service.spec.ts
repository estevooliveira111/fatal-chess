import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiService } from './api.service';
import { fakeState } from './testing';

describe('ApiService', () => {
  let api: ApiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(ApiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('lance manda o token só no cabeçalho, nunca no corpo nem na URL', async () => {
    const result = api.move('g1', 'segredo', 'e2e4');
    const req = http.expectOne('/api/games/g1/moves');
    expect(req.request.headers.get('Authorization')).toBe('Bearer segredo');
    expect(req.request.body).toEqual({ uci: 'e2e4' });
    expect(req.request.urlWithParams).not.toContain('segredo');
    req.flush(fakeState());
    await result;
  });

  it.each([
    ['resign', 'resign'],
    ['offerDraw', 'draw/offer'],
    ['acceptDraw', 'draw/accept'],
    ['declineDraw', 'draw/decline'],
  ] as const)('%s manda o token no cabeçalho', async (method, path) => {
    const result = api[method]('g1', 'segredo');
    const req = http.expectOne(`/api/games/g1/${path}`);
    expect(req.request.headers.get('Authorization')).toBe('Bearer segredo');
    expect(JSON.stringify(req.request.body)).not.toContain('segredo');
    req.flush(fakeState());
    await result;
  });

  it('estado e PGN também com o token no cabeçalho', async () => {
    const state = api.getGame('g1', 'segredo');
    const pgn = api.downloadPgn('g1', 'segredo');
    const r1 = http.expectOne('/api/games/g1');
    const r2 = http.expectOne('/api/games/g1/pgn');
    expect(r1.request.headers.get('Authorization')).toBe('Bearer segredo');
    expect(r2.request.headers.get('Authorization')).toBe('Bearer segredo');
    r1.flush(fakeState());
    r2.flush(new Blob(['*']));
    await Promise.all([state, pgn]);
  });

  it('convite vai só com o apelido no corpo', async () => {
    const result = api.joinInvite('codigo', 'Bruno');
    const req = http.expectOne('/api/invites/codigo/join');
    expect(req.request.body).toEqual({ nickname: 'Bruno' });
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ gameId: 'g1', token: 't', role: 'black', state: fakeState() });
    await result;
  });
});
