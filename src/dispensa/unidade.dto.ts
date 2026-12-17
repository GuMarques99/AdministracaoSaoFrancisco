import { GrandezaUnidade, type Unidade } from '../generated/prisma/client.js';

/** Identificação da unidade, para aparecer dentro de outros registros. */
export class UnidadeResumoDto {
  /** @example 3 */
  id: number;
  /** @example Quilograma */
  nome: string;
  /** @example kg */
  sigla: string;
}

export class UnidadeDto extends UnidadeResumoDto {
  /** EMBALAGEM = o conteúdo depende do item. @example MASSA */
  grandeza: GrandezaUnidade;
  /**
   * Quanto vale na unidade padrão da grandeza (kg, L ou un). Nulo em
   * EMBALAGEM. @example 1
   */
  fatorPadrao: number | null;
  /** Formas de escrever que o sistema reconhece. @example ['kg', 'quilo'] */
  apelidos: string[];
}

export function resumirUnidade({ id, nome, sigla }: Unidade): UnidadeResumoDto {
  return { id, nome, sigla };
}
