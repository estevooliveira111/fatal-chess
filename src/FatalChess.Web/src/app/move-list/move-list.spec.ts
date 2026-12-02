import { TestBed } from '@angular/core/testing';
import { MoveList } from './move-list';

describe('MoveList', () => {
  async function render(moves: string[]) {
    await TestBed.configureTestingModule({ imports: [MoveList] }).compileComponents();
    const fixture = TestBed.createComponent(MoveList);
    fixture.componentRef.setInput('sanMoves', moves);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('agrupa os lances em pares numerados', async () => {
    const el = await render(['e4', 'e5', 'Nf3']);
    const rows = [...el.querySelectorAll('li')].map((li) =>
      [...li.querySelectorAll('span')].map((s) => s.textContent!.trim()).filter(Boolean).join(' '),
    );
    expect(rows).toEqual(['1. e4 e5', '2. Nf3']);
  });

  it('destaca o último lance', async () => {
    const el = await render(['e4', 'e5', 'Nf3']);
    expect(el.querySelector('.last')?.textContent).toBe('Nf3');
  });

  it('mostra mensagem sem lances', async () => {
    const el = await render([]);
    expect(el.textContent).toContain('Nenhum lance ainda.');
  });
});
