import { TestBed } from '@angular/core/testing';
import { PrefsStore } from '../core/prefs-store';
import { CombatSettings } from './combat-settings';

async function render() {
  await TestBed.configureTestingModule({ imports: [CombatSettings] }).compileComponents();
  const fixture = TestBed.createComponent(CombatSettings);
  await fixture.whenStable();
  return { fixture, el: fixture.nativeElement as HTMLElement, prefs: TestBed.inject(PrefsStore) };
}

describe('CombatSettings', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('começa com as animações completas', async () => {
    const { el, prefs } = await render();
    expect(prefs.animations()).toBe('full');
    expect((el.querySelector('[data-test="animations-full"]') as HTMLInputElement).checked).toBe(true);
  });

  it('escolher rápidas/desligadas salva no navegador', async () => {
    const { fixture, el, prefs } = await render();

    (el.querySelector('[data-test="animations-off"]') as HTMLInputElement).click();
    await fixture.whenStable();
    expect(prefs.animations()).toBe('off');
    expect(JSON.parse(localStorage.getItem('fatal-chess:prefs')!).animations).toBe('off');

    (el.querySelector('[data-test="animations-fast"]') as HTMLInputElement).click();
    expect(prefs.animations()).toBe('fast');
  });

  it('sangue começa ligado; desmarcar salva e marcar de novo volta', async () => {
    const { fixture, el, prefs } = await render();
    const blood = el.querySelector('[data-test="blood"]') as HTMLInputElement;
    expect(blood.checked).toBe(true);
    expect(prefs.blood()).toBe(true);

    blood.click();
    await fixture.whenStable();
    expect(prefs.blood()).toBe(false);
    expect(JSON.parse(localStorage.getItem('fatal-chess:prefs')!).blood).toBe(false);

    blood.click();
    expect(prefs.blood()).toBe(true);
  });

  it('volumes: começam em 80% (efeitos) e 35% (música) e mexer no controle salva', async () => {
    const { fixture, el, prefs } = await render();
    const sfx = el.querySelector('[data-test="sfx-volume"]') as HTMLInputElement;
    const music = el.querySelector('[data-test="music-volume"]') as HTMLInputElement;
    expect(sfx.value).toBe('80');
    expect(music.value).toBe('35');

    music.value = '0';
    music.dispatchEvent(new Event('input'));
    sfx.value = '55';
    sfx.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(prefs.musicVolume()).toBe(0);
    expect(prefs.sfxVolume()).toBeCloseTo(0.55, 6);
    expect(JSON.parse(localStorage.getItem('fatal-chess:prefs')!).musicVolume).toBe(0);
    expect(el.textContent).toContain('55%');
  });

  it('volume salvo fora da faixa é corrigido', () => {
    localStorage.setItem('fatal-chess:prefs', JSON.stringify({ sfxVolume: 7, musicVolume: 'alto' }));
    const prefs = TestBed.inject(PrefsStore);
    expect(prefs.sfxVolume()).toBe(1);
    expect(prefs.musicVolume()).toBe(0.35);
  });

  it('valor salvo inválido volta para completas', () => {
    localStorage.setItem('fatal-chess:prefs', JSON.stringify({ animations: 'turbo' }));
    expect(TestBed.inject(PrefsStore).animations()).toBe('full');
  });
});
