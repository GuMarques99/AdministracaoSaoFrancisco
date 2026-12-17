/** Identificação do usuário, para aparecer dentro de outros registros. */
export class UsuarioResumoDto {
  /** @example 1 */
  id: number;
  /** @example 'João' */
  nome: string;
}

/** Seleção do Prisma equivalente ao UsuarioResumoDto. */
export const SELECAO_USUARIO = { select: { id: true, nome: true } } as const;
