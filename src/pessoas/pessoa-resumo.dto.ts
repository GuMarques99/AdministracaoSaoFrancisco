import type { Pessoa } from '../generated/prisma/client.js';

/** Contato da pessoa, para aparecer dentro de outros registros. */
export class PessoaResumoDto {
  /** @example 1 */
  id: number;
  /** @example 'Maria da Silva' */
  nome: string;
  /** @example 5511999999999 */
  telefone: string;
}

export function resumirPessoa({ id, nome, telefone }: Pessoa): PessoaResumoDto {
  return { id, nome, telefone };
}
