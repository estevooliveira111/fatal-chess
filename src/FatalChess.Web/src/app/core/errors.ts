import { HttpErrorResponse } from '@angular/common/http';
import { ErrorResponse } from './models';

/** Mensagem amigável para um erro da API. */
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    const body = error.error as Partial<ErrorResponse> | null;
    if (body && typeof body.message === 'string' && body.message) return body.message;
    if (error.status === 0) return 'Sem conexão com o servidor.';
  }
  return 'Algo deu errado. Tente novamente.';
}
