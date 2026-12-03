import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter([])],
    }).compileComponents();
  });

  it('cria o app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('mostra o título Fatal Chess', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Fatal Chess');
  });

  it('botão limpar dados apaga o localStorage do jogo', async () => {
    localStorage.setItem('fatal-chess:nickname', 'Ana');
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    (fixture.nativeElement.querySelector('[data-test="clear-data"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(localStorage.getItem('fatal-chess:nickname')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Dados apagados.');
  });

  it('botão "Instalar app" do rodapé abre o tutorial', async () => {
    localStorage.setItem('fatal-chess:install-dismissed', String(Date.now()));
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-test="install-guide"]')).toBeNull();

    (el.querySelector('[data-test="open-install"]') as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(el.querySelector('[data-test="install-guide"]')).not.toBeNull();
  });
});
