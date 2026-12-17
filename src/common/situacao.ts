/** Filtro das listagens de cadastros com exclusão lógica (coluna `ativo`). */
export const SITUACOES = ['ATIVO', 'INATIVO', 'TODOS'] as const;
export type Situacao = (typeof SITUACOES)[number];

/** Condição do Prisma para o filtro; `undefined` = não filtra. */
export function filtroAtivo(situacao: Situacao = 'ATIVO'): boolean | undefined {
  return situacao === 'TODOS' ? undefined : situacao === 'ATIVO';
}
