import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Lista de lances em SAN, em pares (brancas, pretas). */
@Component({
  selector: 'fc-move-list',
  template: `
    <ol class="moves" aria-label="Lances da partida">
      @for (row of rows(); track row.number) {
        <li>
          <span class="number">{{ row.number }}.</span>
          <span class="san" [class.last]="row.whiteIndex === lastIndex()">{{ row.white }}</span>
          <span class="san" [class.last]="row.whiteIndex + 1 === lastIndex()">{{ row.black }}</span>
        </li>
      } @empty {
        <li class="empty">Nenhum lance ainda.</li>
      }
    </ol>
  `,
  styles: `
    .moves { list-style: none; margin: 0; padding: 0; max-height: 18rem; overflow-y: auto; font-variant-numeric: tabular-nums; }
    li { display: grid; grid-template-columns: 2.5rem 1fr 1fr; padding: 0.15rem 0.5rem; }
    li:nth-child(even) { background: rgb(255 255 255 / 5%); }
    .number { opacity: 0.6; }
    .last { font-weight: 700; color: #f2c14e; }
    .empty { display: block; opacity: 0.6; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MoveList {
  readonly sanMoves = input<readonly string[]>([]);

  protected readonly lastIndex = computed(() => this.sanMoves().length - 1);

  protected readonly rows = computed(() => {
    const moves = this.sanMoves();
    const rows: { number: number; white: string; black: string; whiteIndex: number }[] = [];
    for (let i = 0; i < moves.length; i += 2) {
      rows.push({ number: i / 2 + 1, white: moves[i], black: moves[i + 1] ?? '', whiteIndex: i });
    }
    return rows;
  });
}
