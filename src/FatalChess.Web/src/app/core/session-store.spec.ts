import { TestBed } from '@angular/core/testing';
import { SessionStore } from './session-store';

describe('SessionStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('token da partida fica só no sessionStorage (some ao fechar a aba), nunca no localStorage', () => {
    const seats = TestBed.inject(SessionStore);

    seats.saveSeat('g1', { token: 'segredo', role: 'white' });

    expect(seats.getSeat('g1')).toEqual({ token: 'segredo', role: 'white' });
    expect(JSON.stringify(sessionStorage)).toContain('segredo');
    for (let i = 0; i < localStorage.length; i++) {
      expect(localStorage.getItem(localStorage.key(i)!)).not.toContain('segredo');
    }
  });

  it('removeSeat apaga o token', () => {
    const seats = TestBed.inject(SessionStore);
    seats.saveSeat('g1', { token: 'segredo', role: 'white' });

    seats.removeSeat('g1');

    expect(seats.getSeat('g1')).toBeNull();
  });
});
