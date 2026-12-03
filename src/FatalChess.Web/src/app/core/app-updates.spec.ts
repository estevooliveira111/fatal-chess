import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { SwUpdate, UnrecoverableStateEvent, VersionEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { Component } from '@angular/core';
import { AppUpdates } from './app-updates';

@Component({ template: '' })
class Blank {}

describe('AppUpdates', () => {
  let versionUpdates: Subject<VersionEvent>;
  let unrecoverable: Subject<UnrecoverableStateEvent>;
  let reload: ReturnType<typeof vi.fn<() => void>>;
  let router: Router;

  const versionReady = (): VersionEvent => ({
    type: 'VERSION_READY',
    currentVersion: { hash: 'a' },
    latestVersion: { hash: 'b' },
  });

  function setup(isEnabled = true): AppUpdates {
    versionUpdates = new Subject();
    unrecoverable = new Subject();
    reload = vi.fn<() => void>();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: '', component: Blank },
          { path: 'game/:id', component: Blank },
        ]),
        { provide: SwUpdate, useValue: { isEnabled, versionUpdates, unrecoverable } },
      ],
    });
    router = TestBed.inject(Router);
    const updates = TestBed.inject(AppUpdates);
    vi.spyOn(updates as unknown as { reload: () => void }, 'reload').mockImplementation(reload);
    return updates;
  }

  it('recarrega com a versão nova quando está na tela inicial', async () => {
    const updates = setup();
    await router.navigateByUrl('/');
    updates.start();

    versionUpdates.next(versionReady());

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('não recarrega no meio de uma partida; espera voltar ao início', async () => {
    const updates = setup();
    await router.navigateByUrl('/game/abc');
    updates.start();

    versionUpdates.next(versionReady());
    expect(reload).not.toHaveBeenCalled();

    await router.navigateByUrl('/');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('navegar sem versão nova não recarrega', async () => {
    const updates = setup();
    updates.start();
    await router.navigateByUrl('/game/abc');
    await router.navigateByUrl('/');
    expect(reload).not.toHaveBeenCalled();
  });

  it('cache inconsistente recarrega na hora', () => {
    const updates = setup();
    updates.start();
    unrecoverable.next({ type: 'UNRECOVERABLE_STATE', reason: 'x' });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('sem service worker (dev/testes) não faz nada', async () => {
    const updates = setup(false);
    updates.start();
    versionUpdates.next(versionReady());
    expect(reload).not.toHaveBeenCalled();
  });
});
