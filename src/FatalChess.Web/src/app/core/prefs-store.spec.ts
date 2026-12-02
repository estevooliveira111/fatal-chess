import { TestBed } from '@angular/core/testing';
import { PrefsStore } from './prefs-store';
import { SessionStore } from './session-store';

describe('PrefsStore', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('guarda o apelido no localStorage', () => {
    TestBed.inject(PrefsStore).setNickname('  Ana  ');
    expect(localStorage.getItem('fatal-chess:nickname')).toBe('Ana');
  });

  it('lê o apelido salvo ao iniciar', () => {
    localStorage.setItem('fatal-chess:nickname', 'Bruno');
    expect(TestBed.inject(PrefsStore).nickname()).toBe('Bruno');
  });

  it('corta o apelido em 20 caracteres', () => {
    const store = TestBed.inject(PrefsStore);
    store.setNickname('x'.repeat(30));
    expect(store.nickname().length).toBe(20);
  });

  it('guarda e lê preferências', () => {
    TestBed.inject(PrefsStore).updatePrefs({ autoFlipLocal: true });
    TestBed.resetTestingModule();
    expect(TestBed.inject(PrefsStore).prefs().autoFlipLocal).toBe(true);
  });

  it('preferências corrompidas voltam ao padrão', () => {
    localStorage.setItem('fatal-chess:prefs', '{lixo');
    expect(TestBed.inject(PrefsStore).prefs()).toEqual({ autoFlipLocal: false });
  });

  it('limpar dados apaga apelido, preferências e tokens das partidas', () => {
    const store = TestBed.inject(PrefsStore);
    store.setNickname('Ana');
    store.updatePrefs({ autoFlipLocal: true });
    TestBed.inject(SessionStore).saveSeat('g1', { token: 't', role: 'white' });
    sessionStorage.setItem('outra-coisa', 'fica');

    store.clearAll();

    expect(localStorage.getItem('fatal-chess:nickname')).toBeNull();
    expect(localStorage.getItem('fatal-chess:prefs')).toBeNull();
    expect(TestBed.inject(SessionStore).getSeat('g1')).toBeNull();
    expect(sessionStorage.getItem('outra-coisa')).toBe('fica');
    expect(store.nickname()).toBe('');
  });
});
