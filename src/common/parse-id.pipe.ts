import { Injectable, PipeTransform } from '@nestjs/common';
import { ErroValidacao } from './erros/erro-validacao.js';

/** Maior valor da coluna `integer` do Postgres. */
export const ID_MAXIMO = 2_147_483_647;

/**
 * Converte o :id da rota em número. Ao contrário do ParseIntPipe, também
 * recusa ids que não cabem na coluna (que virariam erro 500 no banco).
 */
@Injectable()
export class ParseIdPipe implements PipeTransform<string, number> {
  transform(valor: string): number {
    const id = /^\d+$/.test(valor) ? Number(valor) : NaN;
    if (!(id >= 1 && id <= ID_MAXIMO)) {
      throw new ErroValidacao([
        { campo: 'id', problemas: ['id deve ser um número inteiro positivo'] },
      ]);
    }
    return id;
  }
}
