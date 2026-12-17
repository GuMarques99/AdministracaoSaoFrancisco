import type { Prisma } from '../generated/prisma/client.js';

/** Total de um item: soma das movimentações, desde o inventário inicial. */
export async function somarMovimentacoes(
  cliente: Pick<Prisma.TransactionClient, 'movimentacaoPatrimonio'>,
  itemPatrimonioId: number,
): Promise<number> {
  const { _sum } = await cliente.movimentacaoPatrimonio.aggregate({
    where: { itemPatrimonioId },
    _sum: { variacao: true },
  });
  return _sum.variacao ?? 0;
}

/** Total de cada item, numa consulta só (para as listagens). */
export async function totaisPorItem(
  cliente: Pick<Prisma.TransactionClient, 'movimentacaoPatrimonio'>,
): Promise<Map<number, number>> {
  const grupos = await cliente.movimentacaoPatrimonio.groupBy({
    by: ['itemPatrimonioId'],
    _sum: { variacao: true },
  });
  return new Map(grupos.map((g) => [g.itemPatrimonioId, g._sum.variacao ?? 0]));
}

/** Unidades do item que estão emprestadas agora. */
export async function somarEmprestadas(
  cliente: Pick<Prisma.TransactionClient, 'emprestimoItem'>,
  itemPatrimonioId: number,
): Promise<number> {
  const { _sum } = await cliente.emprestimoItem.aggregate({
    where: { itemPatrimonioId, devolvidoEm: null },
    _sum: { quantidade: true },
  });
  return _sum.quantidade ?? 0;
}
